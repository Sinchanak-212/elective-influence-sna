# Report outline — version 2 canonical dataset

## Snapshot status and provenance

- `analysis_v2` is a preserved historical snapshot generated with the earlier
  threshold-selection rule; its saved recommendation of 0.10 is not the active
  recommendation.
- `analysis_v3` is the current selector snapshot and recommends 0.60. Runtime
  APIs recalculate from the active prepared dataset. Fixed-threshold network
  summaries at 0.30, 0.50, and 0.60 are checked against the saved v2/v3
  summaries by the snapshot parity test.
- Future snapshots record the input dataset SHA-256, Git revision when
  available, dirty-working-tree status, Python/package versions, UTC timestamp,
  analysis version, similarity weights, and threshold-selection rule. Existing
  v2/v3 snapshots and manifests remain historical and are not rewritten.

## Population and data validation

- The canonical latest Google Forms export has 61 response rows: 60 engineering
  response records and one Law response. Retain the Law row in the
  anonymized/versioned data with an exclusion status; exclude it from
  engineering analyses.
- There are 32 missing source student IDs, 25 missing timestamps, and 29
  unique populated source IDs. No repeated populated IDs, exact duplicate
  source rows, or duplicate normalized answer payloads were found.
- Do not merge the previous anonymized dataset: no verified identity crosswalk
  is available. The 36 potentially new records are not 36 confirmed new
  people. Similar answers do not establish identity.
- The analysis-ready dataset omits names, emails, source student IDs,
  timestamps, and college fields. Random response-case identifiers do not
  establish one row per person.
- Missing answers are handled per analysis. The programming-recommendation
  answer is missing for one engineering response record; it does not exclude
  that case from unrelated analyses.

## Research design and methods

- The study is an exploratory, cross-sectional convenience sample based on
  self-reported responses. Do not make causal or population-wide claims.
- The graph is a weighted elective/profile-similarity network, not an observed
  friendship network. Nodes are response cases; edges are calculated from
  elective profile attributes. The survey has no source-target friendship
  nominations. Do not infer friendship from similarity, discussion, or
  best-friend responses.
- Preserve the existing profile weights: preferred subject 0.50, branch 0.20,
  primary reason 0.20, year 0.10. Edges exist only for positive scores meeting
  the selected threshold.
- Select the automatic threshold from distinct positive observed edge scores
  by choosing the candidate graph whose average degree is closest to 4; exact
  ties prefer the higher, sparser threshold. The previous robustness
  geometric-mean factors and weighted modularity remain diagnostics only.
  Selection does not force connectivity or add edges below threshold.
- Compare Louvain and Greedy Modularity on the same cohort and threshold.
  Their partitions describe the modeled graph and are not validation of real
  social groups.
- Report node/edge counts, density, components, isolates, centralities,
  weighted degree, community sizes, modularity, assortativity, and threshold
  sensitivity as graph-dependent descriptive quantities.
- For peer discussion versus best-friend same-elective response, use the
  two-sided Fisher exact test for the valid 2x2 table. Report the valid n,
  denominator, missing/invalid counts, odds ratio, p-value, and Cramér's V;
  interpret the effect size descriptively.
- Use Spearman permutation tests for documented ordinal variables only.
  Academic outcomes are ordered F < D < C < B < A < S; numeric study-hour
  brackets increase through 6–8 and more than 8 hours; declared score brackets
  are ordered. Irregular preparation and unrankable/withheld values are
  excluded and counted. Category order does not imply equal intervals.
- For the three predefined Spearman comparisons, retain the raw two-sided
  permutation p-values, add Holm step-down adjusted p-values, and report
  95% paired percentile-bootstrap intervals from 5,000 resamples per pair.
  Recompute average tied ranks within each resample; report valid resample
  counts and preserve pairwise-complete n and the 60-record denominator.
- The discussion comparison's `sample_odds_ratio` is the cross-product
  estimate. Keep the existing probability-ordered two-sided Fisher p-value
  and descriptive Cramér's V. Exact conditional odds-ratio limits are shown
  only when the installed SciPy API supports them; they are unavailable in the
  current environment because SciPy is not installed.
- Show final-score distributions by the existing 0.50 community assignments
  with group sizes. Do not merge small communities; avoid inferential
  comparisons for small groups.

## Current validated analysis results

- **Cohort:** 60 engineering response records; distinct people are not
  verified. Profile fields, elective preference, discussion answers, and
  academic outcome are available for all 60 response records.
- **Sampling and identity:** this is a cross-sectional, self-reported
  convenience sample. Source IDs are missing for 32 records; 29 populated IDs
  were unique in this export, with no repeated populated IDs detected. No
  crosswalk verifies distinct individuals or permits reconciliation with the
  earlier dataset. Do not interpret 60 records as 60 verified people.
- **Network eligibility:** 60/60 have the four profile fields. The
  automatically recommended threshold is 0.60, selected to target an average
  degree of 4 (observed average degree 3.8). This is an exploratory heuristic,
  not a statistically validated optimum.
- **Threshold comparisons:**

  | Threshold | Edges | Avg degree | Density | Components | Largest component | Isolates |
  |---|---:|---:|---:|---:|---:|---:|
  | 0.10 observed candidate | 1,079 | 35.967 | 0.609605 | 1 | 60 | 0 |
  | 0.30 manual | 446 | 14.867 | 0.251977 | 1 | 60 | 0 |
  | 0.50 manual primary | 213 | 7.100 | 0.120339 | 2 | 55 | 0 |
  | 0.60 automatic and manual | 114 | 3.800 | 0.064407 | 11 | 10 | 0 |

- **Communities:** at 0.50, both algorithms return nine communities of sizes
  10, 10, 10, 6, 5, 5, 5, 5, and 4; weighted modularity is 0.762 for each.
  At 0.60, both algorithms return eleven communities of sizes 10, 10, 10, 5,
  5, 5, 4, 3, 3, 3, and 2; weighted modularity is about 0.805 for each.
  Algorithm agreement at a threshold is not evidence of direct friendship or
  social-group validity.
- **Peer discussion:** all 60 engineering response records have complete valid
  Yes/No answers for discussion and best-friend same-elective comparison. The
  Fisher exact p-value is 0.2789 (`sample_odds_ratio` 2.103; Cramér's V
  0.175). The exact conditional interval is unavailable because SciPy is not
  installed. This association does not identify a discussion partner or
  establish a causal relationship.
- **Academic associations:** final-score range vs academic outcome has n=44,
  Spearman rho=0.400, raw permutation p=0.0074, Holm p=0.0222, paired
  bootstrap 95% CI [0.057, 0.710]; study hours vs academic outcome has n=46,
  rho=0.229, raw p=0.1261, Holm p=0.2522, CI [-0.040, 0.471]; final-score
  range vs study hours has n=40, rho=-0.107, raw p=0.5109, Holm p=0.5109,
  CI [-0.408, 0.215]. Each interval used 5,000 resamples; all 5,000 were
  valid for each comparison. These remain exploratory pairwise-complete
  estimates, not causal or predictive findings.
- **Robustness:** at threshold 0.60, the 50 Louvain runs had pairwise ARI and
  NMI medians of 1.000; modularity ranged only from 0.804668 to 0.804668
  after displayed precision, and the community count was 11 in every run.
  This describes the observed seed-42 graph and inputs; it does not validate
  the community interpretation. Threshold and alternative-weight results are
  descriptive sensitivity analyses in `robustness_v2` and `robustness_v3`;
  they do not select new weights or thresholds.
  Adjacent-threshold edge Jaccard ranged from 0.205 (0.80→0.90) to 0.888
  (0.40→0.50); Louvain ARI for those pairs ranged from 0.252 to 1.000.
  At 0.60, equal weights gave edge Jaccard 0.298 and Louvain ARI/NMI
  0.274/0.704 versus baseline; subject-category-only weights gave 0.582 and
  0.955/0.972. These are sensitivity contrasts, not criteria for selecting a
  preferred model. Centrality rank correlations ranged from -0.029 to 0.866
  across baseline threshold comparisons and 0.062 to 0.944 for alternative
  weight comparisons; top-5/top-10 overlaps also varied.
- **Limitations:** incomplete identifiers prevent verified person-level
  counts/reconciliation; self-report and small convenience-sample selection
  limit generalization; profile weights and thresholding shape the graph;
  communities and centrality are model-dependent; no observed social ties are
  available.

## Suggested reporting tables and figures

1. Response, exclusion, missingness, duplicate, and analysis-specific sample
   size summary.
2. Elective preference and academic outcome distributions.
3. Discussion-by-best-friend same/different elective crosstab, valid n,
   missingness, Fisher result, and effect size.
4. Network and threshold comparison at 0.10, 0.30, 0.50, and 0.60.
5. Louvain/Greedy community sizes and modularity at each selected threshold.
6. Academic ordinal associations with n, denominator, missing/unranked values,
   Spearman rho, and permutation p-value.
7. Final-score distributions by existing profile-similarity community,
   including group sizes and a small-group caution.
8. Statistical uncertainty table with raw and Holm-adjusted p-values,
   bootstrap intervals and valid resample counts, stating when an exact
   Fisher odds-ratio interval is unavailable.
9. Separate seed, threshold, similarity-weight and centrality-ranking
   sensitivity summaries. Do not label findings stable/unstable without
   approved numerical criteria.

## Phase 3 system evaluation

See [Phase 3 evaluation](phase3_evaluation.md) for the catalogue-only recommender diagnostics, research validation, usability protocol, and explicit boundaries where ground-truth or participant evidence is unavailable.
