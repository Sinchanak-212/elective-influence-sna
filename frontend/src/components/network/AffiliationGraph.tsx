import { useEffect, useMemo, useRef, useState } from 'react'
import cytoscape from 'cytoscape'
import { Maximize, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import type { AffiliationGraphResponse, AffiliationNode } from '../../lib/api'
import { EmptyState } from '../ui/States'

const AFFILIATION_TYPE_META = {
  response_case: { label: 'Response case', color: '#22d3ee', shape: '●' },
  preferred_subject_category: { label: 'Preferred subject category', color: '#a78bfa', shape: '◆' },
  primary_reason: { label: 'Primary reason', color: '#fbbf24', shape: '⬢' },
} as const

const EDGE_META = {
  case_category: { label: 'Case → reported preferred category', color: '#a78bfa' },
  case_reason: { label: 'Case → reported primary reason', color: '#fbbf24' },
} as const

type Detail =
  | { kind: 'node'; node: AffiliationNode }
  | { kind: 'edge'; sourceLabel: string; targetLabel: string; edgeLabel: string }
  | null

function shortCaseLabel(label: string): string {
  // Full anonymised ID is shown in the details panel; on-canvas labels use a
  // shortened form so 60 case nodes remain readable.
  return label.length > 14 ? `${label.slice(0, 11)}…` : label
}

function displayLabel(node: AffiliationNode): string {
  return node.type === 'response_case' ? shortCaseLabel(node.label) : node.label
}

interface Pt {
  x: number
  y: number
}

interface LayoutMeta {
  positions: Record<string, Pt>
  width: number
  height: number
}

// Vertical pitch between neighbouring response-case centres. Must exceed the
// case node diameter (24) plus its label below (~14px) plus a clear gap, so
// stacked case nodes and their labels never overlap.
const CASE_PITCH = 48
// Minimum centre-to-centre pitch between affinity (category/reason) nodes.
// Must exceed the largest affinity node (~88px) plus its wrapped label below
// (~50px) plus a clear gap.
const AFFINITY_MIN_PITCH = 186
const GROUP_GAP = 44
const COLUMN_X = 480

function enforceMinPitch(ids: string[], positions: Record<string, Pt>, minPitch: number) {
  if (ids.length < 2) return
  const ordered = [...ids].sort((a, b) => (positions[a]?.y ?? 0) - (positions[b]?.y ?? 0))
  const centreBefore = ((positions[ordered[0]]?.y ?? 0) + (positions[ordered[ordered.length - 1]]?.y ?? 0)) / 2
  for (let i = 1; i < ordered.length; i++) {
    const prev = positions[ordered[i - 1]]
    const current = positions[ordered[i]]
    if (prev && current && current.y < prev.y + minPitch) {
      current.y = prev.y + minPitch
    }
  }
  // Recentre the column so enforcing the pitch does not drift it downwards.
  const centreAfter = ((positions[ordered[0]]?.y ?? 0) + (positions[ordered[ordered.length - 1]]?.y ?? 0)) / 2
  const shift = centreBefore - centreAfter
  if (shift !== 0) {
    for (const id of ordered) {
      if (positions[id]) positions[id].y += shift
    }
  }
}

function computeLayout(data: AffiliationGraphResponse): LayoutMeta {
  const positions: Record<string, Pt> = {}
  const cases = data.nodes.filter(node => node.type === 'response_case')
  const categories = data.nodes.filter(node => node.type === 'preferred_subject_category')
  const reasons = data.nodes.filter(node => node.type === 'primary_reason')
  const byId = new Map(data.nodes.map(node => [node.id, node]))

  // Direct case -> affinity lookups built once from the actual edges.
  const categoryOfCase = new Map<string, string>()
  const reasonOfCase = new Map<string, string>()
  for (const edge of data.edges) {
    const sourceType = byId.get(edge.source)?.type
    if (edge.type === 'case_category') {
      if (sourceType === 'response_case') categoryOfCase.set(edge.source, edge.target)
      else categoryOfCase.set(edge.target, edge.source)
    } else if (edge.type === 'case_reason') {
      if (sourceType === 'response_case') reasonOfCase.set(edge.source, edge.target)
      else reasonOfCase.set(edge.target, edge.source)
    }
  }

  const sortAffinity = (nodes: AffiliationNode[]) =>
    [...nodes].sort((a, b) => b.degree - a.degree || a.label.localeCompare(b.label))
  const sortCases = (nodes: AffiliationNode[]) => [...nodes].sort((a, b) => a.id.localeCompare(b.id))

  const placeBipartite = (
    affinityNodes: AffiliationNode[],
    affinityOfCase: Map<string, string>,
    affinityX: number,
    caseX: number,
  ) => {
    const orderedAffinity = sortAffinity(affinityNodes)
    const assigned = new Set<string>()
    let cursor = 0
    for (const affinity of orderedAffinity) {
      const group = sortCases(cases.filter(c => affinityOfCase.get(c.id) === affinity.id))
      const blockHeight = Math.max(group.length * CASE_PITCH, AFFINITY_MIN_PITCH)
      const startY = cursor + (blockHeight - group.length * CASE_PITCH) / 2
      group.forEach((c, i) => {
        positions[c.id] = { x: caseX, y: startY + i * CASE_PITCH }
        assigned.add(c.id)
      })
      positions[affinity.id] = { x: affinityX, y: cursor + blockHeight / 2 }
      cursor += blockHeight + GROUP_GAP
    }
    // Cases without this affiliation (isolated cases) keep a place at the end
    // of the case column instead of being dropped or stacked on another node.
    const leftover = sortCases(cases.filter(c => !assigned.has(c.id)))
    if (leftover.length > 0) {
      const blockHeight = Math.max(leftover.length * CASE_PITCH, AFFINITY_MIN_PITCH)
      const startY = cursor + (blockHeight - leftover.length * CASE_PITCH) / 2
      leftover.forEach((c, i) => {
        positions[c.id] = { x: caseX, y: startY + i * CASE_PITCH }
      })
      cursor += blockHeight
    }
    return cursor
  }

  let columnXByType: Record<string, number>

  if (data.graph_key === 'case_category_bipartite') {
    placeBipartite(categories, categoryOfCase, 0, COLUMN_X)
    columnXByType = { response_case: COLUMN_X, preferred_subject_category: 0, primary_reason: COLUMN_X }
  } else if (data.graph_key === 'case_reason_bipartite') {
    placeBipartite(reasons, reasonOfCase, COLUMN_X, 0)
    columnXByType = { response_case: 0, preferred_subject_category: COLUMN_X, primary_reason: COLUMN_X }
  } else {
    // Tripartite: categories left, response cases middle, reasons right.
    const categoryX = 0
    const caseX = COLUMN_X
    const reasonX = COLUMN_X * 2
    columnXByType = { response_case: caseX, preferred_subject_category: categoryX, primary_reason: reasonX }

    interface Slot {
      categoryId: string
      group: AffiliationNode[]
      startY: number
    }
    const slots: Slot[] = []
    const assigned = new Set<string>()
    let cursor = 0
    const orderedCategories = sortAffinity(categories)
    for (const category of orderedCategories) {
      const group = sortCases(cases.filter(c => categoryOfCase.get(c.id) === category.id))
      const blockHeight = Math.max(group.length * CASE_PITCH, AFFINITY_MIN_PITCH)
      const startY = cursor + (blockHeight - group.length * CASE_PITCH) / 2
      group.forEach((c, i) => {
        positions[c.id] = { x: caseX, y: startY + i * CASE_PITCH }
        assigned.add(c.id)
      })
      positions[category.id] = { x: categoryX, y: cursor + blockHeight / 2 }
      slots.push({ categoryId: category.id, group, startY })
      cursor += blockHeight + GROUP_GAP
    }
    const leftover = sortCases(cases.filter(c => !assigned.has(c.id)))
    if (leftover.length > 0) {
      const blockHeight = Math.max(leftover.length * CASE_PITCH, AFFINITY_MIN_PITCH)
      const startY = cursor + (blockHeight - leftover.length * CASE_PITCH) / 2
      leftover.forEach((c, i) => {
        positions[c.id] = { x: caseX, y: startY + i * CASE_PITCH }
      })
      slots.push({ categoryId: '', group: leftover, startY })
      cursor += blockHeight + GROUP_GAP
    }

    const reasonMidpoint = (reasonId: string): number => {
      const ys = cases.filter(c => reasonOfCase.get(c.id) === reasonId).map(c => positions[c.id]?.y)
      const present = ys.filter((y): y is number => typeof y === 'number')
      return present.length ? (Math.min(...present) + Math.max(...present)) / 2 : Number.MAX_SAFE_INTEGER
    }

    // Second pass: within each category block, order cases by their reason's
    // vertical centre. This keeps the same Y slots (no overlaps) while
    // reducing case-reason edge crossings on the right-hand side.
    for (const slot of slots) {
      const ordered = [...slot.group].sort((a, b) => {
        const reasonA = reasonOfCase.get(a.id)
        const reasonB = reasonOfCase.get(b.id)
        const midA = reasonA ? reasonMidpoint(reasonA) : Number.MAX_SAFE_INTEGER
        const midB = reasonB ? reasonMidpoint(reasonB) : Number.MAX_SAFE_INTEGER
        return midA - midB || a.id.localeCompare(b.id)
      })
      ordered.forEach((c, i) => {
        positions[c.id] = { x: caseX, y: slot.startY + i * CASE_PITCH }
      })
    }

    for (const reason of reasons) {
      const mid = reasonMidpoint(reason.id)
      positions[reason.id] = { x: reasonX, y: mid === Number.MAX_SAFE_INTEGER ? cursor : mid }
    }
    // Reason midpoints derived from scattered cases can land arbitrarily
    // close (or coincide); enforce a readable minimum pitch in that column.
    enforceMinPitch(reasons.map(r => r.id), positions, AFFINITY_MIN_PITCH)
    enforceMinPitch(categories.map(r => r.id), positions, AFFINITY_MIN_PITCH)
  }

  // Defensive fallback: never leave a node unpositioned (Cytoscape would
  // otherwise leave it at the origin, stacked on top of any other such node).
  const placedYs = Object.values(positions).map(p => p.y)
  let fallbackY = (placedYs.length ? Math.max(...placedYs) : 0) + CASE_PITCH
  for (const node of data.nodes) {
    if (!positions[node.id]) {
      positions[node.id] = { x: columnXByType[node.type] ?? 0, y: fallbackY }
      fallbackY += CASE_PITCH
    }
  }

  const xs = Object.values(positions).map(p => p.x)
  const ys = Object.values(positions).map(p => p.y)
  const width = (xs.length ? Math.max(...xs) - Math.min(...xs) : 0) + 300
  const contentHeight = (ys.length ? Math.max(...ys) - Math.min(...ys) : 0) + 210
  return { positions, width, height: contentHeight }
}

export function AffiliationGraph({
  data,
  height = 620,
}: {
  data: AffiliationGraphResponse
  height?: number
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const cyRef = useRef<cytoscape.Core | null>(null)
  const selectedRef = useRef<string | null>(null)
  const [containerWidth, setContainerWidth] = useState(0)
  const [hovered, setHovered] = useState<Detail>(null)
  const [selected, setSelected] = useState<Detail>(null)

  const nodeById = useMemo(() => new Map(data.nodes.map(node => [node.id, node])), [data])
  const neighboursById = useMemo(() => {
    const map = new Map<string, AffiliationNode[]>()
    for (const edge of data.edges) {
      const source = nodeById.get(edge.source)
      const target = nodeById.get(edge.target)
      if (source && target) {
        map.set(edge.source, [...(map.get(edge.source) ?? []), target])
        map.set(edge.target, [...(map.get(edge.target) ?? []), source])
      }
    }
    return map
  }, [data.edges, nodeById])

  const layoutMeta = useMemo(() => computeLayout(data), [data])

  // Size the container from the actual layout bounds so the whole graph fits
  // at a readable zoom without manual zooming, at any viewport width. The
  // fit zoom is the smaller of the target zoom and what the available width
  // allows, so narrow viewports get a proportionally shorter (but still
  // fully fitting) container instead of empty vertical bands. ``height`` is
  // a floor for small graphs.
  const graphHeight = useMemo(() => {
    const targetZoom = containerWidth > 0
      ? Math.min(0.72, Math.max(0.08, (containerWidth - 24) / layoutMeta.width))
      : 0.72
    const fitted = layoutMeta.height * targetZoom
    return Math.round(Math.min(3400, Math.max(height, fitted)))
  }, [containerWidth, height, layoutMeta])

  // Track the container width and refit Cytoscape when it genuinely changes.
  useEffect(() => {
    const element = wrapRef.current
    if (!element || typeof ResizeObserver === 'undefined') return
    let raf = 0
    let lastWidth = 0
    const observer = new ResizeObserver(entries => {
      const width = entries[0]?.contentRect.width ?? 0
      if (!width || Math.abs(width - lastWidth) < 2) return
      const isFirst = lastWidth === 0
      lastWidth = width
      setContainerWidth(Math.round(width))
      if (!isFirst && cyRef.current) {
        cancelAnimationFrame(raf)
        raf = requestAnimationFrame(() => {
          const cy = cyRef.current
          if (cy) {
            cy.resize()
            cy.fit(cy.elements(), 44)
          }
        })
      }
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [])

  useEffect(() => {
    cyRef.current?.destroy()
    cyRef.current = null
    selectedRef.current = null
    setHovered(null)
    setSelected(null)
    if (!containerRef.current || data.nodes.length === 0) return

    const cy = cytoscape({
      container: containerRef.current,
      elements: [
        ...data.nodes.map(node => ({
          data: {
            id: node.id,
            label: displayLabel(node),
            nodeType: node.type,
            degree: node.degree,
          },
        })),
        ...data.edges.map(edge => ({
          data: {
            id: edge.id,
            source: edge.source,
            target: edge.target,
            edgeType: edge.type,
            edgeLabel: edge.label,
          },
        })),
      ],
      style: [
        {
          selector: 'node',
          style: {
            'label': 'data(label)',
            'font-size': 12,
            'color': '#e2e8f0',
            'text-valign': 'bottom',
            'text-halign': 'center',
            'text-margin-y': 4,
            'text-wrap': 'wrap',
            'text-background-color': '#0d1117',
            'text-background-opacity': 0.82,
            'text-background-padding': '3',
            'border-width': 1.5,
            'border-color': '#0b1220',
            'overlay-opacity': 0,
            'z-index': 10,
          },
        },
        {
          selector: 'node[nodeType = "response_case"]',
          style: {
            'shape': 'ellipse',
            'background-color': '#22d3ee',
            'width': 24,
            'height': 24,
            'font-size': 10,
            'text-max-width': '120',
          },
        },
        {
          selector: 'node[nodeType = "preferred_subject_category"]',
          style: {
            'shape': 'diamond',
            'background-color': '#8b5cf6',
            'width': (element: cytoscape.NodeSingular) =>
              60 + Math.min(28, (element.data('degree') as number) * 2),
            'height': (element: cytoscape.NodeSingular) =>
              60 + Math.min(28, (element.data('degree') as number) * 2),
            'font-size': 12,
            'text-max-width': '190',
          },
        },
        {
          selector: 'node[nodeType = "primary_reason"]',
          style: {
            'shape': 'hexagon',
            'background-color': '#d97706',
            'width': (element: cytoscape.NodeSingular) =>
              60 + Math.min(28, (element.data('degree') as number) * 2),
            'height': (element: cytoscape.NodeSingular) =>
              60 + Math.min(28, (element.data('degree') as number) * 2),
            'font-size': 12,
            'text-max-width': '200',
          },
        },
        {
          selector: 'edge',
          style: {
            'width': 1.6,
            'opacity': 0.55,
            'curve-style': 'straight',
            'overlay-opacity': 0,
          },
        },
        {
          selector: 'edge[edgeType = "case_category"]',
          style: { 'line-color': '#a78bfa' },
        },
        {
          selector: 'edge[edgeType = "case_reason"]',
          style: { 'line-color': '#fbbf24' },
        },
        {
          selector: '.dimmed',
          style: { opacity: 0.08 },
        },
        {
          selector: 'node.focused',
          style: {
            'border-color': '#f8fafc',
            'border-width': 4,
            'z-index': 30,
          },
        },
        {
          selector: 'edge.focused',
          style: {
            'width': 4,
            'opacity': 1,
            'z-index': 25,
          },
        },
      ],
      layout: {
        // NOTE: pass positions as a node-id map, not a callback. Cytoscape's
        // preset layout invokes a callback with the node element (not an id
        // string); a callback keyed by string therefore misses every node
        // and leaves them stacked at the origin.
        name: 'preset',
        positions: layoutMeta.positions,
        fit: true,
        padding: 44,
        animate: false,
      },
      minZoom: 0.08,
      maxZoom: 3,
      userZoomingEnabled: true,
      userPanningEnabled: true,
    })

    const clearHighlight = () => cy.elements().removeClass('focused dimmed')
    const highlightNode = (node: cytoscape.NodeSingular) => {
      clearHighlight()
      cy.elements().addClass('dimmed')
      node.closedNeighborhood().removeClass('dimmed')
      node.connectedEdges().removeClass('dimmed').addClass('focused')
      node.removeClass('dimmed').addClass('focused')
    }
    const nodeDetail = (node: cytoscape.NodeSingular): Detail => {
      const found = nodeById.get(node.id())
      return found ? { kind: 'node', node: found } : null
    }
    const edgeDetail = (edge: cytoscape.EdgeSingular): Detail => {
      const source = nodeById.get(edge.source().id())
      const target = nodeById.get(edge.target().id())
      if (!source || !target) return null
      return {
        kind: 'edge',
        sourceLabel: source.label,
        targetLabel: target.label,
        edgeLabel: edge.data('edgeLabel') as string,
      }
    }

    cy.on('mouseover', 'node', event => {
      const node = event.target as cytoscape.NodeSingular
      if (selectedRef.current === null) highlightNode(node)
      setHovered(nodeDetail(node))
    })
    cy.on('mouseout', 'node', () => {
      if (selectedRef.current === null) clearHighlight()
      setHovered(null)
    })
    cy.on('mouseover', 'edge', event => {
      const edge = event.target as cytoscape.EdgeSingular
      if (selectedRef.current === null) {
        clearHighlight()
        cy.elements().addClass('dimmed')
        edge.connectedNodes().removeClass('dimmed')
        edge.removeClass('dimmed').addClass('focused')
      }
      setHovered(edgeDetail(edge))
    })
    cy.on('mouseout', 'edge', () => {
      if (selectedRef.current === null) clearHighlight()
      setHovered(null)
    })
    cy.on('tap', 'node', event => {
      const node = event.target as cytoscape.NodeSingular
      selectedRef.current = node.id()
      highlightNode(node)
      setSelected(nodeDetail(node))
      setHovered(null)
    })
    cy.on('tap', 'edge', event => {
      const edge = event.target as cytoscape.EdgeSingular
      selectedRef.current = edge.id()
      clearHighlight()
      cy.elements().addClass('dimmed')
      edge.connectedNodes().removeClass('dimmed')
      edge.removeClass('dimmed').addClass('focused')
      setSelected(edgeDetail(edge))
      setHovered(null)
    })
    cy.on('tap', event => {
      if (event.target === cy) {
        selectedRef.current = null
        clearHighlight()
        setSelected(null)
        setHovered(null)
      }
    })

    cyRef.current = cy
    // The container height is width-driven and can settle a frame after
    // creation; resize + refit once layout has painted.
    const rafId = requestAnimationFrame(() => {
      if (cyRef.current === cy) {
        cy.resize()
        cy.fit(cy.elements(), 44)
      }
    })
    return () => {
      cancelAnimationFrame(rafId)
      cy.destroy()
      if (cyRef.current === cy) cyRef.current = null
    }
  }, [data, layoutMeta, nodeById])

  if (data.nodes.length === 0) {
    return <EmptyState message="No valid affiliation records are available for this graph." />
  }

  const displayed: Detail = selected ?? hovered

  const zoomBy = (factor: number) => {
    const cy = cyRef.current
    if (cy) cy.zoom(Math.max(cy.minZoom(), Math.min(cy.maxZoom(), cy.zoom() * factor)))
  }
  const fitGraph = () => {
    const cy = cyRef.current
    if (!cy) return
    cy.resize()
    cy.fit(cy.elements(), 44)
    cy.center()
  }
  const reset = () => {
    selectedRef.current = null
    cyRef.current?.elements().removeClass('focused dimmed')
    setSelected(null)
    setHovered(null)
  }

  const presentTypes = (Object.keys(AFFILIATION_TYPE_META) as Array<keyof typeof AFFILIATION_TYPE_META>)
    .filter(type => (data.node_counts_by_type[type] ?? 0) > 0)
  const presentEdges = (Object.keys(EDGE_META) as Array<keyof typeof EDGE_META>)
    .filter(type => (data.edge_counts_by_type[type] ?? 0) > 0)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2d3748] bg-[#111827] p-2">
        <div className="flex flex-wrap gap-1">
          <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => zoomBy(1.2)} className="inline-flex h-8 items-center rounded-md border border-[#2d3748] px-2 text-[#cbd5e1] hover:bg-[#2d3748]"><ZoomIn className="h-4 w-4" /></button>
          <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.2)} className="inline-flex h-8 items-center rounded-md border border-[#2d3748] px-2 text-[#cbd5e1] hover:bg-[#2d3748]"><ZoomOut className="h-4 w-4" /></button>
          <button type="button" title="Fit graph to screen" aria-label="Fit graph to screen" onClick={fitGraph} className="inline-flex h-8 items-center gap-1 rounded-md border border-[#2d3748] px-2 text-xs text-[#cbd5e1] hover:bg-[#2d3748]"><Maximize className="h-4 w-4" />Fit</button>
          <span className="hidden items-center px-1 text-[11px] text-[#8892a4] sm:inline">Drag to pan · scroll to zoom · click a node for details</span>
        </div>
        <button type="button" title="Reset selection" aria-label="Reset selection" onClick={reset} className="inline-flex h-8 items-center gap-1 rounded-md border border-[#2d3748] px-2 text-xs text-[#cbd5e1] hover:bg-[#2d3748]"><RotateCcw className="h-4 w-4" />Reset</button>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-[#2d3748] bg-[#111827] px-3 py-2 text-xs text-[#cbd5e1]" aria-label="Graph legend">
        <span className="font-semibold text-[#e2e8f0]">Legend</span>
        {presentTypes.map(type => (
          <span key={type} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" style={{ color: AFFILIATION_TYPE_META[type].color }}>{AFFILIATION_TYPE_META[type].shape}</span>
            <span>{AFFILIATION_TYPE_META[type].label} ({data.node_counts_by_type[type]})</span>
          </span>
        ))}
        {presentEdges.map(type => (
          <span key={type} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block w-7 border-t-2" style={{ borderColor: EDGE_META[type].color }} />
            <span>{EDGE_META[type].label} ({data.edge_counts_by_type[type]})</span>
          </span>
        ))}
        <span className="text-[#8892a4]">Category/reason node size grows with affiliation size (degree).</span>
      </div>

      <div ref={wrapRef} className="relative overflow-hidden rounded-xl border border-[#2d3748] bg-[#0d1117]">
        <div ref={containerRef} style={{ height: graphHeight }} className="w-full" />
      </div>

      <AffiliationDetail detail={displayed} neighboursById={neighboursById} />
      <p className="text-xs text-[#8892a4]">{data.construction_note}</p>
    </div>
  )
}

function AffiliationDetail({
  detail,
  neighboursById,
}: {
  detail: Detail
  neighboursById: Map<string, AffiliationNode[]>
}) {
  if (!detail) {
    return (
      <div className="rounded-lg border border-[#2d3748] bg-[#111827] px-3 py-2 text-xs text-[#8892a4]">
        Hover or click a node to see its details. Click again / press Reset to clear the selection. Response-case codes are anonymised identifiers for survey records, not verified distinct students.
      </div>
    )
  }
  if (detail.kind === 'edge') {
    return (
      <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/5 px-3 py-2 text-xs text-cyan-100" aria-live="polite">
        <p className="font-semibold">{detail.sourceLabel} ↔ {detail.targetLabel}</p>
        <p className="mt-1">Affiliation: {detail.edgeLabel}. This edge records only what the response case reported; it is not a friendship or influence tie.</p>
      </div>
    )
  }
  const node = detail.node
  const meta = AFFILIATION_TYPE_META[node.type]
  const neighbours = neighboursById.get(node.id) ?? []
  return (
    <div className="rounded-lg border border-[#2d3748] bg-[#111827] px-3 py-3 text-xs text-[#cbd5e1]" aria-live="polite">
      <p className="font-semibold text-[#f8fafc]">
        <span aria-hidden="true" style={{ color: meta.color }}>{meta.shape} </span>
        {meta.label}: {node.label}
      </p>
      {node.type === 'response_case' && (
        <p className="mt-1 text-[#8892a4]">
          Anonymised response case (not a verified distinct student).
          {node.branch ? ` Branch: ${node.branch}.` : ''}
          {node.year ? ` Year: ${node.year}.` : ''}
        </p>
      )}
      {node.type === 'response_case' && (
        <div className="mt-1 space-y-0.5">
          <p>Reported preferred subject category: {node.preferred_subject_category ?? 'Missing — no category edge in this graph'}</p>
          <p>Reported primary reason: {node.primary_reason ?? 'Missing — no reason edge in this graph'}</p>
        </div>
      )}
      {(node.type === 'preferred_subject_category' || node.type === 'primary_reason') && (
        <p className="mt-1">
          Affiliation size (degree): {node.degree} response case{node.degree === 1 ? '' : 's'} reported this{' '}
          {node.type === 'preferred_subject_category' ? 'preferred subject category' : 'primary reason'}.
        </p>
      )}
      <p className="mt-1">Degree: {node.degree} — {neighbours.length === 0 ? 'isolated in this graph (no edges)' : `connected to: ${neighbours.map(n => `${n.label} (${AFFILIATION_TYPE_META[n.type].label})`).join('; ')}`}</p>
    </div>
  )
}
