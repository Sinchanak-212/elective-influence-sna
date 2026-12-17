import { useEffect, useMemo, useState } from 'react'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Cell,
} from 'recharts'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, CardTitle } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { SimpleCyGraph } from '../components/network/SimpleCyGraph'
import { AdvancedSNAExtensions } from '../components/network/AdvancedSNAExtensions'

interface AdvNode {
  id: string
  label: string
  is_respondent: boolean
  branch: string
  harmonic_centrality: number
}

interface AdvEdge {
  source: string
  target: string
  reciprocal: boolean
  influenced: string
}

interface EgoProfile {
  node_id: string
  label: string
  incoming: string[]
  outgoing: string[]
  reciprocal: string[]
  first_degree_count: number
  second_degree: string[]
  second_degree_count: number
  ego_network_size: number
  local_density: number
  alter_alter_ties: number
  mutual_connections: number
}

interface OpenTriad {
  id: string
  center: string
  center_label: string
  leaf1: string
  leaf1_label: string
  leaf2: string
  leaf2_label: string
}

interface AdvancedSNAData {
  nodes: AdvNode[]
  edges: AdvEdge[]
  module1_ego: Record<string, EgoProfile>
  module2_triadic_closure: {
    undirected_triangles: number
    connected_triples: number
    open_triads: number
    open_triad_list: OpenTriad[]
    global_transitivity: number
    average_local_clustering: number
    nodes_in_triangles: string[]
    interpretation: string
  }
  module3_homophily: {
    attribute: string
    assortativity_coefficient: number | null
    comparable_edges: number
    same_attribute_edges: number
    same_attribute_pct: number
  }[]
  module3_mixing_matrices: Record<
    string,
    { categories: string[]; matrix: Record<string, Record<string, number>> }
  >
  module4_brokerage: {
    node_id: string
    label: string
    betweenness_centrality: number
    burts_constraint: number | null
    effective_size: number | null
    is_potential_broker: boolean
  }[]
  module5_multiplex: {
    layers: {
      layer_id: string
      name: string
      available: boolean
      nodes: number
      edges: number
      active_nodes: number
      description: string
    }[]
    influence_edge_list: { source: string; target: string }[]
  }
  module6_reachability: {
    weakly_connected_components: number
    non_trivial_components: {
      component_id: number
      size: number
      undirected_avg_shortest_path: number
      diameter: number
    }[]
  }
}

interface PathResult {
  source: string
  target: string
  reachable_directed: boolean
  directed_path: string[] | null
  directed_length: number | null
  reachable_undirected: boolean
  undirected_path: string[] | null
  undirected_length: number | null
}

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000'

export function AdvancedSNA() {
  const [data, setData] = useState<AdvancedSNAData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'ego' | 'triads' | 'homophily' | 'brokerage' | 'multiplex' | 'paths'>('ego')

  const [selectedEgoId, setSelectedEgoId] = useState('')
  const [showSecondDegree, setShowSecondDegree] = useState(true)
  const [selectedTriadId, setSelectedTriadId] = useState<string>('all')
  const [selectedAttr, setSelectedAttr] = useState('branch')
  const [selectedBrokerId, setSelectedBrokerId] = useState<string | null>(null)
  const [activeLayer, setActiveLayer] = useState<'friendship_discussion' | 'peer_influence'>('friendship_discussion')
  const [pathSrc, setPathSrc] = useState('')
  const [pathTgt, setPathTgt] = useState('')
  const [pathResult, setPathResult] = useState<PathResult | null>(null)

  useEffect(() => {
    fetch(`${API_BASE}/api/analytics/advanced-sna`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json()
      })
      .then((json: AdvancedSNAData) => {
        setData(json)
        if (json.nodes.length > 0) {
          setSelectedEgoId(json.nodes[0].id)
          setPathSrc(json.nodes[0].id)
          setPathTgt(json.nodes[Math.min(1, json.nodes.length - 1)].id)
        }
        setLoading(false)
      })
      .catch((e) => {
        setError(e.message || 'Failed to load Advanced SNA')
        setLoading(false)
      })
  }, [])

  const egoProfile = useMemo(() => {
    if (!data || !selectedEgoId) return null
    return data.module1_ego[selectedEgoId] || null
  }, [data, selectedEgoId])

  // Module 1: Ego Cytoscape elements
  const egoElements = useMemo(() => {
    if (!data || !egoProfile) return []
    const firstDeg = new Set([egoProfile.node_id, ...egoProfile.incoming, ...egoProfile.outgoing])
    const allIds = showSecondDegree ? new Set([...firstDeg, ...egoProfile.second_degree]) : firstDeg

    const nodes = data.nodes
      .filter((n) => allIds.has(n.id))
      .map((n) => ({
        data: {
          id: n.id,
          label: n.label,
          color: n.id === egoProfile.node_id ? '#22d3ee' : firstDeg.has(n.id) ? '#8b5cf6' : '#64748b',
          size: n.id === egoProfile.node_id ? 32 : 24,
        },
      }))

    const edges = data.edges
      .filter((e) => allIds.has(e.source) && allIds.has(e.target))
      .map((e, idx) => {
        const isSecond = e.source !== egoProfile.node_id && e.target !== egoProfile.node_id
        return {
          data: {
            id: `ego-e-${idx}`,
            source: e.source,
            target: e.target,
            color: e.reciprocal ? '#22d3ee' : e.target === egoProfile.node_id ? '#10b981' : '#8b5cf6',
            width: isSecond ? 1.4 : 2.2,
            opacity: isSecond ? 0.55 : 0.9,
            dashed: isSecond ? 'yes' : 'no',
          },
        }
      })

    return [...nodes, ...edges]
  }, [data, egoProfile, showSecondDegree])

  // Module 2: Open Triads Cytoscape elements
  const triadElements = useMemo(() => {
    if (!data) return []
    const triads = data.module2_triadic_closure.open_triad_list || []
    const activeTriads = selectedTriadId === 'all' ? triads : triads.filter((t) => t.id === selectedTriadId)
    const nodeIds = new Set<string>()
    activeTriads.forEach((t) => {
      nodeIds.add(t.center)
      nodeIds.add(t.leaf1)
      nodeIds.add(t.leaf2)
    })

    const nodes = data.nodes
      .filter((n) => nodeIds.has(n.id))
      .map((n) => ({
        data: {
          id: n.id,
          label: n.label,
          color: activeTriads.some((t) => t.center === n.id) ? '#f59e0b' : '#8b5cf6',
          size: activeTriads.some((t) => t.center === n.id) ? 30 : 24,
        },
      }))

    const realEdges = data.edges
      .filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target))
      .map((e, idx) => ({
        data: {
          id: `triad-real-${idx}`,
          source: e.source,
          target: e.target,
          color: '#22d3ee',
          width: 2,
          opacity: 0.9,
          dashed: 'no',
        },
      }))

    const missingEdges = activeTriads.map((t) => ({
      data: {
        id: `triad-miss-${t.id}`,
        source: t.leaf1,
        target: t.leaf2,
        color: '#ef4444',
        width: 1.8,
        opacity: 0.8,
        dashed: 'yes',
      },
    }))

    return [...nodes, ...realEdges, ...missingEdges]
  }, [data, selectedTriadId])

  // Module 4: Brokerage Cytoscape elements
  const brokerageElements = useMemo(() => {
    if (!data) return []
    const brokerMap = new Map(data.module4_brokerage.map((b) => [b.node_id, b]))
    const nodes = data.nodes.map((n) => {
      const b = brokerMap.get(n.id)
      const isBroker = b?.is_potential_broker ?? false
      return {
        data: {
          id: n.id,
          label: n.label,
          color: selectedBrokerId === n.id ? '#22d3ee' : isBroker ? '#f59e0b' : '#64748b',
          size: 20 + Math.round((b?.betweenness_centrality || 0) * 180),
        },
      }
    })
    const edges = data.edges.map((e, idx) => {
      const touchesSelected = selectedBrokerId && (e.source === selectedBrokerId || e.target === selectedBrokerId)
      return {
        data: {
          id: `brok-e-${idx}`,
          source: e.source,
          target: e.target,
          color: touchesSelected ? '#22d3ee' : '#64748b',
          width: touchesSelected ? 2.5 : 1.3,
          opacity: selectedBrokerId ? (touchesSelected ? 0.95 : 0.2) : 0.7,
          dashed: 'no',
        },
      }
    })
    return [...nodes, ...edges]
  }, [data, selectedBrokerId])

  // Module 5: Multiplex Cytoscape elements
  const multiplexElements = useMemo(() => {
    if (!data) return []
    const infSet = new Set(data.module5_multiplex.influence_edge_list.map((e) => `${e.source}->${e.target}`))
    const activeEdges =
      activeLayer === 'friendship_discussion'
        ? data.edges
        : data.edges.filter((e) => infSet.has(`${e.source}->${e.target}`))
    const activeNodeIds = new Set<string>()
    activeEdges.forEach((e) => {
      activeNodeIds.add(e.source)
      activeNodeIds.add(e.target)
    })

    const nodes = data.nodes.map((n) => ({
      data: {
        id: n.id,
        label: n.label,
        color: activeNodeIds.has(n.id) ? (activeLayer === 'peer_influence' ? '#10b981' : '#8b5cf6') : '#334155',
        size: activeNodeIds.has(n.id) ? 26 : 18,
      },
    }))

    const edges = activeEdges.map((e, idx) => ({
      data: {
        id: `mux-e-${idx}`,
        source: e.source,
        target: e.target,
        color: activeLayer === 'peer_influence' ? '#10b981' : '#8b5cf6',
        width: 2,
        opacity: 0.85,
        dashed: 'no',
      },
    }))

    return [...nodes, ...edges]
  }, [data, activeLayer])

  // Module 6: Reachability & Path Cytoscape elements
  const pathElements = useMemo(() => {
    if (!data) return []
    const activePath = pathResult?.directed_path || pathResult?.undirected_path || []
    const pathSet = new Set(activePath)
    const pathEdgeKeys = new Set<string>()
    for (let i = 0; i < activePath.length - 1; i++) {
      pathEdgeKeys.add(`${activePath[i]}->${activePath[i + 1]}`)
      pathEdgeKeys.add(`${activePath[i + 1]}->${activePath[i]}`)
    }

    const nodes = data.nodes.map((n) => ({
      data: {
        id: n.id,
        label: n.label,
        color:
          n.id === pathSrc
            ? '#10b981'
            : n.id === pathTgt
              ? '#22d3ee'
              : pathSet.has(n.id)
                ? '#8b5cf6'
                : '#475569',
        size: n.id === pathSrc || n.id === pathTgt || pathSet.has(n.id) ? 28 : 20,
      },
    }))

    const edges = data.edges.map((e, idx) => {
      const onPath = pathEdgeKeys.has(`${e.source}->${e.target}`)
      return {
        data: {
          id: `path-e-${idx}`,
          source: e.source,
          target: e.target,
          color: onPath ? '#22d3ee' : '#475569',
          width: onPath ? 3 : 1.2,
          opacity: activePath.length > 0 ? (onPath ? 1 : 0.2) : 0.65,
          dashed: 'no',
        },
      }
    })

    return [...nodes, ...edges]
  }, [data, pathResult, pathSrc, pathTgt])

  const lookupPath = () => {
    if (!pathSrc || !pathTgt) return
    fetch(
      `${API_BASE}/api/analytics/advanced-sna/path?source=${encodeURIComponent(pathSrc)}&target=${encodeURIComponent(pathTgt)}`,
    )
      .then((r) => r.json())
      .then((res: PathResult) => setPathResult(res))
      .catch(() => setPathResult(null))
  }

  if (loading) {
    return <div className="p-6 text-sm text-[#94a3b8]">Loading Advanced Social Network Analysis...</div>
  }
  if (error || !data) {
    return <div className="p-6 text-sm text-rose-400">Error: {error || 'No data'}</div>
  }

  const mixing = data.module3_mixing_matrices?.[selectedAttr]

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Advanced Social Network Analysis"
        description="Six modular SNA extensions built on the validated friendship nomination network (29 nodes, 19 directed edges)."
      />

      <div className="flex flex-wrap gap-2 border-b border-[#2d3748] pb-3">
        {[
          { id: 'ego', label: '1. Ego Network' },
          { id: 'triads', label: '2. Triadic Closure' },
          { id: 'homophily', label: '3. Homophily & Assortativity' },
          { id: 'brokerage', label: '4. Brokerage & Structural Holes' },
          { id: 'multiplex', label: '5. Multiplex Network' },
          { id: 'paths', label: '6. Reachability & Paths' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
              tab === t.id
                ? 'bg-[#8b5cf6] text-white'
                : 'bg-[#1e2433] text-[#94a3b8] hover:bg-[#2d3748] hover:text-[#e2e8f0]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Module 1: Ego Network */}
      {tab === 'ego' && egoProfile && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>Ego Network: {egoProfile.label}</CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-[#cbd5e1]">
                    <input
                      type="checkbox"
                      checked={showSecondDegree}
                      onChange={(e) => setShowSecondDegree(e.target.checked)}
                    />
                    2nd-degree neighbors
                  </label>
                  <select
                    value={selectedEgoId}
                    onChange={(e) => setSelectedEgoId(e.target.value)}
                    className="rounded-lg border border-[#2d3748] bg-[#0f1117] px-3 py-1.5 text-xs text-[#e2e8f0]"
                  >
                    {data.nodes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.label} ({n.id})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </CardHeader>
            <div className="p-4 pt-0">
              <div className="mb-2 flex flex-wrap gap-3 text-xs text-[#94a3b8]">
                <span>Cyan = Ego / Reciprocal | Green = Incoming | Purple = Outgoing | Dashed = 2nd-degree</span>
              </div>
              <SimpleCyGraph elements={egoElements} onNodeClick={(id) => setSelectedEgoId(id)} />
            </div>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Ego Metrics</CardTitle>
            </CardHeader>
            <div className="space-y-3 p-4 pt-0 text-xs text-[#cbd5e1]">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-[#1e2433] p-2">
                  <p className="text-[#94a3b8]">Ego Size</p>
                  <p className="text-sm font-bold text-white">{egoProfile.ego_network_size}</p>
                </div>
                <div className="rounded bg-[#1e2433] p-2">
                  <p className="text-[#94a3b8]">Local Density</p>
                  <p className="text-sm font-bold text-white">{egoProfile.local_density}</p>
                </div>
                <div className="rounded bg-[#1e2433] p-2">
                  <p className="text-[#94a3b8]">Mutual Ties</p>
                  <p className="text-sm font-bold text-white">{egoProfile.mutual_connections}</p>
                </div>
                <div className="rounded bg-[#1e2433] p-2">
                  <p className="text-[#94a3b8]">2nd-Degree</p>
                  <p className="text-sm font-bold text-white">{egoProfile.second_degree_count}</p>
                </div>
              </div>
              <p className="text-[#94a3b8]">
                Incoming: <span className="text-white">{egoProfile.incoming.join(', ') || 'None'}</span>
              </p>
              <p className="text-[#94a3b8]">
                Outgoing: <span className="text-white">{egoProfile.outgoing.join(', ') || 'None'}</span>
              </p>
            </div>
          </Card>
        </div>
      )}

      {/* Module 2: Triadic Closure */}
      {tab === 'triads' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>Open Triads &amp; Triadic Closure (Undirected)</CardTitle>
                <select
                  value={selectedTriadId}
                  onChange={(e) => setSelectedTriadId(e.target.value)}
                  className="rounded-lg border border-[#2d3748] bg-[#0f1117] px-3 py-1.5 text-xs text-[#e2e8f0]"
                >
                  <option value="all">All Open Triads ({data.module2_triadic_closure.open_triads})</option>
                  {(data.module2_triadic_closure.open_triad_list || []).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.leaf1_label} — {t.center_label} — {t.leaf2_label}
                    </option>
                  ))}
                </select>
              </div>
            </CardHeader>
            <div className="p-4 pt-0">
              <div className="mb-2 text-xs text-[#94a3b8]">
                Amber = Triad center | Cyan = Existing tie | Red dashed = Missing tie (unclosed)
              </div>
              <SimpleCyGraph elements={triadElements} />
            </div>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Triadic Metrics</CardTitle>
            </CardHeader>
            <div className="space-y-3 p-4 pt-0 text-xs text-[#cbd5e1]">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-[#1e2433] p-2">
                  <p className="text-[#94a3b8]">Closed Triangles</p>
                  <p className="text-base font-bold text-white">{data.module2_triadic_closure.undirected_triangles}</p>
                </div>
                <div className="rounded bg-[#1e2433] p-2">
                  <p className="text-[#94a3b8]">Open Triads</p>
                  <p className="text-base font-bold text-white">{data.module2_triadic_closure.open_triads}</p>
                </div>
                <div className="rounded bg-[#1e2433] p-2">
                  <p className="text-[#94a3b8]">Global Transitivity</p>
                  <p className="text-base font-bold text-white">{data.module2_triadic_closure.global_transitivity}</p>
                </div>
                <div className="rounded bg-[#1e2433] p-2">
                  <p className="text-[#94a3b8]">Avg Clustering</p>
                  <p className="text-base font-bold text-white">{data.module2_triadic_closure.average_local_clustering}</p>
                </div>
              </div>
              <p className="rounded border border-[#2d3748] bg-[#161b27] p-2.5 leading-relaxed">
                {data.module2_triadic_closure.interpretation}
              </p>
            </div>
          </Card>
        </div>
      )}

      {/* Module 3: Homophily & Assortativity */}
      {tab === 'homophily' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Assortativity Coefficient Comparison</CardTitle>
            </CardHeader>
            <div className="p-4 pt-0">
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.module3_homophily} margin={{ top: 10, right: 16, left: 0, bottom: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#2d3748" />
                    <XAxis dataKey="attribute" stroke="#94a3b8" fontSize={11} />
                    <YAxis domain={[-1, 1]} stroke="#94a3b8" fontSize={11} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#161b27', borderColor: '#2d3748', fontSize: '12px' }}
                    />
                    <ReferenceLine y={0} stroke="#64748b" />
                    <Bar dataKey="assortativity_coefficient" name="Assortativity (r)">
                      {data.module3_homophily.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={(entry.assortativity_coefficient ?? 0) >= 0 ? '#8b5cf6' : '#f59e0b'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-2 text-[11px] text-[#94a3b8]">
                Note: Assortativity (r) compares observed same-attribute ties against random expectation, whereas same-attribute % is a raw proportion.
              </p>
            </div>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle>Mixing-Matrix Heatmap</CardTitle>
                <select
                  value={selectedAttr}
                  onChange={(e) => setSelectedAttr(e.target.value)}
                  className="rounded-lg border border-[#2d3748] bg-[#0f1117] px-2.5 py-1 text-xs text-[#e2e8f0]"
                >
                  <option value="branch">Branch</option>
                  <option value="year">Year</option>
                  <option value="preferred_category">Preferred Category</option>
                  <option value="academic_outcome">Academic Outcome</option>
                </select>
              </div>
            </CardHeader>
            <div className="p-4 pt-0 overflow-x-auto">
              {mixing && mixing.categories.length > 0 ? (
                <table className="w-full text-[11px] text-[#cbd5e1]">
                  <thead>
                    <tr>
                      <th className="p-1.5 text-left text-[#94a3b8]">Source \ Target</th>
                      {mixing.categories.map((c) => (
                        <th key={c} className="p-1.5 text-center text-[#94a3b8]" title={c}>
                          {c.slice(0, 10)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {mixing.categories.map((r) => (
                      <tr key={r}>
                        <td className="p-1.5 font-medium text-white" title={r}>
                          {r.slice(0, 14)}
                        </td>
                        {mixing.categories.map((c) => {
                          const val = mixing.matrix[r]?.[c] ?? 0
                          return (
                            <td
                              key={c}
                              className="p-1.5 text-center font-mono border border-[#1e2433]"
                              style={{
                                backgroundColor: val > 0 ? `rgba(139, 92, 246, ${Math.min(0.2 + val * 0.25, 0.9)})` : '#0f1117',
                              }}
                            >
                              {val}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="text-xs text-[#94a3b8]">No comparable categories for this attribute.</p>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* Module 4: Brokerage & Structural Holes */}
      {tab === 'brokerage' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Brokerage &amp; Bridge Network</CardTitle>
                {selectedBrokerId && (
                  <button
                    onClick={() => setSelectedBrokerId(null)}
                    className="rounded border border-[#2d3748] px-2 py-1 text-xs text-[#cbd5e1] hover:bg-[#2d3748]"
                  >
                    Clear Selection
                  </button>
                )}
              </div>
            </CardHeader>
            <div className="p-4 pt-0">
              <div className="mb-2 text-xs text-[#94a3b8]">
                Amber = Potential broker | Node size = Betweenness centrality | Click node to highlight ties
              </div>
              <SimpleCyGraph elements={brokerageElements} onNodeClick={(id) => setSelectedBrokerId(id)} />
            </div>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Brokerage Ranking Table</CardTitle>
            </CardHeader>
            <div className="p-4 pt-0 text-xs text-[#cbd5e1] max-h-[390px] overflow-y-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[#2d3748] text-[#94a3b8]">
                    <th className="py-2 pr-2">Student</th>
                    <th className="py-2 pr-2">Betweenness</th>
                    <th className="py-2 pr-2">Constraint</th>
                    <th className="py-2">Eff. Size</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1e2433]">
                  {data.module4_brokerage.slice(0, 15).map((b) => (
                    <tr
                      key={b.node_id}
                      onClick={() => setSelectedBrokerId(b.node_id)}
                      className="cursor-pointer hover:bg-[#1e2433]"
                    >
                      <td className="py-2 pr-2 font-medium text-white">{b.label}</td>
                      <td className="py-2 pr-2">{b.betweenness_centrality}</td>
                      <td className="py-2 pr-2">{b.burts_constraint ?? 'Undefined'}</td>
                      <td className="py-2">{b.effective_size ?? '0'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* Module 5: Multiplex Network */}
      {tab === 'multiplex' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>
                  Layer: {activeLayer === 'friendship_discussion' ? 'Friendship & Elective Discussion' : 'Reported Peer Influence'}
                </CardTitle>
                <select
                  value={activeLayer}
                  onChange={(e) => setActiveLayer(e.target.value as typeof activeLayer)}
                  className="rounded-lg border border-[#2d3748] bg-[#0f1117] px-3 py-1.5 text-xs text-[#e2e8f0]"
                >
                  <option value="friendship_discussion">Layer 1: Friendship &amp; Elective Discussion</option>
                  <option value="peer_influence">Layer 2: Reported Peer Influence</option>
                </select>
              </div>
            </CardHeader>
            <div className="p-4 pt-0">
              <div className="mb-2 text-xs text-[#94a3b8]">
                Colored = Active in selected layer | Dark slate = Inactive in selected layer
              </div>
              <SimpleCyGraph elements={multiplexElements} />
            </div>
          </Card>
          <div className="space-y-3">
            {data.module5_multiplex.layers.map((layer) => (
              <Card key={layer.layer_id}>
                <div className="p-4 text-xs text-[#cbd5e1]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">{layer.name}</span>
                    <Badge>{layer.available ? 'Available' : 'Unavailable'}</Badge>
                  </div>
                  <p className="mt-1.5 text-[#94a3b8]">{layer.description}</p>
                  {layer.available && (
                    <p className="mt-2 font-medium text-white">
                      Edges: {layer.edges} | Active Nodes: {layer.active_nodes}
                    </p>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Module 6: Reachability & Path Analysis */}
      {tab === 'paths' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Interactive Shortest Path Graph</CardTitle>
            </CardHeader>
            <div className="space-y-3 p-4 pt-0 text-xs text-[#cbd5e1]">
              <div className="flex flex-wrap gap-2">
                <select
                  value={pathSrc}
                  onChange={(e) => setPathSrc(e.target.value)}
                  className="rounded-lg border border-[#2d3748] bg-[#0f1117] px-2.5 py-1.5 text-xs text-[#e2e8f0]"
                >
                  {data.nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      From: {n.label}
                    </option>
                  ))}
                </select>
                <select
                  value={pathTgt}
                  onChange={(e) => setPathTgt(e.target.value)}
                  className="rounded-lg border border-[#2d3748] bg-[#0f1117] px-2.5 py-1.5 text-xs text-[#e2e8f0]"
                >
                  {data.nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      To: {n.label}
                    </option>
                  ))}
                </select>
                <button
                  onClick={lookupPath}
                  className="rounded-lg bg-[#8b5cf6] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#7c3aed]"
                >
                  Find Path
                </button>
              </div>
              {pathResult && (
                <div className="rounded border border-[#2d3748] bg-[#161b27] p-2.5">
                  <p>
                    Directed:{' '}
                    <span className="text-white">
                      {pathResult.reachable_directed && pathResult.directed_path
                        ? `${pathResult.directed_path.join(' → ')} (length ${pathResult.directed_length})`
                        : 'Disconnected'}
                    </span>
                  </p>
                  <p>
                    Undirected:{' '}
                    <span className="text-white">
                      {pathResult.reachable_undirected && pathResult.undirected_path
                        ? `${pathResult.undirected_path.join(' — ')} (length ${pathResult.undirected_length})`
                        : 'Disconnected'}
                    </span>
                  </p>
                </div>
              )}
              <SimpleCyGraph elements={pathElements} heightClass="h-[300px]" />
            </div>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Component-wise Path Lengths (Non-Trivial WCCs)</CardTitle>
            </CardHeader>
            <div className="p-4 pt-0 text-xs text-[#cbd5e1]">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[#2d3748] text-[#94a3b8]">
                    <th className="py-2 pr-3">Component</th>
                    <th className="py-2 pr-3">Size</th>
                    <th className="py-2 pr-3">Avg Shortest Path</th>
                    <th className="py-2">Diameter</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1e2433]">
                  {data.module6_reachability.non_trivial_components.map((c) => (
                    <tr key={c.component_id}>
                      <td className="py-2 pr-3">WCC #{c.component_id}</td>
                      <td className="py-2 pr-3">{c.size}</td>
                      <td className="py-2 pr-3">{c.undirected_avg_shortest_path}</td>
                      <td className="py-2">{c.diameter}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      <AdvancedSNAExtensions />
    </div>
  )
}
