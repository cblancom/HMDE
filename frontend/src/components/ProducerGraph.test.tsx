import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ProducerGraphResponse } from '../api/producerGraph'
import { adaptGraph } from '../graph/adapter'
import { ProducerGraph } from './ProducerGraph'

const originalMatchMedia = window.matchMedia

const {
  cytoscapeMock,
  fcoseMock,
  layoutRun,
  layoutStop,
  layoutOne,
  destroyMock,
  fitMock,
  resizeMock,
  nodeElements,
  layoutPositions,
} = vi.hoisted(() => {
  const run = vi.fn()
  const stop = vi.fn()
  const one = vi.fn()
  const destroy = vi.fn()
  const fit = vi.fn()
  const resize = vi.fn()
  const positions: Record<string, { x: number; y: number }> = {
    'producer-1': { x: 0, y: 0 },
    'album-1': { x: 500, y: 250 },
  }
  const nodes = Object.keys(positions).map((id) => ({
    id: () => id,
    position: () => positions[id],
    data: (key: string) => (key === 'label' ? id : undefined),
    hasClass: () => false,
    toggleClass: vi.fn(),
  }))
  const collection = (items: unknown[]) => ({ forEach: (fn: (item: never) => void) => items.forEach(fn) })
  const layout = vi.fn(() => ({ run, stop, one }))
  const cy = {
    layout,
    fit,
    resize,
    on: vi.fn(),
    removeListener: vi.fn(),
    height: vi.fn(() => 720),
    destroy,
    nodes: vi.fn(() => collection(nodes)),
    edges: vi.fn(() => collection([])),
    batch: vi.fn((fn: () => void) => fn()),
  }
  const factory = vi.fn(() => cy) as ReturnType<typeof vi.fn> & { use: ReturnType<typeof vi.fn> }
  factory.use = vi.fn()
  return {
    cytoscapeMock: factory,
    fcoseMock: vi.fn(),
    layoutRun: run,
    layoutStop: stop,
    layoutOne: one,
    destroyMock: destroy,
    fitMock: fit,
    resizeMock: resize,
    nodeElements: nodes,
    layoutPositions: positions,
  }
})

vi.mock('cytoscape', () => ({ default: cytoscapeMock }))
vi.mock('cytoscape-d3-force', () => ({ default: vi.fn() }))
vi.mock('cytoscape-fcose', () => ({ default: fcoseMock }))

const response: ProducerGraphResponse = {
  nodes: [
    { id: 'producer-1', type: 'producer', label: 'Martin Birch', roles: ['producer'], attributes: { artist_type: 'person' } },
    { id: 'album-1', type: 'album', label: 'Iron Maiden', roles: ['album'], attributes: { year: 1980, band_name: 'Iron Maiden' } },
  ],
  edges: [
    {
      source: 'producer-1', target: 'album-1', layer: 'producer_album', role: 'producer',
      weight: 1, support_ratio: 1, supporting_recordings: 9, album_recordings: 9,
      album_count: null, evidence: {},
    },
  ],
  meta: {
    view: 'albums', analysis_run_id: 'run-1', analysis_version: 'net-test',
    dataset_version: 'mb-test', taxonomy_version: '0.2.0', graph_version: '0.1.0',
    truncated: false,
    returned_neighbors: 0,
    omitted_neighbors: 0,
    limits: { limit: 20, depth: 1, max_nodes: 500, max_edges: 2000 },
  },
}

afterEach(() => {
  vi.unstubAllGlobals()
  if (originalMatchMedia) {
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: originalMatchMedia })
  } else {
    // jsdom does not implement matchMedia; remove the stub.
    delete (window as Window & { matchMedia?: unknown }).matchMedia
  }
})

beforeEach(() => {
  cytoscapeMock.mockClear()
  layoutRun.mockClear()
  layoutStop.mockClear()
  layoutOne.mockClear()
  destroyMock.mockClear()
  fitMock.mockClear()
  resizeMock.mockClear()
  layoutPositions['producer-1'] = { x: 0, y: 0 }
  layoutPositions['album-1'] = { x: 500, y: 250 }
})

describe('ProducerGraph', () => {
  it('starts physics and supports freeze/resume/reheat', () => {
    const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
    render(<ProducerGraph graph={graph} />)

    expect(cytoscapeMock).toHaveBeenCalledTimes(1)
    expect(layoutRun).toHaveBeenCalled()
    expect(screen.getByText(/Physics running/)).toBeInTheDocument()
    const layoutOptions = (cytoscapeMock.mock.results[0]?.value as { layout: ReturnType<typeof vi.fn> }).layout.mock.calls.at(-1)?.[0]
    expect(layoutOptions).toMatchObject({ name: 'd3-force', infinite: true, fixedAfterDragging: false, ungrabifyWhileSimulating: false })
    expect(typeof layoutOptions.linkId).toBe('function')
    expect(layoutOptions.linkId({ id: 'producer-1' })).toBe('producer-1')
    expect(layoutOptions.manyBodyStrength).toBeLessThanOrEqual(-300)
    expect(layoutOptions.linkDistance).toBeGreaterThanOrEqual(180)
    expect(layoutOptions.linkDistance).toBeLessThanOrEqual(300)
    expect(layoutOptions.collideStrength).toBeGreaterThanOrEqual(0.8)
    expect(layoutOptions.collideRadius({ type: 'producer' })).toBe(22)
    expect(layoutOptions.collideRadius({ type: 'album' })).toBe(28)
    expect(layoutOptions.collideRadius({ type: 'band' })).toBe(34)

    fireEvent.click(screen.getByRole('button', { name: 'Freeze layout' }))
    expect(layoutStop).toHaveBeenCalled()
    expect(screen.getByText(/Layout frozen/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Resume physics' }))
    expect(layoutRun).toHaveBeenCalledTimes(2)

    fireEvent.click(screen.getByRole('button', { name: 'Reheat' }))
    expect(layoutRun).toHaveBeenCalledTimes(3)
  })


  it('runs CoSE, reports completion and keeps d3-force as default', () => {
    const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
    render(<ProducerGraph graph={graph} engine="cose" />)

    const layoutMock = (cytoscapeMock.mock.results[0]?.value as { layout: ReturnType<typeof vi.fn> }).layout
    expect(layoutMock.mock.calls.at(-1)?.[0]).toMatchObject({ name: 'cose', fit: false })
    expect(screen.getByText(/CoSE layout running/)).toBeInTheDocument()

    act(() => {
      ;(layoutOne.mock.calls.at(-1)?.[1] as () => void)()
    })
    expect(screen.getByText(/CoSE layout complete/)).toBeInTheDocument()
    expect(fitMock).toHaveBeenCalled()
  })

  it('registers and runs the fCoSE extension', () => {
    const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
    render(<ProducerGraph graph={graph} engine="fcose" />)

    expect(cytoscapeMock.use).toHaveBeenCalledWith(fcoseMock)
    const layoutMock = (cytoscapeMock.mock.results[0]?.value as { layout: ReturnType<typeof vi.fn> }).layout
    expect(layoutMock.mock.calls.at(-1)?.[0]).toMatchObject({
      name: 'fcose',
      quality: 'proof',
      packComponents: false,
    })
    expect(screen.getByText(/fCoSE layout running/)).toBeInTheDocument()
  })

  it('stops the previous layout when the engine changes', () => {
    const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
    const { rerender } = render(<ProducerGraph graph={graph} />)
    const layoutMock = (cytoscapeMock.mock.results[0]?.value as { layout: ReturnType<typeof vi.fn> }).layout
    expect(layoutMock.mock.calls.at(-1)?.[0]).toMatchObject({ name: 'd3-force' })

    rerender(<ProducerGraph graph={graph} engine="cose" />)

    expect(layoutStop).toHaveBeenCalled()
    expect(layoutMock.mock.calls.at(-1)?.[0]).toMatchObject({ name: 'cose' })
    expect(screen.getByText(/CoSE layout running/)).toBeInTheDocument()
  })

  it('re-runs finite engines on resume and reheat', () => {
    const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
    render(<ProducerGraph graph={graph} engine="cose" />)
    const layoutMock = (cytoscapeMock.mock.results[0]?.value as { layout: ReturnType<typeof vi.fn> }).layout

    act(() => {
      ;(layoutOne.mock.calls.at(-1)?.[1] as () => void)()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Resume physics' }))
    expect(layoutRun).toHaveBeenCalledTimes(2)
    expect(layoutMock.mock.calls.at(-1)?.[0]).toMatchObject({ name: 'cose', randomize: false })

    fireEvent.click(screen.getByRole('button', { name: 'Reheat' }))
    expect(layoutRun).toHaveBeenCalledTimes(3)
    expect(layoutMock.mock.calls.at(-1)?.[0]).toMatchObject({ name: 'cose', randomize: true })
  })

  it('falls back to d3-force when the selected engine fails', () => {
    layoutRun.mockImplementationOnce(() => {
      throw new Error('engine unavailable')
    })
    const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
    render(<ProducerGraph graph={graph} engine="fcose" />)

    expect(screen.getByText(/fCoSE engine is unavailable/)).toBeInTheDocument()
    const layoutMock = (cytoscapeMock.mock.results[0]?.value as { layout: ReturnType<typeof vi.fn> }).layout
    expect(
      layoutMock.mock.calls.slice(-2).map((call) => (call[0] as { name?: string }).name),
    ).toEqual(['fcose', 'd3-force'])
    expect(screen.getByText(/Physics running/)).toBeInTheDocument()
  })

  it('falls back to breadthfirst when both force engines fail', () => {
    layoutRun
      .mockImplementationOnce(() => {
        throw new Error('cose unavailable')
      })
      .mockImplementationOnce(() => {
        throw new Error('d3-force unavailable')
      })
    const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
    render(<ProducerGraph graph={graph} engine="cose" />)

    const layoutMock = (cytoscapeMock.mock.results[0]?.value as { layout: ReturnType<typeof vi.fn> }).layout
    expect(
      layoutMock.mock.calls.slice(-3).map((call) => (call[0] as { name?: string }).name),
    ).toEqual(['cose', 'd3-force', 'breadthfirst'])
    expect(screen.getByText(/Layout frozen/)).toBeInTheDocument()
  })

  it('computes finite engines statically under reduced motion', () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn(() => ({ matches: true, media: '', addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(), onchange: null })),
    })
    layoutRun.mockImplementationOnce(() => {
      ;(layoutOne.mock.calls.at(-1)?.[1] as () => void)()
    })
    const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
    render(<ProducerGraph graph={graph} engine="cose" />)

    const layoutMock = (cytoscapeMock.mock.results[0]?.value as { layout: ReturnType<typeof vi.fn> }).layout
    expect(layoutMock.mock.calls.at(-1)?.[0]).toMatchObject({
      name: 'cose',
      animate: false,
    })
    expect(screen.getByText(/CoSE layout complete/)).toBeInTheDocument()
    vi.unstubAllGlobals()
  })

  it('uses a compact overview preset and fits the initial network', () => {
    const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
    render(<ProducerGraph graph={graph} variant="overview" />)

    const layoutOptions = (cytoscapeMock.mock.results[0]?.value as { layout: ReturnType<typeof vi.fn> }).layout.mock.calls.at(-1)?.[0]
    expect(layoutOptions.manyBodyStrength).toBeGreaterThan(-100)
    expect(layoutOptions.manyBodyStrength).toBeLessThan(0)
    expect(layoutOptions.linkDistance).toBeLessThan(180)
    expect(layoutOptions.collideStrength).toBeLessThan(0.8)
    expect(layoutOptions.collideRadius({ type: 'producer' })).toBe(8)
    expect(layoutOptions.collideRadius({ type: 'album' })).toBe(7)
    expect(layoutOptions.collideRadius({ type: 'band' })).toBe(10)
    expect(fitMock).toHaveBeenCalled()
    expect(screen.getByLabelText('Global producer network graph')).toBeInTheDocument()
  })

  it('uses infinite d3-force options and starts frozen under reduced motion', () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn(() => ({ matches: true, media: '', addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(), onchange: null })),
    })
    const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
    render(<ProducerGraph graph={graph} />)
    expect(screen.getByText(/Layout frozen/)).toBeInTheDocument()
    const layoutMock = (cytoscapeMock.mock.results[0]?.value as { layout: ReturnType<typeof vi.fn> }).layout
    const layoutOptions = layoutMock.mock.calls.at(-1)?.[0]
    expect(layoutOptions).toMatchObject({ name: 'breadthfirst', animate: false })
    vi.unstubAllGlobals()
  })


  it('falls back to a static layout when physics fails', () => {
    layoutRun.mockImplementationOnce(() => {
      throw new Error('node not found: producer-1')
    })
    const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
    render(<ProducerGraph graph={graph} />)

    expect(screen.getByText(/Layout frozen/)).toBeInTheDocument()
    const layoutMock = (cytoscapeMock.mock.results[0]?.value as { layout: ReturnType<typeof vi.fn> }).layout
    expect(layoutMock.mock.calls.at(-1)?.[0]).toMatchObject({ name: 'breadthfirst', animate: false })
  })

  it('pauses physics when the document becomes hidden', () => {
    const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
    render(<ProducerGraph graph={graph} />)
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(layoutStop).toHaveBeenCalled()
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
  })

  it('applies a static preset and disables physics when coordinates are present', () => {
    const graph = {
      ...adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1'),
      layout: {
        algorithm: 'bipartite' as const,
        positions: {
          'producer-1': { x: 100, y: 100 },
          'album-1': { x: 900, y: 100 },
        },
      },
    }
    render(<ProducerGraph graph={graph} />)

    expect(screen.getByText(/Static layout/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Freeze layout' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Resume physics' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Reheat' })).toBeDisabled()
    expect(layoutRun).not.toHaveBeenCalled()
    expect(cytoscapeMock.mock.calls.at(-1)?.[0]).toMatchObject({
      layout: { name: 'preset', fit: true },
    })
  })

  it('resizes the canvas when its container changes', () => {
    let resizeCallback: (() => void) | undefined
    const observe = vi.fn()
    const disconnect = vi.fn()
    class ResizeObserverMock {
      constructor(callback: () => void) {
        resizeCallback = callback
      }

      observe = observe
      disconnect = disconnect
      unobserve = vi.fn()
    }
    vi.stubGlobal('ResizeObserver', ResizeObserverMock)
    const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
    const { unmount } = render(<ProducerGraph graph={graph} />)

    expect(observe).toHaveBeenCalled()
    resizeCallback?.()
    expect(resizeMock).toHaveBeenCalled()

    unmount()
    expect(disconnect).toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('destroys the graph on unmount', () => {
    const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
    const { unmount } = render(<ProducerGraph graph={graph} />)
    unmount()
    expect(destroyMock).toHaveBeenCalled()
  })

  it('captures settled positions once for finite engines', () => {
    const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
    const onSettled = vi.fn()
    render(<ProducerGraph graph={graph} engine="cose" onSettled={onSettled} />)

    act(() => {
      ;(layoutOne.mock.calls.at(-1)?.[1] as () => void)()
    })

    expect(onSettled).toHaveBeenCalledTimes(1)
    const positions = onSettled.mock.calls[0][0] as Record<string, [number, number]>
    expect(positions).toEqual({ 'album-1': [500, 250], 'producer-1': [0, 0] })
  })

  it('does not overwrite the cached layout after a reheat', () => {
    const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
    const onSettled = vi.fn()
    render(<ProducerGraph graph={graph} engine="cose" onSettled={onSettled} />)

    act(() => {
      ;(layoutOne.mock.calls.at(-1)?.[1] as () => void)()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Reheat' }))
    act(() => {
      ;(layoutOne.mock.calls.at(-1)?.[1] as () => void)()
    })

    expect(onSettled).toHaveBeenCalledTimes(1)
  })

  it('captures a d3-force layout when the movement settles', () => {
    vi.useFakeTimers()
    const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
    const onSettled = vi.fn()
    render(<ProducerGraph graph={graph} onSettled={onSettled} />)

    expect(onSettled).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(5000)
    })

    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/Layout frozen/)).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('does not capture settled positions while the document is hidden', () => {
    vi.useFakeTimers()
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    try {
      const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
      const onSettled = vi.fn()
      render(<ProducerGraph graph={graph} onSettled={onSettled} />)

      act(() => {
        vi.advanceTimersByTime(5000)
      })

      expect(onSettled).not.toHaveBeenCalled()
      expect(screen.getByText(/Physics running/)).toBeInTheDocument()
    } finally {
      delete (document as Document & { hidden?: boolean }).hidden
      vi.useRealTimers()
    }
  })

  it('does not capture or freeze a layout whose nodes never spread', () => {
    vi.useFakeTimers()
    layoutPositions['producer-1'] = { x: 0, y: 0 }
    layoutPositions['album-1'] = { x: 0, y: 0 }
    try {
      const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
      const onSettled = vi.fn()
      render(<ProducerGraph graph={graph} onSettled={onSettled} />)

      act(() => {
        vi.advanceTimersByTime(5000)
      })

      expect(onSettled).not.toHaveBeenCalled()
      expect(screen.getByText(/Physics running/)).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('hides and shows elements for a visibility change without rebuilding the graph', () => {
    const graph = adaptGraph(response, 'albums', { role: 'all', decade: '', subgenre: '' }, 'producer-1')
    const { rerender } = render(
      <ProducerGraph
        graph={graph}
        visibility={{ nodeIds: new Set(['producer-1', 'album-1']), edgeIds: new Set() }}
      />,
    )
    expect(cytoscapeMock).toHaveBeenCalledTimes(1)

    rerender(
      <ProducerGraph
        graph={graph}
        visibility={{ nodeIds: new Set(['producer-1']), edgeIds: new Set() }}
      />,
    )

    expect(cytoscapeMock).toHaveBeenCalledTimes(1)
    expect(layoutStop).not.toHaveBeenCalled()
    expect(nodeElements[0].toggleClass).toHaveBeenCalledWith('graph-hidden', false)
    expect(nodeElements[1].toggleClass).toHaveBeenCalledWith('graph-hidden', true)
  })
})
