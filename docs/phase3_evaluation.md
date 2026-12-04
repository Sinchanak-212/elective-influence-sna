# Phase 3 — System Evaluation and Research Validation

**Status:** source and saved-output review completed 2026-12-04. Human participant usability testing remains pending. The local dashboard could not be opened in this environment because `127.0.0.1:5173` refused the connection; source-level UI review is reported separately below.

## Evaluation plan and evidence boundary

This evaluation uses the project's existing recommendation code, catalogue, tests, prepared analysis data, versioned aggregate snapshots, API implementation, and frontend source. It does not treat provisional catalogue tags as verified syllabus facts or create response records, preference labels, user feedback, or observed social ties. Recommendation probes below are synthetic single-tag inputs constructed from the existing catalogue solely to inspect deterministic software behavior; they are not students and are not ground truth.

No recommender accuracy metric (precision, recall, NDCG, satisfaction, or suitability) can be estimated without independent relevance judgments or observed student choices. The catalogue has no enrollment/popularity counts, so a popularity baseline is also unsupported. The only ranking baseline used here is an explicitly weak alphabetical catalogue-order baseline; it tests personalization/ranking behavior, not recommendation quality.

## 3.1 Elective recommendation evaluation

### Existing method

`api/routers/recommendations.py::_score_elective` excludes completed electives, then counts exact, case-normalized set overlap between request interests / preferred subject areas and each elective's `suitable_interests` tags. A preferred subject-area overlap receives the existing additional point. Exact overlap with catalogue `topics` and `skills_gained` adds one point per matched value. Candidates with score zero are omitted. The endpoint sorts descending by score and then elective name ascending, and caps results at `max_results`. Branch and year do not change the score or filter results. They add an informational branch explanation only when a result already qualifies. Verified prerequisites, difficulty, and workload can produce warnings/reasons, but the current five catalogue records are unverified and those fields are empty or null. The survey dataset is not used by this endpoint.

The matching explanation review found one accuracy issue: subject-area tags were merged into the interests set before the `Matches your interest(s)` explanation was created. As a result, a subject-area-only request could be described as an interest match. The implementation now separates the two explanation inputs while preserving the same score formula and ranking. Regression tests cover subject-only and overlapping interest-plus-subject input.

### Catalogue-only diagnostic probes

There are 15 distinct `suitable_interests` tags across the five provisional entries. A single-tag synthetic query was run for each tag. All 15 produced at least one result; across these queries all five catalogue entries appeared at least once, with 17 total query-result pairs and an average of 1.13 candidates per query. Two tags (`data`, `programming`) returned two candidates; the remaining 13 returned one. For these one-tag probes, the score ties follow the documented alphabetical tie-break. Compared with the simple baseline that always picks the alphabetically first catalogue entry (Computer Networks), the personalized top result matched the baseline on 3 of 15 probes. This difference shows that tag inputs can change the top result; it says nothing about whether those results fit real student preferences.

Repeated execution with identical inputs is deterministic by construction (stable exact sets and sorting); the API tests cover representative response behavior. We do not report an empirical ranking-quality score because no independent labels exist. Empty interests/topics/skills yield no matches. Branch/year alone also yield none, since those fields are informational rather than scoring criteria. This is honest fallback behavior, but means incomplete profiles may get an empty finder until they provide a matching tag. The UI should be usability-tested to see whether that limitation is clear.

### Catalogue coverage gaps

All five entries have `data_verified: false` and some suitable-interest tags. All have empty topics, skills, career areas, prerequisites, and embedded materials; difficulty and workload are null. Separate curated official-resource mappings exist, one per elective, but do not constitute institutional syllabus verification. Course descriptions/codes and tag suitability remain provisional per the catalogue documentation. Consequently, topic/skill scoring, verified prerequisite warnings, difficulty/workload explanations, and institution-specific claims cannot currently be evaluated.

## 3.2 Research findings validation

### Data unit and analysis denominators

The current report and API describe 60 engineering **response records**, not 60 verified distinct people. Source student IDs are absent for 32 records; the project cannot verify a one-record-per-person mapping. Effective n is analysis-specific and missing/unrankable values are excluded pairwise for the ordinal analyses. The report records `n=44/60`, `46/60`, and `40/60` for the three Spearman comparisons. The peer-discussion 2x2 test uses 60 complete valid binary pairs (`n=60`, denominator 60) in the saved v3 result. No inference should assume independent, distinct persons with certainty.

### Self-reported peer-discussion comparison

The saved aggregate v3 output reports a two-sided probability-ordered Fisher exact p-value of 0.278912, cross-product sample odds ratio of 2.10294, and descriptive Cramér's V of 0.174714 for discussion status by best-friend same-elective response. The 2x2 table has minimum expected count 10.5, but Fisher is retained as the documented exact test. The exact conditional 95% odds-ratio interval is unavailable because SciPy is absent in the environment used to generate the saved result. No significant association was detected at 0.05; that is not evidence of no association. The measures compare self-reports; they do not identify peers, establish a tie, or support causal influence claims.

### Academic ordinal associations

Saved v3 Spearman permutation tests use pairwise complete, rankable responses, 9,999 two-sided permutations with fixed seeds, and Holm adjustment across the three declared comparisons. The results recorded in `docs/report_outline.md` and `robustness_v3/academic_spearman_statistics.csv` are:

| Comparison | n / denominator | Spearman rho | Raw p | Holm p | Paired bootstrap 95% CI |
|---|---:|---:|---:|---:|---:|
| Final-score range vs academic outcome | 44 / 60 | 0.400 | 0.0074 | 0.0222 | [0.057, 0.710] |
| Study hours vs academic outcome | 46 / 60 | 0.229 | 0.1261 | 0.2522 | [-0.040, 0.471] |
| Final-score range vs study hours | 40 / 60 | -0.107 | 0.5109 | 0.5109 | [-0.408, 0.215] |

Each interval is a paired percentile bootstrap from 5,000 resamples; all 5,000 were valid. The first is the only comparison with a Holm-adjusted p below 0.05, and its interval excludes zero. This remains an exploratory association in a small convenience sample with unverified person-level independence; it is not causal, predictive, or generalizable evidence.

### Network and robustness interpretations

The network is a weighted exact-match profile-similarity graph over response records using the active weights (preferred subject 0.50, branch 0.20, primary reason 0.20, year 0.10) and positive-score thresholding. Its edges represent similarity in reported profiles; no friendship, discussion tie, or actual social influence is encoded. The active target-average-degree selector recommends 0.60; it is an exploratory sparsification heuristic, not an objectively optimal statistical threshold. This recommendation and the production weights remain unchanged.

The current report records 60 eligible records, 114 edges at 0.60 (average degree 3.8), 11 connected components, largest component size 10, and no isolates. At 0.50 there are 213 edges and two components. The 50-seed Louvain runs at 0.60 produced median ARI/NMI 1.000 and 11 communities per run; this is algorithmic repeatability conditional on this graph, not validation of community meaning. Threshold and weight scenarios in `robustness_v2`/`robustness_v3` show that graph density, partitions, and centrality order depend on modeling choices; sensitivity is descriptive and does not choose new weights/thresholds.

### Snapshot/API/dashboard consistency

Existing parity tests compare selected saved v2/v3 network summary metrics with live calculation paths and do not regenerate snapshots. API tests compare network nodes/edges, community coverage, and threshold metrics with `api.data_loader` calculations. `api/routers/analytics.py` exposes the v3 saved aggregate uncertainty tables only when their input dataset hash matches the current prepared dataset. The corresponding Research Analytics page renders denominators, missingness, bootstrap intervals, raw and Holm-adjusted p-values, and interpretation notes from those API fields. The saved v3 manifest records `code_worktree_dirty: true` and source revision `305c5d6…`, while the current checkout is later; this is a provenance limitation, not by itself evidence that the output is inconsistent. No saved snapshots were regenerated for this evaluation.

## 3.3 Application usability evaluation

### Source-level review

The router exposes all six Research Analytics routes/pages and the six requested Elective Assistant experiences (Finder, Explore, details, Compare, Planner, Materials). The UI uses shared loading, error, empty, data-unavailable, interpretation, and unverified-notice states. Research components provide empty states for unavailable crosstabs/ordinal points. Error states display messages but do not expose a shared retry button; failures require resubmission where available or page reload. Several tables declare horizontal overflow wrappers. The sidebar initially occupied 240px at a 390px viewport, leaving the dashboard text cramped; it now starts collapsed below the existing 768px medium breakpoint. Navigation links and its expand/collapse button now have accessible names and state. At 390px, the tested dashboard document width matched the viewport (390px), and the main content had about 326px available. A full keyboard/screen-reader audit remains outstanding.

### Live route and data checks

The local FastAPI and Vite applications were started without modifying survey or analysis files. The rendered Research Analytics dashboard loaded the aggregate dataset and showed 60 engineering response records, 60 eligible nodes, 114 edges, density 0.064 and 11 Louvain communities at the automatic 0.60 threshold. The threshold sensitivity page loaded all ten observed/reference cutoffs and 12 fixed weight comparisons. The peer page showed n=60, sample odds ratio 2.103, p=0.279, Cramér's V=0.175 and the explicit unavailable confidence interval. Academic Insights showed the saved three comparisons with matching sample sizes, rho, 95% intervals, raw p-values and Holm-adjusted values from the API. Direct same-origin browser GET checks for catalogue and analytics endpoints returned HTTP 200; no browser console errors were observed during the page review.

A synthetic Finder query for the existing tag `data` returned Database Management Systems and Machine Learning, each with score 1 and the matching-tag explanation. The page labels the results as unvalidated and the entries as provisional. Compare rendered the selected pair and identified unverified fields; each showed one curated learning resource. Explore, details, materials and planner rendered the catalogue/resource content; the planner showed no existing profile and no shortlist, and no planner profile, shortlist, or comparison was saved. These are functional smoke checks, not human usability results.

Some pages remain calculation-heavy: Academic Insights took several seconds before results appeared during this local run. Error-state recovery was not fault-injected, so actual recovery after a backend outage is not verified. The mobile check covered the dashboard at 390px; other pages and assistive-technology behavior still need structured manual review.

### Human evaluation protocol (pending)

1. Recruit 5–8 volunteer students from the intended audience; participation is optional and does not affect course access or elective allocation. Obtain informed consent and avoid collecting names, grades, student IDs, or sensitive preference profiles. If institution rules require ethics approval, obtain it before recruitment.
2. Use a clean demo profile and synthetic preferences; do not record free-text personal data. Provide a neutral task sheet and a standardized device/view size for comparable tasks; repeat key layout tasks at a narrow mobile viewport.
3. Tasks: (a) locate an elective and identify which catalogue fields are provisional; (b) submit a broad interest and explain why the top results appeared; (c) compare two electives and identify unknown fields; (d) add/remove an elective in the planner and assign its preference category; (e) find the mapped official learning resource; (f) locate the 0.60 network-threshold explanation and distinguish response records from people; (g) find the sample size, p-value, CI and Holm correction for an academic association.
4. For each task, record only completion (yes/no), time to completion, wrong turns/help required, and observed accessibility/layout barriers. Do not record participants' elective choices or personal details. Summarize task completion and median time descriptively; report participant count and missing task observations. Use SUS only if a validated, consistently administered questionnaire is approved and stored separately with consent; no SUS results are claimed now.
5. Ask participants to think aloud only with consent; take de-identified notes. Separate observed usability issues from preference opinions. Do not interpret a small formative sample as population-level evidence.
6. Retest after any future UI change using the same tasks and record version/device conditions. Preserve raw notes securely and publish only aggregate, non-identifying summaries.

**Status:** protocol prepared; no participants were recruited and no usability scores or feedback are claimed.

## 3.4 Reporting recommendations and remaining evidence needs

Use `docs/report_outline.md` as the academic results spine. Present the final-score/outcome association as exploratory evidence with n, denominator, 95% CI, raw p, Holm p, and limitations. Present the peer-discussion Fisher test as no detected association at the chosen level, alongside its OR, effect size, missingness and unavailable interval. Present graph/threshold/community results as descriptive model outputs, and explicitly label robust findings only as computationally stable under specified seeds/specifications—not as valid social relationships. Separate completed software behavior tests from evidence that requires students or official institutional documents.

**Completed in this phase:** catalogue-only recommender diagnostics; research metric/source consistency review; one explanation-label correction with regression tests; source-level page review; human usability protocol.

**Not established:** recommendation relevance/accuracy, student satisfaction, actual user usability, person-level independence, causal influence, actual social network structure, institution-verified catalogue facts, or an exact Fisher odds-ratio interval in the current environment.
