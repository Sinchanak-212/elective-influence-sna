import { useEffect, useRef } from 'react'
import cytoscape, { type Core, type ElementDefinition, type StylesheetStyle } from 'cytoscape'

interface SimpleCyGraphProps {
  elements: ElementDefinition[]
  stylesheet?: StylesheetStyle[]
  heightClass?: string
  onNodeClick?: (nodeId: string) => void
}

const DEFAULT_STYLE: StylesheetStyle[] = [
  {
    selector: 'node',
    style: {
      'background-color': 'data(color)',
      label: 'data(label)',
      color: '#e2e8f0',
      'font-size': '10px',
      'text-valign': 'bottom',
      'text-margin-y': 5,
      width: 'data(size)',
      height: 'data(size)',
      'border-width': 1.5,
      'border-color': '#0f1117',
    },
  },
  {
    selector: 'edge',
    style: {
      width: 'data(width)',
      'line-color': 'data(color)',
      'target-arrow-color': 'data(color)',
      'target-arrow-shape': 'triangle',
      'curve-style': 'bezier',
      opacity: 0.85,
    },
  },
  {
    selector: 'edge[dashed = "yes"]',
    style: {
      'line-style': 'dashed',
      'target-arrow-shape': 'none',
    },
  },
]

export function SimpleCyGraph({
  elements,
  stylesheet,
  heightClass = 'h-[360px]',
  onNodeClick,
}: SimpleCyGraphProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const cyRef = useRef<Core | null>(null)

  useEffect(() => {
    if (!containerRef.current) return
    const cy = cytoscape({
      container: containerRef.current,
      elements,
      style: stylesheet || DEFAULT_STYLE,
      layout: { name: 'cose', animate: false, padding: 24 },
    })

    if (onNodeClick) {
      cy.on('tap', 'node', (evt) => onNodeClick(evt.target.id()))
    }

    cyRef.current = cy
    return () => {
      cy.destroy()
      cyRef.current = null
    }
  }, [elements, stylesheet, onNodeClick])

  return (
    <div
      ref={containerRef}
      className={`${heightClass} w-full rounded-lg border border-[#2d3748] bg-[#0f1117]`}
    />
  )
}
