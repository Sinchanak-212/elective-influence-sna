import { useEffect, useMemo, useRef, useState } from 'react'
import cytoscape, { type Core } from 'cytoscape'
import {
  Users,
  Network,
  GraduationCap,
  AlertTriangle,
  Search,
  ArrowRightLeft,
  ZoomIn,
  ZoomOut,
  Maximize2,
  RotateCcw,
} from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, CardTitle } from '../components/ui/Card'
import { StatCard } from '../components/ui/StatCard'
import { Badge } from '../components/ui/Badge'

interface FriendshipNode {
  id: string
  label: string
  student_id: string
  has_student_id: boolean
  is_respondent: boolean
  branch: string
  year: string
  influence_group: string
  friends_influenced: string
  score_range: string
  score_midpoint: number | null
  academic_outcome: string
  in_degree: number
  out_degree: number
  total_degree: number
  betweenness_centrality: number
  closeness_centrality: number
  harmonic_centrality: number
  component_id: number
  community_id: number
  community_size: number
  role: string
}

interface FriendshipEdge {
  source: string
  target: string
  frequency: string
  influenced: string
  influence_group: string
  influence_way: string
  same_department: string
  reciprocal: boolean
}

interface IndividualRecord {
  respondent_key: string
  student_id: string | null
  has_student_id: boolean
  name: string
  college: string
  branch: string
  year: string
  nominated_friend_id: string | null
  closest_friend_name: string | null
  interaction_frequency: string
  friends_influenced_selection: string
  influence_group: string
  influence_way: string
  same_department: string
  discussed_with_friends: string
  best_friend_same_elective: string
  final_score_range: string
  score_midpoint: number | null
  academic_outcome: string
}

interface GroupStat {
  group: string
  count: number
  percentage: number
  declared_scores_count: number
  mean_score_midpoint: number | null
  median_score_midpoint: number | null
  min_score_midpoint: number | null
  max_score_midpoint: number | null
}

interface FriendshipSummary {
  total_responses: number
  respondents_with_student_id: number
  missing_student_ids: number
  self_loops_excluded: number
  network_summary: {
    total_nodes: number
    respondent_nodes: number
    external_nominated_nodes: number
    directed_edges: number
    reciprocal_pairs: number
    reciprocity: number
    weakly_connected_components: number
    strongly_connected_components: number
    communities_detected: number
    non_singleton_communities: number
    community_sizes: { community_id: number; size: number }[]
    average_in_degree: number
    average_out_degree: number
    average_clustering: number
    density: number
  }
  influence_distribution: { category: string; count: number; percentage: number }[]
  influence_ways: { way: string; count: number; percentage: number }[]
  performance_by_influence_group: GroupStat[]
  performance_by_discussed_with_friends: GroupStat[]
  positive_negative_analysis: {
    positive_negative_recorded: boolean
    explanation: string
    missing_information: string
  }
  causation_note: string
  nodes: FriendshipNode[]
  edges: FriendshipEdge[]
  individual_records: IndividualRecord[]
}

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const COMMUNITY_COLORS = [
  '#8b5cf6',
  '#22d3ee',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#6366f1',
  '#14b8a6',
  '#f97316',
]

export function FriendshipAnalysis() {
  const [data, setData] = useState<FriendshipSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'network' | 'individual' | 'performance' | 'valence'>('network')
  const [search, setSearch] = useState('')
  const [influenceFilter, setInfluenceFilter] = useState('All')
  const [selectedNode, setSelectedNode] = useState<FriendshipNode | null>(null)
  const [edgeFilter, setEdgeFilter] = useState<'all' | 'incoming' | 'outgoing' | 'reciprocal'>('all')
  const [networkView, setNetworkView] = useState<'complete' | 'community'>('complete')
  const [communityFilter, setCommunityFilter] = useState<string>('all')
  const [egoMode, setEgoMode] = useState(false)
  const [nodeSearch, setNodeSearch] = useState('')

  const cyContainerRef = useRef<HTMLDivElement | null>(null)
  const cyRef = useRef<Core | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch(`${API_BASE}/api/analytics/friendship`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then((json: FriendshipSummary) => {
        if (!cancelled) {
          setData(json)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message || 'Failed to load friendship analytics')
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Build Cytoscape elements based on view mode, filters, and ego mode
  const graphElements = useMemo(() => {
    if (!data) return []

    let allowedIds = new Set(data.nodes.map((n) => n.id))
    const secondDegreeEdgeKeys = new Set<string>()

    if (egoMode && selectedNode) {
      const firstDeg = new Set<string>([selectedNode.id])
      data.edges.forEach((e) => {
        if (e.source === selectedNode.id) firstDeg.add(e.target)
        if (e.target === selectedNode.id) firstDeg.add(e.source)
      })
      const secondDeg = new Set<string>(firstDeg)
      data.edges.forEach((e) => {
        if (firstDeg.has(e.source) && !firstDeg.has(e.target)) {
          secondDeg.add(e.target)
          secondDegreeEdgeKeys.add(`${e.source}->${e.target}`)
        }
        if (firstDeg.has(e.target) && !firstDeg.has(e.source)) {
          secondDeg.add(e.source)
          secondDegreeEdgeKeys.add(`${e.source}->${e.target}`)
        }
      })
      allowedIds = secondDeg
    } else if (networkView === 'community' && communityFilter !== 'all') {
      allowedIds = new Set(
        data.nodes
          .filter((n) => String(n.community_id) === communityFilter)
          .map((n) => n.id),
      )
    }

    const allowedNodes = data.nodes.filter((n) => allowedIds.has(n.id))

    const filteredEdges = data.edges.filter((e) => {
      if (!allowedIds.has(e.source) || !allowedIds.has(e.target)) return false
      if (edgeFilter === 'reciprocal') return e.reciprocal
      if (edgeFilter === 'incoming' && selectedNode) return e.target === selectedNode.id
      if (edgeFilter === 'outgoing' && selectedNode) return e.source === selectedNode.id
      return true
    })

    const nodeEls = allowedNodes.map((n) => ({
      data: {
        id: n.id,
        label: n.label,
        color:
          networkView === 'community'
            ? COMMUNITY_COLORS[n.community_id % COMMUNITY_COLORS.length]
            : n.is_respondent
              ? '#8b5cf6'
              : '#64748b',
        size: 24 + n.in_degree * 8,
      },
    }))

    const edgeEls = filteredEdges.map((e, idx) => ({
      data: {
        id: `e-${idx}-${e.source}-${e.target}`,
        source: e.source,
        target: e.target,
        reciprocal: e.reciprocal ? 'yes' : 'no',
        secondDegree: secondDegreeEdgeKeys.has(`${e.source}->${e.target}`) ? 'yes' : 'no',
      },
    }))

    return [...nodeEls, ...edgeEls]
  }, [data, networkView, communityFilter, edgeFilter, selectedNode, egoMode])

  // Initialize / update Cytoscape instance
  useEffect(() => {
    if (activeTab !== 'network' || !cyContainerRef.current || !data) return

    const cy = cytoscape({
      container: cyContainerRef.current,
      elements: graphElements,
      style: [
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
          selector: 'node:selected',
          style: {
            'border-width': 3,
            'border-color': '#ffffff',
          },
        },
        {
          selector: 'edge',
          style: {
            width: 1.6,
            'line-color': '#64748b',
            'target-arrow-color': '#64748b',
            'target-arrow-shape': 'triangle',
            'curve-style': 'bezier',
            opacity: 0.75,
          },
        },
        {
          selector: 'edge[reciprocal = "yes"]',
          style: {
            width: 2.5,
            'line-color': '#22d3ee',
            'target-arrow-color': '#22d3ee',
            opacity: 0.95,
          },
        },
        {
          selector: 'edge[secondDegree = "yes"]',
          style: {
            'line-style': 'dashed',
            opacity: 0.65,
          },
        },
        {
          selector: '.dimmed',
          style: {
            opacity: 0.18,
          },
        },
        {
          selector: '.highlighted',
          style: {
            opacity: 1,
          },
        },
      ],
      layout: {
        name: 'cose',
        animate: false,
        padding: 30,
        nodeRepulsion: () => 4500,
      },
    })

    cy.on('tap', 'node', (evt) => {
      const id = evt.target.id()
      const found = data.nodes.find((n) => n.id === id) || null
      setSelectedNode(found)
    })

    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        setSelectedNode(null)
      }
    })

    cyRef.current = cy
    return () => {
      cy.destroy()
      cyRef.current = null
    }
  }, [activeTab, data, graphElements])

  // Highlight selected node neighborhood
  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    cy.elements().removeClass('dimmed highlighted')
    if (!selectedNode) return
    const node = cy.getElementById(selectedNode.id)
    if (node.length === 0) return
    const neighborhood = node.closedNeighborhood()
    cy.elements().not(neighborhood).addClass('dimmed')
    neighborhood.addClass('highlighted')
    node.select()
  }, [selectedNode, graphElements])

  const handleNodeSearch = () => {
    if (!data || !nodeSearch.trim()) return
    const q = nodeSearch.trim().toLowerCase()
    const match = data.nodes.find(
      (n) =>
        n.label.toLowerCase().includes(q) ||
        n.student_id.toLowerCase().includes(q) ||
        n.id.toLowerCase().includes(q),
    )
    if (match) {
      setSelectedNode(match)
      const cy = cyRef.current
      if (cy) {
        const el = cy.getElementById(match.id)
        if (el.length > 0) {
          cy.animate({ center: { eles: el }, zoom: 1.5 }, { duration: 300 })
        }
      }
    }
  }

  const resetSelection = () => {
    setSelectedNode(null)
    setEgoMode(false)
    setEdgeFilter('all')
    setCommunityFilter('all')
    setNodeSearch('')
    cyRef.current?.fit(undefined, 30)
  }

  const filteredRecords = useMemo(() => {
    if (!data) return []
    return data.individual_records.filter((r) => {
      const matchesSearch =
        !search.trim() ||
        r.name.toLowerCase().includes(search.toLowerCase()) ||
        (r.student_id || '').toLowerCase().includes(search.toLowerCase()) ||
        (r.nominated_friend_id || '').toLowerCase().includes(search.toLowerCase()) ||
        r.branch.toLowerCase().includes(search.toLowerCase())
      const matchesFilter =
        influenceFilter === 'All' || r.influence_group === influenceFilter
      return matchesSearch && matchesFilter
    })
  }, [data, search, influenceFilter])

  if (loading) {
    return (
      <div className="p-6 text-sm text-[#94a3b8]">
        Loading friendship network and influence analysis...
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="p-6 text-sm text-rose-400">
        Error loading friendship analytics: {error || 'No data'}
      </div>
    )
  }

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Friendship Network & Influence Analysis"
        description="Directed friendship nominations, peer influence patterns, and academic performance associations from the recreated friendship survey (n=26)."
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Friendship Responses"
          value={data.total_responses}
          sub={`${data.respondents_with_student_id} with Student ID, ${data.missing_student_ids} anonymous`}
          icon={<Users className="h-5 w-5 text-[#8b5cf6]" />}
        />
        <StatCard
          label="Directed Nominations"
          value={data.network_summary.directed_edges}
          sub={`${data.network_summary.total_nodes} nodes (${data.network_summary.external_nominated_nodes} external)`}
          icon={<Network className="h-5 w-5 text-[#22d3ee]" />}
        />
        <StatCard
          label="Reciprocal Friendships"
          value={data.network_summary.reciprocal_pairs}
          sub={`Reciprocity: ${(data.network_summary.reciprocity * 100).toFixed(1)}%`}
          icon={<ArrowRightLeft className="h-5 w-5 text-[#10b981]" />}
        />
        <StatCard
          label="Network Density"
          value={data.network_summary.density.toFixed(4)}
          sub={`${data.network_summary.weakly_connected_components} WCC | ${data.network_summary.non_singleton_communities} non-singleton communities`}
          icon={<GraduationCap className="h-5 w-5 text-[#f59e0b]" />}
        />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#2d3748] pb-3">
        {[
          { id: 'network', label: 'Friendship Network' },
          { id: 'individual', label: 'Individual Influence Table' },
          { id: 'performance', label: 'Influence vs Academic Performance' },
          { id: 'valence', label: 'Positive vs Negative Influence' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as typeof activeTab)}
            className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
              activeTab === tab.id
                ? 'bg-[#8b5cf6] text-white'
                : 'bg-[#1e2433] text-[#94a3b8] hover:bg-[#2d3748] hover:text-[#e2e8f0]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Interactive Cytoscape Friendship Network */}
      {activeTab === 'network' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>
                    {egoMode && selectedNode
                      ? `Ego Network: ${selectedNode.label}`
                      : networkView === 'complete'
                        ? 'Complete Friendship Network'
                        : 'Community-wise Friendship Network'}
                  </CardTitle>
                  <div className="flex rounded-lg border border-[#2d3748] bg-[#0f1117] p-0.5 text-xs">
                    <button
                      onClick={() => {
                        setNetworkView('complete')
                        setCommunityFilter('all')
                      }}
                      className={`rounded-md px-3 py-1 font-medium transition-colors ${
                        networkView === 'complete'
                          ? 'bg-[#8b5cf6] text-white'
                          : 'text-[#94a3b8] hover:text-white'
                      }`}
                    >
                      Complete Network
                    </button>
                    <button
                      onClick={() => setNetworkView('community')}
                      className={`rounded-md px-3 py-1 font-medium transition-colors ${
                        networkView === 'community'
                          ? 'bg-[#8b5cf6] text-white'
                          : 'text-[#94a3b8] hover:text-white'
                      }`}
                    >
                      Community-wise Network
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-[#94a3b8]" />
                    <input
                      value={nodeSearch}
                      onChange={(e) => setNodeSearch(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleNodeSearch()}
                      placeholder="Find student..."
                      className="w-36 rounded-lg border border-[#2d3748] bg-[#0f1117] py-1 pl-8 pr-2 text-xs text-[#e2e8f0] focus:border-[#8b5cf6] focus:outline-none"
                    />
                  </div>
                  <select
                    value={edgeFilter}
                    onChange={(e) => setEdgeFilter(e.target.value as typeof edgeFilter)}
                    className="rounded-lg border border-[#2d3748] bg-[#0f1117] px-2.5 py-1 text-xs text-[#e2e8f0]"
                  >
                    <option value="all">All Connections</option>
                    <option value="reciprocal">Reciprocal Only</option>
                    <option value="incoming" disabled={!selectedNode}>
                      Incoming (Selected)
                    </option>
                    <option value="outgoing" disabled={!selectedNode}>
                      Outgoing (Selected)
                    </option>
                  </select>
                  {networkView === 'community' && (
                    <select
                      value={communityFilter}
                      onChange={(e) => setCommunityFilter(e.target.value)}
                      className="rounded-lg border border-[#2d3748] bg-[#0f1117] px-2.5 py-1 text-xs text-[#e2e8f0]"
                    >
                      <option value="all">
                        All Communities ({data.network_summary.communities_detected})
                      </option>
                      {data.network_summary.community_sizes.map((c) => (
                        <option key={c.community_id} value={String(c.community_id)}>
                          Community {c.community_id} (n={c.size})
                        </option>
                      ))}
                    </select>
                  )}
                  {selectedNode && (
                    <button
                      onClick={() => setEgoMode((v) => !v)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                        egoMode
                          ? 'border-[#22d3ee] bg-[#22d3ee]/20 text-[#22d3ee]'
                          : 'border-[#2d3748] bg-[#161b27] text-[#cbd5e1] hover:bg-[#2d3748]'
                      }`}
                    >
                      {egoMode ? 'Exit Ego Network' : 'View Ego Network'}
                    </button>
                  )}
                </div>
              </div>
            </CardHeader>
            <div className="p-4 pt-0">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#94a3b8]">
                <div className="flex flex-wrap gap-3">
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#22d3ee]" />
                    Reciprocal edge
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#64748b]" />
                    One-way nomination
                  </span>
                  <span>Node color = community | Size = in-degree</span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => cyRef.current?.zoom(cyRef.current.zoom() * 1.2)}
                    title="Zoom in"
                    className="rounded border border-[#2d3748] bg-[#161b27] p-1.5 text-[#cbd5e1] hover:bg-[#2d3748]"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => cyRef.current?.zoom(cyRef.current.zoom() * 0.8)}
                    title="Zoom out"
                    className="rounded border border-[#2d3748] bg-[#161b27] p-1.5 text-[#cbd5e1] hover:bg-[#2d3748]"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => cyRef.current?.fit(undefined, 30)}
                    title="Fit graph"
                    className="rounded border border-[#2d3748] bg-[#161b27] p-1.5 text-[#cbd5e1] hover:bg-[#2d3748]"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={resetSelection}
                    title="Reset selection & filters"
                    className="flex items-center gap-1 rounded border border-[#2d3748] bg-[#161b27] px-2 py-1 text-[11px] text-[#cbd5e1] hover:bg-[#2d3748]"
                  >
                    <RotateCcw className="h-3 w-3" /> Reset
                  </button>
                </div>
              </div>
              <div
                ref={cyContainerRef}
                className="h-[460px] w-full rounded-lg border border-[#2d3748] bg-[#0f1117]"
              />
            </div>
          </Card>

          {/* Right Panel: Selected Node Details or Network Summary */}
          <Card>
            <CardHeader>
              <CardTitle>
                {selectedNode ? 'Selected Student Metrics' : 'Network-Level Summary'}
              </CardTitle>
            </CardHeader>
            <div className="space-y-3 p-4 pt-0 text-xs text-[#cbd5e1]">
              {selectedNode ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">{selectedNode.label}</span>
                    <Badge>{selectedNode.role}</Badge>
                  </div>
                  <p className="text-[#94a3b8]">
                    ID: <span className="font-mono text-[#e2e8f0]">{selectedNode.student_id}</span>
                  </p>
                  <p className="text-[#94a3b8]">
                    Branch: <span className="text-[#e2e8f0]">{selectedNode.branch || 'N/A'}</span>
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded bg-[#1e2433] p-2" title="Number of peers who nominated this student">
                      <p className="text-[#94a3b8]">In-Degree</p>
                      <p className="text-sm font-bold text-white">{selectedNode.in_degree}</p>
                    </div>
                    <div className="rounded bg-[#1e2433] p-2" title="Number of peers this student nominated">
                      <p className="text-[#94a3b8]">Out-Degree</p>
                      <p className="text-sm font-bold text-white">{selectedNode.out_degree}</p>
                    </div>
                    <div className="rounded bg-[#1e2433] p-2" title="Sum of in-degree and out-degree">
                      <p className="text-[#94a3b8]">Total Degree (in+out)</p>
                      <p className="text-sm font-bold text-white">{selectedNode.total_degree}</p>
                    </div>
                    <div className="rounded bg-[#1e2433] p-2" title="Greedy modularity community on undirected projection">
                      <p className="text-[#94a3b8]">Community</p>
                      <p className="text-sm font-bold text-white">
                        #{selectedNode.community_id} (n={selectedNode.community_size})
                      </p>
                    </div>
                    <div className="rounded bg-[#1e2433] p-2" title="Fraction of shortest directed paths passing through node">
                      <p className="text-[#94a3b8]">Betweenness</p>
                      <p className="text-sm font-bold text-white">{selectedNode.betweenness_centrality}</p>
                    </div>
                    <div className="rounded bg-[#1e2433] p-2" title="Sum of reciprocal shortest-path distances (suited for disconnected graphs)">
                      <p className="text-[#94a3b8]">Harmonic Centrality</p>
                      <p className="text-sm font-bold text-white">{selectedNode.harmonic_centrality}</p>
                    </div>
                  </div>
                  <div className="rounded border border-[#2d3748] bg-[#161b27] p-2.5">
                    <p className="text-[#94a3b8]">
                      Score Range: <span className="text-white">{selectedNode.score_range}</span>
                    </p>
                    <p className="text-[#94a3b8]">
                      Outcome: <span className="text-white">{selectedNode.academic_outcome}</span>
                    </p>
                    <p className="text-[#94a3b8]">
                      Influenced: <span className="text-white">{selectedNode.friends_influenced}</span>
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-[#94a3b8]">
                    Click any node in the graph to inspect its directed centrality, community, and verified academic details. Drag nodes, scroll to zoom, or pan to explore.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded bg-[#1e2433] p-2">
                      <p className="text-[#94a3b8]">Avg In/Out Degree</p>
                      <p className="text-sm font-bold text-white">{data.network_summary.average_in_degree}</p>
                    </div>
                    <div className="rounded bg-[#1e2433] p-2">
                      <p className="text-[#94a3b8]">Reciprocity</p>
                      <p className="text-sm font-bold text-white">
                        {(data.network_summary.reciprocity * 100).toFixed(1)}%
                      </p>
                    </div>
                    <div className="rounded bg-[#1e2433] p-2">
                      <p className="text-[#94a3b8]">Weakly Connected</p>
                      <p className="text-sm font-bold text-white">
                        {data.network_summary.weakly_connected_components} components
                      </p>
                    </div>
                    <div className="rounded bg-[#1e2433] p-2">
                      <p className="text-[#94a3b8]">Strongly Connected</p>
                      <p className="text-sm font-bold text-white">
                        {data.network_summary.strongly_connected_components} components
                      </p>
                    </div>
                    <div className="rounded bg-[#1e2433] p-2">
                      <p className="text-[#94a3b8]">Avg Clustering</p>
                      <p className="text-sm font-bold text-white">{data.network_summary.average_clustering}</p>
                    </div>
                    <div className="rounded bg-[#1e2433] p-2">
                      <p className="text-[#94a3b8]">Non-Singleton Comm.</p>
                      <p className="text-sm font-bold text-white">
                        {data.network_summary.non_singleton_communities} / {data.network_summary.communities_detected}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* Tab 2: Individual Influence Table */}
      {activeTab === 'individual' && (
        <Card>
          <CardHeader>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle>Individual Friend-Influence Records ({filteredRecords.length})</CardTitle>
              <div className="flex flex-wrap gap-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#94a3b8]" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search student, friend, branch..."
                    className="rounded-lg border border-[#2d3748] bg-[#0f1117] py-1.5 pl-8 pr-3 text-xs text-[#e2e8f0] focus:border-[#8b5cf6] focus:outline-none"
                  />
                </div>
                <select
                  value={influenceFilter}
                  onChange={(e) => setInfluenceFilter(e.target.value)}
                  className="rounded-lg border border-[#2d3748] bg-[#0f1117] px-3 py-1.5 text-xs text-[#e2e8f0]"
                >
                  <option value="All">All Influence Groups</option>
                  <option value="Influenced">Influenced</option>
                  <option value="Not Influenced">Not Influenced</option>
                  <option value="Not Sure">Not Sure</option>
                </select>
              </div>
            </div>
          </CardHeader>
          <div className="p-4 pt-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#2d3748] text-[#94a3b8]">
                    <th className="py-2 pr-3">Student</th>
                    <th className="py-2 pr-3">Branch</th>
                    <th className="py-2 pr-3">Nominated Friend ID</th>
                    <th className="py-2 pr-3">Closest Friend</th>
                    <th className="py-2 pr-3">Frequency</th>
                    <th className="py-2 pr-3">Influenced?</th>
                    <th className="py-2 pr-3">Influence Way</th>
                    <th className="py-2 pr-3">Score</th>
                    <th className="py-2">Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1e2433] text-[#cbd5e1]">
                  {filteredRecords.map((r) => (
                    <tr key={r.respondent_key} className="hover:bg-[#1e2433]/60">
                      <td className="py-2 pr-3">
                        <div className="font-medium text-white">{r.name}</div>
                        <div className="text-[11px] text-[#94a3b8]">
                          {r.student_id || 'Missing ID'}
                        </div>
                      </td>
                      <td className="py-2 pr-3">{r.branch}</td>
                      <td className="py-2 pr-3 font-mono text-[11px]">
                        {r.nominated_friend_id || '—'}
                      </td>
                      <td className="py-2 pr-3">{r.closest_friend_name || '—'}</td>
                      <td className="py-2 pr-3">{r.interaction_frequency}</td>
                      <td className="py-2 pr-3">
                        <Badge>{r.friends_influenced_selection}</Badge>
                      </td>
                      <td className="py-2 pr-3">{r.influence_way}</td>
                      <td className="py-2 pr-3">{r.final_score_range}</td>
                      <td className="py-2">{r.academic_outcome}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Card>
      )}

      {/* Tab 3: Influence vs Academic Performance */}
      {activeTab === 'performance' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Influence Distribution</CardTitle>
              </CardHeader>
              <div className="space-y-3 p-4 pt-0">
                {data.influence_distribution.map((item) => (
                  <div key={item.category} className="space-y-1">
                    <div className="flex justify-between text-xs text-[#cbd5e1]">
                      <span>{item.category}</span>
                      <span>
                        {item.count} ({item.percentage}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#1e2433]">
                      <div
                        className="h-2 rounded-full bg-[#8b5cf6]"
                        style={{ width: `${item.percentage}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Academic Score Midpoint by Influence Group</CardTitle>
              </CardHeader>
              <div className="space-y-3 p-4 pt-0">
                {data.performance_by_influence_group.map((g) => (
                  <div
                    key={g.group}
                    className="flex items-center justify-between rounded-lg border border-[#2d3748] bg-[#161b27] p-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-white">{g.group}</p>
                      <p className="text-[#94a3b8]">
                        n = {g.count} ({g.percentage}%) | Declared scores: {g.declared_scores_count}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-[#22d3ee]">
                        {g.mean_score_midpoint !== null ? `${g.mean_score_midpoint} avg` : 'N/A'}
                      </p>
                      <p className="text-[#94a3b8]">
                        Median: {g.median_score_midpoint ?? 'N/A'}
                      </p>
                    </div>
                  </div>
                ))}
                <p className="pt-2 text-[11px] text-[#94a3b8]">{data.causation_note}</p>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* Tab 4: Positive vs Negative Influence */}
      {activeTab === 'valence' && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-[#f59e0b]" />
              Positive vs Negative Influence Classification
            </CardTitle>
          </CardHeader>
          <div className="space-y-4 p-4 pt-0 text-xs text-[#cbd5e1]">
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4">
              <p className="font-semibold text-amber-300">
                Direct Positive/Negative Labels Not Recorded in Survey
              </p>
              <p className="mt-1 leading-relaxed text-[#e2e8f0]">
                {data.positive_negative_analysis.explanation}
              </p>
              <p className="mt-2 text-[#94a3b8]">
                <strong className="text-[#e2e8f0]">Missing information:</strong>{' '}
                {data.positive_negative_analysis.missing_information}
              </p>
            </div>
            <div>
              <h4 className="mb-2 font-semibold text-white">Recorded Ways Friends Influenced Decisions</h4>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {data.influence_ways.map((w) => (
                  <div
                    key={w.way}
                    className="flex items-center justify-between rounded-lg border border-[#2d3748] bg-[#161b27] p-3"
                  >
                    <span>{w.way}</span>
                    <Badge>
                      {w.count} ({w.percentage}%)
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Card>
      )}
    </div>
  )
}
