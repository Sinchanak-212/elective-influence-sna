import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useApi } from '../hooks/useApi'
import { api } from '../lib/api'
import type { CommunitiesResponse, NetworkNode, NetworkResponse, OrdinalPairData, ThresholdCandidateEvaluation, ThresholdRow } from '../lib/api'
import { PageHeader } from '../components/layout/PageHeader'
import { Card, CardHeader, CardTitle } from '../components/ui/Card'
import { StatCard } from '../components/ui/StatCard'
import { BarChart } from '../components/charts/BarChart'
import { PieChart } from '../components/charts/PieChart'
import { LineChart } from '../components/charts/LineChart'
import { StackedBarChart } from '../components/charts/StackedBarChart'
import { OrdinalScatterPlot } from '../components/charts/OrdinalScatterPlot'
import { NetworkGraph } from '../components/network/NetworkGraph'
import { LoadingState, ErrorState, DataUnavailableState, EmptyState, InterpretationNote, UnverifiedNote } from '../components/ui/States'
import { distToChartData, recordToChartData, formatFloat } from '../lib/utils'

const THRESHOLDS = [0.1, 0.3, 0.5, 0.6] as const
const COMMUNITY_COLORS = ['#8b5cf6', '#22d3ee', '#34d399', '#f59e0b', '#f87171', '#6366f1', '#ec4899', '#a3e635', '#fb923c', '#2dd4bf', '#c084fc', '#facc15']
type CommunityAlgorithm = 'Louvain' | 'Greedy modularity'
type ThresholdPoint = { threshold: number; edges: number | null; density: number | null; components: number | null; largest: number | null; isolates: number | null; louvain: number | null; greedy: number | null }
type MemberGroup = { id: string; members: NetworkNode[] }

export function ResearchAnalytics() {
  const [manualThreshold, setManualThreshold] = useState<number | null>(null)
  const overview = useApi(() => api.analytics.overview())
  const recommendation = useApi(() => api.analytics.thresholdRecommendation())
  const threshold = manualThreshold ?? recommendation.data?.recommended_threshold ?? 0.5
  const waitingForAuto = manualThreshold === null && (recommendation.status === 'idle' || recommendation.status === 'loading')
  const network = useApi(() => api.analytics.network(threshold), [threshold], !waitingForAuto)
  const communities = useApi(() => api.analytics.communities(threshold), [threshold], !waitingForAuto)
  const sensitivity = useApi(() => api.analytics.thresholdSensitivity())
  const peer = useApi(() => api.analytics.peerDiscussion())
  const academic = useApi(() => api.analytics.academic())
  const currentNetwork = network.status === 'success' && network.data?.threshold === threshold ? network.data : null
  const currentCommunities = communities.status === 'success' && communities.data?.threshold === threshold ? communities.data : null
  const thresholdPoints = useMemo(() => buildThresholdPoints(
    sensitivity.data?.thresholds,
    recommendation.data?.candidate_evaluations,
    currentNetwork,
    currentCommunities,
    threshold,
  ), [sensitivity.data, recommendation.data, currentNetwork, currentCommunities, threshold])
  const louvainGroups = useMemo(() => groupMembers(currentNetwork?.nodes ?? [], 'Louvain'), [currentNetwork])
  const greedyGroups = useMemo(() => groupMembers(currentNetwork?.nodes ?? [], 'Greedy modularity'), [currentNetwork])
  const autoLabel = recommendation.data?.is_fallback ? 'Manual fallback' : 'Exploratory automatic selection'

  return (
    <div className="space-y-6">
      <PageHeader title="Research Analytics" description="Interactive exploration of elective-profile similarity and supporting survey analyses" />

      <section aria-labelledby="research-overview">
        <SectionHeading id="research-overview" title="Research overview" />
        <p className="mb-3 text-sm text-[#aab4c5]">This dashboard summarizes a cross-sectional, self-reported survey. Network ties are calculated from matching profile attributes to explore preference similarity.</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <StatCard label="Engineering response cases" value={overview.data?.engineering_response_records ?? '—'} accent="purple" />
          <StatCard label="Profile eligible cases" value={overview.data?.profile_network_eligible_records ?? '—'} accent="cyan" />
          <StatCard label="Network nodes" value={currentNetwork?.graph_summary.node_count ?? '—'} accent="indigo" />
          <StatCard label="Network edges" value={currentNetwork?.graph_summary.edge_count ?? '—'} accent="green" />
          <StatCard label="Density" value={currentNetwork ? formatFloat(currentNetwork.graph_summary.density) : '—'} accent="amber" />
          <StatCard label="Communities (Louvain)" value={currentCommunities?.algorithms.find(a => a.algorithm === 'Louvain')?.community_count ?? '—'} accent="purple" />
        </div>
        {overview.status === 'loading' || overview.status === 'idle' ? <LoadingState message="Loading survey overview…" /> : null}
        {overview.status === 'unavailable' ? <DataUnavailableState /> : null}
        {overview.status === 'error' ? <ErrorState message={overview.error ?? 'Could not load the survey overview.'} /> : null}
        {currentNetwork && <p className="mt-3 text-xs text-[#8892a4]">At threshold {threshold.toFixed(2)}: {currentNetwork.graph_summary.connected_component_count} connected components, largest component {currentNetwork.graph_summary.largest_component_size} nodes, and {currentNetwork.graph_summary.isolated_node_count} isolated nodes. Effective network sample: {currentNetwork.graph_summary.node_count} eligible response cases.</p>}
        {overview.data && <UnverifiedNote note={`${overview.data.engineering_response_records} engineering response records are included; ${overview.data.missing_source_student_id_count ?? 'Unknown'} lack source student IDs. A distinct-person count is not verified, so do not interpret response records as unique students. Network nodes are response cases.`} />}
        {overview.data && <InterpretationNote note={overview.data.note} />}
      </section>

      <section aria-labelledby="robustness-summary">
        <SectionHeading id="robustness-summary" title="Robustness summary" />
        <p className="mb-3 text-xs text-[#aab4c5]">These are separate sensitivity dimensions: Louvain random seeds, graph thresholds, alternative profile weights, and statistical uncertainty. None establishes friendship ties or actual social influence.</p>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card><CardHeader><CardTitle>Seed variation</CardTitle></CardHeader>{currentCommunities?.seed_stability ? <><p className="text-xs text-[#8892a4]">50 Louvain runs at threshold {currentCommunities.seed_stability.threshold.toFixed(2)}; reference seed {currentCommunities.seed_stability.reference_seed}.</p><div className="mt-2 grid grid-cols-2 gap-2"><StatCard label="Pairwise ARI median (q10–q90)" value={`${formatFloat(currentCommunities.seed_stability.pairwise_ari.median)} (${formatFloat(currentCommunities.seed_stability.pairwise_ari.q10)}–${formatFloat(currentCommunities.seed_stability.pairwise_ari.q90)})`} accent="purple" /><StatCard label="Pairwise NMI median (q10–q90)" value={`${formatFloat(currentCommunities.seed_stability.pairwise_nmi.median)} (${formatFloat(currentCommunities.seed_stability.pairwise_nmi.q10)}–${formatFloat(currentCommunities.seed_stability.pairwise_nmi.q90)})`} accent="cyan" /></div></> : <p className="text-xs text-[#8892a4]">Seed summary unavailable for this threshold.</p>}</Card>
          <Card><CardHeader><CardTitle>Threshold and weight variation</CardTitle></CardHeader><p className="text-xs text-[#8892a4]">Threshold summaries: {sensitivity.data?.robustness?.threshold_sensitivity_summary?.length ?? 'Not available'} observed/reference cutoffs. Weight scenarios: {sensitivity.data?.robustness?.weight_sensitivity_summary?.filter(row => row.scenario !== 'baseline').length ?? 'Not available'} fixed-threshold comparisons.</p><p className="mt-2 text-xs text-[#8892a4]">The 0.60 production recommendation and baseline specification are unchanged. Detailed edge overlap, partition agreement and centrality rank comparisons are in Threshold Sensitivity.</p></Card>
          <Card className="lg:col-span-2"><CardHeader><CardTitle>Statistical uncertainty</CardTitle></CardHeader><div className="overflow-x-auto"><table className="w-full min-w-[720px] text-xs"><thead><tr className="border-b border-[#2d3748] text-[#8892a4]"><th className="py-2 text-left">Spearman association</th><th className="text-right">n / denominator</th><th className="text-right">rho (95% CI)</th><th className="text-right">Raw p</th><th className="text-right">Holm p</th><th className="text-right">Valid bootstrap</th></tr></thead><tbody>{academic.data?.ordinal_associations.map(row => <tr key={row.analysis} className="border-b border-[#2d3748]/50"><td className="py-2">{row.x_variable.replace(/_/g, ' ')} vs {row.y_variable.replace(/_/g, ' ')}</td><td className="text-right">{row.sample_size} / {row.denominator}</td><td className="text-right">{formatFloat(row.spearman_rho)} ({row.spearman_ci_lower == null || row.spearman_ci_upper == null ? 'Not available' : `${formatFloat(row.spearman_ci_lower)}–${formatFloat(row.spearman_ci_upper)}`})</td><td className="text-right">{formatFloat(row.p_value_raw)}</td><td className="text-right">{formatFloat(row.p_value_holm)}</td><td className="text-right">{row.bootstrap_valid_resamples} / 5000</td></tr>)}</tbody></table></div>{peer.data && <p className="mt-3 text-xs text-[#8892a4]">Peer discussion: sample odds ratio {formatFloat(peer.data.discussion_vs_friend_same_elective.sample_odds_ratio)}; 95% exact CI {peer.data.discussion_vs_friend_same_elective.sample_odds_ratio_ci_lower == null || peer.data.discussion_vs_friend_same_elective.sample_odds_ratio_ci_upper == null ? 'Not available' : `${formatFloat(peer.data.discussion_vs_friend_same_elective.sample_odds_ratio_ci_lower)}–${formatFloat(peer.data.discussion_vs_friend_same_elective.sample_odds_ratio_ci_upper)}`}; Fisher p={formatFloat(peer.data.discussion_vs_friend_same_elective.p_value)}; Cramér’s V={formatFloat(peer.data.discussion_vs_friend_same_elective.effect_size)}; valid n={peer.data.discussion_vs_friend_same_elective.sample_size}/{peer.data.discussion_vs_friend_same_elective.denominator}. {peer.data.discussion_vs_friend_same_elective.sample_odds_ratio_ci_method}.</p>}<p className="mt-2 text-xs text-[#8892a4]">Spearman intervals use paired percentile bootstrap. Holm correction covers the three predefined exploratory comparisons. These cross-sectional response records do not verify independent people.</p></Card>
        </div>
      </section>

      <section aria-labelledby="primary-network">
        <SectionHeading id="primary-network" title="Primary visualisation: profile similarity network" />
        <p className="mb-3 text-xs text-[#aab4c5]">Each node is an eligible anonymised response case. An edge joins two cases when their weighted profile similarity meets the selected threshold. Louvain community determines node colour; degree centrality determines node size.</p>
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-[#2d3748] bg-[#111827] p-3">
          <span className="mr-1 text-xs text-[#8892a4]">Similarity threshold</span>
          {THRESHOLDS.map(value => <button key={value} type="button" onClick={() => setManualThreshold(value)} aria-pressed={threshold === value} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${threshold === value ? 'bg-[#8b5cf6] text-white' : 'border border-[#2d3748] text-[#aab4c5] hover:text-white'}`}>{value.toFixed(2)}{value === 0.5 ? ' · manual primary' : ''}</button>)}
          <button type="button" onClick={() => setManualThreshold(null)} disabled={!recommendation.data} aria-pressed={manualThreshold === null} className={`rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${manualThreshold === null ? 'bg-[#22d3ee] text-[#0b1220]' : 'border border-cyan-500/40 text-cyan-200'}`}>Auto {recommendation.data ? `(${recommendation.data.recommended_threshold.toFixed(2)})` : ''}</button>
          <span className="ml-auto text-xs text-[#8892a4]">{manualThreshold === null ? autoLabel : 'Manual comparison'}</span>
        </div>
        {waitingForAuto ? <LoadingState message="Calculating the exploratory threshold recommendation…" /> : null}
        {recommendation.status === 'error' && <ErrorState message={recommendation.error ?? 'Threshold recommendation is unavailable.'} />}
        {network.status === 'loading' || network.status === 'idle' || communities.status === 'loading' || communities.status === 'idle' ? <LoadingState message={`Loading network and communities at ${threshold.toFixed(2)}…`} /> : null}
        {network.status === 'unavailable' || communities.status === 'unavailable' ? <DataUnavailableState /> : null}
        {network.status === 'error' ? <ErrorState message={network.error ?? 'Could not load the network.'} /> : null}
        {communities.status === 'error' ? <ErrorState message={communities.error ?? 'Could not load community results.'} /> : null}
        {currentNetwork && currentCommunities && <>
          <Card>
            <CardHeader><CardTitle>Weighted elective-profile similarity · threshold {threshold.toFixed(2)}</CardTitle><span className="text-xs text-[#8892a4]">{currentNetwork.graph_summary.node_count} nodes · {currentNetwork.graph_summary.edge_count} edges</span></CardHeader>
            <NetworkGraph nodes={currentNetwork.nodes} edges={currentNetwork.edges} threshold={threshold} height={560} />
          </Card>
          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Nodes" value={currentNetwork.graph_summary.node_count} accent="purple" />
            <StatCard label="Edges" value={currentNetwork.graph_summary.edge_count} accent="indigo" />
            <StatCard label="Density" value={formatFloat(currentNetwork.graph_summary.density)} accent="cyan" />
            <StatCard label="Components" value={currentNetwork.graph_summary.connected_component_count} accent="green" />
            <StatCard label="Largest component" value={currentNetwork.graph_summary.largest_component_size} accent="amber" />
            <StatCard label="Isolated nodes" value={currentNetwork.graph_summary.isolated_node_count} accent="indigo" />
          </div>
          <InterpretationNote note={currentNetwork.interpretation_note} />
          <p className="mt-2 text-xs text-[#8892a4]">The automatic threshold is a graph-sparsification heuristic that targets average degree near four; it is not a scientifically validated optimum. Changing the threshold rebuilds the network, community assignments, and all displayed network metrics.</p>
        </>}
      </section>

      <section aria-labelledby="threshold-analysis">
        <SectionHeading id="threshold-analysis" title="Network structure and threshold analysis" />
        <p className="mb-3 text-xs text-[#aab4c5]">Higher thresholds retain only stronger profile matches, generally reducing edges and changing connectivity and community structure. The fixed comparisons use existing analysis outputs; the selected threshold is added as a live point when it differs.</p>
        {sensitivity.status === 'loading' || sensitivity.status === 'idle' ? <LoadingState message="Loading threshold comparisons…" /> : null}
        {sensitivity.status === 'unavailable' ? <DataUnavailableState /> : null}
        {sensitivity.status === 'error' ? <ErrorState message={sensitivity.error ?? 'Could not load threshold comparisons.'} /> : null}
        {thresholdPoints.length > 0 && <>
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard title="Edges by similarity threshold" explanation="Counts included case pairs. A higher cutoff removes weaker matches; this describes graph construction, not social contact."><LineChart data={lineData(thresholdPoints, 'edges')} lines={[{ key: 'value', color: '#8b5cf6', label: 'Edges' }]} xKey="name" height={220} /></ChartCard>
            <ChartCard title="Network density" explanation="The share of all possible case pairs connected at the cutoff. Density summarizes graph sparsity and does not measure influence."><LineChart data={lineData(thresholdPoints, 'density')} lines={[{ key: 'value', color: '#22d3ee', label: 'Density (0–1)' }]} xKey="name" height={220} /></ChartCard>
            <ChartCard title="Connectivity" explanation="Components are disconnected groups in the modeled graph; largest component and isolates describe reachability under this similarity rule, not friendship groups."><LineChart data={multiLineData(thresholdPoints, ['components', 'largest', 'isolates'])} lines={[{ key: 'components', color: '#8b5cf6', label: 'Components' }, { key: 'largest', color: '#22d3ee', label: 'Largest component' }, { key: 'isolates', color: '#f59e0b', label: 'Isolated nodes' }]} xKey="name" height={220} /></ChartCard>
            <ChartCard title="Community counts" explanation="Counts from Louvain and Greedy Modularity partitions. Different algorithms can partition the same similarity graph differently; neither identifies friendship groups."><LineChart data={multiLineData(thresholdPoints, ['louvain', 'greedy'])} lines={[{ key: 'louvain', color: '#8b5cf6', label: 'Louvain' }, { key: 'greedy', color: '#22d3ee', label: 'Greedy Modularity' }]} xKey="name" height={220} /></ChartCard>
          </div>
          {recommendation.data && <InterpretationNote note={recommendation.data.explanation} />}
        </>}
      </section>

      <section aria-labelledby="community-analysis">
        <SectionHeading id="community-analysis" title="Community analysis" />
        <p className="mb-3 text-xs text-[#aab4c5]">Communities are algorithmic partitions of the selected profile-similarity network. They summarize which response cases are more densely linked by shared attributes; they are not observed social or friendship groups.</p>
        {!currentNetwork || !currentCommunities ? <LoadingState message="Community membership follows the selected network threshold…" /> : <div className="grid gap-4 lg:grid-cols-2">
          <MembershipCard title="Louvain · colours match the graph" groups={louvainGroups} colored />
          <MembershipCard title="Greedy Modularity · memberships" groups={greedyGroups} />
          {currentCommunities.algorithms.map(algorithm => <Card key={algorithm.algorithm} className="lg:col-span-1"><CardHeader><CardTitle>{algorithm.algorithm} comparison</CardTitle></CardHeader><div className="grid grid-cols-2 gap-3"><Metric label="Communities" value={algorithm.community_count} /><Metric label="Weighted modularity" value={formatFloat(algorithm.weighted_modularity)} /></div><p className="mt-3 text-xs text-[#8892a4]">Modularity summarizes how strongly within-community edge weights concentrate relative to a graph baseline. It is a descriptive partition score, not validation of social influence.</p></Card>)}
        </div>}
      </section>

      <section aria-labelledby="respondent-profile">
        <SectionHeading id="respondent-profile" title="Respondent profile and elective preferences" />
        <p className="mb-3 text-xs text-[#aab4c5]">These distributions describe survey response cases included in the engineering cohort. They provide context for the attributes used in the similarity score.</p>
        {overview.data ? <div className="grid gap-4 md:grid-cols-2">
          <ChartCard title="Branch" explanation="Counts by reported branch describe the composition of the engineering response cohort."><BarChart data={recordToChartData(overview.data.branches)} multiColor height={200} /></ChartCard>
          <ChartCard title="Year" explanation="Counts by reported year show which study years are represented; an uneven sample can shape observed similarity patterns."><BarChart data={recordToChartData(overview.data.years)} color="#22d3ee" height={200} /></ChartCard>
          <ChartCard title="Preferred subject" explanation="Self-reported subject preferences show the interests used as the largest component of the profile similarity score."><PieChart data={recordToChartData(overview.data.preferred_subject_categories)} height={240} /></ChartCard>
          <ChartCard title="Primary reason for elective choice" explanation="Self-reported reasons describe choice priorities; they do not establish why a student selected an elective beyond their answer."><BarChart data={recordToChartData(overview.data.primary_reasons)} color="#6366f1" height={200} /></ChartCard>
        </div> : <LoadingState message="Loading response profile distributions…" />}
      </section>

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

      <section aria-labelledby="academic-insights">
        <SectionHeading id="academic-insights" title="Academic insights" />
        <p className="mb-3 text-xs text-[#aab4c5]">Academic outcomes, study hours, and score ranges are self-reported. Category order is used for rank-based summaries; category gaps are not treated as equal numeric intervals.</p>
        {academic.status === 'loading' || academic.status === 'idle' ? <LoadingState message="Loading academic summaries…" /> : null}
        {academic.status === 'unavailable' ? <DataUnavailableState /> : null}
        {academic.status === 'error' ? <ErrorState message={academic.error ?? 'Could not load academic results.'} /> : null}
        {academic.data && <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <ChartCard title="Academic outcome" explanation="Self-reported ordered outcome categories show the cohort distribution. They cannot establish how an elective caused a result."><BarChart data={distToChartData(academic.data.academic_outcome)} multiColor height={190} /></ChartCard>
            <ChartCard title="Final score range" explanation="Self-reported score bands show reported results; students with missing or non-rankable answers are excluded from rank comparisons."><BarChart data={distToChartData(academic.data.final_score_range)} color="#22d3ee" height={190} /></ChartCard>
            <ChartCard title="Study hours per week" explanation="Self-reported study-hour categories describe reported time and may not capture study quality or timing."><BarChart data={distToChartData(academic.data.study_hours_per_week)} color="#6366f1" height={190} /></ChartCard>
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <OrdinalAnalysisCard title="Final score range vs academic outcome" data={findPair(academic.data.ordinal_pair_data, 'final_score_by_ordered_academic_outcome')} color="#22d3ee" />
            <OrdinalAnalysisCard title="Study hours vs academic outcome" data={findPair(academic.data.ordinal_pair_data, 'study_hours_by_ordered_academic_outcome')} color="#8b5cf6" />
            <OrdinalAnalysisCard title="Final score range vs study hours" data={findPair(academic.data.ordinal_pair_data, 'final_score_by_ordered_study_hours')} color="#34d399" />
          </div>
          <InterpretationNote note={academic.data.interpretation_note} />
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

function groupMembers(nodes: NetworkNode[], algorithm: CommunityAlgorithm): MemberGroup[] {
  const groups = new Map<string, NetworkNode[]>()
  for (const node of nodes) {
    const id = node.community_ids[algorithm]
    if (!id) continue
    groups.set(id, [...(groups.get(id) ?? []), node])
  }
  return [...groups.entries()].map(([id, members]) => ({ id, members })).sort((a, b) => a.id.localeCompare(b.id))
}

function MembershipCard({ title, groups, colored = false }: { title: string; groups: MemberGroup[]; colored?: boolean }) {
  const largest = Math.max(1, ...groups.map(group => group.members.length))
  if (groups.length === 0) return <Card><CardHeader><CardTitle>{title}</CardTitle></CardHeader><EmptyState message="Community memberships are unavailable for this threshold." /></Card>
  return <Card><CardHeader><CardTitle>{title}</CardTitle></CardHeader><div className="space-y-2">{groups.map((group, index) => {
    const color = colored ? COMMUNITY_COLORS[index % COMMUNITY_COLORS.length] : '#64748b'
    return <details key={group.id} className="rounded-lg border border-[#2d3748] px-3 py-2"><summary className="flex cursor-pointer list-none items-center gap-2 text-xs text-[#e2e8f0]"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} /><span className="w-10 font-mono">{group.id}</span><span className="w-24">{group.members.length} cases</span><span className="block h-2 rounded-full bg-[#1f2937]" style={{ width: `${Math.max(12, group.members.length / largest * 140)}px` }}><span className="block h-2 rounded-full" style={{ width: '100%', backgroundColor: color }} /></span><span className="ml-auto text-[#8892a4]">View members</span></summary><p className="mt-2 break-words text-[11px] text-[#8892a4]">Anonymised response-case codes: {group.members.map(member => member.id).sort().join(', ')}</p></details>
  })}</div>{colored ? <p className="mt-3 text-[11px] text-[#8892a4]">Community colours use the same Louvain ID ordering and palette as the network graph.</p> : <p className="mt-3 text-[11px] text-[#8892a4]">Greedy Modularity memberships are listed for comparison; network node colours continue to represent Louvain communities.</p>}</Card>
}

function buildThresholdPoints(fixed: ThresholdRow[] | undefined, candidates: ThresholdCandidateEvaluation[] | undefined, network: NetworkResponse | null, communities: CommunitiesResponse | null, selected: number): ThresholdPoint[] {
  const values: number[] = [...THRESHOLDS]
  if (!values.some(value => Math.abs(value - selected) < 1e-8)) values.push(selected)
  return values.map(value => {
    const candidate = candidates?.find(row => Math.abs(row.threshold - value) < 1e-8)
    const manual = fixed?.find(row => Math.abs(row.threshold - value) < 1e-8)
    const live = network && Math.abs(network.threshold - value) < 1e-8 ? network.graph_summary : null
    const methods = candidate?.community_methods
    const liveLouvain = communities?.algorithms.find(row => row.algorithm === 'Louvain')?.community_count
    const liveGreedy = communities?.algorithms.find(row => row.algorithm === 'Greedy modularity')?.community_count
    const candidateMethod = (name: CommunityAlgorithm) => methods?.find(row => row.algorithm === name)?.community_count ?? null
    return {
      threshold: value,
      edges: live?.edge_count ?? candidate?.edge_count ?? manual?.edge_count ?? null,
      density: live?.density ?? candidate?.density ?? manual?.density ?? null,
      components: live?.connected_component_count ?? candidate?.connected_component_count ?? manual?.connected_component_count ?? null,
      largest: live?.largest_component_size ?? (candidate?.component_sizes.length ? Math.max(...candidate.component_sizes) : manual?.largest_component_size ?? null),
      isolates: live?.isolated_node_count ?? candidate?.isolated_node_count ?? manual?.isolated_node_count ?? null,
      louvain: (live ? liveLouvain : null) ?? candidateMethod('Louvain'),
      greedy: (live ? liveGreedy : null) ?? candidateMethod('Greedy modularity'),
    }
  })
}

function lineData(points: ThresholdPoint[], key: keyof ThresholdPoint) {
  return points.filter(point => typeof point[key] === 'number').map(point => ({ name: point.threshold.toFixed(2), value: point[key] as number }))
}

function multiLineData(points: ThresholdPoint[], keys: (keyof ThresholdPoint)[]) {
  return points.filter(point => keys.some(key => typeof point[key] === 'number')).map(point => {
    const row: Record<string, string | number> = { name: point.threshold.toFixed(2) }
    for (const key of keys) if (typeof point[key] === 'number') row[key] = point[key] as number
    return row
  })
}

function findPair(data: OrdinalPairData[], analysis: string) {
  return data.find(item => item.analysis === analysis)
}

function OrdinalAnalysisCard({ title, data, color }: { title: string; data: OrdinalPairData | undefined; color: string }) {
  if (!data) return <Card><CardHeader><CardTitle>{title}</CardTitle></CardHeader><EmptyState message="This ordinal comparison is unavailable in the current analysis data." /></Card>
  return <Card><CardHeader><CardTitle>{title}</CardTitle></CardHeader><div className="mb-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4"><Metric label="Valid n / denominator" value={`${data.sample_size} / ${data.denominator}`} /><Metric label="Excluded" value={data.excluded_count} /><Metric label="Spearman ρ" value={formatFloat(data.spearman_rho)} /><Metric label="95% bootstrap CI" value={data.spearman_ci_lower == null || data.spearman_ci_upper == null ? 'Not available' : `${formatFloat(data.spearman_ci_lower)}–${formatFloat(data.spearman_ci_upper)}`} /><Metric label="Raw permutation p" value={formatFloat(data.p_value_raw)} /><Metric label="Holm-adjusted p" value={formatFloat(data.p_value_holm)} /><Metric label="Valid bootstrap resamples" value={`${data.bootstrap_valid_resamples} / 5000`} /></div><OrdinalScatterPlot data={data} xLabel={labelVariable(data.x_variable)} yLabel={labelVariable(data.y_variable)} color={color} height={250} /><p className="mt-2 text-xs text-[#8892a4]">Bubbles show counts for ordered response-category pairs. This cross-sectional association is exploratory, not causal or predictive; ranks do not imply equal category intervals.</p></Card>
}

function labelVariable(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase())
}
