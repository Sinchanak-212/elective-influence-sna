import { useEffect, useMemo, useState } from 'react'
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts'
import { Card, CardHeader, CardTitle } from '../ui/Card'
import { Badge } from '../ui/Badge'
import { SimpleCyGraph } from './SimpleCyGraph'

type ExtTab = 'kcore' | 'linkpred' | 'motifs' | 'equivalence' | 'robustness'

interface KCoreData {
  graph_scope: string
  node_count: number
  edge_count: number
  max_core: number
  selected_k: number
  cores: { k: number; nodes: number; edges: number; node_ids: string[] }[]
  nodes: {
    node_id: string
    label: string
    branch: string
    is_respondent: boolean
    core_number: number
    degree_undirected: number
    in_selected_core: boolean
  }[]
  edges: { source: string; target: string }[]
  interpretation: string
}

interface LinkPredData {
  algorithm: string
  graph_scope: string
  total_unconnected_pairs: number
  positive_score_pairs: number
  predictions: {
    source: string
    source_label: string
    target: string
    target_label: string
    score: number
    common_neighbors_count: number
    is_hypothetical: boolean
  }[]
  existing_edges: { source: string; target: string; is_hypothetical: boolean }[]
  nodes: { node_id: string; label: string; branch: string; is_respondent: boolean; degree: number }[]
  disclaimer: string
}

interface MotifsData {
  graph_scope: string
  total_triads: number
  connected_triads: number
  non_trivial_triads: number
  dyad_census: { mut: number; asym: number; null: number }
  observed_motifs: {
    code: string
    name: string
    description: string
    count: number
    percentage: number
    observed: boolean
  }[]
  all_triad_classes: {
    code: string
    name: string
    description: string
    count: number
    percentage: number
    observed: boolean
  }[]
  sparsity_note: string
}

interface EquivalenceData {
  graph_scope: string
  n_clusters: number
  nodes: {
    node_id: string
    label: string
    branch: string
    is_respondent: boolean
    cluster_id: number
    in_degree: number
    out_degree: number
    is_isolate: boolean
  }[]
  clusters: {
    cluster_id: number
    size: number
    members: string[]
    member_ids: string[]
    avg_in_degree: number
    avg_out_degree: number
  }[]
  similarity_matrix: {
    labels: string[]
    node_ids: string[]
    matrix: number[][]
  }
  interpretation: string
}

interface RobustnessPoint {
  removed_pct: number
  remaining_nodes: number
  remaining_edges: number
  num_components: number
  lcc_size: number
  lcc_ratio: number
  density: number
  isolated_nodes: number
  avg_degree: number
  global_efficiency: number
}

interface RobustnessData {
  graph_scope: string
  seed: number
  recalculation_method: string
  initial_state: RobustnessPoint
  strategies: {
    random_node: RobustnessPoint[]
    targeted_degree: RobustnessPoint[]
    targeted_betweenness: RobustnessPoint[]
    targeted_harmonic: RobustnessPoint[]
    random_edge: RobustnessPoint[]
  }
  interpretation: string
}

const CORE_COLORS = ['#94a3b8', '#3b82f6', '#10b981', '#f59e0b', '#ef4444']

export function AdvancedSNAExtensions() {
  const [activeTab, setActiveTab] = useState<ExtTab>('kcore')

  // K-Core state
  const [selectedK, setSelectedK] = useState<number>(1)
  const [kCoreData, setKCoreData] = useState<KCoreData | null>(null)
  const [kCoreLoading, setKCoreLoading] = useState(false)

  // Link Prediction state
  const [lpAlgorithm, setLpAlgorithm] = useState<string>('common_neighbors')
  const [lpData, setLpData] = useState<LinkPredData | null>(null)
  const [lpLoading, setLpLoading] = useState(false)

  // Motifs state
  const [motifsData, setMotifsData] = useState<MotifsData | null>(null)
  const [motifsLoading, setMotifsLoading] = useState(false)

  // Structural Equivalence state
  const [nClusters, setNClusters] = useState<number>(4)
  const [eqData, setEqData] = useState<EquivalenceData | null>(null)
  const [eqLoading, setEqLoading] = useState(false)

  // Robustness state
  const [robSeed, setRobSeed] = useState<number>(42)
  const [robData, setRobData] = useState<RobustnessData | null>(null)
  const [robLoading, setRobLoading] = useState(false)

  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (activeTab === 'kcore') {
      setKCoreLoading(true)
      setError(null)
      fetch(`/api/analytics/advanced-sna/k-core?k=${selectedK}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then(setKCoreData)
        .catch((e) => setError(e.message))
        .finally(() => setKCoreLoading(false))
    }
  }, [activeTab, selectedK])

  useEffect(() => {
    if (activeTab === 'linkpred') {
      setLpLoading(true)
      setError(null)
      fetch(`/api/analytics/advanced-sna/link-prediction?algorithm=${lpAlgorithm}&top_n=12`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then(setLpData)
        .catch((e) => setError(e.message))
        .finally(() => setLpLoading(false))
    }
  }, [activeTab, lpAlgorithm])

  useEffect(() => {
    if (activeTab === 'motifs' && !motifsData) {
      setMotifsLoading(true)
      setError(null)
      fetch('/api/analytics/advanced-sna/motifs')
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then(setMotifsData)
        .catch((e) => setError(e.message))
        .finally(() => setMotifsLoading(false))
    }
  }, [activeTab, motifsData])

  useEffect(() => {
    if (activeTab === 'equivalence') {
      setEqLoading(true)
      setError(null)
      fetch(`/api/analytics/advanced-sna/structural-equivalence?n_clusters=${nClusters}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then(setEqData)
        .catch((e) => setError(e.message))
        .finally(() => setEqLoading(false))
    }
  }, [activeTab, nClusters])

  useEffect(() => {
    if (activeTab === 'robustness') {
      setRobLoading(true)
      setError(null)
      fetch(`/api/analytics/advanced-sna/robustness?seed=${robSeed}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then(setRobData)
        .catch((e) => setError(e.message))
        .finally(() => setRobLoading(false))
    }
  }, [activeTab, robSeed])

  const kCoreElements = useMemo(() => {
    if (!kCoreData) return []
    const nodes = kCoreData.nodes.map((n) => ({
      data: {
        id: n.node_id,
        label: n.label,
        color: CORE_COLORS[Math.min(n.core_number, CORE_COLORS.length - 1)],
        size: n.in_selected_core ? 32 : 20,
        opacity: n.in_selected_core ? 1 : 0.45,
      },
    }))
    const edges = kCoreData.edges.map((e, idx) => ({
      data: {
        id: `kc-${idx}`,
        source: e.source,
        target: e.target,
        color: '#64748b',
        width: 1.5,
      },
    }))
    return [...nodes, ...edges]
  }, [kCoreData])

  const linkPredElements = useMemo(() => {
    if (!lpData) return []
    const nodes = lpData.nodes.map((n) => ({
      data: {
        id: n.node_id,
        label: n.label,
        color: n.is_respondent ? '#3b82f6' : '#94a3b8',
        size: 24,
      },
    }))
    const existing = lpData.existing_edges.map((e, idx) => ({
      data: {
        id: `ex-${idx}`,
        source: e.source,
        target: e.target,
        color: '#475569',
        width: 2,
      },
    }))
    const predicted = lpData.predictions
      .filter((p) => p.score > 0)
      .slice(0, 8)
      .map((p, idx) => ({
        data: {
          id: `pred-${idx}`,
          source: p.source,
          target: p.target,
          color: '#f59e0b',
          width: 2,
          dashed: true,
        },
      }))
    return [...nodes, ...existing, ...predicted]
  }, [lpData])

  const robustnessChartData = useMemo(() => {
    if (!robData) return []
    const s = robData.strategies
    return s.random_node.map((pt, idx) => ({
      removed_pct: pt.removed_pct,
      random_node: pt.lcc_ratio,
      targeted_degree: s.targeted_degree[idx]?.lcc_ratio ?? null,
      targeted_betweenness: s.targeted_betweenness[idx]?.lcc_ratio ?? null,
      targeted_harmonic: s.targeted_harmonic[idx]?.lcc_ratio ?? null,
    }))
  }, [robData])

  const tabs: { id: ExtTab; label: string }[] = [
    { id: 'kcore', label: '7. K-Core Decomposition' },
    { id: 'linkpred', label: '8. Link Prediction' },
    { id: 'motifs', label: '9. Network Motifs' },
    { id: 'equivalence', label: '10. Structural Equivalence' },
    { id: 'robustness', label: '11. Robustness & Resilience' },
  ]

  return (
    <div className="space-y-6 pt-4 border-t border-slate-200 dark:border-slate-800">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Extended Structural &amp; Simulation Modules
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Five complementary SNA modules operating on the validated friendship network without modifying raw survey data.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              activeTab === t.id
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-sm">
          Failed to load module data: {error}
        </div>
      )}

      {/* Module 7: K-Core Decomposition */}
      {activeTab === 'kcore' && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>Module 7: K-Core Decomposition</CardTitle>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Research Question: Which students form the most structurally embedded cohesive subgraphs when directionality is ignored?
                </p>
              </div>
              <Badge variant="cyan">Observed Network (Undirected Projection)</Badge>
            </div>
          </CardHeader>
          <div className="p-4 pt-0 space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              A <strong>k-core</strong> is a maximal subgraph in which every node has at least <em>k</em> connections to other nodes within that subgraph.
              Directionality is ignored for standard k-core decomposition.
            </p>

            {kCoreLoading && <p className="text-sm text-slate-500">Computing k-core decomposition...</p>}

            {kCoreData && (
              <>
                <div className="flex flex-wrap items-center gap-4">
                  <label className="text-sm font-medium text-slate-700 dark:text-slate-300 flex items-center gap-2">
                    Highlight k-core:
                    <select
                      value={selectedK}
                      onChange={(e) => setSelectedK(Number(e.target.value))}
                      className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-sm"
                    >
                      {kCoreData.cores.map((c) => (
                        <option key={c.k} value={c.k}>
                          k = {c.k} ({c.nodes} nodes, {c.edges} edges)
                        </option>
                      ))}
                    </select>
                  </label>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Max Core Number: <strong>{kCoreData.max_core}</strong> | Scope: {kCoreData.graph_scope}
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="h-72 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                    <SimpleCyGraph elements={kCoreElements} />
                  </div>
                  <div className="max-h-72 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 dark:bg-slate-800/70 sticky top-0">
                        <tr>
                          <th className="p-2">Student</th>
                          <th className="p-2">Core (k)</th>
                          <th className="p-2">Undir. Degree</th>
                          <th className="p-2">In Selected Core</th>
                        </tr>
                      </thead>
                      <tbody>
                        {kCoreData.nodes.map((n) => (
                          <tr key={n.node_id} className="border-t border-slate-100 dark:border-slate-800">
                            <td className="p-2 font-medium">{n.label}</td>
                            <td className="p-2">{n.core_number}</td>
                            <td className="p-2">{n.degree_undirected}</td>
                            <td className="p-2">{n.in_selected_core ? 'Yes' : 'No'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                  <p><strong>Interpretation:</strong> {kCoreData.interpretation}</p>
                  <p><strong>Limitations:</strong> Undirected projection ignores who nominated whom; sparse survey coverage limits maximum core depth.</p>
                </div>
              </>
            )}
          </div>
        </Card>
      )}

      {/* Module 8: Link Prediction */}
      {activeTab === 'linkpred' && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>Module 8: Structural Link Prediction</CardTitle>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Research Question: Which currently unconnected student pairs share the strongest structural proximity?
                </p>
              </div>
              <Badge variant="amber">Hypothetical Structural Predictions</Badge>
            </div>
          </CardHeader>
          <div className="p-4 pt-0 space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Link prediction scores unconnected pairs using local neighborhood topology on the undirected projection.
              Existing edges and self-pairs are excluded.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <label className="text-sm font-medium text-slate-700 dark:text-slate-300 flex items-center gap-2">
                Algorithm:
                <select
                  value={lpAlgorithm}
                  onChange={(e) => setLpAlgorithm(e.target.value)}
                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-sm"
                >
                  <option value="common_neighbors">Common Neighbours</option>
                  <option value="jaccard">Jaccard Coefficient</option>
                  <option value="adamic_adar">Adamic–Adar Index</option>
                  <option value="preferential_attachment">Preferential Attachment</option>
                </select>
              </label>
              {lpData && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {lpData.positive_score_pairs} of {lpData.total_unconnected_pairs} unconnected pairs have score &gt; 0
                </span>
              )}
            </div>

            {lpLoading && <p className="text-sm text-slate-500">Computing link prediction scores...</p>}

            {lpData && (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="h-72 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                    <SimpleCyGraph elements={linkPredElements} />
                  </div>
                  <div className="max-h-72 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 dark:bg-slate-800/70 sticky top-0">
                        <tr>
                          <th className="p-2">Candidate Pair (Hypothetical)</th>
                          <th className="p-2">Score</th>
                          <th className="p-2">Common Neighbours</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lpData.predictions.map((p, idx) => (
                          <tr key={idx} className="border-t border-slate-100 dark:border-slate-800">
                            <td className="p-2 font-medium">{p.source_label} — {p.target_label}</td>
                            <td className="p-2">{p.score}</td>
                            <td className="p-2">{p.common_neighbors_count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                  <p><strong>Important Disclaimer:</strong> {lpData.disclaimer}</p>
                  <p><strong>Visual Legend:</strong> Solid slate edges = observed friendships; dashed amber edges = top hypothetical candidate pairs.</p>
                </div>
              </>
            )}
          </div>
        </Card>
      )}

      {/* Module 9: Network Motifs */}
      {activeTab === 'motifs' && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>Module 9: Network Motif Analysis (Directed Triad Census)</CardTitle>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Research Question: What recurring 3-node directed connection patterns appear in the friendship network?
                </p>
              </div>
              <Badge variant="cyan">Observed Directed Graph</Badge>
            </div>
          </CardHeader>
          <div className="p-4 pt-0 space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              The <strong>MAN triad census</strong> classifies all 3-node subgraphs into 16 directed isomorphism classes.
              This differs from undirected triadic closure/transitivity by preserving nomination directionality.
            </p>

            {motifsLoading && <p className="text-sm text-slate-500">Computing directed triad census...</p>}

            {motifsData && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60">
                    <div className="text-lg font-bold">{motifsData.total_triads}</div>
                    <div className="text-xs text-slate-500">Total Triads</div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60">
                    <div className="text-lg font-bold">{motifsData.connected_triads}</div>
                    <div className="text-xs text-slate-500">Non-Empty Triads</div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60">
                    <div className="text-lg font-bold">{motifsData.dyad_census.mut}</div>
                    <div className="text-xs text-slate-500">Mutual Dyads</div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60">
                    <div className="text-lg font-bold">{motifsData.dyad_census.asym}</div>
                    <div className="text-xs text-slate-500">Asymmetric Dyads</div>
                  </div>
                </div>

                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={motifsData.observed_motifs.filter((m) => m.code !== '003')}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="code" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Bar dataKey="count" name="Observed Count" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="max-h-56 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800/70 sticky top-0">
                      <tr>
                        <th className="p-2">Code</th>
                        <th className="p-2">Pattern</th>
                        <th className="p-2">Count</th>
                        <th className="p-2">Description</th>
                      </tr>
                    </thead>
                    <tbody>
                      {motifsData.all_triad_classes.map((c) => (
                        <tr key={c.code} className="border-t border-slate-100 dark:border-slate-800">
                          <td className="p-2 font-mono">{c.code}</td>
                          <td className="p-2 font-medium">{c.name}</td>
                          <td className="p-2">{c.count}</td>
                          <td className="p-2 text-slate-500 dark:text-slate-400">{c.description}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-600 dark:text-slate-300">
                  <strong>Sparsity &amp; Interpretation:</strong> {motifsData.sparsity_note}
                </div>
              </>
            )}
          </div>
        </Card>
      )}

      {/* Module 10: Structural Equivalence */}
      {activeTab === 'equivalence' && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>Module 10: Structural Equivalence &amp; Role Analysis</CardTitle>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Research Question: Which students occupy similar structural positions regardless of direct friendship ties?
                </p>
              </div>
              <Badge variant="cyan">Observed Directed Adjacency Profiles</Badge>
            </div>
          </CardHeader>
          <div className="p-4 pt-0 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-sm font-medium text-slate-700 dark:text-slate-300 flex items-center gap-2">
                Hierarchical Clusters:
                <select
                  value={nClusters}
                  onChange={(e) => setNClusters(Number(e.target.value))}
                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-sm"
                >
                  {[2, 3, 4, 5, 6].map((k) => (
                    <option key={k} value={k}>
                      {k} clusters
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {eqLoading && <p className="text-sm text-slate-500">Computing structural equivalence...</p>}

            {eqData && (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {eqData.clusters.map((cl) => (
                    <div key={cl.cluster_id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-semibold text-sm">Role Cluster {cl.cluster_id}</span>
                        <span className="text-xs text-slate-500">{cl.size} students</span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                        Avg In-Degree: {cl.avg_in_degree} | Avg Out-Degree: {cl.avg_out_degree}
                      </p>
                      <p className="text-xs text-slate-700 dark:text-slate-300 truncate" title={cl.members.join(', ')}>
                        {cl.members.join(', ')}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="max-h-60 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800/70 sticky top-0">
                      <tr>
                        <th className="p-2">Student</th>
                        <th className="p-2">Cluster</th>
                        <th className="p-2">In-Degree</th>
                        <th className="p-2">Out-Degree</th>
                        <th className="p-2">Isolate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {eqData.nodes.map((n) => (
                        <tr key={n.node_id} className="border-t border-slate-100 dark:border-slate-800">
                          <td className="p-2 font-medium">{n.label}</td>
                          <td className="p-2">Cluster {n.cluster_id}</td>
                          <td className="p-2">{n.in_degree}</td>
                          <td className="p-2">{n.out_degree}</td>
                          <td className="p-2">{n.is_isolate ? 'Yes' : 'No'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-600 dark:text-slate-300">
                  <strong>Interpretation:</strong> {eqData.interpretation}
                </div>
              </>
            )}
          </div>
        </Card>
      )}

      {/* Module 11: Network Robustness & Resilience */}
      {activeTab === 'robustness' && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>Module 11: Network Robustness &amp; Resilience</CardTitle>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Research Question: How rapidly does network connectivity collapse under random vs. targeted node/edge removal?
                </p>
              </div>
              <Badge variant="amber">Simulation on Temporary Copies</Badge>
            </div>
          </CardHeader>
          <div className="p-4 pt-0 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-sm font-medium text-slate-700 dark:text-slate-300 flex items-center gap-2">
                Random Seed:
                <select
                  value={robSeed}
                  onChange={(e) => setRobSeed(Number(e.target.value))}
                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-sm"
                >
                  {[42, 7, 123, 2026].map((s) => (
                    <option key={s} value={s}>
                      Seed {s}
                    </option>
                  ))}
                </select>
              </label>
              {robData && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {robData.recalculation_method}
                </span>
              )}
            </div>

            {robLoading && <p className="text-sm text-slate-500">Running robustness simulations...</p>}

            {robData && (
              <>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={robustnessChartData}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="removed_pct" unit="%" tick={{ fontSize: 12 }} />
                      <YAxis domain={[0, 1]} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Legend />
                      <Line type="monotone" dataKey="random_node" name="Random Node" stroke="#64748b" dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey="targeted_degree" name="Targeted (Degree)" stroke="#ef4444" dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey="targeted_betweenness" name="Targeted (Betweenness)" stroke="#f59e0b" dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey="targeted_harmonic" name="Targeted (Harmonic)" stroke="#3b82f6" dot={false} strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                  <p><strong>Interpretation:</strong> {robData.interpretation}</p>
                  <p><strong>Safeguard:</strong> {robData.graph_scope}</p>
                </div>
              </>
            )}
          </div>
        </Card>
      )}
    </div>
  )
}
