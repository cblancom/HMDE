import type { ElementDefinition } from 'cytoscape'

import type {
  ProducerGraphEdge,
  ProducerGraphNode,
  ProducerGraphResponse,
  ProducerGraphView,
  ProducerOverviewGraphResponse,
} from '../api/producerGraph'

export type GraphRole = 'all' | 'producer' | 'co-producer'

export type GraphFilters = {
  role: GraphRole
  decade: string
  subgenre: string
  hideIsolated?: boolean
}

export type GraphTableNode = {
  id: string
  label: string
  type: ProducerGraphNode['type']
  year: number | null
  detail: string
}

export type GraphTableEdge = {
  id: string
  source: string
  target: string
  sourceLabel: string
  targetLabel: string
  role: string
  support: string
  albumCount: number | null
}

export type AdaptedGraphLayout = {
  algorithm: 'bipartite' | 'community' | 'force'
  cached?: boolean
  positions: Record<string, { x: number; y: number }>
}

export type AdaptedGraph = {
  elements: ElementDefinition[]
  nodes: ProducerGraphNode[]
  edges: ProducerGraphEdge[]
  tableNodes: GraphTableNode[]
  tableEdges: GraphTableEdge[]
  availableDecades: string[]
  availableSubgenres: string[]
  supportsDecade: boolean
  supportsSubgenre: boolean
  layout?: AdaptedGraphLayout | null
}

export type OverviewCounts = {
  nodes: number
  edges: number
  producers: number
  bands: number
  albums: number
  isolatedProducers: number
  hiddenIsolatedProducers: number
}

export type YearRange = {
  min: number
  max: number
}

export type OverviewIndexRow = {
  id: string
  label: string
  count: number
}

export type OverviewVisibility = {
  nodeIds: Set<string>
  edgeIds: Set<string>
  counts: OverviewCounts
}

/** Stable element id for an overview edge, shared with the fallback table. */
export function graphEdgeId(edge: Pick<ProducerGraphEdge, 'source' | 'target' | 'role'>): string {
  return `${edge.source}->${edge.target}:${edge.role}`
}

export type AdaptedOverviewGraph = AdaptedGraph & {
  counts: OverviewCounts
  degreeById: Record<string, number>
  incidentProducersById: Record<string, ProducerGraphNode[]>
  allIncidentProducersById: Record<string, ProducerGraphNode[]>
  yearRange: YearRange | null
}

const OVERVIEW_YEAR_LIGHT = '#bcd8c2'
const OVERVIEW_YEAR_DARK = '#123c38'
export const OVERVIEW_YEAR_GRADIENT = `linear-gradient(90deg, ${OVERVIEW_YEAR_LIGHT}, ${OVERVIEW_YEAR_DARK})`

const YEAR_COLORS: Array<[number, string]> = [
  [1960, '#440154'],
  [1970, '#414487'],
  [1980, '#2a788e'],
  [1990, '#22a884'],
  [2000, '#7ad151'],
  [2010, '#c7d64f'],
  [2020, '#fde725'],
]

export function adaptGraph(
  response: ProducerGraphResponse,
  view: ProducerGraphView,
  filters: GraphFilters,
  seedProducerId: string,
): AdaptedGraph {
  validateView(response, view)
  const supportsDecade = view === 'albums'
  const supportsSubgenre = view === 'albums'
  const activeDecade = supportsDecade ? filters.decade : ''
  const activeSubgenre = supportsSubgenre ? filters.subgenre : ''

  const nodeById = new Map(response.nodes.map((node) => [node.id, node]))
  const filteredEdges = response.edges.filter((edge) => {
    if (!matchesRole(edge, filters.role)) return false
    if (!activeDecade && !activeSubgenre) return true
    const target = nodeById.get(edge.target)
    if (!target || target.type !== 'album') return false
    if (activeDecade && decadeOf(target) !== activeDecade) return false
    if (activeSubgenre && !taxonomyCodesOf(target).includes(activeSubgenre)) return false
    return true
  })

  const visibleNodeIds = new Set<string>()
  for (const edge of filteredEdges) {
    visibleNodeIds.add(edge.source)
    visibleNodeIds.add(edge.target)
  }
  if (nodeById.has(seedProducerId)) {
    visibleNodeIds.add(seedProducerId)
  }
  const filteredNodes = response.nodes.filter((node) => visibleNodeIds.has(node.id))

  return {
    elements: [
      ...filteredNodes.map((node) => nodeElement(node)),
      ...filteredEdges.map((edge) => edgeElement(edge)),
    ],
    nodes: filteredNodes,
    edges: filteredEdges,
    tableNodes: filteredNodes.map((node) => tableNode(node)),
    tableEdges: filteredEdges.map((edge) => tableEdge(edge, nodeById)),
    availableDecades: uniqueDecades(response.nodes),
    availableSubgenres: uniqueSubgenres(response.nodes),
    supportsDecade,
    supportsSubgenre,
  }
}

export function adaptOverviewGraph(
  response: ProducerOverviewGraphResponse,
  view: ProducerGraphView,
  filters: GraphFilters,
): AdaptedOverviewGraph {
  validateView(response, view)
  const supportsDecade = view === 'albums'
  const supportsSubgenre = view === 'albums'
  const nodeById = new Map(response.nodes.map((node) => [node.id, node]))
  const selection = overviewSelection(response, view, filters)
  const { filteredNodes, filteredEdges, degreeById } = selection

  const yearRange = visibleYearRange(filteredNodes)
  const layout = adaptLayout(response)
  const incidentProducersById = incidentProducers(filteredEdges, nodeById)
  const allIncidentProducersById = incidentProducers(response.edges, nodeById)

  return {
    elements: [
      ...filteredNodes.map((node) =>
        nodeElement(
          node,
          degreeById[node.id] ?? 0,
          true,
          yearRange,
          layout?.positions[node.id],
        ),
      ),
      ...filteredEdges.map((edge) => edgeElement(edge)),
    ],
    nodes: filteredNodes,
    edges: filteredEdges,
    tableNodes: filteredNodes.map((node) =>
      overviewTableNode(node, incidentProducersById[node.id] ?? []),
    ),
    tableEdges: filteredEdges.map((edge) => tableEdge(edge, nodeById)),
    availableDecades: uniqueDecades(response.nodes),
    availableSubgenres: uniqueSubgenres(response.nodes),
    supportsDecade,
    supportsSubgenre,
    counts: overviewCounts(filteredNodes, filteredEdges, selection),
    degreeById,
    incidentProducersById,
    allIncidentProducersById,
    yearRange,
    layout,
  }
}

/** Compute which nodes and edges a display filter keeps visible. */
export function overviewVisibility(
  response: ProducerOverviewGraphResponse,
  view: ProducerGraphView,
  filters: GraphFilters,
): OverviewVisibility {
  const selection = overviewSelection(response, view, filters)
  return {
    nodeIds: new Set(selection.filteredNodes.map((node) => node.id)),
    edgeIds: new Set(selection.filteredEdges.map(graphEdgeId)),
    counts: overviewCounts(selection.filteredNodes, selection.filteredEdges, selection),
  }
}

type OverviewSelection = {
  filteredNodes: ProducerGraphNode[]
  filteredEdges: ProducerGraphEdge[]
  degreeById: Record<string, number>
  isolatedProducers: ProducerGraphNode[]
  hiddenIsolatedIds: Set<string>
}

function overviewCounts(
  filteredNodes: ProducerGraphNode[],
  filteredEdges: ProducerGraphEdge[],
  selection: OverviewSelection,
): OverviewCounts {
  return {
    nodes: filteredNodes.length,
    edges: filteredEdges.length,
    producers: filteredNodes.filter((node) => node.type === 'producer').length,
    bands: filteredNodes.filter((node) => node.type === 'band').length,
    albums: filteredNodes.filter((node) => node.type === 'album').length,
    isolatedProducers: selection.isolatedProducers.length,
    hiddenIsolatedProducers: selection.hiddenIsolatedIds.size,
  }
}

function overviewSelection(
  response: ProducerOverviewGraphResponse,
  view: ProducerGraphView,
  filters: GraphFilters,
): OverviewSelection {
  const supportsDecade = view === 'albums'
  const supportsSubgenre = view === 'albums'
  const activeDecade = supportsDecade ? filters.decade : ''
  const activeSubgenre = supportsSubgenre ? filters.subgenre : ''

  const nodeById = new Map(response.nodes.map((node) => [node.id, node]))
  const filteredEdges = response.edges.filter((edge) => {
    if (!matchesRole(edge, filters.role)) return false
    if (!activeDecade && !activeSubgenre) return true
    const target = nodeById.get(edge.target)
    if (!target || target.type !== 'album') return false
    if (activeDecade && decadeOf(target) !== activeDecade) return false
    if (activeSubgenre && !taxonomyCodesOf(target).includes(activeSubgenre)) return false
    return true
  })

  const degreeById: Record<string, number> = {}
  for (const edge of filteredEdges) {
    degreeById[edge.source] = (degreeById[edge.source] ?? 0) + 1
    degreeById[edge.target] = (degreeById[edge.target] ?? 0) + 1
  }

  const isolatedProducers = response.nodes.filter(
    (node) => node.type === 'producer' && (degreeById[node.id] ?? 0) === 0,
  )
  const hiddenIsolatedIds = new Set(
    filters.hideIsolated ? isolatedProducers.map((node) => node.id) : [],
  )

  const visibleNodeIds = new Set<string>()
  for (const edge of filteredEdges) {
    visibleNodeIds.add(edge.source)
    visibleNodeIds.add(edge.target)
  }
  for (const node of isolatedProducers) {
    if (!hiddenIsolatedIds.has(node.id)) visibleNodeIds.add(node.id)
  }
  for (const node of response.nodes) {
    if (hiddenIsolatedIds.has(node.id)) continue
    if (view === 'bands') {
      if (node.roles.includes('band')) visibleNodeIds.add(node.id)
      continue
    }
    if (node.type !== 'album' || (degreeById[node.id] ?? 0) === 0) continue
    if (activeDecade && decadeOf(node) !== activeDecade) continue
    if (activeSubgenre && !taxonomyCodesOf(node).includes(activeSubgenre)) continue
    visibleNodeIds.add(node.id)
  }
  const filteredNodes = response.nodes.filter((node) => visibleNodeIds.has(node.id))
  return { filteredNodes, filteredEdges, degreeById, isolatedProducers, hiddenIsolatedIds }
}

function incidentProducers(
  edges: ProducerGraphEdge[],
  nodeById: Map<string, ProducerGraphNode>,
): Record<string, ProducerGraphNode[]> {
  const result: Record<string, ProducerGraphNode[]> = {}
  for (const edge of edges) {
    const producer = nodeById.get(edge.source)
    if (!producer || producer.type !== 'producer') continue
    const incident = result[edge.target] ?? []
    if (!incident.some((item) => item.id === producer.id)) incident.push(producer)
    result[edge.target] = incident
  }
  for (const incident of Object.values(result)) {
    incident.sort(
      (left, right) => left.label.localeCompare(right.label) || left.id.localeCompare(right.id),
    )
  }
  return result
}

export function buildProducerIndex(nodes: ProducerGraphNode[]): OverviewIndexRow[] {
  return sortIndexRows(
    nodes
      .filter((node) => node.roles.includes('producer'))
      .map((node) => ({
        id: node.id,
        label: node.label,
        count: attributeNumber(node, 'album_count') ?? 0,
      })),
  )
}

export function buildBandIndex(
  bands: Array<{ id: string; name: string; album_count: number }>,
): OverviewIndexRow[] {
  return sortIndexRows(
    bands.map((band) => ({ id: band.id, label: band.name, count: band.album_count })),
  )
}

function sortIndexRows(rows: OverviewIndexRow[]): OverviewIndexRow[] {
  return [...rows].sort(
    (left, right) =>
      right.count - left.count ||
      left.label.localeCompare(right.label) ||
      left.id.localeCompare(right.id),
  )
}

export function isIsolatedProducer(node: ProducerGraphNode): boolean {
  return node.type === 'producer' && attributeNumber(node, 'band_count') === 0
}

function adaptLayout(
  response: ProducerOverviewGraphResponse,
): AdaptedGraphLayout | null {
  if (!response.layout) return null
  const nodeIds = new Set(response.nodes.map((node) => node.id))
  const positions: Record<string, { x: number; y: number }> = {}
  for (const node of response.layout.nodes) {
    if (
      !nodeIds.has(node.id) ||
      node.id in positions ||
      !Number.isFinite(node.x) ||
      !Number.isFinite(node.y)
    ) {
      return null
    }
    positions[node.id] = { x: node.x, y: node.y }
  }
  return Object.keys(positions).length === nodeIds.size
    ? {
        algorithm: response.layout.algorithm,
        cached: response.layout.cached ?? false,
        positions,
      }
    : null
}

function visibleYearRange(nodes: ProducerGraphNode[]): YearRange | null {
  const years = nodes
    .filter((node) => node.type === 'album')
    .map(nodeYear)
    .filter((year): year is number => year !== null)
  if (years.length === 0) return null
  return { min: Math.min(...years), max: Math.max(...years) }
}

export function yearColor(year: number | null): string {
  if (year === null) return '#66736d'
  if (year <= YEAR_COLORS[0][0]) return YEAR_COLORS[0][1]
  for (let index = 1; index < YEAR_COLORS.length; index += 1) {
    const [stopYear, stopColor] = YEAR_COLORS[index]
    if (year <= stopYear) {
      const [previousYear, previousColor] = YEAR_COLORS[index - 1]
      return interpolateColor(previousColor, stopColor, (year - previousYear) / (stopYear - previousYear))
    }
  }
  return YEAR_COLORS[YEAR_COLORS.length - 1][1]
}

export function overviewYearColor(year: number | null, range: YearRange | null): string {
  if (year === null || range === null) return '#66736d'
  if (range.min === range.max) return interpolateColor(OVERVIEW_YEAR_LIGHT, OVERVIEW_YEAR_DARK, 0.5)
  const ratio = (year - range.min) / (range.max - range.min)
  return interpolateColor(OVERVIEW_YEAR_LIGHT, OVERVIEW_YEAR_DARK, Math.min(1, Math.max(0, ratio)))
}

export function nodeYear(node: ProducerGraphNode): number | null {
  const value = node.attributes.year
  return typeof value === 'number' ? value : null
}

export function nodeDetail(node: ProducerGraphNode): string {
  if (node.type === 'album') {
    return [attributeString(node, 'band_name'), nodeYear(node) ?? 'Year unknown'].filter(Boolean).join(', ')
  }
  if (node.type === 'band') return attributeString(node, 'band_type') || 'Artist'
  return attributeString(node, 'artist_type') || 'Producer'
}

function validateView(
  response: ProducerGraphResponse | ProducerOverviewGraphResponse,
  view: ProducerGraphView,
): void {
  const types = new Set(response.nodes.map((node) => node.type))
  if (view === 'albums' && [...types].some((type) => type === 'band')) {
    throw new Error('Album graph contains band nodes')
  }
  if (view === 'bands' && [...types].some((type) => type === 'album')) {
    throw new Error('Band graph contains album nodes')
  }
}

function matchesRole(edge: ProducerGraphEdge, role: GraphRole): boolean {
  if (role === 'all') return true
  if (edge.role === role) return true
  const roleMix = edge.evidence?.role_mix
  if (typeof roleMix === 'object' && roleMix !== null && role in roleMix) return true
  const roles = edge.evidence?.roles
  return Array.isArray(roles) && roles.includes(role)
}

function nodeElement(
  node: ProducerGraphNode,
  degree = 0,
  overview = false,
  yearRange: YearRange | null = null,
  position?: { x: number; y: number },
): ElementDefinition {
  const artistType = attributeString(node, 'artist_type')
  const selfProduced = node.attributes.self_produced_albums
  const year = nodeYear(node)
  const isolated = overview && node.type === 'producer' && degree === 0
  return {
    group: 'nodes',
    ...(position ? { position } : {}),
    data: {
      id: node.id,
      label: node.label,
      type: node.type,
      kind: node.type === 'producer' ? `producer-${artistType || 'unknown'}` : node.type,
      year,
      color:
        node.type === 'album'
          ? overview
            ? overviewYearColor(year, yearRange)
            : yearColor(year)
          : undefined,
      selfProduced: typeof selfProduced === 'number' && selfProduced > 0,
      degree,
      size: overview ? overviewNodeSize(node, degree) : undefined,
    },
    classes: [
      `node-${node.type}`,
      overview ? 'overview-node' : '',
      isolated ? 'isolated-producer' : '',
      node.type === 'producer' ? `producer-${artistType || 'unknown'}` : '',
      node.type === 'album' && year === null ? 'missing-year' : '',
      node.type === 'producer' && typeof selfProduced === 'number' && selfProduced > 0 ? 'self-produced' : '',
    ].filter(Boolean).join(' '),
  }
}

function overviewNodeSize(node: ProducerGraphNode, degree: number): number {
  if (node.type === 'band') return 16 + Math.min(20, degree * 3)
  if (node.type === 'album') return 10 + Math.min(14, degree * 2)
  return 12 + Math.min(18, degree * 2)
}

function edgeElement(edge: ProducerGraphEdge): ElementDefinition {
  const support = edge.support_ratio === 1 ? 'full' : edge.support_ratio === null ? 'unknown' : 'partial'
  return {
    group: 'edges',
    data: {
      id: graphEdgeId(edge),
      source: edge.source,
      target: edge.target,
      label: edge.role === 'mixed' ? 'producer' : edge.role,
      role: edge.role,
      weight: edge.weight,
      supportRatio: edge.support_ratio,
      albumCount: edge.album_count,
      evidence: edge.evidence,
    },
    classes: [
      `role-${edge.role}`,
      `support-${support}`,
      edge.layer === 'producer_band' ? 'layer-bands' : 'layer-albums',
    ].join(' '),
  }
}

function tableNode(node: ProducerGraphNode): GraphTableNode {
  return {
    id: node.id,
    label: node.label,
    type: node.type,
    year: nodeYear(node),
    detail: nodeDetail(node),
  }
}

function overviewTableNode(
  node: ProducerGraphNode,
  incidentProducers: ProducerGraphNode[],
): GraphTableNode {
  const base = tableNode(node)
  if (incidentProducers.length === 0) return base
  const producers = incidentProducers
    .map((producer) => producer.label)
    .sort((left, right) => left.localeCompare(right))
    .join(', ')
  return { ...base, detail: `${base.detail} · Producers: ${producers}` }
}

function tableEdge(edge: ProducerGraphEdge, nodeById: Map<string, ProducerGraphNode>): GraphTableEdge {
  const support = edge.support_ratio === null ? 'Unknown' : `${Math.round(edge.support_ratio * 100)}%`
  return {
    id: graphEdgeId(edge),
    source: edge.source,
    target: edge.target,
    sourceLabel: nodeById.get(edge.source)?.label ?? edge.source,
    targetLabel: nodeById.get(edge.target)?.label ?? edge.target,
    role: edge.role,
    support,
    albumCount: edge.album_count,
  }
}

function uniqueDecades(nodes: ProducerGraphNode[]): string[] {
  return [...new Set(nodes.map((node) => attributeString(node, 'decade')).filter(Boolean))].sort()
}

function uniqueSubgenres(nodes: ProducerGraphNode[]): string[] {
  const values = new Set<string>()
  for (const node of nodes) {
    const primary = attributeString(node, 'primary_code')
    if (primary) values.add(primary)
    const secondary = node.attributes.secondary_codes
    if (Array.isArray(secondary)) {
      for (const code of secondary) if (typeof code === 'string') values.add(code)
    }
  }
  return [...values].sort()
}

function decadeOf(node: ProducerGraphNode): string {
  return attributeString(node, 'decade')
}

function taxonomyCodesOf(node: ProducerGraphNode): string[] {
  const codes = [attributeString(node, 'primary_code')].filter(Boolean)
  const secondary = node.attributes.secondary_codes
  if (Array.isArray(secondary)) codes.push(...secondary.filter((code): code is string => typeof code === 'string'))
  return codes
}

function attributeString(node: ProducerGraphNode, key: string): string {
  const value = node.attributes[key]
  return typeof value === 'string' ? value : ''
}

function attributeNumber(node: ProducerGraphNode, key: string): number | null {
  const value = node.attributes[key]
  return typeof value === 'number' ? value : null
}

function interpolateColor(from: string, to: string, ratio: number): string {
  const start = hexToRgb(from)
  const end = hexToRgb(to)
  const channel = (left: number, right: number) => Math.round(left + (right - left) * ratio)
  return `#${[channel(start[0], end[0]), channel(start[1], end[1]), channel(start[2], end[2])]
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')}`
}

function hexToRgb(value: string): [number, number, number] {
  return [
    Number.parseInt(value.slice(1, 3), 16),
    Number.parseInt(value.slice(3, 5), 16),
    Number.parseInt(value.slice(5, 7), 16),
  ]
}
