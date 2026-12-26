/**
 * Centralized API service layer.
 * All backend calls go through here — no fetch() calls in components.
 *
 * Base URL is read from VITE_API_BASE_URL env var (default: /api via Vite proxy).
 * In production set VITE_API_BASE_URL=http://localhost:8000
 */

const BASE = import.meta.env.VITE_API_BASE_URL ?? '/api'

// ─── Generic fetch helper ────────────────────────────────────────────────────

export interface ApiError {
  name: 'ApiError'
  status: number
  code: string
  message: string
}

export function makeApiError(status: number, code: string, message: string): ApiError {
  return { name: 'ApiError', status, code, message }
}

export function isApiError(e: unknown): e is ApiError {
  return typeof e === 'object' && e !== null && (e as ApiError).name === 'ApiError'
}

async function request<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options?.headers },
    ...options,
  })
  if (!res.ok) {
    let code = 'unknown_error'
    let message = `HTTP ${res.status}`
    try {
      const body = await res.json()
      code = body?.detail?.error ?? code
      message = body?.detail?.message ?? message
    } catch { /* ignore parse error */ }
    throw makeApiError(res.status, code, message)
  }
  return res.json() as Promise<T>
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface PeerInfluenceGroupStats {
  group: 'Influenced' | 'Not Influenced'
  count: number
  valid_score_count: number
  missing_score_count: number
  mean_score: number | null
  median_score: number | null
  std_score: number | null
  min_score: number | null
  max_score: number | null
  valid_grade_count: number
  missing_grade_count: number
}

export interface PeerInfluenceGradeDistItem {
  grade: string
  influenced_count: number
  not_influenced_count: number
  influenced_pct: number
  not_influenced_pct: number
}

export interface PeerInfluencePatternItem {
  pattern: string
  total_count: number
  influenced_count: number
  not_influenced_count: number
}

export interface PeerInfluencePerformanceResponse {
  filters: {
    branch: string
    year: string
    available_branches: string[]
    available_years: string[]
  }
  data_quality: {
    total_respondents: number
    compared_respondents: number
    excluded_not_sure_count: number
    excluded_unanswered_count: number
    missing_score_total: number
    missing_grade_total: number
  }
  group_stats: PeerInfluenceGroupStats[]
  grade_distribution: PeerInfluenceGradeDistItem[]
  influence_patterns: PeerInfluencePatternItem[]
  interpretation: {
    summary: string
    limitations: string[]
  }
}

export interface HealthResponse {
  status: string
  version: string
}

export interface OverviewResponse {
  cohort: string
  total_respondents: number
  engineering_response_records: number
  profile_network_eligible_records: number
  total_source_response_rows: number
  excluded_non_engineering_records: number
  missing_source_student_id_count: number | null
  distinct_person_count_verified: boolean
  note: string
  branches: Record<string, number>
  years: Record<string, number>
  preferred_subject_categories: Record<string, number>
  primary_reasons: Record<string, number>
}

export interface NodeMetrics {
  degree: number
  degree_centrality: number | null
  betweenness_centrality: number | null
  closeness_centrality: number | null
  weighted_degree_strength: number | null
}

export interface NetworkNode {
  id: string
  branch: string
  year: string
  preferred_subject_category: string
  community_ids: {
    Louvain: string
    'Greedy modularity': string
  }
  component_id: string
  is_isolated: boolean
  metrics: NodeMetrics
}

export interface NetworkEdge {
  source: string
  target: string
  weight: number | null
  shared_attributes: string
}

export interface GraphSummary {
  node_count: number
  edge_count: number
  density: number | null
  connected_component_count: number
  largest_component_size: number
  isolated_node_count: number
}

export interface NetworkResponse {
  threshold: number
  population_unit: 'response_case'
  distinct_person_count_verified: boolean
  graph_summary: GraphSummary
  interpretation_note: string
  nodes: NetworkNode[]
  edges: NetworkEdge[]
}

export interface Community {
  community_id: number
  size: number
  dominant_subject: string
  dominant_subject_share: number | null
  dominant_branch: string
  dominant_branch_share: number | null
  weighted_modularity: number | null
}

export interface AlgorithmResult {
  algorithm: string
  community_count: number
  weighted_modularity: number | null
  communities: Community[]
}

export interface AttributeMixing {
  attribute: string
  matching_edge_fraction: number | null
  weighted_categorical_assortativity: number | null
  assortativity_defined: boolean
}

export interface CommunitiesResponse {
  threshold: number
  interpretation_note: string
  algorithms: AlgorithmResult[]
  attribute_mixing: AttributeMixing[]
  seed_stability: CommunitySeedStability | null
}

export interface CommunitySeedStability {
  threshold: number
  seed_count: number
  pairwise_comparison_count: number
  reference_seed: number
  pairwise_ari: Record<string, number | null>
  pairwise_nmi: Record<string, number | null>
  modularity: Record<string, number | null>
  community_count: Record<string, number | null>
  smallest_community_size: Record<string, number | null>
  largest_community_size: Record<string, number | null>
  algorithm_comparison_note: string
}

export interface ThresholdRow {
  threshold: number
  is_primary: boolean
  node_count: number
  edge_count: number
  density: number | null
  connected_component_count: number
  largest_component_size: number
  isolated_node_count: number
}

export interface ThresholdSensitivityResponse {
  thresholds: ThresholdRow[]
  robustness?: {
    threshold_sensitivity_summary?: ThresholdRobustnessRow[]
    threshold_adjacent_agreement?: ThresholdAdjacentAgreement[]
    weight_sensitivity_summary?: WeightSensitivityRow[]
    centrality_rank_sensitivity?: CentralityRankSensitivity[]
  }
}

export interface ThresholdRobustnessRow {
  threshold: number
  is_observed_positive_score: boolean
  is_reference_threshold: boolean
  is_historical_010_comparison: boolean
  node_count: number
  edge_count: number
  density: number
  average_degree: number
  connected_component_count: number
  largest_component_size: number
  isolated_node_count: number
  louvain_modularity: number
  louvain_community_count: number
  louvain_community_sizes: string
  greedy_modularity: number
  greedy_community_count: number
  greedy_community_sizes: string
}

export interface ThresholdAdjacentAgreement {
  threshold_from: number
  threshold_to: number
  algorithm: string
  edge_set_jaccard: number
  partition_ari: number
  partition_nmi: number
}

export interface WeightSensitivityRow {
  scenario: string
  threshold: number
  weights: string
  edge_set_jaccard_vs_baseline: number
  edge_count: number
  density: number
  connected_component_count: number
  isolated_node_count: number
  louvain_modularity: number
  louvain_ari_vs_baseline: number
  louvain_nmi_vs_baseline: number
  greedy_ari_vs_baseline: number
  greedy_nmi_vs_baseline: number
}

export interface CentralityRankSensitivity {
  comparison_type: string
  scenario: string
  baseline_threshold: number
  comparison_threshold: number
  centrality_metric: string
  spearman_rank_correlation: number | null
  top_5_overlap_jaccard: number
  top_10_overlap_jaccard: number
}

export interface ThresholdCommunityMethodEvaluation {
  algorithm: string
  community_count: number
  community_sizes: number[]
  singleton_community_count: number
  community_pair_fraction: number
  weighted_modularity: number | null
}

export interface ThresholdNeighborComparison {
  neighbor_threshold: number
  edge_jaccard: number
  louvain_nmi: number
  greedy_modularity_nmi: number
}

export interface ThresholdCandidateEvaluation {
  threshold: number
  node_count: number
  edge_count: number
  density: number
  density_balance_score: number
  average_degree: number
  connected_component_count: number
  component_sizes: number[]
  isolated_node_count: number
  connected_pair_fraction: number
  community_pair_fraction: number
  community_methods: ThresholdCommunityMethodEvaluation[]
  neighbor_comparisons: ThresholdNeighborComparison[]
  stability_score: number | null
  robustness_score: number | null
}

export interface ThresholdRecommendationResponse {
  recommended_threshold: number
  target_average_degree: number
  manual_primary_threshold: number
  is_fallback: boolean
  selection_method: string
  explanation: string
  recommended_metrics: ThresholdCandidateEvaluation
  candidate_evaluations: ThresholdCandidateEvaluation[]
  pareto_thresholds: number[]
  comparison_evaluations: ThresholdComparisonEvaluation[]
}

export interface ThresholdComparisonEvaluation {
  threshold: number
  is_recommended: boolean
  is_manual: boolean
  edge_count: number
  density: number
  average_degree: number
  stability_score: number | null
  density_balance_score: number
  connected_pair_fraction: number
  community_pair_fraction: number
  robustness_score: number | null
  modularity_by_method: {
    algorithm: string
    weighted_modularity: number | null
  }[]
}

export interface DistributionRow {
  category: string
  response_class: string
  count: number
  percent: number | null
  denominator: number
  missing_count: number
}

export interface StatTest {
  test_used: string
  test_statistic: number | null
  sample_odds_ratio: number | null
  sample_odds_ratio_ci_lower: number | null
  sample_odds_ratio_ci_upper: number | null
  sample_odds_ratio_ci_method: string
  p_value: number | null
  sample_size: number
  denominator: number
  effect_size_name: string
  effect_size: number | null
  interpretation: string
  note: string
}

export interface DiscussionFriendCrosstabRow {
  discussion_status: 'Yes' | 'No'
  same_elective_count: number
  different_elective_count: number
  row_total: number
  same_elective_percent: number | null
  different_elective_percent: number | null
}

export interface DiscussionFriendCrosstab {
  rows: DiscussionFriendCrosstabRow[]
  sample_size: number
  denominator: number
  discussion_missing_count: number
  friend_choice_missing_count: number
  discussion_invalid_count: number
  friend_choice_invalid_count: number
}

export interface PeerDiscussionResponse {
  discussion_status: DistributionRow[]
  best_friend_same_elective: DistributionRow[]
  best_friend_choice_reason: DistributionRow[]
  best_friend_marks_range: DistributionRow[]
  discussion_vs_friend_same_elective: StatTest
  discussion_friend_crosstab: DiscussionFriendCrosstab
  interpretation_note: string
}

export interface OrdinalAssociation {
  analysis: string
  x_variable: string
  y_variable: string
  sample_size: number
  denominator: number
  excluded_count: number
  x_missing_count: number
  y_missing_count: number
  x_unranked_count: number
  y_unranked_count: number
  spearman_rho: number | null
  spearman_ci_lower: number | null
  spearman_ci_upper: number | null
  p_value: number | null
  p_value_raw: number | null
  p_value_holm: number | null
  bootstrap_valid_resamples: number
  bootstrap_resamples_requested: number
  bootstrap_seed: number
  p_value_method: string
  test_used: string
  interpretation: string
}

export interface OrdinalCategory {
  rank: number
  label: string
}

export interface OrdinalPairPoint {
  x_rank: number
  x_label: string
  y_rank: number
  y_label: string
  count: number
}

export interface OrdinalPairData {
  analysis: string
  x_variable: string
  y_variable: string
  x_categories: OrdinalCategory[]
  y_categories: OrdinalCategory[]
  points: OrdinalPairPoint[]
  sample_size: number
  denominator: number
  excluded_count: number
  spearman_rho: number | null
  spearman_ci_lower: number | null
  spearman_ci_upper: number | null
  p_value: number | null
  p_value_raw: number | null
  p_value_holm: number | null
  bootstrap_valid_resamples: number
}

export interface AcademicResponse {
  academic_outcome: DistributionRow[]
  course_difficulty: DistributionRow[]
  final_score_range: DistributionRow[]
  study_hours_per_week: DistributionRow[]
  score_met_expectations: DistributionRow[]
  ordinal_associations: OrdinalAssociation[]
  ordinal_pair_data: OrdinalPairData[]
  interpretation_note: string
}

export interface Elective {
  id: string
  code: string | null
  name: string
  description: string | null
  subject_category?: string | null
  topics: string[]
  prerequisites: string[]
  difficulty_level: string | null
  expected_workload_hours_per_week: number | null
  assessment_pattern: string | null
  skills_gained: string[]
  suitable_interests: string[]
  career_areas: string[]
  indicative_difficulty_note?: string | null
  materials: unknown[]
  data_verified: boolean
}

export interface ElectivesResponse {
  count: number
  catalogue_note: string
  electives: Elective[]
}

export interface MaterialsResponse {
  elective_id: string
  elective_name: string
  materials_available: boolean
  materials_note: string | null
  materials: LearningResource[]
}

export interface LearningResource {
  id: string
  title: string
  provider: string
  url: string
  source_url: string
  elective_ids: string[]
  topics: string[]
  skills: string[]
  difficulty: string
  difficulty_basis: string
  provider_difficulty: string | null
  prerequisites: string
  resource_type: string
  cost_label: 'Free' | 'Free learning with paid certification' | 'Paid' | 'Cost not verified'
  certification_info: string
  why_useful: string
  verification_status: string
  verified_on: string
}

export interface PlannerProfile {
  token: string
  alias: string | null
  branch: string | null
  year: string | null
  interests: string[]
  preferred_subject_areas: string[]
  preferred_topics?: string[]
  preferred_skills?: string[]
  completed_electives: string[]
  shortlisted_electives: string[]
  saved_comparisons: string[][]
  choice_categories?: Record<string, 'first_preference' | 'preferred' | 'backup'>
}

export type RoadmapTopicStatus = 'not_started' | 'in_progress' | 'completed'

export interface RoadmapResourceRef {
  id: string
  title: string
  provider: string
  url: string
  resource_type: string
  cost_label: string
  source_kind: string
}

export interface RoadmapTopic {
  id: string
  title: string
  explanation: string
  objectives: string[]
  estimated_time: string | null
  source: 'catalogue' | 'provisional_catalogue' | 'supplementary'
  resources: RoadmapResourceRef[]
  status: RoadmapTopicStatus
}

export interface RoadmapStage {
  stage_number: number
  key: string
  title: string
  description: string
  topics: RoadmapTopic[]
}

export interface ElectiveRoadmap {
  elective_id: string
  elective_name: string
  data_verified: boolean
  subject_category: string | null
  indicative_difficulty_note: string | null
  readiness_summary: {
    prerequisites: string[]
    skills_to_strengthen: string[]
    note: string
  }
  progress: {
    total_topics: number
    completed: number
    in_progress: number
    not_started: number
    completion_percentage: number
  }
  stages: RoadmapStage[]
}

export interface RecommendationItem {
  elective_id: string
  elective_name: string
  description: string | null
  code: string | null
  score: number
  data_verified: boolean
  match_reasons: string[]
  strengths?: string[]
  challenges?: string[]
  warnings: string[]
  topics: string[]
  skills_gained: string[]
  career_areas: string[]
  difficulty_level: string | null
  indicative_difficulty_note?: string | null
  expected_workload_hours_per_week: number | null
  prerequisites: string[]
  materials_available: boolean
}

export interface RecommendationsResponse {
  recommendations: RecommendationItem[]
  count: number
  catalogue_available: boolean
  unverified_catalogue_note: string | null
  methodology_note: string | null
  fallback_note: string | null
}

export interface RecommendationRequest {
  branch?: string
  year?: string
  interests?: string[]
  preferred_subject_areas?: string[]
  preferred_topics?: string[]
  preferred_skills?: string[]
  learning_preference?: string
  difficulty_preference?: string
  completed_electives?: string[]
  max_results?: number
}

// ─── Survey Distributions ────────────────────────────────────────────────────

export interface SurveyDistItem {
  label: string
  count: number
  percent: number
}

export interface SurveyDistribution {
  denominator: number
  valid_count: number
  missing_count: number
  items: SurveyDistItem[]
}

export interface SurveyCrosstab {
  denominator: number
  valid_count: number
  missing_pair_count: number
  missing_row_count: number
  missing_column_count: number
  rows: SurveyCrosstabRow[]
}

export interface SurveyCrosstabRow {
  branch?: string
  year?: string
  preferred_subject_category?: string
  primary_reason?: string
  count: number
}

export interface SurveyDistributionsResponse {
  sample_size_all: number
  sample_size_engineering: number
  data_limitations: {
    no_actual_elective_selection: string
    no_friendship_nominations: string
  }
  preferred_subject_category: SurveyDistribution
  preferred_subject_category_engineering: SurveyDistribution
  primary_reason: SurveyDistribution
  primary_reason_engineering: SurveyDistribution
  branch: SurveyDistribution
  branch_engineering: SurveyDistribution
  year: SurveyDistribution
  year_engineering: SurveyDistribution
  discussed_elective_with_friends: SurveyDistribution
  discussed_elective_with_friends_engineering: SurveyDistribution
  best_friend_same_elective: SurveyDistribution
  best_friend_same_elective_engineering: SurveyDistribution
  best_friend_choice_reason: SurveyDistribution
  best_friend_choice_reason_engineering: SurveyDistribution
  best_friend_marks_range: SurveyDistribution
  best_friend_marks_range_engineering: SurveyDistribution
  outside_interest_requirements: SurveyDistribution
  faculty_recommended_programming: SurveyDistribution
  study_hours_per_week: SurveyDistribution
  final_score_range: SurveyDistribution
  score_met_expectations: SurveyDistribution
  course_difficulty: SurveyDistribution
  academic_outcome: SurveyDistribution
  branch_by_preferred_subject: SurveyCrosstab
  year_by_preferred_subject: SurveyCrosstab
  preferred_subject_by_primary_reason: SurveyCrosstab
}

// ─── Co-selection Network ────────────────────────────────────────────────────

export interface CoselectionNode {
  id: string
  branch: string | null
  year: string | null
  preferred_subject_category: string
  degree: number
}

export interface CoselectionEdge {
  source: string
  target: string
  shared_category: string
}

export interface CoselectionNetworkResponse {
  network_type: string
  network_name: string
  data_limitation: string
  construction_note: string
  node_count: number
  edge_count: number
  excluded_missing_category: number
  category_sizes: Record<string, number>
  metrics: {
    degree_distribution: Record<string, number>
    density: number
    average_degree: number
    connected_component_count: number
    largest_component_size: number
    isolated_node_count: number
    average_clustering: number
    largest_component_average_shortest_path: number
    largest_component_diameter: number
    maximum_k_core: number
    eigenvector_centrality: Record<string, number | null>
    k_core_by_node: Record<string, number>
    category_clique_summary: { category: string; node_count: number; edge_count: number }[]
  }
  nodes: CoselectionNode[]
  edges: CoselectionEdge[]
}

// ─── Affiliation Graphs (A, B, C) ────────────────────────────────────────────

export type AffiliationNodeType = 'response_case' | 'preferred_subject_category' | 'primary_reason'

export interface AffiliationNode {
  id: string
  type: AffiliationNodeType
  label: string
  degree: number
  branch: string | null
  year: string | null
  preferred_subject_category: string | null
  primary_reason: string | null
}

export interface AffiliationEdge {
  id: string
  source: string
  target: string
  type: 'case_category' | 'case_reason'
  label: string
}

export interface AffiliationSize {
  id: string
  label: string
  count: number
}

export interface AffiliationCohort {
  total_records: number
  engineering_records: number
  excluded_non_engineering_records: number
}

export interface AffiliationExclusions {
  total_records: number
  engineering_records: number
  excluded_non_engineering_records: number
  excluded_missing_response_case_id: number
  excluded_duplicate_response_case_id_records: number
  duplicate_response_case_id_count: number
  missing_preferred_subject_category_count: number
  missing_primary_reason_count: number
  excluded_from_this_graph_missing_preferred_subject_category: number
  excluded_from_this_graph_missing_primary_reason: number
}

export interface AffiliationMetrics {
  density: number | null
  possible_edge_count: number
  density_definition: string
  connected_component_count: number
  largest_component_size: number
  isolated_node_count: number
  isolated_by_type: Record<string, number>
  degree_distribution_by_type: Record<string, Record<string, number>>
  affiliation_sizes: {
    preferred_subject_category: AffiliationSize[]
    primary_reason: AffiliationSize[]
  }
}

export interface AffiliationGraphResponse {
  graph_key: 'case_category_bipartite' | 'case_reason_bipartite' | 'case_category_reason_tripartite'
  graph_name: string
  graph_type: 'bipartite' | 'tripartite'
  population_unit: 'response_case'
  distinct_person_count_verified: boolean
  data_limitation: string
  construction_note: string
  cohort: AffiliationCohort
  engineering_record_count: number
  valid_case_count: number
  exclusions: AffiliationExclusions
  node_count: number
  edge_count: number
  node_counts_by_type: Record<string, number>
  edge_counts_by_type: Record<string, number>
  metrics: AffiliationMetrics
  metric_explanations: Record<string, string>
  nodes: AffiliationNode[]
  edges: AffiliationEdge[]
}

// ─── API functions ────────────────────────────────────────────────────────────

export const api = {
  health: () => request<HealthResponse>('/health'),

  analytics: {
    overview: () => request<OverviewResponse>('/analytics/overview'),
    network: (threshold = 0.5) =>
      request<NetworkResponse>(`/analytics/network?threshold=${threshold}`),
    communities: (threshold = 0.5) =>
      request<CommunitiesResponse>(`/analytics/communities?threshold=${threshold}`),
    thresholdSensitivity: () =>
      request<ThresholdSensitivityResponse>('/analytics/threshold-sensitivity'),
    thresholdRecommendation: () =>
      request<ThresholdRecommendationResponse>('/analytics/threshold-recommendation'),
    peerDiscussion: () =>
      request<PeerDiscussionResponse>('/analytics/peer-discussion'),
    academic: () => request<AcademicResponse>('/analytics/academic'),
    surveyDistributions: () => request<SurveyDistributionsResponse>('/analytics/survey-distributions'),
    coselectionNetwork: () => request<CoselectionNetworkResponse>('/analytics/coselection-network'),
    affiliationCaseCategory: () => request<AffiliationGraphResponse>('/analytics/affiliation/case-category'),
    affiliationCaseReason: () => request<AffiliationGraphResponse>('/analytics/affiliation/case-reason'),
    affiliationTripartite: () => request<AffiliationGraphResponse>('/analytics/affiliation/tripartite'),
    peerInfluencePerformance: (branch?: string, year?: string) => {
      const params = new URLSearchParams()
      if (branch && branch !== 'All') params.set('branch', branch)
      if (year && year !== 'All') params.set('year', year)
      const qs = params.toString()
      return request<PeerInfluencePerformanceResponse>(
        `/analytics/peer-influence-performance${qs ? `?${qs}` : ''}`
      )
    },
  },

  electives: {
    list: () => request<ElectivesResponse>('/electives'),
    get: (id: string) => request<Elective>(`/electives/${id}`),
    materials: (id: string) => request<MaterialsResponse>(`/electives/${id}/materials`),
  },

  resources: {
    list: (electiveId?: string) => request<{ count: number; resources: LearningResource[] }>(
      `/resources${electiveId ? `?elective_id=${encodeURIComponent(electiveId)}` : ''}`,
    ),
  },

  planner: {
    create: (profile: Omit<PlannerProfile, 'shortlisted_electives' | 'saved_comparisons'>) =>
      request<{ created: boolean; token: string }>('/planner/profile', {
        method: 'POST',
        body: JSON.stringify(profile),
      }),
    get: (token: string) => request<PlannerProfile>(`/planner/profile/${token}`),
    update: (token: string, profile: Omit<PlannerProfile, 'shortlisted_electives' | 'saved_comparisons'>) =>
      request<{ updated: boolean; token: string }>(`/planner/profile/${token}`, {
        method: 'PATCH',
        body: JSON.stringify(profile),
      }),
    updateShortlist: (token: string, elective_ids: string[]) =>
      request<{ token: string; shortlisted_electives: string[] }>(`/planner/profile/${token}/shortlist`, {
        method: 'PUT',
        body: JSON.stringify({ elective_ids }),
      }),
    updateChoiceCategory: (token: string, electiveId: string, category: 'first_preference' | 'preferred' | 'backup') =>
      request<{ token: string; elective_id: string; category: string }>(`/planner/profile/${token}/shortlist/${encodeURIComponent(electiveId)}/category`, {
        method: 'PUT',
        body: JSON.stringify({ category }),
      }),
    updateComparison: (token: string, elective_ids: string[]) =>
      request<{ token: string; saved_comparisons: string[][] }>(`/planner/profile/${token}/comparison`, {
        method: 'POST',
        body: JSON.stringify({ elective_ids }),
      }),
    getRoadmap: (token: string, electiveId: string) =>
      request<ElectiveRoadmap>(`/planner/profile/${token}/roadmap/${encodeURIComponent(electiveId)}`),
    updateRoadmapProgress: (token: string, electiveId: string, topicId: string, status: RoadmapTopicStatus) =>
      request<ElectiveRoadmap>(`/planner/profile/${token}/roadmap/${encodeURIComponent(electiveId)}/progress`, {
        method: 'PUT',
        body: JSON.stringify({ topic_id: topicId, status }),
      }),
  },

  recommendations: (body: RecommendationRequest) =>
    request<RecommendationsResponse>('/recommendations', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
}
