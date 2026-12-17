import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import { getAllBands } from '../api/bands'
import { ApiError } from '../api/client'
import {
  getProducerOverviewGraph,
  postLayoutCache,
  type GraphLayoutMode,
  type ProducerGraphView,
  type ProducerOverviewSort,
} from '../api/producerGraph'
import { queryKeys } from '../api/queryKeys'
import { AsyncState } from '../components/AsyncState'
import { GraphFallbackTable } from '../components/GraphFallbackTable'
import { GraphLegend } from '../components/GraphLegend'
import { OverviewIndex } from '../components/OverviewIndex'
import { ProducerGraph } from '../components/ProducerGraph'
import {
  ProducerOverviewControls,
  type OverviewDisplayOptions,
  type OverviewOptions,
} from '../components/ProducerOverviewControls'
import { ProducerOverviewDetails } from '../components/ProducerOverviewDetails'
import {
  adaptOverviewGraph,
  buildBandIndex,
  buildProducerIndex,
  overviewVisibility,
  type GraphRole,
} from '../graph/adapter'
import {
  DEFAULT_FORCE_ENGINE,
  normalizeForceEngine,
  type ForceEngine,
} from '../graph/forceLayouts'
import {
  ALBUM_LIMITS,
  BAND_LIMITS,
  PRODUCER_LIMITS,
  parseCatalogLimit,
} from '../graph/limits'

const SORTS: ProducerOverviewSort[] = ['album_count', 'band_count', 'betweenness', 'name']
const DEFAULT_BAND_LIMIT = 0
const DEFAULT_ALBUM_LIMIT = 500
const DEFAULT_PRODUCER_LIMIT = 0
const MAX_NODES = 5000
const MAX_EDGES = 5000

function parseView(value: string | null): ProducerGraphView {
  return value === 'albums' ? 'albums' : 'bands'
}

function parseProducerLimit(value: string | null): number {
  return parseCatalogLimit(value, PRODUCER_LIMITS, DEFAULT_PRODUCER_LIMIT)
}

function parseTargetLimit(
  value: string | null,
  catalog: readonly number[],
  fallback: number,
): number {
  return parseCatalogLimit(value, catalog, fallback)
}

function parseSort(value: string | null): ProducerOverviewSort {
  return value && SORTS.includes(value as ProducerOverviewSort)
    ? (value as ProducerOverviewSort)
    : 'album_count'
}

function parseDecade(value: string | null): string {
  return value && /^\d{4}s$/.test(value) ? value : ''
}

function defaultLayout(view: ProducerGraphView): GraphLayoutMode {
  return view === 'albums' || view === 'bands' ? 'bipartite' : 'force'
}

function parseLayout(value: string | null, view: ProducerGraphView): GraphLayoutMode {
  if (value === 'force' || value === 'bipartite' || value === 'community') return value
  return defaultLayout(view)
}

function parseEngine(value: string | null): ForceEngine {
  return normalizeForceEngine(value)
}

function edgeId(edge: { source: string; target: string; role: string }): string {
  return `${edge.source}->${edge.target}:${edge.role}`
}

function adaptResponse(
  response: Parameters<typeof adaptOverviewGraph>[0],
  view: ProducerGraphView,
) {
  try {
    return adaptOverviewGraph(response, view, {
      role: 'all',
      decade: '',
      subgenre: '',
      hideIsolated: false,
    })
  } catch {
    return null
  }
}

export function ProducerOverviewPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const rawView = searchParams.get('view')
  const invalidView = rawView !== null && rawView !== 'albums' && rawView !== 'bands'
  const urlEngine = parseEngine(searchParams.get('engine'))
  const [rememberedEngine, setRememberedEngine] = useState<ForceEngine>(urlEngine)
  const engine = urlEngine === DEFAULT_FORCE_ENGINE ? rememberedEngine : urlEngine
  const view = parseView(rawView)
  const bandLimit = parseTargetLimit(searchParams.get('band_limit'), BAND_LIMITS, DEFAULT_BAND_LIMIT)
  const albumLimit = parseTargetLimit(
    searchParams.get('album_limit'),
    ALBUM_LIMITS,
    DEFAULT_ALBUM_LIMIT,
  )
  const options: OverviewOptions = {
    view,
    producerLimit: parseProducerLimit(searchParams.get('producers')),
    bandLimit,
    albumLimit,
    producerSort: parseSort(searchParams.get('sort')),
    order: searchParams.get('order') === 'asc' ? 'asc' : 'desc',
    decade: parseDecade(searchParams.get('decade')),
    subgenre: searchParams.get('subgenre') ?? '',
    layout: parseLayout(searchParams.get('layout'), view),
    engine,
  }
  const [displayState, setDisplayState] = useState<{
    role: GraphRole
    producerSearch: string
  }>({ role: 'all', producerSearch: '' })
  const [indexOpen, setIndexOpen] = useState(true)
  const [detailsOpen, setDetailsOpen] = useState(true)
  const display: OverviewDisplayOptions = {
    ...displayState,
    hideIsolated: searchParams.get('isolated') !== '1',
  }

  // In the Albums view, decade and subgenre are visibility toggles over the fixed
  // graph; only the Bands view filters producers on the server.
  const bandsView = options.view === 'bands'
  const graphQuery = useQuery({
    queryKey: queryKeys.producerOverviewGraph({
      view: options.view,
      producers: options.producerLimit,
      ...(bandsView
        ? { bands: options.bandLimit, decade: options.decade, subgenre: options.subgenre }
        : { albums: options.albumLimit }),
      sort: options.producerSort,
      order: options.order,
      layout: options.layout,
      engine: options.layout === 'force' ? options.engine : undefined,
    }),
    queryFn: () =>
      getProducerOverviewGraph({
        view: options.view,
        producerLimit: options.producerLimit,
        bandLimit: bandsView ? options.bandLimit : undefined,
        albumLimit: bandsView ? undefined : options.albumLimit,
        producerSort: options.producerSort,
        order: options.order,
        decade: bandsView ? options.decade || undefined : undefined,
        subgenre: bandsView ? options.subgenre || undefined : undefined,
        includeIsolated: true,
        includeEvidence: options.view === 'bands',
        maxNodes: MAX_NODES,
        maxEdges: MAX_EDGES,
        layout: options.layout,
        engine: options.engine,
      }),
    placeholderData: keepPreviousData,
  })

  const bandsQuery = useQuery({
    queryKey: queryKeys.bands({
      all: true,
      decade: options.decade || undefined,
      subgenre: options.subgenre || undefined,
    }),
    queryFn: () =>
      getAllBands({
        decade: options.decade || undefined,
        subgenre: options.subgenre || undefined,
      }),
    placeholderData: keepPreviousData,
  })

  const role = displayState.role
  const hideIsolated = searchParams.get('isolated') !== '1'
  const adapted = useMemo(
    () => (graphQuery.data ? adaptResponse(graphQuery.data, view) : null),
    // eslint-disable-next-line react-hooks/preserve-manual-memoization -- search params are immutable; compiler false positive
    [graphQuery.data, view],
  )
  const visibility = useMemo(
    () =>
      graphQuery.data
        ? overviewVisibility(graphQuery.data, view, {
            role,
            decade: options.decade,
            subgenre: options.subgenre,
            hideIsolated,
          })
        : null,
    // eslint-disable-next-line react-hooks/preserve-manual-memoization -- search params are immutable; compiler false positive
    [graphQuery.data, view, role, hideIsolated, options.decade, options.subgenre],
  )

  function persistLayout(positions: Record<string, [number, number]>) {
    const layoutKey = graphQuery.data?.meta.layout_key
    if (!layoutKey || options.layout !== 'force') return
    void postLayoutCache({
      analysisRun: graphQuery.data.meta.analysis_run_id,
      engine: options.engine,
      layoutKey,
      positions,
    }).catch(() => {
      // A failed cache write must not interrupt the graph.
    })
  }


  function replaceParams(next: Record<string, string | null>, replace = false) {
    const params = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(next)) {
      if (value === null || value === '') params.delete(key)
      else params.set(key, value)
    }
    setSearchParams(params, { replace })
  }

  function updateOptions(next: OverviewOptions) {
    setRememberedEngine(next.engine)
    const engineOnly =
      next.engine !== options.engine &&
      next.view === options.view &&
      next.producerLimit === options.producerLimit &&
      next.bandLimit === options.bandLimit &&
      next.albumLimit === options.albumLimit &&
      next.producerSort === options.producerSort &&
      next.order === options.order &&
      next.decade === options.decade &&
      next.subgenre === options.subgenre &&
      next.layout === options.layout
    replaceParams(
      {
        view: next.view === 'bands' ? null : next.view,
        producers: next.producerLimit > 0 ? String(next.producerLimit) : null,
        band_limit: next.bandLimit === DEFAULT_BAND_LIMIT ? null : String(next.bandLimit),
        album_limit:
          next.albumLimit === DEFAULT_ALBUM_LIMIT
            ? null
            : next.albumLimit === 0
              ? 'all'
              : String(next.albumLimit),
        sort: next.producerSort === 'album_count' ? null : next.producerSort,
        order: next.order === 'desc' ? null : next.order,
        decade: next.decade || null,
        subgenre: next.subgenre || null,
        layout: next.layout === defaultLayout(next.view) ? null : next.layout,
        engine:
          next.layout === 'force' && next.engine !== DEFAULT_FORCE_ENGINE
            ? next.engine
            : null,
        selected: null,
      },
      engineOnly,
    )
  }

  function updateDisplay(next: OverviewDisplayOptions) {
    setDisplayState({ role: next.role, producerSearch: next.producerSearch })
    replaceParams({
      isolated: next.hideIsolated ? '0' : '1',
      selected: null,
    })
  }

  function updateSelected(id: string) {
    if (id) setDetailsOpen(true)
    replaceParams({ selected: id || null })
  }

  function resetFilters() {
    setDisplayState({ role: 'all', producerSearch: '' })
    setSearchParams(new URLSearchParams())
  }

  const graph = graphQuery.data
  if (graphQuery.isError && !graph) {
    const unavailable = graphQuery.error instanceof ApiError && graphQuery.error.status === 503
    return (
      <section className="page graph-page" aria-labelledby="overview-heading">
        <header className="page-header">
          <h1 id="overview-heading">Producer network</h1>
        </header>
        <AsyncState
          status="error"
          message={
            unavailable
              ? 'No completed analysis run is available for the producer network.'
              : 'Could not load the producer overview.'
          }
          onRetry={() => void graphQuery.refetch()}
        />
      </section>
    )
  }

  if (!graph) {
    return <AsyncState status="loading" message="Loading the producer overview…" />
  }

  if (graph.nodes.length === 0) {
    return (
      <section className="page graph-page" aria-labelledby="overview-heading">
        <header className="page-header">
          <h1 id="overview-heading">Producer network</h1>
        </header>
        <AsyncState status="empty" message="No producers match these filters." />
      </section>
    )
  }

  const visibleNodes = adapted
    ? adapted.nodes.filter((node) => visibility?.nodeIds.has(node.id))
    : graph.nodes
  const producerIndex = buildProducerIndex(visibleNodes)
  const bandIndex = bandsQuery.data ? buildBandIndex(bandsQuery.data) : []
  const adaptationFailed = !adapted
  const selectedId = searchParams.get('selected') ?? ''
  const selectedNode = adapted?.nodes.find((node) => node.id === selectedId) ?? null
  const selectedEdge = adapted?.edges.find((edge) => edgeId(edge) === selectedId) ?? null
  const incidentProducers = selectedNode
    ? (adapted?.allIncidentProducersById[selectedNode.id] ?? [])
    : []
  const search = display.producerSearch.trim().toLocaleLowerCase()
  const searchMatches =
    search.length > 0
      ? visibleNodes.filter(
          (node) => node.type === 'producer' && node.label.toLocaleLowerCase().includes(search),
        ).length
      : 0
  const activeServerFilters =
    options.producerLimit > 0 ||
    options.bandLimit !== DEFAULT_BAND_LIMIT ||
    options.albumLimit !== DEFAULT_ALBUM_LIMIT ||
    options.decade !== '' ||
    options.subgenre !== '' ||
    options.view !== 'bands' ||
    options.producerSort !== 'album_count' ||
    options.order !== 'desc'
  const activeDisplayFilters =
    display.role !== 'all' ||
    display.hideIsolated ||
    display.producerSearch.trim() !== ''
  const filteredEmpty =
    Boolean(adapted) &&
    graph.edges.length > 0 &&
    (visibility?.counts.edges ?? 0) === 0 &&
    (activeServerFilters || activeDisplayFilters)
  const visibleTableNodes = adapted
    ? adapted.tableNodes.filter((node) => visibility?.nodeIds.has(node.id))
    : []
  const visibleTableEdges = adapted
    ? adapted.tableEdges.filter((edge) => visibility?.edgeIds.has(edge.id))
    : []
  return (
    <section className="page graph-page" aria-labelledby="overview-heading">
      <header className="page-header">
        <p className="eyebrow">Global producer overview</p>
        <h1 id="overview-heading">Producer network</h1>
        <p>
          Explore every documented producer and the bands or albums they shaped. Shared nodes
          connect to each credited producer; no producer–producer edges are implied.
        </p>
      </header>

      <ProducerOverviewControls
        options={options}
        display={display}
        onOptionsChange={updateOptions}
        onDisplayChange={updateDisplay}
        onReset={resetFilters}
      />

      {invalidView ? (
        <p className="async-state" role="status">
          Unknown graph view. Showing bands.
        </p>
      ) : null}
      {graphQuery.isError ? (
        <p className="async-state" role="alert">
          Could not update the producer overview. Showing the previous graph.
        </p>
      ) : null}
      {graph.meta.truncated ? (
        <p className="async-state" role="status">
          This overview is truncated at the server limits
          {options.view === 'bands'
            ? ` (${graph.meta.omitted_bands} bands omitted)`
            : ` (${graph.meta.omitted_albums} albums omitted)`}
          . Filters apply only to the loaded network.
        </p>
      ) : null}

      <div className="overview-toolbar">
        <p className="graph-meta" role="status">
          {visibility?.counts.nodes ?? graph.nodes.length} nodes ·{' '}
          {visibility?.counts.edges ?? graph.edges.length} edges ·{' '}
          {visibility?.counts.producers ?? 0} producers ·{' '}
          {options.view === 'bands'
            ? `${graph.meta.returned_bands} bands`
            : `${graph.meta.returned_albums} albums`}{' '}
          · {graph.meta.analysis_version}
          {display.hideIsolated && visibility
            ? ` · ${visibility.counts.hiddenIsolatedProducers} isolated ${
                visibility.counts.hiddenIsolatedProducers === 1 ? 'producer' : 'producers'
              } hidden`
            : ''}
        </p>
        <div className="overview-panel-toggles" role="group" aria-label="Workspace panels">
          <button
            type="button"
            className={indexOpen ? 'button' : 'button button--secondary'}
            aria-pressed={indexOpen}
            onClick={() => setIndexOpen((open) => !open)}
          >
            Index
          </button>
          <button
            type="button"
            className={detailsOpen ? 'button' : 'button button--secondary'}
            aria-pressed={detailsOpen}
            onClick={() => setDetailsOpen((open) => !open)}
          >
            Details
          </button>
        </div>
      </div>
      {search.length > 0 ? (
        <p className="graph-meta" role="status">
          {searchMatches} {searchMatches === 1 ? 'producer matches' : 'producers match'} the
          highlight.
        </p>
      ) : null}

      {adaptationFailed ? (
        <AsyncState
          status="error"
          message="The overview response does not match the selected view."
          onRetry={() => void graphQuery.refetch()}
        />
      ) : null}
      {options.layout !== 'force' && adapted && adapted.layout === null ? (
        <p className="async-state" role="status">
          The requested layout is unavailable. Showing the Force layout.
        </p>
      ) : null}
      {filteredEmpty ? (
        <div className="graph-empty">
          <p>No nodes or edges match these filters.</p>
          <button type="button" className="button button--secondary" onClick={resetFilters}>
            Reset filters
          </button>
        </div>
      ) : null}

      {graphQuery.isFetching ? (
        <p className="async-state" role="status">
          Updating graph…
        </p>
      ) : null}

      <div
        className={`overview-workspace${
          indexOpen ? '' : ' overview-workspace--index-closed'
        }${detailsOpen ? '' : ' overview-workspace--details-closed'}`}
      >
        {indexOpen ? (
          <OverviewIndex
            producers={producerIndex}
            bands={bandIndex}
            bandsLoading={bandsQuery.isPending}
            bandsError={bandsQuery.isError}
            onRetryBands={() => void bandsQuery.refetch()}
          />
        ) : null}
        <div className="overview-graph-column">
      {adapted ? (
        <ProducerGraph
          graph={adapted}
          variant="overview"
          engine={options.engine}
          highlightSearch={display.producerSearch}
          visibility={visibility}
          onSettled={persistLayout}
          onSelect={(id) => updateSelected(id)}
        />
      ) : null}
        </div>
        {detailsOpen ? (
          <div className="overview-details-column">
            <ProducerOverviewDetails
              node={selectedNode}
              edge={selectedEdge}
              nodes={adapted?.nodes ?? []}
              incidentProducers={incidentProducers}
              selectionMissing={selectedId.length > 0 && !selectedNode && !selectedEdge}
            />
          </div>
        ) : null}
      </div>
      <GraphLegend yearRange={adapted?.yearRange} />
      <GraphFallbackTable nodes={visibleTableNodes} edges={visibleTableEdges} />
      <p>
        <Link to="/producers">← Back to producers</Link>
      </p>
    </section>
  )
}
