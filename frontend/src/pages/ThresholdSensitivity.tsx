import { useApi } from '../hooks/useApi'
import { api } from '../lib/api'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, CardTitle } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { LineChart } from '../components/charts/LineChart'
import { LoadingState, ErrorState, DataUnavailableState, InterpretationNote } from '../components/ui/States'
import { formatFloat } from '../lib/utils'

export function ThresholdSensitivity() {
  const { data, status, error } = useApi(() => api.analytics.thresholdSensitivity())
  const recommendation = useApi(() => api.analytics.thresholdRecommendation())

  return (
    <div>
      <PageHeader
        title="Threshold Sensitivity"
        description="Fixed manual comparisons and a data-driven recommendation from observed profile-similarity scores"
      />
      <p className="mb-4 text-xs text-[#8892a4]">
        Graph nodes are anonymized response cases, not verified distinct people. Threshold results describe profile similarity, not friendship or social influence.
      </p>

      {status === 'loading' || status === 'idle' ? (
        <LoadingState />
      ) : status === 'unavailable' ? (
        <DataUnavailableState />
      ) : status === 'error' ? (
        <ErrorState message={error ?? 'Failed'} />
      ) : (
        <>
          <Card className="mb-4">
            <CardHeader>
              <CardTitle>Automatic Threshold Recommendation</CardTitle>
              {recommendation.data && (
                <Badge variant={recommendation.data.is_fallback ? 'amber' : 'green'}>
                  {recommendation.data.is_fallback ? 'Manual fallback' : 'Automatic'}
                </Badge>
              )}
            </CardHeader>
            {recommendation.status === 'loading' || recommendation.status === 'idle' ? (
              <p className="text-sm text-[#8892a4]">Evaluating observed pairwise similarity scores…</p>
            ) : recommendation.status === 'unavailable' ? (
              <p className="text-sm text-[#8892a4]">Recommendation is unavailable because research data is not available on this instance.</p>
            ) : recommendation.status === 'error' ? (
              <ErrorState message={recommendation.error ?? 'Failed to load threshold recommendation'} />
            ) : (
              <>
                <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <p className="text-2xl font-bold text-[#22d3ee]">
                    {recommendation.data!.recommended_threshold.toFixed(2)}
                  </p>
                  <p className="text-xs text-[#8892a4]">
                    {recommendation.data!.is_fallback
                      ? `The manual primary threshold (${recommendation.data!.manual_primary_threshold.toFixed(2)}) is used because no positive similarity scores were observed.`
                      : `Selected from observed positive scores to target average degree ${recommendation.data!.target_average_degree.toFixed(1)}; manual primary remains ${recommendation.data!.manual_primary_threshold.toFixed(2)}.`}
                  </p>
                </div>
                <div className="mb-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4 lg:grid-cols-6">
                  <Metric label="Edges" value={recommendation.data!.recommended_metrics.edge_count} />
                  <Metric label="Average degree" value={formatFloat(recommendation.data!.recommended_metrics.average_degree)} />
                  <Metric label="Target average degree" value={formatFloat(recommendation.data!.target_average_degree)} />
                  <Metric label="Components" value={recommendation.data!.recommended_metrics.connected_component_count} />
                  <Metric label="Isolated nodes" value={recommendation.data!.recommended_metrics.isolated_node_count} />
                  <Metric label="Louvain communities" value={recommendation.data!.recommended_metrics.community_methods[0]?.community_count ?? 0} />
                  <Metric label="Greedy communities" value={recommendation.data!.recommended_metrics.community_methods[1]?.community_count ?? 0} />
                </div>
                <InterpretationNote note={recommendation.data!.explanation} />
                <p className="mt-3 text-xs text-[#8892a4]">
                  The selector minimizes distance to the target average degree across distinct observed positive edge scores, with exact ties resolved in favour of the higher threshold. Stability, density balance, connected-pair fraction, community-pair cohesion, and modularity are diagnostics only.
                </p>
                <p className="mt-2 text-xs text-[#8892a4]">
                  This is an exploratory graph-sparsification heuristic, not a statistically validated optimum. Profile-similarity edges describe shared survey attributes; they are not observed friendships or proof of social influence.
                </p>
              </>
            )}
          </Card>

          {recommendation.status === 'success' && recommendation.data && (
            <>
              <Card className="mb-4">
                <CardHeader><CardTitle>Automatic vs Manual Thresholds</CardTitle></CardHeader>
                <p className="mb-3 text-xs text-[#8892a4]">
                  The automatically selected and fixed manual thresholds are compared using the same graph metrics. The selector targets average degree; robustness and modularity values are supplementary diagnostics, not optimization factors.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1240px] text-xs">
                    <thead>
                      <tr className="border-b border-[#2d3748] text-[#8892a4]">
                        <th className="pb-2 text-left">Threshold</th>
                        <th className="pb-2 text-right">Edges</th>
                        <th className="pb-2 text-right">Density</th>
                        <th className="pb-2 text-right">Average degree</th>
                        <th className="pb-2 text-right">Stability</th>
                        <th className="pb-2 text-right">Density entropy</th>
                        <th className="pb-2 text-right">Connected-pair fraction</th>
                        <th className="pb-2 text-right">Community-pair cohesion</th>
                        <th className="pb-2 text-right">Robustness diagnostic</th>
                        <th className="pb-2 text-right">Louvain modularity</th>
                        <th className="pb-2 text-right">Greedy modularity</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recommendation.data.comparison_evaluations.map(row => {
                        const louvain = row.modularity_by_method.find(method => method.algorithm === 'Louvain')
                        const greedy = row.modularity_by_method.find(method => method.algorithm === 'Greedy modularity')
                        return (
                          <tr key={row.threshold} className={`border-b border-[#2d3748]/50 ${row.is_recommended ? 'bg-[#8b5cf6]/10' : ''}`}>
                            <td className="py-2 font-mono text-[#22d3ee]">
                              {row.threshold.toFixed(2)}
                              {row.is_recommended && <span className="ml-2 text-[#a78bfa]">Recommended</span>}
                              {row.is_manual && <span className="ml-2 text-[#8892a4]">Manual</span>}
                            </td>
                            <td className="py-2 text-right text-[#e2e8f0]">{row.edge_count}</td>
                            <td className="py-2 text-right text-[#8892a4]">{formatFloat(row.density)}</td>
                            <td className="py-2 text-right text-[#8892a4]">{formatFloat(row.average_degree)}</td>
                            <td className="py-2 text-right text-[#8892a4]">{formatFloat(row.stability_score)}</td>
                            <td className="py-2 text-right text-[#8892a4]">{formatFloat(row.density_balance_score)}</td>
                            <td className="py-2 text-right text-[#8892a4]">{formatFloat(row.connected_pair_fraction)}</td>
                            <td className="py-2 text-right text-[#8892a4]">{formatFloat(row.community_pair_fraction)}</td>
                            <td className="py-2 text-right text-[#e2e8f0]">{formatFloat(row.robustness_score)}</td>
                            <td className="py-2 text-right text-[#8892a4]">{formatFloat(louvain?.weighted_modularity)}</td>
                            <td className="py-2 text-right text-[#8892a4]">{formatFloat(greedy?.weighted_modularity)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              <Card className="mb-4">
                <CardHeader><CardTitle>Pareto Comparison of Robustness Factors</CardTitle></CardHeader>
                <p className="mb-3 text-xs text-[#8892a4]">
                  A threshold is dominated when another is at least as high on all four robustness factors and strictly higher on at least one. Non-dominated thresholds are on the Pareto frontier. This comparison does not select the recommendation; modularity is excluded.
                </p>
                <div className="flex flex-wrap gap-2">
                  {recommendation.data.pareto_thresholds.length > 0 ? (
                    recommendation.data.pareto_thresholds.map(threshold => (
                      <Badge key={threshold} variant={threshold === recommendation.data!.recommended_threshold ? 'green' : 'cyan'}>
                        {threshold.toFixed(2)}{threshold === recommendation.data!.recommended_threshold ? ' · recommended' : ''}
                      </Badge>
                    ))
                  ) : (
                    <p className="text-xs text-[#8892a4]">No Pareto comparison is available because the four factors could not be estimated.</p>
                  )}
                </div>
              </Card>
            </>
          )}

          {recommendation.status === 'success' && recommendation.data && (
            <Card className="mb-4">
              <CardHeader><CardTitle>Observed-Score Candidate Evaluation</CardTitle></CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1360px] text-xs">
                  <thead>
                    <tr className="border-b border-[#2d3748] text-[#8892a4]">
                      <th className="pb-2 text-left">Threshold</th>
                      <th className="pb-2 text-right">Nodes</th>
                      <th className="pb-2 text-right">Edges</th>
                      <th className="pb-2 text-right">Density</th>
                      <th className="pb-2 text-right">Density entropy</th>
                      <th className="pb-2 text-right">Avg degree</th>
                      <th className="pb-2 text-right">Components</th>
                      <th className="pb-2 text-right">Isolates</th>
                      <th className="pb-2 text-right">Louvain (sizes / Q)</th>
                      <th className="pb-2 text-right">Greedy (sizes / Q)</th>
                      <th className="pb-2 text-right">Stability</th>
                      <th className="pb-2 text-right">Robustness diagnostic</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recommendation.data.candidate_evaluations.map(candidate => {
                      const louvain = candidate.community_methods.find(method => method.algorithm === 'Louvain')
                      const greedy = candidate.community_methods.find(method => method.algorithm === 'Greedy modularity')
                      const isRecommended = candidate.threshold === recommendation.data!.recommended_threshold
                      return (
                        <tr key={candidate.threshold} className={`border-b border-[#2d3748]/50 ${isRecommended ? 'bg-[#8b5cf6]/10' : ''}`}>
                          <td className="py-2 font-mono text-[#22d3ee]">
                            {candidate.threshold.toFixed(2)}
                            {isRecommended && (
                              <span className="ml-2 text-[#a78bfa]">
                                {recommendation.data!.is_fallback ? 'Manual fallback' : 'Recommended'}
                              </span>
                            )}
                          </td>
                          <td className="py-2 text-right text-[#e2e8f0]">{candidate.node_count}</td>
                          <td className="py-2 text-right text-[#e2e8f0]">{candidate.edge_count}</td>
                          <td className="py-2 text-right text-[#8892a4]">{formatFloat(candidate.density)}</td>
                          <td className="py-2 text-right text-[#8892a4]">{formatFloat(candidate.density_balance_score)}</td>
                          <td className="py-2 text-right text-[#8892a4]">{formatFloat(candidate.average_degree)}</td>
                          <td className="py-2 text-right text-[#8892a4]">{candidate.connected_component_count}</td>
                          <td className="py-2 text-right text-[#8892a4]">{candidate.isolated_node_count}</td>
                          <td className="py-2 text-right text-[#8892a4]">
                            {louvain ? `${louvain.community_count} · ${louvain.community_sizes.join(', ')} · ${formatFloat(louvain.weighted_modularity)}` : '—'}
                          </td>
                          <td className="py-2 text-right text-[#8892a4]">
                            {greedy ? `${greedy.community_count} · ${greedy.community_sizes.join(', ')} · ${formatFloat(greedy.weighted_modularity)}` : '—'}
                          </td>
                          <td className="py-2 text-right text-[#8892a4]">{formatFloat(candidate.stability_score)}</td>
                          <td className="py-2 text-right text-[#e2e8f0]">{formatFloat(candidate.robustness_score)}</td>
                        </tr>
                      )
                    })}
                    {recommendation.data.candidate_evaluations.length === 0 && (
                      <tr>
                        <td colSpan={12} className="py-4 text-center text-[#8892a4]">
                          No positive pairwise similarity scores were observed; 0.50 is shown as a manual fallback.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Edge Count vs Threshold</CardTitle></CardHeader>
              <LineChart
                data={data!.thresholds.map(r => ({ threshold: r.threshold.toFixed(2), edges: r.edge_count }))}
                lines={[{ key: 'edges', color: '#8b5cf6', label: 'Edges' }]}
                xKey="threshold"
                height={200}
              />
            </Card>
            <Card>
              <CardHeader><CardTitle>Graph Density vs Threshold</CardTitle></CardHeader>
              <LineChart
                data={data!.thresholds.map(r => ({ threshold: r.threshold.toFixed(2), density: r.density ?? 0 }))}
                lines={[{ key: 'density', color: '#22d3ee', label: 'Density' }]}
                xKey="threshold"
                height={200}
              />
            </Card>
            <Card>
              <CardHeader><CardTitle>Isolated Nodes vs Threshold</CardTitle></CardHeader>
              <LineChart
                data={data!.thresholds.map(r => ({ threshold: r.threshold.toFixed(2), isolated: r.isolated_node_count }))}
                lines={[{ key: 'isolated', color: '#f87171', label: 'Isolated nodes' }]}
                xKey="threshold"
                height={200}
              />
            </Card>
            <Card>
              <CardHeader><CardTitle>Connected Components</CardTitle></CardHeader>
              <LineChart
                data={data!.thresholds.map(r => ({ threshold: r.threshold.toFixed(2), components: r.connected_component_count }))}
                lines={[{ key: 'components', color: '#6366f1', label: 'Components' }]}
                xKey="threshold"
                height={200}
              />
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle>Comparison Table</CardTitle></CardHeader>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#2d3748] text-[#8892a4]">
                  <th className="pb-2 text-left font-semibold">Threshold</th>
                  <th className="pb-2 text-right font-semibold">Nodes</th>
                  <th className="pb-2 text-right font-semibold">Edges</th>
                  <th className="pb-2 text-right font-semibold">Density</th>
                  <th className="pb-2 text-right font-semibold">Components</th>
                  <th className="pb-2 text-right font-semibold">Largest Component</th>
                  <th className="pb-2 text-right font-semibold">Isolated</th>
                  <th className="pb-2 text-center font-semibold">Manual selection</th>
                </tr>
              </thead>
              <tbody>
                {data!.thresholds.map(r => (
                  <tr key={r.threshold} className={`border-b border-[#2d3748]/50 ${r.is_primary ? 'bg-[#8b5cf6]/5' : ''}`}>
                    <td className="py-2 font-mono text-[#22d3ee]">{r.threshold.toFixed(2)}</td>
                    <td className="py-2 text-right text-[#e2e8f0]">{r.node_count}</td>
                    <td className="py-2 text-right text-[#e2e8f0]">{r.edge_count}</td>
                    <td className="py-2 text-right text-[#8892a4]">{formatFloat(r.density)}</td>
                    <td className="py-2 text-right text-[#8892a4]">{r.connected_component_count}</td>
                    <td className="py-2 text-right text-[#8892a4]">{r.largest_component_size}</td>
                    <td className="py-2 text-right text-[#8892a4]">{r.isolated_node_count}</td>
                    <td className="py-2 text-center">
                      {r.is_primary && <Badge variant="purple">Manual primary</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {data!.robustness?.threshold_sensitivity_summary && (
            <Card className="mt-4">
              <CardHeader><CardTitle>Observed-score threshold sensitivity</CardTitle></CardHeader>
              <p className="mb-3 text-xs text-[#8892a4]">All distinct observed positive baseline scores are shown, including the historical 0.10 comparison and the fixed 0.30, 0.50 and 0.60 references. This describes sensitivity; it does not identify an objectively optimal threshold or change the existing recommendation.</p>
              <div className="overflow-x-auto"><table className="w-full min-w-[1100px] text-xs"><thead><tr className="border-b border-[#2d3748] text-[#8892a4]"><th className="py-2 text-left">Threshold</th><th className="text-right">Edges</th><th className="text-right">Density</th><th className="text-right">Avg degree</th><th className="text-right">Components</th><th className="text-right">Largest</th><th className="text-right">Isolates</th><th className="text-right">Louvain Q / communities</th><th className="text-right">Greedy Q / communities</th><th className="text-left">Louvain sizes</th></tr></thead><tbody>{data!.robustness.threshold_sensitivity_summary.map(row => <tr key={row.threshold} className="border-b border-[#2d3748]/50"><td className="py-2 font-mono">{row.threshold.toFixed(2)}{row.is_historical_010_comparison ? ' · historical' : ''}</td><td className="text-right">{row.edge_count}</td><td className="text-right">{formatFloat(row.density)}</td><td className="text-right">{formatFloat(row.average_degree)}</td><td className="text-right">{row.connected_component_count}</td><td className="text-right">{row.largest_component_size}</td><td className="text-right">{row.isolated_node_count}</td><td className="text-right">{formatFloat(row.louvain_modularity)} / {row.louvain_community_count}</td><td className="text-right">{formatFloat(row.greedy_modularity)} / {row.greedy_community_count}</td><td className="text-left">{row.louvain_community_sizes}</td></tr>)}</tbody></table></div>
            </Card>
          )}

          {data!.robustness?.threshold_adjacent_agreement && (
            <Card className="mt-4"><CardHeader><CardTitle>Adjacent-threshold edge and partition agreement</CardTitle></CardHeader><div className="overflow-x-auto"><table className="w-full min-w-[700px] text-xs"><thead><tr className="border-b border-[#2d3748] text-[#8892a4]"><th className="py-2 text-left">Thresholds</th><th className="text-left">Algorithm</th><th className="text-right">Edge Jaccard</th><th className="text-right">ARI</th><th className="text-right">NMI</th></tr></thead><tbody>{data!.robustness.threshold_adjacent_agreement.map((row, index) => <tr key={`${row.threshold_from}-${row.threshold_to}-${row.algorithm}-${index}`} className="border-b border-[#2d3748]/50"><td className="py-2">{row.threshold_from.toFixed(2)} → {row.threshold_to.toFixed(2)}</td><td>{row.algorithm}</td><td className="text-right">{formatFloat(row.edge_set_jaccard)}</td><td className="text-right">{formatFloat(row.partition_ari)}</td><td className="text-right">{formatFloat(row.partition_nmi)}</td></tr>)}</tbody></table></div></Card>
          )}

          {data!.robustness?.weight_sensitivity_summary && (
            <Card className="mt-4"><CardHeader><CardTitle>Exploratory similarity-weight sensitivity</CardTitle></CardHeader><p className="mb-3 text-xs text-[#8892a4]">The production weights remain preferred subject 0.50, branch 0.20, primary reason 0.20 and year 0.10. Alternative scenarios are compared at fixed thresholds and are not selected for attractive outputs.</p><div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-xs"><thead><tr className="border-b border-[#2d3748] text-[#8892a4]"><th className="py-2 text-left">Scenario</th><th className="text-right">Threshold</th><th className="text-left">Weights</th><th className="text-right">Edges</th><th className="text-right">Edge overlap</th><th className="text-right">Louvain ARI / NMI</th><th className="text-right">Greedy ARI / NMI</th><th className="text-right">Louvain Q</th></tr></thead><tbody>{data!.robustness.weight_sensitivity_summary.map((row, index) => <tr key={`${row.scenario}-${row.threshold}-${index}`} className="border-b border-[#2d3748]/50"><td className="py-2">{row.scenario}</td><td className="text-right">{row.threshold.toFixed(2)}</td><td>{row.weights}</td><td className="text-right">{row.edge_count}</td><td className="text-right">{formatFloat(row.edge_set_jaccard_vs_baseline)}</td><td className="text-right">{formatFloat(row.louvain_ari_vs_baseline)} / {formatFloat(row.louvain_nmi_vs_baseline)}</td><td className="text-right">{formatFloat(row.greedy_ari_vs_baseline)} / {formatFloat(row.greedy_nmi_vs_baseline)}</td><td className="text-right">{formatFloat(row.louvain_modularity)}</td></tr>)}</tbody></table></div></Card>
          )}

          {data!.robustness?.centrality_rank_sensitivity && (
            <Card className="mt-4"><CardHeader><CardTitle>Centrality ranking sensitivity</CardTitle></CardHeader><p className="mb-3 text-xs text-[#8892a4]">Rank correlations and top-5/top-10 overlap compare rankings within constructed profile-similarity graphs. They are not rankings of student influence. Ties at the top-k cutoff are included.</p><div className="max-h-[420px] overflow-auto"><table className="w-full min-w-[900px] text-xs"><thead className="sticky top-0 bg-[#111827]"><tr className="border-b border-[#2d3748] text-[#8892a4]"><th className="py-2 text-left">Comparison</th><th className="text-left">Scenario</th><th className="text-left">Metric</th><th className="text-right">Thresholds</th><th className="text-right">Spearman rank rho</th><th className="text-right">Top-5 overlap</th><th className="text-right">Top-10 overlap</th></tr></thead><tbody>{data!.robustness.centrality_rank_sensitivity.map((row, index) => <tr key={`${row.comparison_type}-${row.scenario}-${row.centrality_metric}-${index}`} className="border-b border-[#2d3748]/50"><td className="py-2">{row.comparison_type}</td><td>{row.scenario}</td><td>{row.centrality_metric}</td><td className="text-right">{row.baseline_threshold.toFixed(2)} → {row.comparison_threshold.toFixed(2)}</td><td className="text-right">{formatFloat(row.spearman_rank_correlation)}</td><td className="text-right">{formatFloat(row.top_5_overlap_jaccard)}</td><td className="text-right">{formatFloat(row.top_10_overlap_jaccard)}</td></tr>)}</tbody></table></div></Card>
          )}
        </>
      )}
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-[#2d3748] px-3 py-2">
      <p className="text-[#8892a4]">{label}</p>
      <p className="mt-1 font-semibold text-[#e2e8f0]">{value}</p>
    </div>
  )
}
