# Elective Influence Analytics (Exploratory SNA)

This project analyzes self-reported elective preferences, peer discussion, and
academic outcomes. Its graph is a weighted elective-profile similarity
network—not a verified friendship network and not evidence of social influence.

## Current dataset

The latest complete Google Forms export is the canonical source. The raw export
and the previous anonymized dataset are read-only and must never be merged by
guessing identities or similarity of answers. The versioned analysis dataset
retains all 61 response rows, including one non-engineering Law response; 60
engineering response records are eligible for engineering analyses. These are
response records, not 60 verified distinct people: 32 source rows lack student
IDs, and no identity crosswalk is available. The analysis does not claim that
the 36 potentially new responses represent 36 new people.

The analysis-ready file omits names, emails, source student IDs, timestamps,
and college fields. It contains randomly generated response-case codes, not
student identifiers. The Law response is retained with an exclusion status and
excluded from engineering-specific analyses. Missing fields are handled per
analysis rather than by dropping an entire record. The original source files
remain unchanged.

Current validation summary:

- 61 source rows; 60 engineering response records; 1 non-engineering exclusion.
- 32 missing source student IDs; 25 missing timestamps; 29 unique populated
  source IDs; 0 exact duplicate rows and 0 repeated populated IDs.
- Similarity-profile eligible: 60; discussion/best-friend binary pairs: 60.
- Rankable final-score/outcome pairs: 44; study-hours/outcome: 46;
  final-score/study-hours: 40. Numeric study-hour brackets include 6–8 hours;
  academic outcomes include F < D < C < B < A < S.
- The previous anonymized dataset is not merged because no verified
  respondent-level identity mapping is available.

## Survey distributions and co-preference network

The 61-record active export is the full survey cohort. Engineering-only
descriptive analyses use `analysis_cohort == "engineering"` together with a
populated branch that is not Law, yielding 60 response records. Missing branch
values are never inferred to be engineering records. Each distribution reports
its own valid-response count and missing count.

The preferred-category network is a separate one-mode projection. Its nodes are
anonymized engineering `response_case_id` values, and its edges join response
records that report the same `preferred_subject_category`. The active dataset
has 60 valid-category nodes and 196 unweighted category-sharing edges. Shared
category groups form clique-like components. This graph is not an elective
selection, friendship, peer discussion, or social-influence network.

## Prepare and rebuild

Use the corrected path to the latest export explicitly. These commands create
new versioned files; they do not overwrite either source dataset or the prior
analysis outputs.

```powershell
.\venv\Scripts\python.exe -m src.prepare_survey_dataset --input "C:\Users\User\Downloads\_sna social network analysis (Responses) - Form Responses 1 (1).csv"
.\venv\Scripts\python.exe -m src.rebuild_analysis_v2
.\venv\Scripts\python.exe -m unittest discover -s tests -v
.\venv\Scripts\python.exe -m pytest api\tests -v
cd frontend
npm run build
```

The preparation command writes the anonymized dataset and aggregate validation
report under `data/processed/`. The rebuild command writes network, community,
threshold, peer-discussion, and academic outputs under
`data/processed/analysis_v2/`. Existing runtime APIs prefer the validated v2
dataset when present and retain a legacy-data fallback for older installations.
Processed data and outputs are gitignored; do not commit them or raw exports.
The existing local `analysis_v2` snapshot was generated under the earlier
threshold rule and is preserved as history. Runtime APIs do not read its saved
recommendation; they recalculate from the active dataset on each request.
The current selector output was generated as a separate
`data/processed/analysis_v3/` snapshot (recommended threshold 0.60); v2 was not
overwritten. To create another version, pass an unused version number, for
example `python -m src.rebuild_analysis_v2 --output-version 4`. The builder
refuses to write into an existing output folder. New manifests record the
input dataset SHA-256, Git revision when available, dirty-working-tree status,
Python and analysis package versions, UTC generation time, analysis version,
similarity weights, and threshold-selection rule. These fields apply to
future snapshots; existing v2/v3 manifests remain unchanged. The response
count is not a verified distinct-person count: source IDs are missing for 32
records, and no identity crosswalk establishes that each case represents a
unique person. See [the Elective Assistant catalogue notes](docs/elective_assistant.md)
for external resource sources and the boundary between them and unverified
institution-specific elective facts.

Start the backend from the project root:

```powershell
.\venv\Scripts\python.exe -m uvicorn main:app --reload
```

Start the frontend from `frontend\`:

```powershell
npm run dev
```

## Methods and current results

The original similarity weights remain unchanged: preferred subject 0.50,
branch 0.20, primary reason 0.20, and year 0.10. The automatic threshold is
calculated at runtime from the distinct positive edge scores in the active
dataset. It selects the candidate whose graph average degree is closest to 4
(exact ties prefer the higher, sparser threshold); robustness, density,
community, and modularity metrics remain diagnostics only. For the current
dataset this selects **0.60**, giving 60 response-case nodes, 114 edges, density
0.064407, 11 components, and no isolates. The manual comparisons remain 0.30,
0.50, and 0.60:

| Threshold | Edges | Average degree | Density | Components | Isolates |
|---|---:|---:|---:|---:|---:|
| 0.10 observed candidate (not selected) | 1,079 | 35.967 | 0.609605 | 1 | 0 |
| 0.30 manual | 446 | 14.867 | 0.251977 | 1 | 0 |
| 0.50 manual primary | 213 | 7.100 | 0.120339 | 2 | 0 |
| 0.60 automatic and manual | 114 | 3.800 | 0.064407 | 11 | 0 |

Louvain and Greedy Modularity are evaluated on the same cohort and graph at
each threshold. At 0.60 both yield eleven communities, with sizes
10, 10, 10, 5, 5, 5, 4, 3, 3, 3, and 2; weighted modularity is approximately
0.805 for each. At 0.50 both yield nine communities, with sizes
10, 10, 10, 6, 5, 5, 5, 5, and 4; weighted modularity is approximately 0.762
for both. Community detection describes this modeled profile graph, not social
groups. The previous equal-weight geometric mean of stability, normalized
density entropy, connected-pair fraction, and community-pair cohesion remains
available as a supplementary diagnostic; none of these metrics or modularity
selects the threshold. This target-degree heuristic is exploratory, not a
statistically validated optimum.

For peer discussion versus a best friend choosing the same elective, the
two-sided Fisher exact test has n=60 and p=0.279; this is descriptive and does
not identify discussion partners. Spearman results are exploratory:

- Final-score range vs academic outcome: n=44, rho=0.400, permutation p=0.007.
- Study hours vs academic outcome: n=46, rho=0.229, p=0.126.
- Final-score range vs study hours: n=40, rho=-0.107, p=0.511.

These are convenience-sample, cross-sectional, self-reported analyses.
Associations are not causal or predictive; ordinal category ranks do not imply
equal intervals. No friendship edges are generated from elective similarity,
discussion answers, or best-friend responses.

See [the data dictionary](docs/data_dictionary.md), [API contract](docs/api_contract.md),
[report outline](docs/report_outline.md), [Elective Assistant resource notes](docs/elective_assistant.md),
and [research references](docs/research_references.md) for field, endpoint, resource and methodology details.

### Statistical uncertainty and network sensitivity

The separate aggregate `data/processed/robustness_v3/` snapshot preserves the
existing Fisher exact p-value and names its cross-product estimate
`sample_odds_ratio`. The current environment does not have SciPy installed,
so an exact conditional odds-ratio confidence interval is reported as not
available rather than approximated. Cramér's V remains a descriptive effect
size.

The three existing academic Spearman permutation tests retain their raw
p-values and add Holm-adjusted values for that predefined family of three.
Their 95% intervals use 5,000 paired percentile-bootstrap resamples with
fixed seeds and report valid resample counts. Current pairwise sample sizes
are 46, 44, and 40 response records (denominator 60). The findings remain
exploratory because the study is cross-sectional and convenience sampled, and
source IDs do not verify person-level independence.

For the current data, in the order study-hours/outcome, final-score/outcome,
and final-score/study-hours, the bootstrap intervals are [-0.040, 0.471],
[0.057, 0.710], and [-0.408, 0.215]; Holm-adjusted p-values are 0.2522,
0.0222, and 0.5109. These are descriptive associations, not causal effects.

The dashboard reports Louvain seed variation (`robustness_v1`), observed
threshold and alternative-weight sensitivity (`robustness_v2`), and
statistical uncertainty (`robustness_v3`) as separate analyses. These
summaries describe constructed profile-similarity graphs; they do not infer
friendships or actual social influence. They do not change the 0.60
recommendation, production weights, or threshold-selection method.


---

## Friendship Network & Influence Analysis Extension

The project has been extended with the newly collected friendship survey dataset (`data/raw/friendship_survey_responses.csv`, `n = 26` responses) while preserving the original similarity-network pipeline (`data/raw/survey_responses_anonymized.csv`).

- **Pipeline:** `src/analyze_friendship_network.py` builds a directed friendship nomination graph, detects reciprocal friendships and communities, computes degree/betweenness/closeness centrality, generates `outputs/graphs/friendship_network.png`, and exports `data/processed/friendship_nodes.csv`, `data/processed/friendship_edges.csv`, `data/processed/friendship_individual_influence.csv`, and `outputs/reports/friendship_analysis_summary.json`.
- **API:** `GET /api/analytics/friendship` in `api/routers/analytics.py`.
- **Frontend:** `Friendship Network` page (`/friendship`) in `frontend/src/pages/FriendshipAnalysis.tsx` with interactive network graph, individual influence table, influence vs. academic performance comparison, and positive/negative influence limitation note.
- **Limitations:** The recreated survey does not include a direct positive/negative influence valence question, so responses are not artificially classified as positive or negative. Academic performance comparisons are descriptive associations (`n = 26`) and do not establish causation.

### Running the Friendship Extension

```bash
python src/analyze_friendship_network.py
uvicorn main:app --reload --port 8000
cd frontend && npm run dev
```
