import { useState } from 'react'
import { useApi } from '../hooks/useApi'
import { api } from '../lib/api'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, CardTitle } from '../components/ui/Card'
import { StatCard } from '../components/ui/StatCard'
import { NetworkGraph } from '../components/network/NetworkGraph'
import { LoadingState, ErrorState, DataUnavailableState, InterpretationNote, UnverifiedNote } from '../components/ui/States'
import { formatFloat } from '../lib/utils'
import { Network, GitBranch, Zap, Layers } from 'lucide-react'

const THRESHOLDS = [0.3, 0.5, 0.6] as const

export function NetworkExplorer() {
  const [manualThreshold, setManualThreshold] = useState<number | null>(null)
  const recommendation = useApi(() => api.analytics.thresholdRecommendation())
  const threshold = manualThreshold
    ?? recommendation.data?.recommended_threshold
    ?? 0.5
  const waitingForAuto = manualThreshold === null
    && (recommendation.status === 'idle' || recommendation.status === 'loading')
  const { data, status, error } = useApi(
    () => api.analytics.network(threshold),
    [threshold],
    !waitingForAuto,
  )
  const hasCurrentNetwork = data?.threshold === threshold

  return (
    <div>
      <PageHeader
        title="Profile Similarity Network"
        description="Weighted elective-profile similarity between response cases at configurable thresholds"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#2d3748] px-2 py-1.5">
              <label htmlFor="network-threshold" className="text-xs text-[#8892a4]">
                Threshold
              </label>
              <span className="min-w-[5.5rem] font-mono text-sm text-[#e2e8f0]">
                {recommendation.data
                  ? `${threshold.toFixed(2)}${manualThreshold === null
                    ? recommendation.data.is_fallback ? ' (Fallback)' : ' (Auto)'
                    : ' (Manual)'}`
                  : manualThreshold === null ? 'Auto…' : `${threshold.toFixed(2)} (Manual)`}
              </span>
              {(recommendation.data || manualThreshold !== null) && (
                <input
                  id="network-threshold"
                  aria-label="Similarity threshold"
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={threshold}
                  onChange={event => setManualThreshold(Number(event.currentTarget.value))}
                  className="w-28 accent-[#8b5cf6] sm:w-36"
                />
              )}
              <button
                type="button"
                title={`Reset to automatic recommendation${recommendation.data ? ` (${recommendation.data.recommended_threshold.toFixed(2)})` : ''}`}
                onClick={() => setManualThreshold(null)}
                disabled={!recommendation.data}
                aria-pressed={manualThreshold === null}
                className={`rounded-md px-2 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  manualThreshold === null
                    ? 'bg-[#22d3ee] text-[#0b1220]'
                    : 'border border-cyan-500/40 text-cyan-300 hover:text-[#e2e8f0]'
                }`}
              >
                Auto
              </button>
            </div>
            {THRESHOLDS.map(t => (
              <button
                key={t}
                onClick={() => setManualThreshold(t)}
                aria-pressed={manualThreshold === t}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  manualThreshold === t
                    ? 'bg-[#8b5cf6] text-white'
                    : 'border border-[#2d3748] text-[#8892a4] hover:text-[#e2e8f0]'
                }`}
              >
                {t === 0.5 ? '0.50 · manual primary' : t.toFixed(2)}
              </button>
            ))}
          </div>
        }
      />

      <UnverifiedNote note="This is a weighted elective-profile similarity network. Nodes are anonymized response cases because distinct people cannot be confirmed for records with missing source IDs. Edges represent profile similarity, not observed friendships or proven social influence." />

      {recommendation.status === 'error' && (
        <ErrorState message={recommendation.error ?? 'Failed to load the recommended threshold'} />
      )}
      {waitingForAuto ? (
        <LoadingState message="Calculating the automatic threshold…" />
      ) : status === 'loading' || status === 'idle' || !hasCurrentNetwork ? (
        <LoadingState message="Building network…" />
      ) : status === 'unavailable' ? (
        <DataUnavailableState />
      ) : status === 'error' ? (
        <ErrorState message={error ?? 'Failed to load network'} />
      ) : (
        <>
          {/* KPIs */}
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            <StatCard label="Nodes" value={data!.graph_summary.node_count} icon={<Network className="h-4 w-4" />} accent="purple" />
            <StatCard label="Edges" value={data!.graph_summary.edge_count} icon={<Zap className="h-4 w-4" />} accent="indigo" />
            <StatCard label="Density" value={formatFloat(data!.graph_summary.density)} icon={<Layers className="h-4 w-4" />} accent="cyan" />
            <StatCard label="Components" value={data!.graph_summary.connected_component_count} icon={<GitBranch className="h-4 w-4" />} accent="green" />
            <StatCard label="Largest Component" value={data!.graph_summary.largest_component_size} sub="nodes" accent="amber" />
            <StatCard label="Isolated" value={data!.graph_summary.isolated_node_count} sub="nodes" accent="indigo" />
          </div>

          {/* Graph */}
          <Card className="mb-4">
            <CardHeader>
              <CardTitle>Weighted elective-profile similarity graph — threshold {threshold.toFixed(2)}</CardTitle>
              <span className="text-xs text-[#8892a4]">
                {manualThreshold === null && recommendation.data?.is_fallback
                  ? 'Selector fallback · '
                  : manualThreshold === null && recommendation.data?.recommended_threshold === threshold
                    ? 'Automatic recommendation · '
                    : manualThreshold === 0.5
                      ? 'Manual primary threshold · '
                      : manualThreshold !== null
                        ? 'Manual threshold · '
                        : 'Manual primary fallback · '}
                Node size = degree centrality · Color = Louvain community
              </span>
            </CardHeader>
            <NetworkGraph nodes={data!.nodes} edges={data!.edges} threshold={threshold} height={620} />
          </Card>

          {/* Node table */}
          <Card>
            <CardHeader><CardTitle>Node Metrics</CardTitle></CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#2d3748] text-[#8892a4]">
                    <th className="pb-2 text-left font-semibold">Response case</th>
                    <th className="pb-2 text-left font-semibold">Branch</th>
                    <th className="pb-2 text-left font-semibold">Year</th>
                    <th className="pb-2 text-left font-semibold">Subject</th>
                    <th className="pb-2 text-left font-semibold">Louvain community</th>
                    <th className="pb-2 text-right font-semibold">Degree</th>
                    <th className="pb-2 text-right font-semibold">Degree Centrality</th>
                    <th className="pb-2 text-right font-semibold">Betweenness</th>
                    <th className="pb-2 text-right font-semibold">Closeness</th>
                  </tr>
                </thead>
                <tbody>
                  {data!.nodes.map(n => (
                    <tr key={n.id} className="border-b border-[#2d3748]/50 hover:bg-[#2d3748]/30">
                      <td className="py-1.5 font-mono text-[#22d3ee]">{n.id}</td>
                      <td className="py-1.5 text-[#e2e8f0]">{n.branch}</td>
                      <td className="py-1.5 text-[#8892a4]">{n.year}</td>
                      <td className="py-1.5 text-[#8892a4]">{n.preferred_subject_category}</td>
                      <td className="py-1.5 text-[#8892a4]">{n.community_ids.Louvain}</td>
                      <td className="py-1.5 text-right text-[#e2e8f0]">{n.metrics.degree}</td>
                      <td className="py-1.5 text-right text-[#8892a4]">{formatFloat(n.metrics.degree_centrality)}</td>
                      <td className="py-1.5 text-right text-[#8892a4]">{formatFloat(n.metrics.betweenness_centrality)}</td>
                      <td className="py-1.5 text-right text-[#8892a4]">{formatFloat(n.metrics.closeness_centrality)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <InterpretationNote note={data!.interpretation_note} />
        </>
      )}
    </div>
  )
}
