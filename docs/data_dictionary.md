# Version 2 survey data dictionary

## Source and validation

The canonical source is the latest complete Google Forms CSV export. The source
export and the previous anonymized dataset are read-only. The validated export
contains 61 response rows: 60 engineering response records and one Law record.
The Law record remains in the anonymized file with
`analysis_cohort=excluded_non_engineering` and is excluded from engineering
analyses.

There are 32 missing source student IDs, 25 missing timestamps, 29 unique
populated source IDs, no repeated populated source IDs, no exact duplicate
source rows, and no repeated normalized answer payloads. Similar-looking
answers are never used to reconcile identity. No crosswalk to the older
anonymized dataset was available, so datasets were not merged. In particular,
the 36 potentially new response records do not establish 36 new people.

The aggregate validation report is written locally to
`data/processed/survey_validation_v2.json`. It records missingness, duplicate
checks, exclusion counts, and analysis-specific sample sizes, including
missing, unranked, and invalid-pair counts; it contains no source identifiers.
Both `data/raw/` and `data/processed/` are gitignored.

All counts are response-record counts. Thirty-two source records have no
student ID, and no identity crosswalk verifies that the 60 engineering records
represent 60 distinct people. Duplicate-ID and duplicate-answer checks did not
find repeats in this export, but those checks do not establish person-level
uniqueness. The survey is a cross-sectional, self-reported convenience sample;
results should not be generalized to all students or interpreted causally.

## Analysis-ready CSV

`data/processed/survey_responses_anonymized_v2.csv` retains the source response
rows but omits names, emails, source student IDs, timestamps, and college
fields. Its columns are:

| Column | Type | Meaning and handling |
|---|---|---|
| `response_case_id` | string | Random case code generated for analysis; not a student ID and no identity crosswalk is stored. |
| `branch` | string | Normalized branch label; Law is retained but excluded from engineering analyses. |
| `year` | string | Normalized ordinal year label (for example `1st`–`4th`). |
| `primary_reason` | string | Self-reported primary elective-choice reason. |
| `preferred_subject_category` | string | Preferred subject category. |
| `outside_interest_due_to_requirements_or_recommendations` | string | Self-reported reason for choosing outside an area of interest. |
| `response_to_faculty_recommended_programming` | string or null | Self-reported response to a programming-course recommendation; one engineering record is missing. |
| `study_hours_per_week` | string | Self-reported study-hours category; irregular preparation remains a category but is not ordinally ranked. |
| `final_score_range` | string | Self-reported final-score range or an explicit non-score category. |
| `score_met_expectations` | string | Self-reported score/expectation response. |
| `course_difficulty` | string | Self-reported difficulty, including not-completed responses. |
| `academic_outcome` | string | Self-reported academic outcome; withheld responses remain explicit. |
| `best_friend_same_elective` | string | Self-reported Yes/No answer; does not identify a friendship tie. |
| `discussed_elective_with_friends` | string | Self-reported Yes/No discussion answer; no discussion partners are identified. |
| `best_friend_choice_reason` | string | Respondent's answer about their best friend's choice. |
| `best_friend_marks_range` | string | Respondent's estimate/category for best-friend marks. |
| `analysis_cohort` | string | `engineering`, `excluded_non_engineering`, or `excluded_invalid_branch`; excluded cases are retained for aggregate validation and omitted from engineering analyses. |

Empty answers are null. No response is imputed, and a missing answer does not
remove a response case from unrelated analyses. Text normalization applies
Unicode normalization, whitespace trimming/collapse, equivalent dash
characters, leading formatting dashes, consistent Yes/No case, known branch
aliases, year suffixes, and trailing academic-outcome asterisks. Raw answers
remain unchanged in the original source.

## Analysis-specific eligibility and cohort sizes

All counts below refer to response records, not verified distinct people:

| Analysis | Eligible n | Rule |
|---|---:|---|
| Engineering descriptive cohort | 60 | Exclude the one Law record. |
| Profile-similarity network | 60 | Complete preferred subject, branch, primary reason, and year; incomplete cases remain eligible for unrelated analyses. |
| Elective preference distribution | 60 | Nonmissing preferred-subject category. |
| Discussion and best-friend binary comparison | 60 | Both answers are valid Yes/No values. |
| Academic outcome and difficulty distributions | 60 | Engineering denominator; missing, unknown, and inapplicable answers remain explicit. |
| Final-score range vs academic outcome | 44 | Both categories have documented ordinal ranks. |
| Study hours vs academic outcome | 46 | Both categories have documented ordinal ranks; “Irregular preparation” is excluded from ranks. |
| Final-score range vs study hours | 40 | Both categories have documented ordinal ranks. |

Academic outcome ranks are F < D < C < B < A < S; study-hour ranks follow
increasing numeric brackets, including 6–8 hours and more than 8 hours. Final
score ranks follow declared brackets only. These ordered categories do not imply
equal numerical intervals. Spearman results and the response-level network
remain exploratory.

These are analysis-specific effective sample sizes, not verified unique-person
counts. Academic association tests use pairwise-complete, rankable records;
unranked categories are excluded and reported separately. Network eligibility
is based on completeness of the four profile fields. Other analyses use their
own response-availability rules.

## Privacy and interpretation

Random response-case codes do not prove one row per person. Thirty-two records
lack a source student ID, and no direct identity reconciliation was established
against the older dataset. The API omits names, emails, source IDs, and
timestamps. The profile graph is not a friendship graph: similarity edges are
computed from survey attributes, while the survey contains no source-target
friendship nominations. Neither discussion nor best-friend answers are used to
invent network edges.

## Statistical and network robustness outputs

The aggregate-only `data/processed/robustness_v3/` output contains the input
dataset SHA-256, UTC generation timestamp, software versions, configuration,
and two summary tables. It contains no response-case identifiers or
case-level rankings. `peer_discussion_statistics.csv` names the 2x2
cross-product odds ratio `sample_odds_ratio`; the existing two-sided Fisher
exact p-value and descriptive Cramér's V are retained. The exact conditional
95% odds-ratio interval is unavailable in the current project environment
because SciPy is not installed; no substitute interval is imputed.

`academic_spearman_statistics.csv` reports the same three pairwise-complete
Spearman analyses, preserving raw permutation p-values and adding Holm
adjusted p-values over the predefined family of exactly three comparisons.
Its 95% intervals use a paired percentile bootstrap with 5,000 resamples,
seeds 42, 43, and 44 assigned to the documented comparisons, and average tied
ranks recomputed within each resample. `bootstrap_valid_resamples` excludes
constant-rank resamples; the effective sample size and denominator remain
available on each row. Missing, unknown, inapplicable, and unranked categories
remain excluded from ranks and are counted; no rank is invented for them.

`robustness_v1/` contains the 50-seed Louvain summary, while
`robustness_v2/` contains observed-threshold, alternative-weight, adjacent
partition/edge-overlap, and centrality-rank aggregate summaries. These
describe algorithm and specification sensitivity in profile-similarity
graphs. They do not identify friendships or actual social influence, and
unverified person-level independence remains a limitation.
