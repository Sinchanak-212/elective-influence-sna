import { useEffect, useMemo, useState } from 'react'
import { Users, Network, GraduationCap, AlertTriangle, Search, ArrowRightLeft } from 'lucide-react'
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
  component_id: number
  community_id: number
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
    weakly_connected_components: number
    communities_detected: number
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

  const nodePositions = useMemo(() => {
    if (!data) return new Map<string, { x: number; y: number }>()
    const map = new Map<string, { x: number; y: number }>()
    const n = data.nodes.length
    const cx = 360
    const cy = 230
    const rx = 270
    const ry = 175
    data.nodes.forEach((node, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(n, 1) - Math.PI / 2
      map.set(node.id, {
        x: cx + rx * Math.cos(angle),
        y: cy + ry * Math.sin(angle),
      })
    })
    return map
  }, [data])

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
          sub={`${data.network_summary.total_nodes} total nodes (${data.network_summary.external_nominated_nodes} external)`}
          icon={<Network className="h-5 w-5 text-[#22d3ee]" />}
        />
        <StatCard
          label="Reciprocal Friendships"
          value={data.network_summary.reciprocal_pairs}
          sub={`${data.network_summary.communities_detected} communities detected`}
          icon={<ArrowRightLeft className="h-5 w-5 text-[#10b981]" />}
        />
        <StatCard
          label="Network Density"
          value={data.network_summary.density.toFixed(4)}
          sub={`${data.network_summary.weakly_connected_components} weakly connected components`}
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

      {/* Tab 1: Friendship Network */}
      {activeTab === 'network' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Directed Friendship Nomination Graph</CardTitle>
            </CardHeader>
            <div className="p-4 pt-0">
              <div className="mb-3 flex flex-wrap gap-3 text-xs text-[#94a3b8]">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#22d3ee]" />
                  Reciprocal friendship
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#64748b]" />
                  One-way nomination
                </span>
                <span>Click any node to inspect centrality &amp; role.</span>
              </div>
              <div className="overflow-x-auto rounded-lg border border-[#2d3748] bg-[#0f1117]">
                <svg viewBox="0 0 720 460" className="h-[440px] w-full">
                  <defs>
                    <marker
                      id="arrow-oneway"
                      viewBox="0 0 10 10"
                      refX="18"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
                    </marker>
                    <marker
                      id="arrow-recip"
                      viewBox="0 0 10 10"
                      refX="18"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#22d3ee" />
                    </marker>
                  </defs>
                  {data.edges.map((e, i) => {
                    const s = nodePositions.get(e.source)
                    const t = nodePositions.get(e.target)
                    if (!s || !t) return null
                    return (
                      <line
                        key={i}
                        x1={s.x}
                        y1={s.y}
                        x2={t.x}
                        y2={t.y}
                        stroke={e.reciprocal ? '#22d3ee' : '#64748b'}
                        strokeWidth={e.reciprocal ? 2.2 : 1.2}
                        strokeOpacity={e.reciprocal ? 0.9 : 0.6}
                        markerEnd={e.reciprocal ? 'url(#arrow-recip)' : 'url(#arrow-oneway)'}
                      />
                    )
                  })}
                  {data.nodes.map((node) => {
                    const pos = nodePositions.get(node.id)
                    if (!pos) return null
                    const color = COMMUNITY_COLORS[node.community_id % COMMUNITY_COLORS.length]
                    const radius = 8 + node.in_degree * 3
                    const isSelected = selectedNode?.id === node.id
                    return (
                      <g
                        key={node.id}
                        className="cursor-pointer"
                        onClick={() => setSelectedNode(node)}
                      >
                        <circle
                          cx={pos.x}
                          cy={pos.y}
                          r={radius}
                          fill={color}
                          stroke={isSelected ? '#ffffff' : '#0f1117'}
                          strokeWidth={isSelected ? 2.5 : 1.5}
                        />
                        <text
                          x={pos.x}
                          y={pos.y + radius + 11}
                          textAnchor="middle"
                          fill="#cbd5e1"
                          fontSize="9"
                        >
                          {node.label.slice(0, 12)}
                        </text>
                      </g>
                    )
                  })}
                </svg>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Node Details &amp; Centrality</CardTitle>
            </CardHeader>
            <div className="space-y-3 p-4 pt-0 text-xs text-[#cbd5e1]">
              {selectedNode ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">{selectedNode.label}</span>
                    <Badge>{selectedNode.role}</Badge>
                  </div>
                  <p className="text-[#94a3b8]">ID: {selectedNode.student_id}</p>
                  <p className="text-[#94a3b8]">Branch: {selectedNode.branch || 'N/A'}</p>
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <div className="rounded bg-[#1e2433] p-2">
                      <p className="text-[#94a3b8]">In-Degree</p>
                      <p className="text-sm font-bold text-white">{selectedNode.in_degree}</p>
                    </div>
                    <div className="rounded bg-[#1e2433] p-2">
                      <p className="text-[#94a3b8]">Out-Degree</p>
                      <p className="text-sm font-bold text-white">{selectedNode.out_degree}</p>
                    </div>
                    <div className="rounded bg-[#1e2433] p-2">
                      <p className="text-[#94a3b8]">Betweenness</p>
                      <p className="text-sm font-bold text-white">{selectedNode.betweenness_centrality}</p>
                    </div>
                    <div className="rounded bg-[#1e2433] p-2">
                      <p className="text-[#94a3b8]">Closeness</p>
                      <p className="text-sm font-bold text-white">{selectedNode.closeness_centrality}</p>
                    </div>
                  </div>
                  <p className="pt-1 text-[#94a3b8]">
                    Score: <span className="text-white">{selectedNode.score_range}</span> | Outcome:{' '}
                    <span className="text-white">{selectedNode.academic_outcome}</span>
                  </p>
                </div>
              ) : (
                <p className="text-[#94a3b8]">
                  Select a node in the friendship graph to view its degree, centrality, community, and academic details.
                </p>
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
