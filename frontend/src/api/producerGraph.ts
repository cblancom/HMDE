import type { components } from './schema'
import { buildQuery, getJson } from './client'

type Schemas = components['schemas']

export type ProducerGraphResponse = Schemas['ProducerGraphResponse']
export type ProducerGraphNode = Schemas['ProducerGraphNode']
export type ProducerGraphEdge = Schemas['ProducerGraphEdge']
export type ProducerOverviewGraphResponse = Schemas['ProducerOverviewGraphResponse']
export type ProducerOverviewGraphMeta = Schemas['ProducerOverviewGraphMeta']
export type ProducerOverviewGraphLayout = Schemas['ProducerOverviewGraphLayout']
export type ProducerGraphView = 'albums' | 'bands'
export type ProducerOverviewLayout = 'bipartite' | 'community' | 'force'
export type GraphLayoutMode = 'force' | 'bipartite' | 'community'
export type ProducerOverviewSort = 'album_count' | 'band_count' | 'betweenness' | 'name'

export type ProducerGraphOptions = {
  producerId: string
  view: ProducerGraphView
  limit?: number
  depth?: number
  maxNodes?: number
  maxEdges?: number
  includeEvidence?: boolean
  analysisRun?: string
}

export type ProducerOverviewGraphOptions = {
  view: ProducerGraphView
  producerLimit?: number
  bandLimit?: number
  albumLimit?: number
  producerSort?: ProducerOverviewSort
  order?: 'asc' | 'desc'
  decade?: string
  subgenre?: string
  includeIsolated?: boolean
  includeEvidence?: boolean
  maxNodes?: number
  maxEdges?: number
  layout?: ProducerOverviewLayout
  engine?: string
  analysisRun?: string
}

export type LayoutCacheInput = {
  analysisRun: string
  engine: string
  layoutKey: string
  positions: Record<string, [number, number]>
}

export function getProducerOverviewGraph({
  view,
  producerLimit = 0,
  bandLimit = 0,
  albumLimit = 0,
  producerSort = 'album_count',
  order = 'desc',
  decade,
  subgenre,
  includeIsolated = true,
  includeEvidence = false,
  maxNodes = 5000,
  maxEdges = 5000,
  layout,
  engine,
  analysisRun,
}: ProducerOverviewGraphOptions): Promise<ProducerOverviewGraphResponse> {
  return getJson<ProducerOverviewGraphResponse>(
    `/api/v1/graph/producers${buildQuery({
      view,
      producer_limit: producerLimit,
      band_limit: bandLimit,
      album_limit: albumLimit,
      producer_sort: producerSort,
      order,
      decade,
      subgenre,
      include_isolated: includeIsolated,
      include_evidence: includeEvidence,
      max_nodes: maxNodes,
      max_edges: maxEdges,
      layout,
      engine: layout === 'force' ? engine : undefined,
      analysis_run: analysisRun,
    })}`,
  )
}

export function postLayoutCache(input: LayoutCacheInput): Promise<unknown> {
  return getJson('/api/v1/graph/producers/layouts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      analysis_run_id: input.analysisRun,
      engine: input.engine,
      layout_key: input.layoutKey,
      positions: input.positions,
    }),
  })
}

export function getProducerGraph({
  producerId,
  view,
  limit = 20,
  depth = 1,
  maxNodes = 2000,
  maxEdges = 5000,
  includeEvidence = true,
  analysisRun,
}: ProducerGraphOptions): Promise<ProducerGraphResponse> {
  return getJson<ProducerGraphResponse>(
    `/api/v1/producers/${encodeURIComponent(producerId)}/graph${buildQuery({
      view,
      limit,
      depth,
      max_nodes: maxNodes,
      max_edges: maxEdges,
      include_evidence: includeEvidence,
      analysis_run: analysisRun,
    })}`,
  )
}
