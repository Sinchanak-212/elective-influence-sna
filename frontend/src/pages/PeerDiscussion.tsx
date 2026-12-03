import { useApi } from '../hooks/useApi'
import { api } from '../lib/api'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, CardTitle } from '../components/ui/Card'
import { BarChart } from '../components/charts/BarChart'
import { StackedBarChart } from '../components/charts/StackedBarChart'
import { LoadingState, ErrorState, DataUnavailableState, EmptyState, InterpretationNote } from '../components/ui/States'
import { distToChartData, formatFloat } from '../lib/utils'

export function PeerDiscussion() {
  const { data, status, error } = useApi(() => api.analytics.peerDiscussion())

  return (
    <div>
      <PageHeader
        title="Peer Discussion Analysis"
        description="Self-reported elective discussion behaviour and best-friend patterns"
      />
      <p className="mb-4 text-xs text-[#8892a4]">
        Sample sizes count engineering response records, not verified distinct people. Self-reported best-friend answers do not identify a friendship tie or discussion partner.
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
              <CardHeader><CardTitle>Discussed Elective with Friends</CardTitle></CardHeader>
              <BarChart data={distToChartData(data!.discussion_status)} color="#8b5cf6" height={180} />
            </Card>
            <Card>
              <CardHeader><CardTitle>Best Friend Chose Same Elective</CardTitle></CardHeader>
              <BarChart data={distToChartData(data!.best_friend_same_elective)} color="#22d3ee" height={180} />
            </Card>
            <Card>
              <CardHeader><CardTitle>Best Friend's Marks Range</CardTitle></CardHeader>
              <BarChart data={distToChartData(data!.best_friend_marks_range)} color="#6366f1" height={180} />
            </Card>
            <Card>
              <CardHeader><CardTitle>Best Friend Choice Reason</CardTitle></CardHeader>
              <BarChart data={distToChartData(data!.best_friend_choice_reason)} color="#34d399" height={180} />
            </Card>
          </div>

          <Card className="mt-4">
            <CardHeader>
              <CardTitle>Discussion vs Best-Friend Elective Choice</CardTitle>
            </CardHeader>
            <p className="mb-2 text-xs text-[#8892a4]">
              Stacked counts compare respondents who reported discussing the elective with their self-reported best friend's same/different elective choice. Percentages are within each discussion-status row.
            </p>
            <p className="mb-2 text-xs text-[#8892a4]">
              Complete valid responses: {data!.discussion_friend_crosstab.sample_size} / {data!.discussion_friend_crosstab.denominator}. Missing discussion responses: {data!.discussion_friend_crosstab.discussion_missing_count}; missing best-friend choice responses: {data!.discussion_friend_crosstab.friend_choice_missing_count}. Invalid responses excluded: {data!.discussion_friend_crosstab.discussion_invalid_count} discussion, {data!.discussion_friend_crosstab.friend_choice_invalid_count} best-friend choice.
            </p>
            <div className="mb-2 text-[11px] text-[#8892a4]">Y-axis: response records · X-axis: self-reported discussion status</div>
            {data!.discussion_friend_crosstab.sample_size > 0 ? (
              <>
                <StackedBarChart
                  data={data!.discussion_friend_crosstab.rows.map(row => ({
                    name: `Discussed: ${row.discussion_status}`,
                    same_elective: row.same_elective_count,
                    different_elective: row.different_elective_count,
                  }))}
                  series={[
                    { key: 'same_elective', label: 'Best friend chose same elective', color: '#22d3ee' },
                    { key: 'different_elective', label: 'Best friend chose different elective', color: '#f59e0b' },
                  ]}
                  height={230}
                />
                <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[560px] text-xs">
                <thead>
                  <tr className="border-b border-[#2d3748] text-[#8892a4]">
                    <th className="pb-2 text-left">Discussion status</th>
                    <th className="pb-2 text-right">Same elective n (%)</th>
                    <th className="pb-2 text-right">Different elective n (%)</th>
                    <th className="pb-2 text-right">Valid row n</th>
                  </tr>
                </thead>
                <tbody>
                  {data!.discussion_friend_crosstab.rows.map(row => (
                    <tr key={row.discussion_status} className="border-b border-[#2d3748]/50">
                      <td className="py-2 text-[#e2e8f0]">{row.discussion_status}</td>
                      <td className="py-2 text-right text-[#8892a4]">
                        {row.same_elective_count} ({formatFloat(row.same_elective_percent, 1)}%)
                      </td>
                      <td className="py-2 text-right text-[#8892a4]">
                        {row.different_elective_count} ({formatFloat(row.different_elective_percent, 1)}%)
                      </td>
                      <td className="py-2 text-right text-[#8892a4]">{row.row_total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
                </div>
              </>
            ) : (
              <EmptyState message="No complete valid Yes/No pairs are available for this comparison." />
            )}
            <p className="mt-2 text-xs text-[#8892a4]">
              This chart summarizes self-reported discussion and best-friend choice; it does not identify discussion partners or treat profile similarity as friendship.
            </p>
          </Card>

          {/* Statistical test */}
          <Card className="mt-4">
            <CardHeader>
              <CardTitle>Statistical Test: Discussion vs Friend Same Elective</CardTitle>
            </CardHeader>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                { label: 'Test', value: data!.discussion_vs_friend_same_elective.test_used },
                { label: 'Sample odds ratio', value: formatFloat(data!.discussion_vs_friend_same_elective.sample_odds_ratio) },
                { label: '95% exact CI', value: data!.discussion_vs_friend_same_elective.sample_odds_ratio_ci_lower == null || data!.discussion_vs_friend_same_elective.sample_odds_ratio_ci_upper == null ? 'Not available' : `${formatFloat(data!.discussion_vs_friend_same_elective.sample_odds_ratio_ci_lower)}–${formatFloat(data!.discussion_vs_friend_same_elective.sample_odds_ratio_ci_upper)}` },
                { label: 'p-value', value: formatFloat(data!.discussion_vs_friend_same_elective.p_value) },
                { label: 'Sample Size', value: `${data!.discussion_vs_friend_same_elective.sample_size} / ${data!.discussion_vs_friend_same_elective.denominator}` },
                { label: 'Cramér’s V', value: formatFloat(data!.discussion_vs_friend_same_elective.effect_size) },
              ].map(item => (
                <div key={item.label} className="rounded-lg border border-[#2d3748] p-3">
                  <p className="text-xs text-[#8892a4]">{item.label}</p>
                  <p className="mt-1 text-sm font-semibold text-[#e2e8f0]">{item.value}</p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-[#8892a4]">{data!.discussion_vs_friend_same_elective.sample_odds_ratio_ci_method}. Odds ratio is the cross-product sample estimate; Cramér’s V remains a descriptive effect size.</p>
            <p className="mt-3 text-xs text-[#8892a4]">{data!.discussion_vs_friend_same_elective.note}</p>
            <p className="mt-2 text-xs text-[#e2e8f0]">{data!.discussion_vs_friend_same_elective.interpretation}</p>
          </Card>

          <InterpretationNote note={data!.interpretation_note} />
        </>
      )}
    </div>
  )
}
