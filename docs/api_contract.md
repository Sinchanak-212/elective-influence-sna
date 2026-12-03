# API Contract — Elective Influence Analytics

**Base URL (development):** `http://localhost:8000`  
**OpenAPI docs:** `http://localhost:8000/docs`  
**Version:** 1.0.0

---

## General conventions

| Property | Value |
|---|---|
| Content-Type | `application/json` |
| CORS | `localhost:3000`, `localhost:5173` by default; extend via `CORS_ORIGINS` env var |
| Auth | None in v1 (planner uses client-token; no session auth) |
| Errors | `{ "detail": { "error": "<code>", ... } }` |
| Analytics without CSV | `503` with `error: data_unavailable` |
| Unknown IDs | `404` with `error: not_found` |
| Validation failure | `422` (FastAPI default) |

---

## Health

### `GET /api/health`

```json
{ "status": "ok", "version": "1.0.0" }
```

---

## Analytics

Analytics endpoints use the validated versioned dataset in
`data/processed/survey_responses_anonymized_v2.csv` when present. Older
installations may use the legacy anonymized file in `data/raw/`. If neither is
available, they return `503`:

```json
{
  "detail": {
    "error": "data_unavailable",
    "message": "Survey data file not found."
  }
}
```

### `GET /api/analytics/overview`

Aggregate cohort counts. No respondent-level data.

```json
{
  "cohort": "engineering_only",
  "total_respondents": 60,
  "engineering_response_records": 60,
  "profile_network_eligible_records": 60,
  "total_source_response_rows": 61,
  "excluded_non_engineering_records": 1,
  "missing_source_student_id_count": 32,
  "distinct_person_count_verified": false,
  "note": "...",
  "branches": { "Computer Science and Engineering": 15, ... },
  "years": { "3rd": 36, "2nd": 13, ... },
  "preferred_subject_categories": { "Artificial Intelligence and Machine Learning": 11, ... },
  "primary_reasons": { "Interest": 15, ... }
}
```

`total_respondents` is retained for compatibility; it equals the engineering
response-record count and must not be interpreted as a verified count of
distinct people.

### `GET /api/analytics/network?threshold=0.50`

Query param: finite `threshold` from `0` to `1` (default `0.50`). The manually
selected comparison thresholds remain `0.30`, `0.50`, and `0.60`. An edge is
included when its positive similarity score is greater than or equal to the
requested threshold.

```json
{
  "threshold": 0.5,
  "population_unit": "response_case",
  "distinct_person_count_verified": false,
  "graph_summary": {
      "node_count": 60,
      "edge_count": 213,
      "density": 0.120339,
      "connected_component_count": 2,
      "largest_component_size": 55,
    "isolated_node_count": 0
  },
  "interpretation_note": "...",
  "nodes": [{
    "id": "CASE-<random>",
    "community_ids": {
      "Louvain": "C01",
      "Greedy modularity": "C02"
    },
    "metrics": { "degree_centrality": 0.2, "...": "other node fields" }
  }],
  "edges": [{
    "source": "CASE-<random>",
    "target": "CASE-<random>",
    "weight": 0.5,
    "shared_attributes": "preferred_subject_category, branch"
  }]
}
```

Node and edge objects are abbreviated above. Each node represents an
engineering response case, not a verified distinct person. `community_ids`
contains the canonical membership assigned by both Louvain and Greedy modularity at the
requested threshold; clients may use Louvain membership for node colours. Edge
weights are the original profile-similarity scores. Edges represent profile
similarity, not observed friendships or proven social influence.

Values outside `[0, 1]` or non-finite values return `422`.

### `GET /api/analytics/communities?threshold=0.50`

Same `threshold` range as `/network`; 0.50 remains the manual primary
comparison. Both community algorithms are returned for every accepted value.

```json
{
  "threshold": 0.5,
  "interpretation_note": "...",
  "algorithms": [
    {
      "algorithm": "Louvain",
      "community_count": 9,
      "weighted_modularity": 0.762005,
      "communities": ["..."]
    },
    {
      "algorithm": "Greedy modularity",
      "community_count": 9,
      "weighted_modularity": 0.762005,
      "communities": ["..."]
    }
  ],
  "attribute_mixing": [
    {
      "attribute": "preferred_subject_category",
      "matching_edge_fraction": 0.57,
      "weighted_categorical_assortativity": 0.21,
      "assortativity_defined": true
    }
  ]
}
```

### `GET /api/analytics/threshold-sensitivity`

Returns graph metrics at the unchanged manual comparisons 0.30, 0.50, and
0.60. The community endpoint provides the corresponding community metrics.

```json
{
  "thresholds": [
    {
      "threshold": 0.3,
      "is_primary": false,
      "node_count": 60,
      "edge_count": 446,
      "density": 0.251977,
      "connected_component_count": 1,
      "largest_component_size": 60,
      "isolated_node_count": 0
    },
    {
      "threshold": 0.5,
      "is_primary": true,
      "node_count": 60,
      "edge_count": 213,
      "density": 0.120339,
      "connected_component_count": 2,
      "largest_component_size": 55,
      "isolated_node_count": 0
    },
    {
      "threshold": 0.6,
      "is_primary": false,
      "node_count": 60,
      "edge_count": 114,
      "density": 0.064407,
      "connected_component_count": 11,
      "largest_component_size": 10,
      "isolated_node_count": 0
    }
  ]
}
```

### `GET /api/analytics/threshold-recommendation`

Returns an automatically selected threshold, its aggregate graph/community
metrics, and evaluations for every distinct positive similarity score observed
between respondent pairs. Zero-score pairs are not candidate thresholds
because they do not represent a similarity edge.

The selector targets an average degree of **4**. For each distinct positive
observed edge score, it builds the graph using edges with weight greater than
or equal to that score and computes average degree as `2 * edge_count / node_count`.
It chooses the candidate with the smallest absolute distance from the target.
If candidates tie, the higher (sparser) threshold is selected. This targets a
useful sparse graph without letting connectivity of a single low-weight edge
drive the recommendation. It does not force connectivity or add edges below
the selected threshold. A single positive observed score can still be selected;
the 0.50 manual fallback is used only when there are no positive scores.

Stability, normalized density entropy, connected-pair fraction,
community-pair cohesion, modularity, and the previous equal-weight geometric
mean remain available as **diagnostics only**. They do not determine the
automatic threshold. The Pareto frontier is also a separate comparison, not
the selection rule. This is an exploratory graph-sparsification heuristic,
not a statistically validated optimum.

Verified example for the current version 2 response-case dataset (abbreviated):

```json
{
  "recommended_threshold": 0.6,
  "target_average_degree": 4.0,
  "manual_primary_threshold": 0.5,
  "is_fallback": false,
  "selection_method": "target_average_degree",
  "recommended_metrics": {
    "threshold": 0.6,
    "node_count": 60,
    "edge_count": 114,
    "density": 0.064407,
    "average_degree": 3.8,
    "connected_component_count": 11,
    "component_sizes": [10, 10, 10, 5, 5, 5, 4, 3, 3, 3, 2],
    "isolated_node_count": 0,
    "stability_score": 0.810271,
    "robustness_score": 0.232471
  },
  "candidate_evaluations": ["..."],
  "explanation": "Selected 0.60 ... to target an average degree of 4.0..."
}
```

For this dataset, 0.10 produces 1,079 edges and average degree 35.967; the
selected 0.60 produces 114 edges and average degree 3.8. The 0.30, 0.50, and
0.60 manual comparisons remain available from `/threshold-sensitivity`.
Edges represent profile similarity, not observed friendship or proven peer
influence.

The response also includes:

- `comparison_evaluations`: rows for the recommended threshold and the fixed
  manual thresholds 0.30, 0.50, and 0.60. Each row reports edge count, density,
  average degree, the robustness diagnostics, the previous robustness
  geometric mean, and weighted modularity separately for Louvain and Greedy
  Modularity. These metrics do not select the threshold.
- `pareto_thresholds`: thresholds not dominated across stability, density
  entropy, connected-pair fraction, and community-pair cohesion. A threshold is
  dominated when another is at least as high on all four factors and strictly
  higher on at least one. Pareto status is descriptive and does not change the
  target-average-degree recommendation.

Stability or robustness can be `null` when adjacent-threshold comparisons are
unavailable. The endpoint remains an exploratory heuristic, not a statistically
validated optimum.

### `GET /api/analytics/peer-discussion`

```json
{
  "discussion_status": [
    { "category": "Yes", "response_class": "answered", "count": 39, "percent": 65, "denominator": 60 }
  ],
  "best_friend_same_elective": [...],
  "best_friend_choice_reason": [...],
  "best_friend_marks_range": [...],
  "discussion_vs_friend_same_elective": {
    "test_used": "Fisher exact (two-sided)",
    "test_statistic": 2.103,
    "p_value": 0.278912,
    "sample_size": 60,
    "denominator": 60,
    "effect_size_name": "Cramer's V",
    "effect_size": 0.174714,
    "interpretation": "...",
    "note": "..."
  },
  "discussion_friend_crosstab": {
    "rows": [
      {
        "discussion_status": "Yes",
        "same_elective_count": 22,
        "different_elective_count": 17,
        "row_total": 39,
        "same_elective_percent": 56.4,
        "different_elective_percent": 43.6
      }
    ],
    "sample_size": 60,
    "denominator": 60,
    "discussion_missing_count": 0,
    "friend_choice_missing_count": 0,
    "discussion_invalid_count": 0,
    "friend_choice_invalid_count": 0
  },
  "interpretation_note": "..."
}
```

`discussion_friend_crosstab` contains complete, valid Yes/No pairs; percentages
are within each discussion-status row. Missing or invalid values are excluded
from the Fisher table and reported separately. The test uses a two-sided Fisher
exact test for the sparse 2×2 table; its p-value is descriptive and does not
imply causation.

### `GET /api/analytics/academic`

```json
{
  "academic_outcome": [...],
  "course_difficulty": [...],
  "final_score_range": [...],
  "study_hours_per_week": [...],
  "score_met_expectations": [...],
  "ordinal_associations": [
    {
      "analysis": "final_score_by_ordered_academic_outcome",
      "x_variable": "final_score_range",
      "y_variable": "academic_outcome",
      "sample_size": 44,
      "denominator": 60,
      "excluded_count": 16,
      "spearman_rho": 0.400,
      "p_value": 0.0074,
      "p_value_method": "two-sided permutation, 9999 shuffles, seed=42"
    }
  ],
  "ordinal_pair_data": [
    {
      "analysis": "final_score_by_ordered_academic_outcome",
      "x_variable": "final_score_range",
      "y_variable": "academic_outcome",
      "x_categories": ["..."],
      "y_categories": ["..."],
      "points": ["..."],
      "sample_size": 44,
      "denominator": 60,
      "excluded_count": 16,
      "spearman_rho": 0.400,
      "p_value": 0.0074
    }
  ],
  "community_score_distributions": [
    {
      "threshold": 0.5,
      "algorithm": "Greedy modularity",
      "community_id": "C01",
      "community_size": 10,
      "valid_score_count": 7,
      "missing_score_count": 0,
      "unranked_score_count": 3,
      "score_min_rank": 1,
      "score_q1_rank": 4,
      "score_median_rank": 5,
      "score_q3_rank": 6,
      "score_max_rank": 7,
      "score_distribution": ["..."]
    }
  ],
  "interpretation_note": "..."
}
```

The academic endpoint preserves existing fields and adds ordinal category-pair
counts for plotting, pairwise associations among the ordered final-score,
academic-outcome, and study-hour variables, and aggregate final-score
distributions for the existing 0.50 community assignments. Academic outcome
ranks are F < D < C < B < A < S; study-hour ranks follow increasing numeric
brackets, including 6–8 hours. Ordinal ranks represent category order, not
equal numeric intervals; unranked, inapplicable, invalid, and missing values
are excluded and counted. Community summaries do
not include respondent IDs. Small community distributions remain separate and
should be treated descriptively rather than as reliable inferential comparisons.

---

## Electives

### `GET /api/electives`

```json
{
  "count": 5,
  "catalogue_note": "...",
  "electives": [
    {
      "id": "EL001",
      "code": null,
      "name": "Machine Learning",
      "description": null,
      "topics": [],
      "prerequisites": [],
      "difficulty_level": null,
      "expected_workload_hours_per_week": null,
      "assessment_pattern": null,
      "skills_gained": [],
      "suitable_interests": ["data", "AI", "statistics", "programming"],
      "career_areas": [],
      "materials": [],
      "data_verified": false
    }
  ]
}
```

### `GET /api/electives/{elective_id}`

Returns the elective object or `404`.

### `GET /api/electives/{elective_id}/materials`

Returns external learning resources mapped to the elective ID in
`data/catalogue/learning_resources.json`. These resources do not verify the
institution's elective syllabus. An elective with no mapped resources returns
`materials_available: false`.

```json
{
  "elective_id": "EL001",
  "elective_name": "Machine Learning",
  "materials_available": true,
  "materials_note": null,
  "materials": [{
    "id": "google-ml-crash-course",
    "title": "Machine Learning Crash Course",
    "provider": "Google for Developers",
    "url": "https://developers.google.com/machine-learning/crash-course/",
    "elective_ids": ["EL001"]
  }]
}
```

### `GET /api/resources`

Lists curated external resources. Add `?elective_id=EL001` to filter by an
existing elective ID. Resource-level fields, provider source, cost label and
verification notes are in the JSON catalogue.

---

## Planner

> **Storage note:** Profiles are stored in `data/planner/profiles.json`.  
> This is a development-only file store, not an authenticated user system.  
> Do not store real student IDs, names, or contact details.  
> The client must generate and persist the token (UUID recommended).

### `POST /api/planner/profile`

**Request:**

```json
{
  "token": "550e8400e29b41d4a716446655440000",
  "alias": "Student A",
  "branch": "CSE",
  "year": "3",
  "interests": ["AI", "data", "programming"],
  "preferred_subject_areas": ["CS"],
  "preferred_topics": [],
  "preferred_skills": [],
  "completed_electives": []
}
```

**Response `201`:**

```json
{ "created": true, "token": "550e8400e29b41d4a716446655440000" }
```

**`409`** — token already exists.

### `GET /api/planner/profile/{token}`

Returns full profile or `404`.

### `PATCH /api/planner/profile/{token}`

Same body as POST. Replaces mutable fields. Token in path must match body.

### `DELETE /api/planner/profile/{token}`

```json
{ "deleted": true, "token": "..." }
```

### `PUT /api/planner/profile/{token}/shortlist`

```json
{ "elective_ids": ["EL001", "EL003"] }
```

**Response:**

```json
{ "token": "...", "shortlisted_electives": ["EL001", "EL003"] }
```

### `GET /api/planner/profile/{token}/shortlist`

```json
{ "token": "...", "shortlisted_electives": ["EL001", "EL003"] }
```

### `POST /api/planner/profile/{token}/comparisons`

```json
{ "elective_ids": ["EL001", "EL002"] }
```

**Response:**

```json
{ "token": "...", "comparison_index": 0, "elective_ids": ["EL001", "EL002"] }
```

### `GET /api/planner/profile/{token}/comparisons`

```json
{ "token": "...", "saved_comparisons": [["EL001", "EL002"]] }
```

### `DELETE /api/planner/profile/{token}/comparisons/{index}`

Removes one saved comparison by its current zero-based list index. Returns
`404` if the index does not exist. Comparison sets contain two to four IDs.

---

## Recommendations

### `POST /api/recommendations`

**Request:**

```json
{
  "branch": "CSE",
  "year": "3",
  "interests": ["AI", "data", "statistics"],
  "preferred_subject_areas": ["CS"],
  "preferred_topics": ["classification"],
  "preferred_skills": ["model evaluation"],
  "completed_electives": ["EL005"],
  "max_results": 5
}
```

**Response:**

```json
{
  "recommendations": [
    {
      "elective_id": "EL001",
      "elective_name": "Machine Learning",
      "code": null,
      "score": 4,
      "data_verified": false,
      "match_reasons": [
        "Matches your interest(s): ai, data, statistics.",
        "Aligns with your preferred subject area(s): cs."
      ],
      "warnings": [],
      "topics": [],
      "skills_gained": [],
      "career_areas": [],
      "difficulty_level": null,
      "expected_workload_hours_per_week": null,
      "prerequisites": [],
      "materials_available": true
    }
  ],
  "count": 1,
  "catalogue_available": true,
  "unverified_catalogue_note": "1 of 1 result(s) are from unverified catalogue entries...",
  "methodology_note": "Matching is rule-based: electives are ranked by overlap between your stated interests and the elective's suitable_interests tags...",
  "fallback_note": null
}
```

**When catalogue is empty:**

```json
{
  "recommendations": [],
  "count": 0,
  "catalogue_available": false,
  "fallback_note": "No elective catalogue data is available yet. Populate data/catalogue/electives.json...",
  "methodology_note": null
}
```

---

## Frontend integration checklist

- [ ] Read `CORS_ORIGINS` from an env file (e.g. `.env.local`), not hardcoded.
- [ ] Generate a UUID token in the browser and persist it in `localStorage` (or a cookie).  Warn the user clearly that this is not a secure account — clearing storage loses their saved data.
- [ ] Treat any `data_verified: false` field on an elective as provisional.
- [ ] Handle `503` from analytics gracefully (show "Research data loading…" or "Data not available on this instance").
- [ ] Display `methodology_note` and `interpretation_note` on analytics and recommendation views.
- [ ] Do not display raw respondent IDs as names.
  The analytics API strips case identifiers from aggregate statistics.

## Statistical and network robustness fields

The existing analytics routes have additive robustness fields; existing
threshold selection and network semantics are unchanged.

- `GET /api/analytics/peer-discussion` adds `sample_odds_ratio`,
  `sample_odds_ratio_ci_lower`, `sample_odds_ratio_ci_upper`, and
  `sample_odds_ratio_ci_method` inside `discussion_vs_friend_same_elective`.
  The Fisher p-value remains two-sided and probability ordered; `effect_size`
  remains descriptive Cramér's V. The interval fields are `null` and the
  method says why when the exact conditional SciPy interval is unavailable.
- `GET /api/analytics/academic` adds `spearman_rho`,
  `spearman_ci_lower`, `spearman_ci_upper`, `p_value_raw`, `p_value_holm`,
  `bootstrap_valid_resamples`, `bootstrap_resamples_requested`, and
  `bootstrap_seed` for the three existing ordinal comparisons. Pairwise
  `sample_size`, `denominator`, missing and unranked counts are retained.
- `GET /api/analytics/communities?threshold=...` adds aggregate
  `seed_stability` when a matching Phase 2.1 summary exists. It contains
  pairwise ARI/NMI and modularity/community-size quantiles, not node labels.
- `GET /api/analytics/threshold-sensitivity` keeps its existing `thresholds`
  array and adds a `robustness` object containing aggregate observed-threshold
  summaries, adjacent-threshold edge Jaccard and partition agreement,
  alternative-weight comparisons, and centrality-rank sensitivity.

Robustness tables are loaded only from the versioned aggregate outputs. The
statistical snapshot is used only when its input SHA-256 matches the current
validated analysis dataset. No response-case-level robustness ranking or
identifier is returned by these additions. Similarity edges and rankings do
not represent friendships or actual social influence.
