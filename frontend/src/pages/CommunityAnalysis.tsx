import { useState } from 'react'
import { useApi } from '../hooks/useApi'
import { api } from '../lib/api'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, CardTitle } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { BarChart } from '../components/charts/BarChart'
import { LoadingState, ErrorState, DataUnavailableState, InterpretationNote } from '../components/ui/States'
import { formatFloat, formatPct } from '../lib/utils'

const THRESHOLDS = [0.3, 0.5, 0.6] as const

export function CommunityAnalysis() {
  const [threshold, setThreshold] = useState<number>(0.5)
  const { data, status, error } = useApi(() => api.analytics.communities(threshold), [threshold])
  const recommendation = useApi(() => api.analytics.thresholdRecommendation())

  return (
    <div>
      <PageHeader
        title="Community Analysis"
        description="Louvain and Greedy Modularity partitions of the profile-similarity graph"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#8892a4]">Threshold:</span>
            {THRESHOLDS.map(t => (
              <button
                key={t}
                onClick={() => setThreshold(t)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  threshold === t
                    ? 'bg-[#8b5cf6] text-white'
                    : 'border border-[#2d3748] text-[#8892a4] hover:text-[#e2e8f0]'
                }`}
              >
                {t === 0.5 ? '0.50 · manual primary' : t.toFixed(2)}
              </button>
            ))}
            {recommendation.data && (
              <button
                onClick={() => setThreshold(recommendation.data!.recommended_threshold)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  threshold === recommendation.data.recommended_threshold
                    ? 'bg-[#22d3ee] text-[#0b1220]'
                    : 'border border-cyan-500/40 text-cyan-300 hover:text-[#e2e8f0]'
                }`}
              >
                {recommendation.data.is_fallback ? 'Manual fallback' : 'Recommended'}{' '}
                {recommendation.data.recommended_threshold.toFixed(2)}
              </button>
            )}
          </div>
        }
      />

      <p className="mb-4 text-xs text-[#8892a4]">
        Community sizes partition anonymized engineering response cases. Missing source IDs mean distinct people cannot be verified; these are profile-similarity groups, not observed social groups.
      </p>

      {recommendation.status === 'error' && (
        <ErrorState message={recommendation.error ?? 'Failed to load the recommended threshold'} />
      )}
      {status === 'loading' || status === 'idle' ? (
        <LoadingState />
      ) : status === 'unavailable' ? (
        <DataUnavailableState />
      ) : status === 'error' ? (
        <ErrorState message={error ?? 'Failed to load communities'} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {data!.algorithms.map(algo => (
              <Card key={algo.algorithm}>
                <CardHeader>
                  <CardTitle>{algo.algorithm} algorithm</CardTitle>
                  <span className="text-xs text-[#8892a4]">
                    {algo.community_count} communities · modularity {formatFloat(algo.weighted_modularity)}
                  </span>
                </CardHeader>
                <BarChart
                  data={algo.communities.map(c => ({ name: `C${c.community_id}`, value: c.size }))}
                  color="#8b5cf6"
                  height={160}
                />
                <div className="mt-3 space-y-2">
                  {algo.communities.map(c => (
                    <div key={c.community_id} className="flex items-center justify-between rounded-lg border border-[#2d3748] px-3 py-2">
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-mono text-[#22d3ee]">C{c.community_id}</span>
                        <span className="text-xs text-[#8892a4]">{c.size} response cases</span>
                        <Badge variant="purple">{c.dominant_subject}</Badge>
                        <Badge variant="indigo">{c.dominant_branch}</Badge>
                      </div>
                      <div className="text-right text-xs text-[#8892a4]">
                        <div>Subject share: {formatPct(c.dominant_subject_share != null ? c.dominant_subject_share * 100 : null)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            ))}
          </div>

          {data!.seed_stability && (
            <Card className="mt-4">
              <CardHeader><CardTitle>Louvain seed stability · 50 runs</CardTitle></CardHeader>
              <p className="mb-3 text-xs text-[#8892a4]">
                Seed 42 is retained as the reference partition. Quantiles summarize pairwise agreement and run-to-run variation at this fixed threshold; Greedy Modularity remains a separate algorithm comparison, not independent validation.
              </p>
              <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
                <Metric label="Louvain runs" value={data!.seed_stability.seed_count} />
                <Metric label="Pairwise comparisons" value={data!.seed_stability.pairwise_comparison_count} />
                <Metric label="Reference seed" value={data!.seed_stability.reference_seed} />
                <Metric label="Threshold" value={data!.seed_stability.threshold.toFixed(2)} />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-xs">
                  <thead><tr className="border-b border-[#2d3748] text-[#8892a4]"><th className="py-2 text-left">Measure</th>{['min', 'q10', 'median', 'q90', 'max'].map(q => <th key={q} className="text-right">{q}</th>)}</tr></thead>
                  <tbody>
                    {[
                      ['Pairwise ARI', data!.seed_stability.pairwise_ari, true],
                      ['Pairwise NMI', data!.seed_stability.pairwise_nmi, true],
                      ['Louvain modularity', data!.seed_stability.modularity, true],
                      ['Community count', data!.seed_stability.community_count, false],
                      ['Smallest community size', data!.seed_stability.smallest_community_size, false],
                      ['Largest community size', data!.seed_stability.largest_community_size, false],
                    ].map(([label, values]) => <tr key={String(label)} className="border-b border-[#2d3748]/50"><td className="py-2 text-[#e2e8f0]">{String(label)}</td>{['min', 'q10', 'median', 'q90', 'max'].map(q => <td key={q} className="text-right font-mono text-[#8892a4]">{formatFloat((values as Record<string, number | null>)[q])}</td>)}</tr>)}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-[#8892a4]">These are algorithmic partitions of profile-similarity graphs, not social groups. Seed variability describes sensitivity to the Louvain random seed.</p>
            </Card>
          )}

          {/* Attribute mixing */}
          <Card className="mt-4">
            <CardHeader><CardTitle>Attribute Mixing</CardTitle></CardHeader>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#2d3748] text-[#8892a4]">
                  <th className="pb-2 text-left font-semibold">Attribute</th>
                  <th className="pb-2 text-right font-semibold">Matching Edge Fraction</th>
                  <th className="pb-2 text-right font-semibold">Weighted Assortativity</th>
                  <th className="pb-2 text-center font-semibold">Defined</th>
                </tr>
              </thead>
              <tbody>
                {data!.attribute_mixing.map(m => (
                  <tr key={m.attribute} className="border-b border-[#2d3748]/50">
                    <td className="py-1.5 text-[#e2e8f0]">{m.attribute}</td>
                    <td className="py-1.5 text-right text-[#8892a4]">{formatFloat(m.matching_edge_fraction)}</td>
                    <td className="py-1.5 text-right text-[#8892a4]">{formatFloat(m.weighted_categorical_assortativity)}</td>
                    <td className="py-1.5 text-center">
                      <Badge variant={m.assortativity_defined ? 'green' : 'red'}>
                        {m.assortativity_defined ? 'Yes' : 'No'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <InterpretationNote note={data!.interpretation_note} />
        </>
      )}
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-lg border border-[#2d3748] px-3 py-2"><p className="text-[11px] text-[#8892a4]">{label}</p><p className="mt-1 text-sm font-semibold text-[#e2e8f0]">{value}</p></div>
}
