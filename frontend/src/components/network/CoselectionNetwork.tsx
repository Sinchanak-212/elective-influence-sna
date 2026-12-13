import { useEffect, useMemo, useRef, useState } from 'react'
import cytoscape from 'cytoscape'
import { Maximize, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import type { CoselectionNetworkResponse } from '../../lib/api'
import { EmptyState } from '../ui/States'

const CATEGORY_COLORS = [
  '#8b5cf6',
  '#22d3ee',
  '#34d399',
  '#f59e0b',
  '#f87171',
  '#6366f1',
  '#ec4899',
  '#a3e635',
]

export function CoselectionNetwork({
  data,
  height = 520,
}: {
  data: CoselectionNetworkResponse
  height?: number
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const cyRef = useRef<cytoscape.Core | null>(null)
  const [hovered, setHovered] = useState<{ id: string; category: string; degree: number } | null>(null)

  const categoryColors = useMemo(() => {
    const categories = [...new Set(data.nodes.map(node => node.preferred_subject_category))].sort()
    return Object.fromEntries(
      categories.map((category, index) => [category, CATEGORY_COLORS[index % CATEGORY_COLORS.length]])
    ) as Record<string, string>
  }, [data.nodes])

  useEffect(() => {
    cyRef.current?.destroy()
    cyRef.current = null
    setHovered(null)
    if (!containerRef.current || data.nodes.length === 0) return

    const cy = cytoscape({
      container: containerRef.current,
      elements: [
        ...data.nodes.map(node => ({
          data: {
            id: node.id,
            label: node.id,
            category: node.preferred_subject_category,
            degree: node.degree,
          },
        })),
        ...data.edges.map((edge, index) => ({
          data: {
            id: `copref-edge-${index}`,
            source: edge.source,
            target: edge.target,
            category: edge.shared_category,
          },
        })),
      ],
      style: [
        {
          selector: 'node',
          style: {
            'background-color': (element: cytoscape.NodeSingular) =>
              categoryColors[element.data('category') as string] ?? '#8892a4',
            'width': (element: cytoscape.NodeSingular) =>
              14 + Math.min(18, (element.data('degree') as number) * 0.7),
            'height': (element: cytoscape.NodeSingular) =>
              14 + Math.min(18, (element.data('degree') as number) * 0.7),
            'label': '',
            'border-width': 1.5,
            'border-color': '#cbd5e1',
            'overlay-opacity': 0,
          },
        },
        {
          selector: 'edge',
          style: {
            'width': 2,
            'line-color': '#64748b',
            'opacity': 0.28,
            'curve-style': 'bezier',
            'overlay-opacity': 0,
          },
        },
        {
          selector: 'node.hovered',
          style: {
            'border-width': 4,
            'border-color': '#f8fafc',
          },
        },
        {
          selector: 'edge.hovered',
          style: {
            'width': 4,
            'line-color': '#22d3ee',
            'opacity': 0.9,
          },
        },
      ],
      layout: {
        name: 'cose',
        animate: false,
        fit: true,
        padding: 48,
        nodeRepulsion: () => 24000,
        idealEdgeLength: () => 120,
        nodeOverlap: 24,
        componentSpacing: 120,
        numIter: 1600,
      },
      minZoom: 0.15,
      maxZoom: 3,
      userZoomingEnabled: true,
      userPanningEnabled: true,
    })

    cy.on('mouseover', 'node', event => {
      const node = event.target as cytoscape.NodeSingular
      cy.elements().removeClass('hovered')
      node.addClass('hovered')
      node.connectedEdges().addClass('hovered')
      setHovered({
        id: node.id(),
        category: node.data('category') as string,
        degree: node.data('degree') as number,
      })
    })
    cy.on('mouseout', 'node', () => {
      cy.elements().removeClass('hovered')
      setHovered(null)
    })
    cy.on('tap', 'node', event => {
      const node = event.target as cytoscape.NodeSingular
      setHovered({
        id: node.id(),
        category: node.data('category') as string,
        degree: node.data('degree') as number,
      })
    })

    cyRef.current = cy
    return () => {
      cy.destroy()
      if (cyRef.current === cy) cyRef.current = null
    }
  }, [categoryColors, data])

  if (data.nodes.length === 0) {
    return <EmptyState message="No valid preferred-subject co-preference records are available." />
  }

  const zoomBy = (factor: number) => {
    const cy = cyRef.current
    if (cy) cy.zoom(Math.max(cy.minZoom(), Math.min(cy.maxZoom(), cy.zoom() * factor)))
  }
  const fitGraph = () => {
    const cy = cyRef.current
    if (!cy) return
    cy.resize()
    cy.fit(cy.elements(), 48)
    cy.center()
  }
  const reset = () => {
    cyRef.current?.elements().removeClass('hovered')
    setHovered(null)
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 rounded-lg border border-[#2d3748] bg-[#111827] p-2">
        <div className="flex gap-1">
          <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => zoomBy(1.2)} className="inline-flex h-8 items-center rounded-md border border-[#2d3748] px-2 text-[#cbd5e1] hover:bg-[#2d3748]"><ZoomIn className="h-4 w-4" /></button>
          <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.2)} className="inline-flex h-8 items-center rounded-md border border-[#2d3748] px-2 text-[#cbd5e1] hover:bg-[#2d3748]"><ZoomOut className="h-4 w-4" /></button>
          <button type="button" title="Fit graph" aria-label="Fit graph" onClick={fitGraph} className="inline-flex h-8 items-center gap-1 rounded-md border border-[#2d3748] px-2 text-xs text-[#cbd5e1] hover:bg-[#2d3748]"><Maximize className="h-4 w-4" />Fit</button>
        </div>
        <button type="button" title="Reset selection" aria-label="Reset selection" onClick={reset} className="inline-flex h-8 items-center gap-1 rounded-md border border-[#2d3748] px-2 text-xs text-[#cbd5e1] hover:bg-[#2d3748]"><RotateCcw className="h-4 w-4" />Reset</button>
      </div>
      <div className="relative overflow-hidden rounded-xl border border-[#2d3748] bg-[#0d1117]">
        <div ref={containerRef} style={{ height }} className="w-full sm:w-[calc(100%-11rem)]" />
        <div className="absolute right-3 top-3 z-10 w-32 rounded-lg border border-[#475569]/70 bg-[#111827]/90 p-2 text-xs shadow-lg sm:w-44">
          <p className="mb-1.5 font-semibold text-[#cbd5e1]">Preferred subject category</p>
          <ul className="space-y-1">
            {Object.entries(categoryColors).map(([category, color]) => (
              <li key={category} className="flex items-center gap-2 text-[#cbd5e1]">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                <span>{category}</span>
              </li>
            ))}
          </ul>
        </div>
        {hovered && (
          <div className="pointer-events-none absolute bottom-3 left-3 z-20 rounded-lg border border-[#475569] bg-[#111827]/95 px-3 py-2 text-xs shadow-xl">
            <p className="font-semibold text-[#f8fafc]">Response case: {hovered.id}</p>
            <p className="mt-1 text-[#cbd5e1]">Preferred category: {hovered.category}</p>
            <p className="text-[#cbd5e1]">Co-preference degree: {hovered.degree}</p>
          </div>
        )}
      </div>
      <p className="text-xs text-[#8892a4]">{data.construction_note}</p>
    </div>
  )
}
