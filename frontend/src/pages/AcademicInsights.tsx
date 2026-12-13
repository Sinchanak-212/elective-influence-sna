import { useApi } from '../hooks/useApi'
import { api } from '../lib/api'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, CardTitle } from '../components/ui/Card'
import { BarChart } from '../components/charts/BarChart'
import { LoadingState, ErrorState, DataUnavailableState, EmptyState, InterpretationNote } from '../components/ui/States'
import type { OrdinalAssociation } from '../lib/api'
import { distToChartData, formatFloat } from '../lib/utils'

export function AcademicInsights() {
  const { data, status, error } = useApi(() => api.analytics.academic())
  return (
    <div>
      <PageHeader
        title="Academic Insights"
        description="Descriptive academic outcome distributions and exploratory statistics"
      />
      <p className="mb-4 text-xs text-[#8892a4]">
        Sample sizes count engineering response records, not verified distinct people. All associations are exploratory and do not imply causation.
      </p>

      {status === 'loading' || status === 'idle' ? (
        <LoadingState />
      ) : status === 'unavailable' ? (
        <DataUnavailableState />
      ) : status === 'error' ? (
        <ErrorState message={error ?? 'Failed'} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Academic Outcome</CardTitle></CardHeader>
              <BarChart data={distToChartData(data!.academic_outcome)} multiColor height={180} />
            </Card>
            <Card>
              <CardHeader><CardTitle>Course Difficulty</CardTitle></CardHeader>
              <BarChart data={distToChartData(data!.course_difficulty)} color="#6366f1" height={180} />
            </Card>
            <Card>
              <CardHeader><CardTitle>Final Score Range</CardTitle></CardHeader>
              <BarChart data={distToChartData(data!.final_score_range)} color="#22d3ee" height={180} />
            </Card>
            <Card>
              <CardHeader><CardTitle>Study Hours per Week</CardTitle></CardHeader>
              <BarChart data={distToChartData(data!.study_hours_per_week)} color="#34d399" height={180} />
            </Card>
            <Card>
              <CardHeader><CardTitle>Score Met Expectations</CardTitle></CardHeader>
              <BarChart data={distToChartData(data!.score_met_expectations)} color="#f59e0b" height={180} />
            </Card>
          </div>

          <Card className="mt-4">
            <CardHeader><CardTitle>Academic Association Heatmap</CardTitle></CardHeader>
            <p className="mb-3 text-xs text-[#8892a4]">
              Pairwise Spearman correlations use ordered final-score ranges, academic outcomes (F &lt; D &lt; C &lt; B &lt; A &lt; S), and study-hour brackets (including 6–8 hours). Categories are ranked by order only. Confidence intervals use 5,000 paired bootstrap resamples; raw permutation p-values are shown with Holm adjustment across the predefined three-test family.
            </p>
            {data!.ordinal_associations.length > 0 ? (
              <>
                <OrdinalAssociationHeatmap associations={data!.ordinal_associations} />
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[760px] text-xs">
                    <thead>
                      <tr className="border-b border-[#2d3748] text-[#8892a4]">
                        <th className="pb-2 text-left">Ordinal pair</th>
                        <th className="pb-2 text-right">Valid n / denominator</th>
                        <th className="pb-2 text-right">Missing x / y</th>
                        <th className="pb-2 text-right">Unranked x / y</th>
                        <th className="pb-2 text-right">Spearman ρ</th>
                        <th className="pb-2 text-right">95% paired-bootstrap CI</th>
                        <th className="pb-2 text-right">Raw p</th>
                        <th className="pb-2 text-right">Holm p</th>
                        <th className="pb-2 text-right">Valid bootstrap</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data!.ordinal_associations.map(association => (
                        <tr key={association.analysis} className="border-b border-[#2d3748]/50">
                          <td className="py-2 text-[#e2e8f0]">
                            {formatVariable(association.x_variable)} vs {formatVariable(association.y_variable)}
                          </td>
                          <td className="py-2 text-right text-[#8892a4]">
                            {association.sample_size} / {association.denominator} ({association.excluded_count} excluded)
                          </td>
                          <td className="py-2 text-right text-[#8892a4]">
                            {association.x_missing_count} / {association.y_missing_count}
                          </td>
                          <td className="py-2 text-right text-[#8892a4]">
                            {association.x_unranked_count} / {association.y_unranked_count}
                          </td>
                          <td className="py-2 text-right font-mono text-[#22d3ee]">{formatFloat(association.spearman_rho)}</td>
                          <td className="py-2 text-right font-mono text-[#8892a4]">{formatInterval(association.spearman_ci_lower, association.spearman_ci_upper)}</td>
                          <td className="py-2 text-right font-mono text-[#8892a4]">{formatPValue(association.p_value_raw)}</td>
                          <td className="py-2 text-right font-mono text-[#8892a4]">{formatPValue(association.p_value_holm)}</td>
                          <td className="py-2 text-right text-[#8892a4]">{association.bootstrap_valid_resamples} / 5000</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <EmptyState message="No rankable ordinal associations are available for the heatmap." />
            )}
            <p className="mt-3 text-xs text-[#8892a4]">
              Holm adjustment controls family-wise error across the three predefined exploratory comparisons. These cross-sectional, self-reported associations are not causal or predictive; the convenience sample and unverified person-level independence limit inference.
            </p>
          </Card>

          {/* Ordinal associations */}
          {data!.ordinal_associations.length > 0 && (
            <Card className="mt-4">
              <CardHeader><CardTitle>Ordinal Associations (Spearman)</CardTitle></CardHeader>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#2d3748] text-[#8892a4]">
                    <th className="pb-2 text-left font-semibold">Analysis</th>
                    <th className="pb-2 text-right font-semibold">n</th>
                    <th className="pb-2 text-right font-semibold">Excluded</th>
                    <th className="pb-2 text-right font-semibold">Spearman ρ</th>
                    <th className="pb-2 text-right font-semibold">95% bootstrap CI</th>
                    <th className="pb-2 text-right font-semibold">Raw p</th>
                    <th className="pb-2 text-right font-semibold">Holm p</th>
                    <th className="pb-2 text-right font-semibold">Valid bootstrap</th>
                    <th className="pb-2 text-left font-semibold">Method</th>
                    <th className="pb-2 text-left font-semibold">Interpretation</th>
                  </tr>
                </thead>
                <tbody>
                  {data!.ordinal_associations.map(a => (
                    <tr key={a.analysis} className="border-b border-[#2d3748]/50">
                      <td className="py-1.5 text-[#e2e8f0]">{formatVariable(a.x_variable)} vs {formatVariable(a.y_variable)}</td>
                      <td className="py-1.5 text-right text-[#8892a4]">{a.sample_size}</td>
                      <td className="py-1.5 text-right text-[#8892a4]">{a.excluded_count}</td>
                      <td className="py-1.5 text-right font-mono text-[#22d3ee]">{formatFloat(a.spearman_rho)}</td>
                      <td className="py-1.5 text-right font-mono text-[#8892a4]">{formatInterval(a.spearman_ci_lower, a.spearman_ci_upper)}</td>
                      <td className="py-1.5 text-right font-mono text-[#8892a4]">{formatPValue(a.p_value_raw)}</td>
                      <td className="py-1.5 text-right font-mono text-[#8892a4]">{formatPValue(a.p_value_holm)}</td>
                      <td className="py-1.5 text-right text-[#8892a4]">{a.bootstrap_valid_resamples} / 5000</td>
                      <td className="py-1.5 text-[#8892a4]">{a.p_value_method || a.test_used}</td>
                      <td className="py-1.5 text-[#8892a4]">{a.interpretation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          <InterpretationNote note={data!.interpretation_note} />
        </>
      )}
    </div>
  )
}

function OrdinalAssociationHeatmap({
  associations,
}: {
  associations: OrdinalAssociation[]
}) {
  const variables = [
    { key: 'final_score_range', label: 'Final score range' },
    { key: 'academic_outcome', label: 'Academic outcome' },
    { key: 'study_hours_per_week', label: 'Study hours / week' },
  ]

  function getAssociation(first: string, second: string) {
    return associations.find(
      item =>
        (item.x_variable === first && item.y_variable === second)
        || (item.x_variable === second && item.y_variable === first),
    )
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[600px] text-xs">
        <thead>
          <tr className="text-[#8892a4]">
            <th className="pb-2 text-left">Variable</th>
            {variables.map(variable => (
              <th key={variable.key} className="pb-2 text-center">{variable.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {variables.map(row => (
            <tr key={row.key} className="border-t border-[#2d3748]/60">
              <th className="py-2 text-left font-medium text-[#e2e8f0]">{row.label}</th>
              {variables.map(column => {
                if (row.key === column.key) {
                  return <td key={column.key} className="p-2 text-center text-[#475569]">—</td>
                }
                const association = getAssociation(row.key, column.key)
                const rho = association?.spearman_rho
                const opacity = rho == null ? 0 : Math.min(0.7, Math.abs(rho) * 0.7)
                const background = rho == null
                  ? 'transparent'
                  : rho >= 0
                    ? `rgba(34, 211, 238, ${opacity})`
                    : `rgba(248, 113, 113, ${opacity})`
                const title = association
                  ? `${formatVariable(association.x_variable)} vs ${formatVariable(association.y_variable)}: Spearman rho ${formatFloat(rho)}, 95% CI=${formatInterval(association.spearman_ci_lower, association.spearman_ci_upper)}, raw p=${formatPValue(association.p_value_raw)}, Holm p=${formatPValue(association.p_value_holm)}, bootstrap=${association.bootstrap_valid_resamples}/5000, n=${association.sample_size}/${association.denominator}, excluded=${association.excluded_count}, missing x/y=${association.x_missing_count}/${association.y_missing_count}, unranked x/y=${association.x_unranked_count}/${association.y_unranked_count}`
                  : 'Association unavailable'
                return (
                  <td key={column.key} className="p-1">
                    <div
                      tabIndex={0}
                      title={title}
                      className="rounded-md border border-[#2d3748] px-2 py-3 text-center font-mono text-[#e2e8f0]"
                      style={{ backgroundColor: background }}
                    >
                      ρ {formatFloat(rho)}
                      <span className="block text-[10px] text-[#cbd5e1]">n={association?.sample_size ?? '—'}</span>
                    </div>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex gap-4 text-[10px] text-[#8892a4]">
        <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-cyan-400" />Positive rho</span>
        <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-red-400" />Negative rho</span>
        <span>Stronger color indicates larger absolute rho</span>
      </div>
    </div>
  )
}

function formatVariable(variable: string) {
  return variable.replace(/_/g, ' ')
}

function formatPValue(value: number | null) {
  if (value == null) return '—'
  return value < 0.001 ? '<0.001' : value.toFixed(3)
}

function formatInterval(lower: number | null, upper: number | null) {
  return lower == null || upper == null ? 'Not available' : `${lower.toFixed(3)} to ${upper.toFixed(3)}`
}
