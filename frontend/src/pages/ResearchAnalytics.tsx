import type { ReactNode } from 'react'
import { useApi } from '../hooks/useApi'
import { api } from '../lib/api'
import type { AffiliationGraphResponse } from '../lib/api'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, CardTitle } from '../components/ui/Card'
import { StatCard } from '../components/ui/StatCard'
import { BarChart } from '../components/charts/BarChart'
import { PieChart } from '../components/charts/PieChart'
import { StackedBarChart } from '../components/charts/StackedBarChart'
import { CoselectionNetwork } from '../components/network/CoselectionNetwork'
import { AffiliationGraph } from '../components/network/AffiliationGraph'
import { LoadingState, ErrorState, DataUnavailableState, EmptyState, InterpretationNote } from '../components/ui/States'
import { distToChartData, recordToChartData, formatFloat } from '../lib/utils'

export function ResearchAnalytics() {
  const overview = useApi(() => api.analytics.overview())
  const peer = useApi(() => api.analytics.peerDiscussion())
  const coselectionNetwork = useApi(() => api.analytics.coselectionNetwork())
  const affiliationCaseCategory = useApi(() => api.analytics.affiliationCaseCategory())
  const affiliationCaseReason = useApi(() => api.analytics.affiliationCaseReason())
  const affiliationTripartite = useApi(() => api.analytics.affiliationTripartite())

  return (
    <div className="space-y-6">
      <PageHeader title="Research Analytics" description="Interactive exploration of elective-profile similarity and supporting survey analyses" />


      <section aria-labelledby="respondent-profile">
        <SectionHeading id="respondent-profile" title="Respondent profile and elective preferences" />
        <p className="mb-3 text-xs text-[#aab4c5]">These distributions describe survey response cases included in the engineering cohort. They provide context for the attributes used in the similarity score.</p>
        {overview.data ? <div className="grid gap-4 md:grid-cols-2">
          <ChartCard title="Branch" explanation="Counts by reported branch describe the composition of the engineering response cohort."><BarChart data={recordToChartData(overview.data.branches)} multiColor height={200} /></ChartCard>
          <ChartCard title="Year" explanation="Counts by reported year show which study years are represented; an uneven sample can shape observed similarity patterns."><BarChart data={recordToChartData(overview.data.years)} color="#22d3ee" height={200} /></ChartCard>
          <ChartCard title="Preferred subject" explanation="Self-reported subject preferences show the interests used as the largest component of the profile similarity score."><PieChart data={recordToChartData(overview.data.preferred_subject_categories)} height={240} /></ChartCard>
          <ChartCard title="Primary reason for elective choice" explanation="Self-reported reasons describe choice priorities; they do not establish why a student selected an elective beyond their answer."><BarChart data={recordToChartData(overview.data.primary_reasons)} color="#6366f1" height={200} /></ChartCard>
        </div> : overview.status === 'unavailable' ? <DataUnavailableState /> : overview.status === 'error' ? <ErrorState message={overview.error ?? 'Could not load response profile distributions.'} /> : <LoadingState message="Loading response profile distributions…" />}
      </section>

      <section aria-labelledby="preferred-subject-copreference">
        <SectionHeading id="preferred-subject-copreference" title="Preferred-subject-category co-preference network" />
        <p className="mb-3 text-xs text-[#aab4c5]">This separate visualisation connects engineering response records that report the same preferred subject category. It is a co-preference network, not an elective-selection, friendship, peer, or social-influence network.</p>
        {coselectionNetwork.status === 'loading' || coselectionNetwork.status === 'idle' ? <LoadingState message="Loading preferred-subject co-preference network…" /> : null}
        {coselectionNetwork.status === 'unavailable' ? <DataUnavailableState /> : null}
        {coselectionNetwork.status === 'error' ? <ErrorState message={coselectionNetwork.error ?? 'Could not load the co-preference network.'} /> : null}
        {coselectionNetwork.data && <>
          <Card>
            <CardHeader><CardTitle>Preferred Subject Category Co-Preference Network</CardTitle><span className="text-xs text-[#8892a4]">{coselectionNetwork.data.node_count} nodes · {coselectionNetwork.data.edge_count} edges · {coselectionNetwork.data.excluded_missing_category} missing-category records excluded</span></CardHeader>
            <CoselectionNetwork data={coselectionNetwork.data} height={520} />
          </Card>
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Density" value={formatFloat(coselectionNetwork.data.metrics.density)} accent="cyan" />
            <StatCard label="Average degree" value={formatFloat(coselectionNetwork.data.metrics.average_degree)} accent="purple" />
            <StatCard label="Components" value={coselectionNetwork.data.metrics.connected_component_count} accent="green" />
            <StatCard label="Largest component" value={coselectionNetwork.data.metrics.largest_component_size} accent="amber" />
            <StatCard label="Average clustering" value={formatFloat(coselectionNetwork.data.metrics.average_clustering)} accent="indigo" />
            <StatCard label="Maximum k-core" value={coselectionNetwork.data.metrics.maximum_k_core} accent="purple" />
          </div>
          <Card className="mt-4">
            <CardHeader><CardTitle>Co-preference graph metrics</CardTitle></CardHeader>
            <p className="text-xs text-[#8892a4]">Density measures the proportion of possible undirected response-case pairs connected by shared category. Average clustering is 1.0 for this construction because identical-category records form complete groups (cliques). Components separate categories that do not share edges.</p>
            <p className="mt-2 text-xs text-[#8892a4]">Largest component: {coselectionNetwork.data.metrics.largest_component_size} nodes; average shortest path: {formatFloat(coselectionNetwork.data.metrics.largest_component_average_shortest_path)}; diameter: {coselectionNetwork.data.metrics.largest_component_diameter}. Average path and diameter are shown only for the largest clique-like component. Isolated nodes: {coselectionNetwork.data.metrics.isolated_node_count}. Eigenvector centrality is descriptive for the undirected projection, not proof of influence. K-core decomposes nested degree cohesion; it does not identify people or communities.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {coselectionNetwork.data.metrics.category_clique_summary.map(item =>
                <span key={item.category} className="rounded-lg border border-[#2d3748] px-3 py-2 text-xs text-[#cbd5e1]">{item.category}: {item.node_count} nodes · {item.edge_count} clique edges</span>
              )}
            </div>
          </Card>
          <InterpretationNote note={coselectionNetwork.data.data_limitation} />
        </>}
      </section>

      <AffiliationSection
        id="affiliation-case-category"
        title="Response case–preferred category bipartite graph"
        intro="Each anonymised engineering response case is connected only to the preferred subject category it reported. Categories sit on the left and their cases on the right. This is an affiliation graph, not a friendship, peer-influence, enrolment, or social network."
        status={affiliationCaseCategory.status}
        error={affiliationCaseCategory.error}
        data={affiliationCaseCategory.data}
        loadingMessage="Loading response case–preferred category graph…"
        errorMessage="Could not load the response case–preferred category graph."
      />

      <AffiliationSection
        id="affiliation-case-reason"
        title="Response case–primary reason bipartite graph"
        intro="Each anonymised engineering response case is connected only to the primary reason it reported. Response cases sit on the left and reasons on the right (the mirror layout of the previous graph). This is an affiliation graph, not a friendship, peer-influence, enrolment, or social network."
        status={affiliationCaseReason.status}
        error={affiliationCaseReason.error}
        data={affiliationCaseReason.data}
        loadingMessage="Loading response case–primary reason graph…"
        errorMessage="Could not load the response case–primary reason graph."
      />

      <AffiliationSection
        id="affiliation-tripartite"
        title="Integrated tripartite affiliation graph"
        intro="This graph combines the two affiliations above: preferred subject categories on the left, response cases in the middle, and primary reasons on the right. Each case links only to its own reported category and/or reason; missing values are handled independently, and no category is ever linked directly to a reason. It is not a friendship, peer-influence, enrolment, or social network."
        status={affiliationTripartite.status}
        error={affiliationTripartite.error}
        data={affiliationTripartite.data}
        loadingMessage="Loading the integrated tripartite affiliation graph…"
        errorMessage="Could not load the integrated tripartite affiliation graph."
      />

      <section aria-labelledby="peer-discussion">
        <SectionHeading id="peer-discussion" title="Peer discussion responses" />
        <p className="mb-3 text-xs text-[#aab4c5]">Responses are self-reported. The survey does not identify discussion partners or provide observed communication ties, so these results are not a peer network.</p>
        {peer.status === 'loading' || peer.status === 'idle' ? <LoadingState message="Loading peer-discussion summaries…" /> : null}
        {peer.status === 'unavailable' ? <DataUnavailableState /> : null}
        {peer.status === 'error' ? <ErrorState message={peer.error ?? 'Could not load peer-discussion results.'} /> : null}
        {peer.data && <>
          <div className="grid gap-4 md:grid-cols-2">
            <ChartCard title="Discussed electives with friends" explanation="Counts and percentages summarize the discussion question; they do not name the friends or show who communicated with whom."><BarChart data={distToChartData(peer.data.discussion_status)} color="#8b5cf6" height={190} /></ChartCard>
            <ChartCard title="Best friend chose the same elective" explanation="This is each respondent’s report about a best friend’s choice, not a verified pair of students or a network edge."><BarChart data={distToChartData(peer.data.best_friend_same_elective)} color="#22d3ee" height={190} /></ChartCard>
          </div>
          <Card className="mt-4"><CardHeader><CardTitle>Discussion status × best-friend choice</CardTitle></CardHeader>
            {peer.data.discussion_friend_crosstab.sample_size === 0 ? <EmptyState message="No complete valid discussion and best-friend response pairs are available." /> : <>
              <p className="mb-2 text-xs text-[#8892a4]">Rows are discussion status; stacked segments show same or different reported elective choice.</p>
              <StackedBarChart data={peer.data.discussion_friend_crosstab.rows.map(row => ({ name: `Discussed: ${row.discussion_status}`, same: row.same_elective_count, different: row.different_elective_count }))} series={[{ key: 'same', label: 'Best friend: same elective', color: '#22d3ee' }, { key: 'different', label: 'Best friend: different elective', color: '#f59e0b' }]} height={220} />
              <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[520px] text-xs"><thead><tr className="border-b border-[#2d3748] text-[#8892a4]"><th className="py-2 text-left">Discussion</th><th className="text-right">Same elective n (%)</th><th className="text-right">Different elective n (%)</th><th className="text-right">Valid n</th></tr></thead><tbody>{peer.data.discussion_friend_crosstab.rows.map(row => <tr key={row.discussion_status} className="border-b border-[#2d3748]/50"><td className="py-2">{row.discussion_status}</td><td className="text-right">{row.same_elective_count} ({formatFloat(row.same_elective_percent, 1)}%)</td><td className="text-right">{row.different_elective_count} ({formatFloat(row.different_elective_percent, 1)}%)</td><td className="text-right">{row.row_total}</td></tr>)}</tbody></table></div>
              <p className="mt-2 text-xs text-[#8892a4]">Complete pairs: {peer.data.discussion_friend_crosstab.sample_size}/{peer.data.discussion_friend_crosstab.denominator}; missing discussion: {peer.data.discussion_friend_crosstab.discussion_missing_count}; missing friend-choice response: {peer.data.discussion_friend_crosstab.friend_choice_missing_count}; invalid pairs excluded: {peer.data.discussion_friend_crosstab.discussion_invalid_count + peer.data.discussion_friend_crosstab.friend_choice_invalid_count}.</p>
            </>}
          </Card>
          <Card className="mt-4"><CardHeader><CardTitle>Association test</CardTitle></CardHeader><div className="grid grid-cols-2 gap-3 md:grid-cols-4"><Metric label="Test" value={peer.data.discussion_vs_friend_same_elective.test_used} /><Metric label="Valid n / denominator" value={`${peer.data.discussion_vs_friend_same_elective.sample_size} / ${peer.data.discussion_vs_friend_same_elective.denominator}`} /><Metric label="Two-sided p-value" value={formatFloat(peer.data.discussion_vs_friend_same_elective.p_value)} /><Metric label="Cramér’s V" value={formatFloat(peer.data.discussion_vs_friend_same_elective.effect_size)} />{peer.data.discussion_vs_friend_same_elective.test_used === 'Fisher exact (two-sided)' && <><Metric label="Sample odds ratio" value={formatFloat(peer.data.discussion_vs_friend_same_elective.sample_odds_ratio)} /><Metric label="95% exact CI" value={peer.data.discussion_vs_friend_same_elective.sample_odds_ratio_ci_lower == null || peer.data.discussion_vs_friend_same_elective.sample_odds_ratio_ci_upper == null ? 'Not available' : `${formatFloat(peer.data.discussion_vs_friend_same_elective.sample_odds_ratio_ci_lower)}–${formatFloat(peer.data.discussion_vs_friend_same_elective.sample_odds_ratio_ci_upper)}`} /></>}</div><InterpretationNote note={peer.data.discussion_vs_friend_same_elective.note} /><p className="mt-2 text-xs text-[#8892a4]">`sample_odds_ratio` is the cross-product estimate. {peer.data.discussion_vs_friend_same_elective.sample_odds_ratio_ci_method} The test and Cramér’s V are descriptive for this sample and do not establish a causal peer effect.</p></Card>
          <InterpretationNote note={peer.data.interpretation_note} />
        </>}
      </section>

    </div>
  )
}

function SectionHeading({ id, title }: { id: string; title: string }) {
  return <h2 id={id} className="mb-2 text-xl font-semibold text-[#e2e8f0]">{title}</h2>
}

function ChartCard({ title, explanation, children }: { title: string; explanation: string; children: ReactNode }) {
  return <Card><CardHeader><CardTitle>{title}</CardTitle></CardHeader>{children}<p className="mt-2 text-xs text-[#8892a4]">{explanation}</p></Card>
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-lg border border-[#2d3748] px-3 py-2"><p className="text-[11px] text-[#8892a4]">{label}</p><p className="mt-1 text-sm font-semibold text-[#e2e8f0]">{value}</p></div>
}


type AffiliationStatus = 'idle' | 'loading' | 'success' | 'error' | 'unavailable'

function AffiliationSection({
  id,
  title,
  intro,
  status,
  error,
  data,
  loadingMessage,
  errorMessage,
}: {
  id: string
  title: string
  intro: string
  status: AffiliationStatus
  error: string | null
  data: AffiliationGraphResponse | null
  loadingMessage: string
  errorMessage: string
}) {
  return (
    <section aria-labelledby={id}>
      <SectionHeading id={id} title={title} />
      <p className="mb-3 text-xs text-[#aab4c5]">{intro}</p>
      {status === 'loading' || status === 'idle' ? <LoadingState message={loadingMessage} /> : null}
      {status === 'unavailable' ? <DataUnavailableState /> : null}
      {status === 'error' ? <ErrorState message={error ?? errorMessage} /> : null}
      {data && <>
        <Card>
          <CardHeader><CardTitle>{data.graph_name}</CardTitle><span className="text-xs text-[#8892a4]">{data.node_count} nodes · {data.edge_count} edges · {data.valid_case_count} of {data.engineering_record_count} engineering cases included</span></CardHeader>
          <AffiliationGraph data={data} height={620} />
        </Card>
        <AffiliationMetrics data={data} />
        <InterpretationNote note={data.data_limitation} />
      </>}
    </section>
  )
}

const AFFILIATION_LABELS: Record<string, string> = {
  response_case: 'Response case',
  preferred_subject_category: 'Preferred subject category',
  primary_reason: 'Primary reason',
}

function affiliationTypeLabel(type: string): string {
  return AFFILIATION_LABELS[type] ?? type.replace(/_/g, ' ')
}

function AffiliationMetrics({ data }: { data: AffiliationGraphResponse }) {
  const counts = data.node_counts_by_type
  const metrics = data.metrics
  const exclusions = data.exclusions
  const categorySizes = metrics.affiliation_sizes.preferred_subject_category
  const reasonSizes = metrics.affiliation_sizes.primary_reason
  const degreeRows = Object.entries(metrics.degree_distribution_by_type)
    .filter(([, dist]) => Object.keys(dist).length > 0)
    .map(([type, dist]) => ({
      type,
      text: Object.entries(dist).map(([degree, count]) => `degree ${degree} × ${count}`).join(', '),
    }))
  const nodeCountText = (Object.entries(counts) as [string, number][])
    .filter(([, count]) => count > 0)
    .map(([type, count]) => `${affiliationTypeLabel(type)}: ${count}`)
    .join(' · ')

  return <>
    <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <StatCard label="Nodes" value={data.node_count} accent="purple" />
      <StatCard label="Edges" value={data.edge_count} accent="indigo" />
      <StatCard label="Density" value={formatFloat(metrics.density)} accent="cyan" />
      <StatCard label="Components" value={metrics.connected_component_count} accent="green" />
      <StatCard label="Largest component" value={metrics.largest_component_size} accent="amber" />
      <StatCard label="Isolated nodes" value={metrics.isolated_node_count} accent="indigo" />
    </div>
    <Card className="mt-4">
      <CardHeader><CardTitle>Graph metrics — in plain language</CardTitle></CardHeader>
      <p className="text-xs text-[#8892a4]">Node counts by type: {nodeCountText}. Total nodes: {data.node_count}; total edges: {data.edge_count} ({Object.entries(data.edge_counts_by_type).filter(([, n]) => n > 0).map(([t, n]) => `${t.replace(/_/g, ' ')}: ${n}`).join(' · ') || 'none'}).</p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <Metric label={`Density (${data.edge_count} / ${metrics.possible_edge_count} possible)`} value={formatFloat(metrics.density)} />
        <Metric label="Largest component (nodes)" value={metrics.largest_component_size} />
      </div>
      <p className="mt-3 text-xs text-[#8892a4]"><span className="font-semibold text-[#cbd5e1]">Density.</span> {data.metric_explanations.density}</p>
      <p className="mt-2 text-xs text-[#8892a4]"><span className="font-semibold text-[#cbd5e1]">Degree distribution by node type.</span> {degreeRows.map(row => `${affiliationTypeLabel(row.type)} — ${row.text}`).join(' · ') || 'No nodes.'} {data.metric_explanations.degree}</p>
      {(categorySizes.length > 0 || reasonSizes.length > 0) && <>
        <p className="mt-2 text-xs text-[#8892a4]"><span className="font-semibold text-[#cbd5e1]">Affiliation sizes.</span> {data.metric_explanations.affiliation_size}</p>
        {categorySizes.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{categorySizes.map(item => <span key={item.id} className="rounded-lg border border-[#2d3748] px-3 py-2 text-xs text-[#cbd5e1]">{item.label}: {item.count} case{item.count === 1 ? '' : 's'}</span>)}</div>}
        {reasonSizes.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{reasonSizes.map(item => <span key={item.id} className="rounded-lg border border-[#2d3748] px-3 py-2 text-xs text-[#cbd5e1]">{item.label}: {item.count} case{item.count === 1 ? '' : 's'}</span>)}</div>}
      </>}
      <p className="mt-2 text-xs text-[#8892a4]"><span className="font-semibold text-[#cbd5e1]">Connected components: {metrics.connected_component_count}.</span> {data.metric_explanations.connected_components}</p>
      <p className="mt-2 text-xs text-[#8892a4]"><span className="font-semibold text-[#cbd5e1]">Isolated nodes: {metrics.isolated_node_count}</span>{Object.entries(metrics.isolated_by_type).filter(([, n]) => n > 0).map(([t, n]) => ` (${affiliationTypeLabel(t)}: ${n})`).join('')}. {data.metric_explanations.isolated_nodes}</p>
      <p className="mt-2 text-xs text-[#8892a4]">
        <span className="font-semibold text-[#cbd5e1]">Valid cases and exclusions.</span>{' '}
        {exclusions.total_records} total records → {exclusions.engineering_records} engineering records (excluding {exclusions.excluded_non_engineering_records} non-engineering, including the Law record) →{' '}
        {data.valid_case_count} response cases included in this graph. {' '}
        Excluded before graph construction: {exclusions.excluded_missing_response_case_id} with a missing response-case ID; {exclusions.excluded_duplicate_response_case_id_records} records sharing a duplicated response-case ID ({exclusions.duplicate_response_case_id_count} distinct duplicated ID{exclusions.duplicate_response_case_id_count === 1 ? '' : 's'}, all such records excluded). {' '}
        Among engineering cases with a valid unique ID: {exclusions.missing_preferred_subject_category_count} missing a preferred subject category and {exclusions.missing_primary_reason_count} missing a primary reason. {' '}
        Excluded from this graph for missing values: {exclusions.excluded_from_this_graph_missing_preferred_subject_category} for preferred category; {exclusions.excluded_from_this_graph_missing_primary_reason} for primary reason.
        {data.graph_type === 'tripartite' ? ' In the tripartite graph a case missing one value is still included with its other edge (or isolated if both are missing).' : ''}
      </p>
      <p className="mt-2 text-xs text-[#8892a4]">These are descriptive counts of self-reported affiliations within this graph. They do not show friendship, communication, influence, or actual elective enrolment.</p>
    </Card>
  </>
}
