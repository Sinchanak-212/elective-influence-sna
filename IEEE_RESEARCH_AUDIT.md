# IEEE Research Audit: Elective Influence Analytics (`elective-influence-sna`)

**Audit Date:** 2026-12-27  
**Repository:** `elective-influence-sna`  
**Audit Scope:** Complete read-only technical, statistical, and methodological audit of source code, data manifests, processed outputs, robustness analyses, visualizations, and API/dashboard layers.

> **Epistemic Tagging Legend:**
> - **Verified:** Directly confirmed from inspected source code, manifest JSONs, or generated CSV/JSON outputs.
> - **Inferred:** Reasonable methodological or analytical interpretation supported by inspected evidence.
> - **Unverified:** Requires additional external evidence, raw data inspection, or new computation not present in the inspected artifacts.

---

## 1. Executive Summary

- **Verified:** `elective-influence-sna` is an exploratory Social Network Analysis (SNA) and statistical survey-analysis project examining self-reported elective preferences, peer discussion, and academic outcomes, paired with a FastAPI backend (`main.py`, `api/`) and React/TypeScript dashboard (`frontend/`).
- **Verified:** The canonical engineering analysis dataset (`data/processed/survey_responses_anonymized_v2.csv`, validated in `data/processed/survey_validation_v2.json`) contains **61** source response rows, of which **60** are eligible engineering response records and **1** is an excluded non-engineering (Law) record.
- **Verified:** The **60** engineering response records are **not** 60 verified distinct individuals: **32** source rows lack student IDs, **25** lack timestamps, and only **29** unique populated source student IDs exist (`survey_validation_v2.json`).
- **Verified:** The project contains **four distinct analytical structures** that must never be conflated:
  1. **Weighted elective-profile similarity network** (`n = 60` response-case nodes; `114` edges at the automatic `0.60` threshold, `213` edges at the manual `0.50` primary threshold).
  2. **Preferred-category one-mode projection** (`n = 60` nodes, `196` unweighted category-sharing edges).
  3. **Friendship nomination network** (separate survey: `26` response records, `29` total nodes including `3` external nominated nodes, `19` directed edges, `7` missing student IDs, `1` self-loop excluded; `outputs/reports/friendship_analysis_summary.json`).
  4. **Peer-discussion and academic-outcome survey analyses** (`n = 60` for `2x2` Fisher exact test; `n = 40` to `46` for rankable Spearman correlations).
- **Inferred:** The project is **not** a causal study of social influence. Its strongest defensible contribution is a **reproducible, privacy-preserving exploratory SNA and uncertainty-aware survey-analysis framework** demonstrating how profile-similarity thresholds, weight sensitivity, and non-parametric statistical controls prevent overclaiming in small-sample educational survey data.

---

## 2. Project Architecture and File Map

- **Verified:** The repository is organised into four primary layers:
  - **Analysis Pipeline (`src/`):** Data preparation (`prepare_survey_dataset.py`, `validate_data.py`), network construction (`build_engineering_similarity_network.py`, `select_similarity_threshold.py`), community & metric analysis (`analyze_engineering_similarity_communities.py`, `analyze_friendship_network.py`, `analyze_peer_discussion.py`, `analyze_elective_grades.py`, `analyze_advanced_sna.py`, `analyze_advanced_sna_ext.py`), robustness (`run_community_stability.py`, `run_network_sensitivity.py`, `run_statistical_robustness.py`), and versioned rebuild (`rebuild_analysis_v2.py`).
  - **Data & Outputs (`data/`, `outputs/`):** Raw inputs (`data/raw/`), anonymized v2 dataset (`data/processed/survey_responses_anonymized_v2.csv`), versioned analysis snapshots (`data/processed/analysis_v2/`, `data/processed/analysis_v3/`), robustness snapshots (`data/processed/robustness_v1/`, `robustness_v2/`, `robustness_v3/`), and legacy/summary reports (`outputs/reports/`, `outputs/graphs/`).
  - **Backend API (`main.py`, `api/`):** FastAPI application serving Research Analytics (`api/routers/analytics.py`) and Elective Assistant (`electives.py`, `recommendations.py`, `planner.py`, `resources.py`).
  - **Frontend Dashboard (`frontend/`):** React + TypeScript + Vite application.
  - **Test Suites (`tests/`, `api/tests/`):** Unit tests for pipeline/robustness and `50` passing FastAPI tests (`api/tests/test_api.py`).

---

## 3. Dataset Inventory

| Dataset | Source / File | Source Rows | Eligible Records | Excluded | Verified Unique Individuals | Cross-Sectional & Self-Reported |
|---|---|---:|---:|---:|---|---|
| **Canonical Engineering Survey (v2)** | `data/processed/survey_responses_anonymized_v2.csv` (`survey_validation_v2.json`) | 61 | 60 | 1 (Law) | **No** (32 missing IDs; 29 populated unique IDs; 0 repeated populated IDs) | **Verified:** Yes (cross-sectional, self-reported) |
| **Friendship Nomination Survey** | `data/raw/friendship_survey_responses.csv` (`friendship_analysis_summary.json`) | 26 | 26 respondents (+3 external nodes = 29 nodes) | 1 self-loop excluded | **No** (19 respondents with student ID; 7 missing student IDs) | **Verified:** Yes (cross-sectional, self-reported) |
| **Legacy Anonymized Survey** | `data/raw/survey_responses_anonymized.csv` | — | — | Not merged | **No** (no identity crosswalk; `README.md`) | **Verified:** Yes |

- **Verified (Privacy & Anonymization):** `survey_responses_anonymized_v2.csv` omits names, emails, source student IDs, timestamps, and college fields, replacing them with randomly generated `response_case_id` codes (`README.md`, `survey_validation_v2.json`).
- **Verified (Missingness):** In `survey_validation_v2.json`, `0` missing values occur in core analysis columns except `response_to_faculty_recommended_programming` (`1` missing). However, `14` records have unranked `final_score_range`, `10` have unranked `study_hours_per_week`, and `4` have unranked `academic_outcome`, reducing rankable pairwise sample sizes to `n = 44`, `46`, and `40`.

---

## 4. Complete Methodology

1. **Data Preparation & Validation (`src/prepare_survey_dataset.py`, `src/validate_data.py`):**
   - **Verified:** Reads canonical Google Forms export, strips PII, assigns random `response_case_id`, retains the 1 Law record with exclusion status, and writes `data/processed/survey_responses_anonymized_v2.csv` and `survey_validation_v2.json`.
2. **Weighted Elective-Profile Similarity Network (`src/build_engineering_similarity_network.py`):**
   - **Verified:** Computes pairwise exact-match similarity across `n = 60` engineering response records using weights: `preferred_subject_category` = `0.50`, `branch` = `0.20`, `primary_reason` = `0.20`, `year` = `0.10` (`robustness_manifest_v1.json`).
   - **Verified:** An edge is added when `score >= threshold`.
3. **Threshold Selection (`src/select_similarity_threshold.py`):**
   - **Verified:** Evaluates distinct positive observed-score candidates (`0.10` to `1.00`) and selects the threshold whose graph average degree is closest to `4.0` (ties prefer the higher, sparser threshold). This selects **`0.60`** (average degree `3.800`), whereas the manual primary threshold is **`0.50`** (`threshold_recommendation_v3.json`).
4. **Preferred-Category Projection (`README.md`, `api/routers/analytics.py`):**
   - **Verified:** One-mode projection joining `response_case_id` nodes that share the same `preferred_subject_category` (`60` nodes, `196` unweighted edges). It measures shared category preference, **not** friendship or social influence.
5. **Community Detection (`src/analyze_engineering_similarity_communities.py`, `src/run_community_stability.py`):**
   - **Verified:** Applies Louvain (reference seed `42`, plus 50 seeds `1..50` in `robustness_v1`) and Greedy Modularity (`networkx`).
6. **Friendship Nomination Network (`src/analyze_friendship_network.py`):**
   - **Verified:** Constructs a directed graph from `data/raw/friendship_survey_responses.csv` (`26` respondents, `3` external nominated nodes, `19` directed edges, `1` self-loop excluded).
7. **Peer Discussion & Academic Performance (`src/analyze_peer_discussion.py`, `src/analyze_elective_grades.py`, `src/run_statistical_robustness.py`):**
   - **Verified:** Uses two-sided Fisher exact test (`2x2` table, `n = 60`) for discussion vs. best-friend same elective, and Spearman rank correlation with two-sided permutation (`9,999` shuffles, seed `42`), `5,000` paired percentile bootstrap resamples, and Holm step-down correction (`family_size = 3`) in `robustness_v3`.

---

## 5. Verified Experimental Results

### A. Elective-Profile Similarity Network (`data/processed/robustness_v2/threshold_sensitivity_summary.csv`, `threshold_recommendation_v3.json`)

| Threshold | Role | Nodes | Edges | Density | Avg Degree | Components | Largest Comp. | Isolates | Louvain Comm. | Louvain Modularity |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `0.10` | Observed candidate | 60 | 1,079 | 0.609605 | 35.967 | 1 | 60 | 0 | 6 | 0.284548 |
| `0.30` | Manual comparison | 60 | 446 | 0.251977 | 14.867 | 1 | 60 | 0 | 6 | 0.449191 |
| `0.50` | Manual primary | 60 | 213 | 0.120339 | 7.100 | 2 | 55 | 0 | 9 | 0.762005 |
| `0.60` | **Auto-selected** | **60** | **114** | **0.064407** | **3.800** | **11** | **10** | **0** | **11** | **0.804668** |

### B. Friendship Nomination Network (`outputs/reports/friendship_analysis_summary.json`)
- **Verified:** `26` response records (`19` with student ID, `7` missing IDs), `29` total nodes (`26` respondent + `3` external), `19` directed edges, `1` self-loop excluded.
- **Verified:** `5` reciprocal pairs, reciprocity = `0.5263`, density = `0.0234`, average in-degree = `0.655`, average out-degree = `0.655`, average clustering = `0.0`, `15` weakly connected components, `24` strongly connected components, `15` communities (`9` non-singleton).
- **Verified:** Self-reported influence: `No` = `12` (`46.2%`), `Yes, to some extent` = `6` (`23.1%`), `Not sure` = `4` (`15.4%`), `Not applicable` = `3` (`11.5%`), `Yes, significantly` = `1` (`3.8%`).

---

## 6. Statistical Analysis

### A. Peer Discussion (`data/processed/robustness_v3/peer_discussion_statistics.csv`)
- **Verified:** `discussion_status_by_best_friend_same_elective` (`n = 60`): Fisher exact (two-sided) `p = 0.2789` (not statistically significant), sample odds ratio = `2.1029`, Cramér's V = `0.1747` (CI unavailable because SciPy is not installed in the environment).
- **Verified:** `student_reason_by_best_friend_choice_reason` (`n = 60`): Chi-square not performed (min expected count = `0.0167 < 5`); Cramér's V = `0.2791` (descriptive only).

### B. Academic Performance (`data/processed/robustness_v3/academic_spearman_statistics.csv`)

| Comparison | n | Spearman $\rho$ | 95% Bootstrap CI | Raw $p$ | Holm-adj. $p$ | Significant ($\alpha=0.05$)? |
|---|---:|---:|---|---:|---:|---|
| `final_score_by_ordered_academic_outcome` | 44 | `0.4004` | `[0.0572, 0.7104]` | `0.0074` | `0.0222` | **Yes** |
| `study_hours_by_ordered_academic_outcome` | 46 | `0.2288` | `[-0.0398, 0.4714]` | `0.1261` | `0.2522` | No |
| `final_score_by_ordered_study_hours` | 40 | `-0.1065` | `[-0.4084, 0.2151]` | `0.5109` | `0.5109` | No |

---

## 7. Robustness and Sensitivity Analysis

- **Verified (`robustness_v1/community_stability_summary.csv`):** Across `50` Louvain seeds (`1..50`, `1,225` pairwise comparisons) at thresholds `0.30`, `0.50`, and `0.60`, pairwise ARI median = `1.0` and NMI median = `1.0` (completely stable partitions).
- **Verified (`robustness_v2/weight_sensitivity_summary.csv`):** Varying attribute weights (`equal_weights`, `higher_branch_emphasis`, `higher_primary_reason_emphasis`, `subject_category_only`) substantially changes edge sets and community structure (e.g., at `0.60`, `equal_weights` yields `56` edges and `26` components vs. `114` edges and `11` components for baseline). Thus, community structure is **sensitive to attribute-weight choices**.
- **Verified (`robustness_v3`):** Holm step-down correction (`family_size = 3`) and `5,000` bootstrap resamples confirm that only `final_score_by_ordered_academic_outcome` remains significant after multiplicity adjustment.

---

## 8. Visualization Audit

- **Verified:** Static graphs exist in `outputs/graphs/` (`friendship_network.png`, `engineering_community_comparison.png`, `engineering_academic_analysis.png`, `engineering_peer_discussion_analysis.png`, `centrality_comparison.png`, etc.), alongside interactive Cytoscape/chart components in `frontend/src/components/`.
- **Inferred:** For IEEE publication, static PNGs should be exported at `300+ DPI` with consistent typography, explicit sample-size annotations (`n = 60` vs. `n = 26`), and anonymized node labels (`response_case_id` or numeric indices) to prevent any accidental PII exposure.

---

## 9. Research Integrity and Technical Issues

1. **Verified — Response Records vs. Distinct Individuals:** `60` engineering response records cannot be claimed as `60` unique students (`32` missing IDs).
2. **Verified — Separate Survey Cohorts:** The `60`-record engineering survey and the `26`-record friendship survey are separate datasets and must not be merged or conflated.
3. **Verified — Profile Similarity $\neq$ Friendship/Influence:** High modularity (`0.805` at `0.60`) reflects shared survey attributes (`preferred_subject_category` weight `0.50`), not social influence.
4. **Verified — Dual Thresholds (`0.50` vs `0.60`):** The manual primary threshold (`0.50`, `213` edges, `2` components) and automatic target-degree threshold (`0.60`, `114` edges, `11` components) must both be reported transparently.
5. **Verified — Score-Range Midpoints & Unranked Categories:** `14`–`20` records are excluded from rankable Spearman pairs due to unranked categories; exact continuous scores are unavailable.
6. **Verified — Missing SciPy in Environment:** `robustness_manifest_v3.json` notes `scipy: null`, so exact conditional 95% CIs for the Fisher odds ratio are unavailable.

---

## 10. Defensible Research Contribution

- **Most Defensible Problem:** How to conduct transparent, reproducible exploratory SNA and survey analysis on small, partially identified educational datasets without conflating attribute similarity with social influence.
- **3 Possible IEEE Paper Titles:**
  1. *Exploratory Social Network and Sensitivity Analysis of Student Elective Preferences: Distinguishing Profile Similarity from Peer Influence*
  2. *Threshold and Weight Sensitivity in Student Elective-Profile Similarity Networks: An Exploratory Study*
  3. *A Reproducible Framework for Exploratory Elective-Preference Network Analysis and Academic Outcome Association*
- **Friendship Analysis Placement:** Best positioned as a **supplementary exploratory analysis** (`n = 26`, `7` missing IDs) rather than a primary claim.

---

## 11. Recommended IEEE Paper Structure

1. **Abstract** — State dataset sizes (`60` engineering records, `26` friendship records), methods, and key null/significant findings.
2. **Index Terms** — Social Network Analysis, Educational Data Mining, Community Detection, Sensitivity Analysis, Elective Selection.
3. **Introduction** — Motivation and explicit distinction between profile similarity and social influence.
4. **Related Work** — *(To be populated with genuine peer-reviewed citations separately).*
5. **Problem Statement and Research Objectives** — Define RQ1 (network structure & threshold/weight sensitivity), RQ2 (peer discussion vs. elective alignment), RQ3 (academic outcome associations).
6. **Dataset and Methodology** — Detail anonymization, eligibility (`61 -> 60`), similarity weights, threshold selection (`0.50` vs. `0.60`), and non-parametric tests.
7. **Results** — Present Tables from Section 5–7.
8. **Discussion** — Interpret why `final_score` correlates with `academic_outcome` ($\rho = 0.4004, p_{\text{Holm}} = 0.0222$) while peer discussion shows no significant association ($p = 0.2789$).
9. **Limitations** — Cross-sectional design, missing IDs (`32/60`), small sample, weight sensitivity.
10. **Conclusion and Future Work** — Longitudinal tracking with verified unique IDs.
11. **References** — *(To be added).*

---

## 12. Tables and Figures to Include

- **Table I:** Dataset Inventory & Eligibility Summary (`survey_validation_v2.json`, `friendship_analysis_summary.json`).
- **Table II:** Similarity Network Metrics Across Thresholds (`0.10`, `0.30`, `0.50`, `0.60`).
- **Table III:** Weight Sensitivity Summary (`robustness_v2/weight_sensitivity_summary.csv`).
- **Table IV:** Non-Parametric Statistical Results with Bootstrap CIs & Holm-Adjusted $p$-values (`robustness_v3`).
- **Figure 1:** Similarity Network Comparison (`0.50` vs. `0.60` thresholds).
- **Figure 2:** Friendship Nomination Network (`n = 29` nodes, `19` directed edges) as supplementary figure.

---

## 13. Missing Information and Further Work

- **Unverified:** Distinct-person count for the `32` records missing student IDs.
- **Unverified:** Exact conditional 95% CI for the `2x2` Fisher odds ratio (requires `scipy`).
- **Further Work:** Longitudinal multi-semester data collection with verified anonymised student IDs.

---

## 14. Final Research Readiness Assessment

- **Readiness:** **Ready for IEEE paper drafting** as an **exploratory, methodological, and descriptive SNA study**, provided all claims strictly respect the boundaries in Section 9 (no causal claims, no conflation of `60` records with `60` unique people, and clear separation of profile similarity from friendship).
