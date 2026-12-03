import { useEffect, useMemo, useRef, useState } from 'react'
import cytoscape from 'cytoscape'
import { Maximize, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import type { NetworkEdge, NetworkNode } from '../../lib/api'
import { EmptyState, ErrorState } from '../ui/States'
import { formatFloat } from '../../lib/utils'

const COMMUNITY_COLORS = [
  '#8b5cf6',
  '#22d3ee',
  '#34d399',
  '#f59e0b',
  '#f87171',
  '#6366f1',
  '#ec4899',
  '#a3e635',
  '#fb923c',
  '#2dd4bf',
  '#c084fc',
  '#facc15',
]

interface NetworkGraphProps {
  nodes: NetworkNode[]
  edges: NetworkEdge[]
  threshold: number
  height?: number
}

interface HoveredNode {
  id: string
  preferredElective: string
  communities: Record<string, string>
  degreeCentrality: number
  weightedDegree: number | null
  x: number
  y: number
}

interface HoveredEdge {
  source: string
  target: string
  weight: number
  x: number
  y: number
}

interface SelectedEdge {
  source: string
  target: string
  weight: number
  sharedAttributes: string
}

function nodeSize(centrality: number) {
  return 12 + Math.max(0, Math.min(1, centrality)) * 24
}

export function NetworkGraph({
  nodes,
  edges,
  threshold,
  height = 620,
}: NetworkGraphProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const cyRef = useRef<cytoscape.Core | null>(null)
  const selectedNodeRef = useRef<string | null>(null)
  const [hoveredNode, setHoveredNode] = useState<HoveredNode | null>(null)
  const [hoveredEdge, setHoveredEdge] = useState<HoveredEdge | null>(null)
  const [selectedEdge, setSelectedEdge] = useState<SelectedEdge | null>(null)

  const communityColors = useMemo(() => {
    const communities = [...new Set(
      nodes.map(node => node.community_ids?.Louvain).filter((value): value is string => Boolean(value)),
    )].sort()
    return Object.fromEntries(
      communities.map((community, index) => [
        community,
        COMMUNITY_COLORS[index % COMMUNITY_COLORS.length],
      ]),
    ) as Record<string, string>
  }, [nodes])

  const invalidNode = nodes.find(node =>
    !node.community_ids?.Louvain
    || node.metrics.degree_centrality == null
    || !Number.isFinite(node.metrics.degree_centrality),
  )
  const invalidEdge = edges.find(edge =>
    edge.weight == null
    || !Number.isFinite(edge.weight)
    || edge.weight < threshold,
  )
  const validationError = invalidNode
    ? `Network node ${invalidNode.id} is missing its Louvain community or degree centrality.`
    : invalidEdge
      ? `Network edge ${invalidEdge.source}–${invalidEdge.target} has an invalid or below-threshold similarity score.`
      : null

  useEffect(() => {
    cyRef.current?.destroy()
    cyRef.current = null
    selectedNodeRef.current = null
    setHoveredNode(null)
    setHoveredEdge(null)
    setSelectedEdge(null)

    if (!containerRef.current || nodes.length === 0 || validationError) return

    const cy = cytoscape({
      container: containerRef.current,
      elements: [
        ...nodes.map(node => ({
          data: {
            id: node.id,
            label: node.id,
            preferredElective: node.preferred_subject_category,
            louvainCommunity: node.community_ids.Louvain,
            greedyCommunity: node.community_ids['Greedy modularity'] ?? 'Unavailable',
            degree: node.metrics.degree,
            degreeCentrality: node.metrics.degree_centrality,
            weightedDegree: node.metrics.weighted_degree_strength,
          },
        })),
        ...edges.map((edge, index) => ({
          data: {
            id: `edge-${index}`,
            source: edge.source,
            target: edge.target,
            weight: edge.weight,
            sharedAttributes: edge.shared_attributes,
          },
        })),
      ],
      style: [
        {
          selector: 'node',
          style: {
            'background-color': (element: cytoscape.NodeSingular) =>
              communityColors[element.data('louvainCommunity') as string] ?? '#8892a4',
            'width': (element: cytoscape.NodeSingular) =>
              nodeSize(element.data('degreeCentrality') as number),
            'height': (element: cytoscape.NodeSingular) =>
              nodeSize(element.data('degreeCentrality') as number),
            'label': '',
            'border-width': 1.5,
            'border-color': '#cbd5e1',
            'overlay-opacity': 0,
            'z-index': 10,
          },
        },
        {
          selector: 'edge',
          style: {
            'width': (element: cytoscape.EdgeSingular) =>
              1 + (element.data('weight') as number) * 5,
            'line-color': '#8b5cf6',
            'opacity': (element: cytoscape.EdgeSingular) =>
              0.15 + (element.data('weight') as number) * 0.2,
            'curve-style': 'bezier',
            'overlay-opacity': 0,
          },
        },
        {
          selector: '.dimmed',
          style: { opacity: 0.1 },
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
          selector: 'node.neighbor',
          style: {
            'border-color': '#22d3ee',
            'border-width': 3,
          },
        },
        {
          selector: 'edge.focused',
          style: {
            'line-color': '#22d3ee',
            'opacity': 1,
            'width': 5,
            'z-index': 25,
          },
        },
      ],
      layout: {
        name: 'cose',
        animate: false,
        fit: true,
        padding: 48,
        nodeRepulsion: () => 28000,
        idealEdgeLength: () => 170,
        edgeElasticity: (edge: cytoscape.EdgeSingular) =>
          edge.source().data('louvainCommunity') === edge.target().data('louvainCommunity')
            ? 48
            : 32,
        nodeOverlap: 28,
        componentSpacing: 140,
        gravity: 0.1,
        numIter: 2000,
      },
      minZoom: 0.15,
      maxZoom: 3,
      userZoomingEnabled: true,
      userPanningEnabled: true,
    })

    const showNodeTooltip = (event: cytoscape.EventObject) => {
      const node = event.target as cytoscape.NodeSingular
      const point = event.renderedPosition ?? node.renderedPosition()
      setHoveredEdge(null)
      setHoveredNode({
        id: node.id(),
        preferredElective: node.data('preferredElective') as string,
        communities: {
          Louvain: node.data('louvainCommunity') as string,
          'Greedy modularity': node.data('greedyCommunity') as string,
        },
        degreeCentrality: node.data('degreeCentrality') as number,
        weightedDegree: node.data('weightedDegree') as number | null,
        x: point.x,
        y: point.y,
      })
    }

    const showEdgeTooltip = (event: cytoscape.EventObject) => {
      const edge = event.target as cytoscape.EdgeSingular
      const point = event.renderedPosition ?? edge.midpoint()
      setHoveredNode(null)
      setHoveredEdge({
        source: edge.source().id(),
        target: edge.target().id(),
        weight: edge.data('weight') as number,
        x: point.x,
        y: point.y,
      })
    }

    const clearHighlight = () => {
      cy.elements().removeClass('focused neighbor dimmed')
    }

    const highlightNeighborhood = (node: cytoscape.NodeSingular) => {
      clearHighlight()
      cy.elements().addClass('dimmed')
      node.closedNeighborhood().removeClass('dimmed')
      node.neighborhood('node').addClass('neighbor')
      node.connectedEdges().removeClass('dimmed').addClass('focused')
      node.removeClass('dimmed').addClass('focused')
    }

    cy.on('mouseover', 'node', event => {
      if (selectedNodeRef.current === null) {
        highlightNeighborhood(event.target as cytoscape.NodeSingular)
      }
      showNodeTooltip(event)
    })
    cy.on('mousemove', 'node', showNodeTooltip)
    cy.on('mouseout', 'node', () => {
      if (selectedNodeRef.current === null) clearHighlight()
      setHoveredNode(null)
    })
    cy.on('mouseover', 'edge', event => {
      if (selectedNodeRef.current === null) clearHighlight()
      showEdgeTooltip(event)
    })
    cy.on('mousemove', 'edge', showEdgeTooltip)
    cy.on('mouseout', 'edge', () => {
      if (selectedNodeRef.current === null) clearHighlight()
      setHoveredEdge(null)
    })
    cy.on('tap', 'node', event => {
      const node = event.target as cytoscape.NodeSingular
      selectedNodeRef.current = node.id()
      highlightNeighborhood(node)
      setSelectedEdge(null)
      showNodeTooltip(event)
      setHoveredEdge(null)
    })
    cy.on('tap', 'edge', event => {
      const edge = event.target as cytoscape.EdgeSingular
      selectedNodeRef.current = null
      cy.elements().removeClass('focused neighbor dimmed')
      cy.elements().addClass('dimmed')
      edge.connectedNodes().removeClass('dimmed').addClass('neighbor')
      edge.removeClass('dimmed').addClass('focused')
      setSelectedEdge({
        source: edge.source().id(),
        target: edge.target().id(),
        weight: edge.data('weight') as number,
        sharedAttributes: edge.data('sharedAttributes') as string,
      })
      setHoveredNode(null)
      setHoveredEdge(null)
    })
    cy.on('tap', event => {
      if (event.target === cy) {
        selectedNodeRef.current = null
        cy.elements().removeClass('focused neighbor dimmed')
        setSelectedEdge(null)
        setHoveredNode(null)
        setHoveredEdge(null)
      }
    })

    cyRef.current = cy
    return () => {
      cy.destroy()
      if (cyRef.current === cy) cyRef.current = null
    }
  }, [communityColors, edges, nodes, threshold, validationError])

  const resetSelection = () => {
    selectedNodeRef.current = null
    cyRef.current?.elements().removeClass('focused neighbor dimmed')
    setSelectedEdge(null)
    setHoveredNode(null)
    setHoveredEdge(null)
  }
  const zoomBy = (factor: number) => {
    const cy = cyRef.current
    if (cy) cy.zoom(Math.max(cy.minZoom(), Math.min(cy.maxZoom(), cy.zoom() * factor)))
  }
  const panBy = (x: number, y: number) => {
    cyRef.current?.panBy({ x, y })
  }
  const fitGraph = () => {
    const cy = cyRef.current
    if (!cy) return
    cy.resize()
    cy.fit(cy.elements(), 48)
    cy.center()
  }

  if (validationError) return <ErrorState message={validationError} />
  if (nodes.length === 0) return <EmptyState message="No response cases are available for this network." />

  const centralities = nodes.map(node => node.metrics.degree_centrality ?? 0)
  const minCentrality = Math.min(...centralities)
  const maxCentrality = Math.max(...centralities)
  const edgeWeights = edges.flatMap(edge => edge.weight == null ? [] : [edge.weight])
  const minWeight = edgeWeights.length ? Math.min(...edgeWeights) : null
  const maxWeight = edgeWeights.length ? Math.max(...edgeWeights) : null

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2d3748] bg-[#111827] p-2">
        <div className="flex flex-wrap items-center gap-1">
          <ControlButton label="Zoom in" onClick={() => zoomBy(1.2)}><ZoomIn className="h-4 w-4" /></ControlButton>
          <ControlButton label="Zoom out" onClick={() => zoomBy(1 / 1.2)}><ZoomOut className="h-4 w-4" /></ControlButton>
          <ControlButton label="Pan left" onClick={() => panBy(45, 0)}>←</ControlButton>
          <ControlButton label="Pan right" onClick={() => panBy(-45, 0)}>→</ControlButton>
          <ControlButton label="Pan up" onClick={() => panBy(0, 45)}>↑</ControlButton>
          <ControlButton label="Pan down" onClick={() => panBy(0, -45)}>↓</ControlButton>
          <ControlButton label="Fit graph to screen" onClick={fitGraph}>
            <Maximize className="h-4 w-4" /><span className="hidden sm:inline">Fit</span>
          </ControlButton>
        </div>
        <ControlButton label="Reset selection" onClick={resetSelection}>
          <RotateCcw className="h-4 w-4" /><span>Reset selection</span>
        </ControlButton>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-[#2d3748] bg-[#0d1117]">
        <div
          ref={containerRef}
          style={{ height }}
          className="w-full sm:w-[calc(100%-11rem)]"
        />
        <div
          aria-label="Louvain community colour legend"
          className="absolute right-3 top-3 z-10 w-32 overflow-y-auto rounded-lg border border-[#475569]/70 bg-[#111827]/90 p-2 text-xs shadow-lg backdrop-blur-sm sm:w-44"
          style={{ maxHeight: `${Math.max(96, Math.floor(height * 0.45))}px` }}
        >
          <p className="mb-1.5 font-semibold text-[#cbd5e1]">Louvain communities</p>
          <ul className="space-y-1">
            {Object.entries(communityColors).map(([community, color]) => (
              <li key={community} className="flex items-center gap-2 text-[#cbd5e1]">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: color }}
                />
                <span>{community}</span>
              </li>
            ))}
          </ul>
        </div>
        {hoveredNode && (
          <div
            className="pointer-events-none absolute z-20 max-w-[240px] rounded-lg border border-[#475569] bg-[#111827]/95 px-3 py-2 text-xs shadow-xl"
            style={{
              left: Math.max(8, Math.min(hoveredNode.x + 14, (containerRef.current?.clientWidth ?? 260) - 248)),
              top: Math.max(8, Math.min(hoveredNode.y + 14, height - 144)),
            }}
          >
            <p className="font-semibold text-[#f8fafc]">Response case: {hoveredNode.id}</p>
            <p className="mt-1 text-[#cbd5e1]">Preferred elective: {hoveredNode.preferredElective}</p>
            <p className="text-[#cbd5e1]">
              Community: Louvain {hoveredNode.communities.Louvain}; Greedy {hoveredNode.communities['Greedy modularity']}
            </p>
            <p className="text-[#cbd5e1]">Degree centrality: {formatFloat(hoveredNode.degreeCentrality)}</p>
            <p className="text-[#cbd5e1]">Weighted degree: {formatFloat(hoveredNode.weightedDegree)}</p>
          </div>
        )}
        {hoveredEdge && (
          <div
            className="pointer-events-none absolute z-20 rounded-lg border border-[#475569] bg-[#111827]/95 px-3 py-2 text-xs shadow-xl"
            style={{
              left: Math.max(8, Math.min(hoveredEdge.x + 14, (containerRef.current?.clientWidth ?? 260) - 200)),
              top: Math.max(8, Math.min(hoveredEdge.y + 14, height - 72)),
            }}
          >
            <p className="font-semibold text-[#f8fafc]">{hoveredEdge.source} ↔ {hoveredEdge.target}</p>
            <p className="mt-1 text-[#cbd5e1]">Similarity score: {formatFloat(hoveredEdge.weight, 2)}</p>
          </div>
        )}
      </div>

      <div className="grid gap-3 rounded-lg border border-[#2d3748] bg-[#111827] p-3 text-xs sm:grid-cols-3">
        <div>
          <p className="mb-2 font-semibold text-[#cbd5e1]">Louvain community colours</p>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {Object.entries(communityColors).map(([community, color]) => (
              <span key={community} className="inline-flex items-center gap-1.5 text-[#8892a4]">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
                {community}
              </span>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 font-semibold text-[#cbd5e1]">Node size</p>
          <div className="flex items-center gap-3 text-[#8892a4]">
            {[minCentrality, (minCentrality + maxCentrality) / 2, maxCentrality].map((value, index) => (
              <span key={`${index}-${value}`} className="inline-flex items-center gap-1">
                <span
                  className="inline-block rounded-full border border-[#cbd5e1] bg-[#64748b]"
                  style={{ width: nodeSize(value), height: nodeSize(value) }}
                />
                {formatFloat(value)}
              </span>
            ))}
            <span>degree centrality</span>
          </div>
        </div>
        <div>
          <p className="mb-2 font-semibold text-[#cbd5e1]">Edge width / opacity</p>
          <div className="space-y-1 text-[#8892a4]">
            <p><span className="mr-2 inline-block w-8 align-middle border-t border-[#8b5cf6]/40" />Lower similarity</p>
            <p><span className="mr-2 inline-block w-8 align-middle border-t-[4px] border-[#8b5cf6]" />Higher similarity</p>
            <p>Observed edge-weight range: {formatFloat(minWeight)}–{formatFloat(maxWeight)}</p>
          </div>
        </div>
      </div>

      {selectedEdge && (
        <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/5 px-3 py-2 text-xs text-cyan-100">
          <p className="font-semibold">{selectedEdge.source} ↔ {selectedEdge.target}</p>
          <p className="mt-1">Similarity score: {formatFloat(selectedEdge.weight, 2)}</p>
          <p>Matching attributes: {selectedEdge.sharedAttributes || 'Not supplied'}</p>
        </div>
      )}
    </div>
  )
}

function ControlButton({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-[#2d3748] px-2 text-xs text-[#cbd5e1] transition-colors hover:bg-[#2d3748] hover:text-white"
    >
      {children}
    </button>
  )
}
