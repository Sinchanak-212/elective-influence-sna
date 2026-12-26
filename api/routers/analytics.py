"""
Analytics endpoints — expose existing Priority 1-4 analysis results.

All calculations delegate to src/ functions; no analysis logic lives here.
Respondent-level IDs are stripped from public responses to preserve anonymity.
"""

from __future__ import annotations

import math
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException, Query

from api.data_loader import (
    DataUnavailableError,
    academic_summary,
    build_communities,
    build_network,
    overview_counts,
    peer_discussion_summary,
    robustness_outputs,
    threshold_recommendation,
)

router = APIRouter(prefix="/api/analytics", tags=["analytics"])

VALID_THRESHOLDS = {0.30, 0.50, 0.60}


def _503(message: str) -> HTTPException:
    return HTTPException(status_code=503, detail={"error": "data_unavailable", "message": message})


def _safe_float(value: object) -> Optional[float]:
    """Convert to float; return None for nan/inf to keep JSON valid."""
    try:
        f = float(value)  # type: ignore[arg-type]
        return None if not math.isfinite(f) else round(f, 6)
    except (TypeError, ValueError):
        return None


def _records(frame) -> list[dict]:
    """Convert aggregate data frames to JSON-safe records, mapping NaN to null."""
    import json

    return json.loads(frame.to_json(orient="records"))


# ---------------------------------------------------------------------------
# GET /api/health
# ---------------------------------------------------------------------------

@router.get("/health", include_in_schema=False)
async def health():
    return {"status": "ok"}


# ---------------------------------------------------------------------------
# GET /api/analytics/overview
# ---------------------------------------------------------------------------

@router.get("/overview")
async def get_overview():
    """
    High-level counts for engineering response records in the active dataset.

    Returns verified aggregate figures only — no respondent-level data.
    """
    try:
        counts = overview_counts()
    except DataUnavailableError as exc:
        raise _503(str(exc)) from exc

    missing_id_count = counts["missing_source_student_id_count"]
    missing_id_note = (
        f"{missing_id_count} source records have missing student IDs. "
        if missing_id_count is not None
        else "Source student-ID completeness is not available in the active validation report. "
    )
    return {
        "cohort": counts["cohort"],
        "total_respondents": counts["total_respondents"],
        "engineering_response_records": counts["engineering_response_records"],
        "profile_network_eligible_records": counts[
            "profile_network_eligible_records"
        ],
        "total_source_response_rows": counts["total_source_response_rows"],
        "excluded_non_engineering_records": counts[
            "excluded_non_engineering_records"
        ],
        "missing_source_student_id_count": counts[
            "missing_source_student_id_count"
        ],
        "distinct_person_count_verified": counts[
            "distinct_person_count_verified"
        ],
        "note": (
            f"{counts['engineering_response_records']} engineering response records "
            f"are included; {counts['profile_network_eligible_records']} have "
            "complete profile fields for the network. These are not verified "
            "distinct people. "
            f"{missing_id_note}Figures are descriptive. "
            "The survey records self-reported preferences; "
            "similarity edges are inferred from shared attributes, "
            "not observed social ties."
        ),
        "branches": counts["branches"],
        "years": counts["years"],
        "preferred_subject_categories": counts["preferred_subject_categories"],
        "primary_reasons": counts["primary_reasons"],
    }


# ---------------------------------------------------------------------------
# GET /api/analytics/network
# ---------------------------------------------------------------------------

@router.get("/network")
async def get_network(
    threshold: float = Query(
        default=0.50,
        ge=0.0,
        le=1.0,
        allow_inf_nan=False,
        description="Similarity threshold from 0 to 1; the manual comparison values are 0.30, 0.50, and 0.60.",
    ),
):
    """
    Nodes, edges, and graph metrics for the profile-similarity network.

    Any finite threshold from 0 to 1 is supported. The manual research
    comparisons remain 0.30, 0.50, and 0.60.
    Node IDs are generated response-case codes, not student identifiers.
    Edge weight is the weighted profile-similarity score (0–1).
    """
    try:
        respondents, graph, tables = build_network(threshold)
        community_results = build_communities(threshold)
    except DataUnavailableError as exc:
        raise _503(str(exc)) from exc

    summary = tables["summary"].iloc[0]
    nodes_df = tables["nodes"]
    edges_df = tables["edges"]
    community_assignments = community_results["assignments"]
    community_assignments = community_assignments[
        community_assignments["threshold"] == threshold
    ]
    communities_by_respondent: dict[str, dict[str, str]] = {}
    for _, row in community_assignments.iterrows():
        communities_by_respondent.setdefault(row["respondent_id"], {})[
            row["algorithm"]
        ] = row["community_id"]
    if set(communities_by_respondent) != set(nodes_df["respondent_id"]):
        raise RuntimeError("Community assignments do not cover the network nodes.")

    nodes = [
        {
            "id": row["respondent_id"],
            "branch": row["branch"],
            "year": row["year"],
            "preferred_subject_category": row["preferred_subject_category"],
            "community_ids": communities_by_respondent[row["respondent_id"]],
            "component_id": row["component_id"],
            "is_isolated": bool(row["is_isolated"]),
            "metrics": {
                "degree": int(row["degree"]),
                "degree_centrality": _safe_float(row["degree_centrality"]),
                "betweenness_centrality": _safe_float(row["betweenness_centrality"]),
                "closeness_centrality": _safe_float(row["closeness_centrality"]),
                "weighted_degree_strength": _safe_float(row["weighted_degree_strength"]),
            },
        }
        for _, row in nodes_df.iterrows()
    ]

    edges = [
        {
            "source": row["student_1"],
            "target": row["student_2"],
            "weight": _safe_float(row["similarity_score"]),
            "shared_attributes": row["shared_attributes"],
        }
        for _, row in edges_df.iterrows()
    ]

    return {
        "threshold": threshold,
        "population_unit": "response_case",
        "distinct_person_count_verified": False,
        "graph_summary": {
            "node_count": int(summary["node_count"]),
            "edge_count": int(summary["edge_count"]),
            "density": _safe_float(summary["density"]),
            "connected_component_count": int(summary["connected_component_count"]),
            "largest_component_size": int(summary["largest_component_size"]),
            "isolated_node_count": int(summary["isolated_node_count"]),
        },
        "interpretation_note": (
            "Each node is an engineering response case; missing source student IDs "
            "mean distinct people cannot be verified. Edges connect cases whose "
            "positive profile-similarity score "
            "meets or exceeds the threshold. "
            "These are similarity edges, not observed friendships or peer-influence ties."
        ),
        "nodes": nodes,
        "edges": edges,
    }


# ---------------------------------------------------------------------------
# GET /api/analytics/communities
# ---------------------------------------------------------------------------

@router.get("/communities")
async def get_communities(
    threshold: float = Query(
        default=0.50,
        ge=0.0,
        le=1.0,
        allow_inf_nan=False,
        description="Similarity threshold from 0 to 1; the manual comparison values are 0.30, 0.50, and 0.60.",
    ),
):
    """
    Community detection results (Louvain + greedy modularity) at the given
    threshold. Both algorithms are evaluated consistently; threshold 0.50
    remains the manual primary comparison.
    """
    try:
        results = build_communities(threshold)
    except DataUnavailableError as exc:
        raise _503(str(exc)) from exc

    sensitivity = results["threshold_sensitivity"]
    community_summary = results["community_summary"]
    attribute_mixing = results["attribute_mixing"]

    threshold_rows = sensitivity[sensitivity["threshold"] == threshold]

    algorithms = []
    for _, row in threshold_rows.iterrows():
        algo = row["algorithm"]
        communities_at_algo = community_summary[
            (community_summary["threshold"] == threshold)
            & (community_summary["algorithm"] == algo)
        ]
        community_list = [
            {
                "community_id": r["community_id"],
                "size": int(r["community_size"]),
                "dominant_subject": r["dominant_preferred_subject_category"],
                "dominant_subject_share": _safe_float(r["dominant_subject_share"]),
                "dominant_branch": r["dominant_branch"],
                "dominant_branch_share": _safe_float(r["dominant_branch_share"]),
                "weighted_modularity": _safe_float(r["weighted_modularity"]),
            }
            for _, r in communities_at_algo.iterrows()
        ]
        algorithms.append({
            "algorithm": algo,
            "community_count": int(row["community_count"]),
            "weighted_modularity": _safe_float(row["weighted_modularity"]),
            "communities": community_list,
        })

    mixing_rows = [
        {
            "attribute": r["attribute"],
            "matching_edge_fraction": _safe_float(r["matching_edge_fraction"]),
            "weighted_categorical_assortativity": _safe_float(r["weighted_categorical_assortativity"]),
            "assortativity_defined": bool(r["assortativity_defined"]),
        }
        for _, r in attribute_mixing[
            attribute_mixing["threshold"] == threshold
        ].iterrows()
    ]

    stability = None
    stability_frame = robustness_outputs().get("community_stability")
    if stability_frame is not None:
        matches = stability_frame[stability_frame["threshold"] == threshold]
        if not matches.empty:
            row = matches.iloc[0]
            stability = {
                "threshold": float(row["threshold"]),
                "seed_count": int(row["louvain_seed_count"]),
                "pairwise_comparison_count": int(row["pairwise_comparison_count"]),
                "reference_seed": int(row["reference_seed"]),
                "pairwise_ari": {name: _safe_float(row[f"pairwise_ari_{name}"]) for name in ("min", "q10", "median", "q90", "max")},
                "pairwise_nmi": {name: _safe_float(row[f"pairwise_nmi_{name}"]) for name in ("min", "q10", "median", "q90", "max")},
                "modularity": {name: _safe_float(row[f"louvain_modularity_{name}"]) for name in ("min", "q10", "median", "q90", "max")},
                "community_count": {name: _safe_float(row[f"louvain_community_count_{name}"]) for name in ("min", "q10", "median", "q90", "max")},
                "smallest_community_size": {name: _safe_float(row[f"louvain_smallest_community_size_{name}"]) for name in ("min", "q10", "median", "q90", "max")},
                "largest_community_size": {name: _safe_float(row[f"louvain_largest_community_size_{name}"]) for name in ("min", "q10", "median", "q90", "max")},
                "algorithm_comparison_note": row["algorithm_comparison_note"],
            }

    return {
        "threshold": threshold,
        "interpretation_note": (
            "Communities are groups in an inferred profile-similarity graph. "
            "They are not observed social groups and must not be described as "
            "friendship clusters or peer-influence networks."
        ),
        "algorithms": algorithms,
        "attribute_mixing": mixing_rows,
        "seed_stability": stability,
    }


# ---------------------------------------------------------------------------
# GET /api/analytics/threshold-recommendation
# ---------------------------------------------------------------------------

@router.get("/threshold-recommendation")
async def get_threshold_recommendation():
    """
    Select the observed profile-similarity score nearest the target average degree.

    Stability, density, community and modularity metrics remain diagnostics.
    The recommendation is exploratory and does not represent observed
    friendships or peer influence.
    """
    try:
        return threshold_recommendation()
    except DataUnavailableError as exc:
        raise _503(str(exc)) from exc


# ---------------------------------------------------------------------------
# GET /api/analytics/threshold-sensitivity
# ---------------------------------------------------------------------------

@router.get("/threshold-sensitivity")
async def get_threshold_sensitivity():
    """
    Graph statistics across the fixed manual comparisons 0.30, 0.50, and 0.60.
    """
    try:
        from src.build_engineering_similarity_network import (
            load_engineering_population,
            build_similarity_graph,
            analyze_similarity_graph,
        )
        from api.data_loader import DATA_PATH

        if not DATA_PATH.exists():
            raise DataUnavailableError(
                "Survey data file not found. "
                "Place survey_responses_anonymized.csv in data/raw/."
            )

        respondents = load_engineering_population(DATA_PATH)
        rows = []
        for threshold in sorted(VALID_THRESHOLDS):
            graph = build_similarity_graph(respondents, threshold)
            tables = analyze_similarity_graph(graph, threshold)
            summary = tables["summary"].iloc[0]
            rows.append({
                "threshold": threshold,
                "is_primary": threshold == 0.50,
                "node_count": int(summary["node_count"]),
                "edge_count": int(summary["edge_count"]),
                "density": _safe_float(summary["density"]),
                "connected_component_count": int(summary["connected_component_count"]),
                "largest_component_size": int(summary["largest_component_size"]),
                "isolated_node_count": int(summary["isolated_node_count"]),
            })
        outputs = robustness_outputs()
        return {
            "thresholds": rows,
            "robustness": {
                key: _records(outputs[key])
                for key in (
                    "threshold_sensitivity_summary",
                    "threshold_adjacent_agreement",
                    "weight_sensitivity_summary",
                    "centrality_rank_sensitivity",
                )
                if key in outputs
            },
        }

    except DataUnavailableError as exc:
        raise _503(str(exc)) from exc


# ---------------------------------------------------------------------------
# GET /api/analytics/peer-discussion
# ---------------------------------------------------------------------------

@router.get("/peer-discussion")
async def get_peer_discussion():
    """
    Self-reported peer-discussion distributions and cross-tabulations.

    Does not infer discussion partners or social ties.
    """
    try:
        results = peer_discussion_summary()
    except DataUnavailableError as exc:
        raise _503(str(exc)) from exc

    summary_df = results["summary"]

    def _variable_summary(variable: str) -> list[dict]:
        rows = summary_df[summary_df["variable"] == variable]
        return [
            {
                "category": r["category"],
                "response_class": r["response_class"],
                "count": int(r["respondent_count"]),
                "percent": _safe_float(r["percent_of_denominator"]),
                "denominator": int(r["denominator"]),
                "missing_count": int(r["missing_count"]),
            }
            for _, r in rows.iterrows()
        ]

    stats_df = results["statistics"]
    discussion_stat = stats_df[
        stats_df["analysis"] == "discussion_status_by_best_friend_same_elective"
    ].iloc[0]
    odds_ratio = _safe_float(discussion_stat.get("sample_odds_ratio", discussion_stat.get("test_statistic")))
    odds_ci_lower = _safe_float(discussion_stat.get("sample_odds_ratio_ci_lower"))
    odds_ci_upper = _safe_float(discussion_stat.get("sample_odds_ratio_ci_upper"))
    statistical_outputs = robustness_outputs().get("peer_discussion_statistics")
    if statistical_outputs is not None:
        saved = statistical_outputs[
            statistical_outputs["analysis"] == "discussion_status_by_best_friend_same_elective"
        ]
        if not saved.empty:
            saved_row = saved.iloc[0]
            odds_ratio = _safe_float(saved_row.get("sample_odds_ratio", odds_ratio))
            odds_ci_lower = _safe_float(saved_row.get("sample_odds_ratio_ci_lower"))
            odds_ci_upper = _safe_float(saved_row.get("sample_odds_ratio_ci_upper"))
    discussion_test_note = (
        "Fisher exact (two-sided). Small sample; treat as descriptive. "
        "An association is not evidence of causation."
        if discussion_stat["test_used"] == "Fisher exact (two-sided)"
        else "No exact test was performed because valid binary categories were insufficient."
    )
    discussion_p_value = _safe_float(discussion_stat["p_value"])
    if discussion_p_value is not None and discussion_p_value < 0.05:
        discussion_interpretation = (
            "An association was detected at the 0.05 level in this sample; "
            "this is not evidence of causation."
        )
    elif discussion_p_value is not None:
        discussion_interpretation = (
            "No statistically significant association was detected at the 0.05 "
            "level in this sample; this does not establish that no association exists."
        )
    else:
        discussion_interpretation = (
            "The exact test was not performed because the valid responses did not "
            "provide two nonempty categories for both variables."
        )

    friend_crosstab = results["discussion_friend_table"]
    crosstab_rows = [
        {
            "discussion_status": row["discussion_status"],
            "same_elective_count": int(row["same_elective_count"]),
            "different_elective_count": int(row["different_elective_count"]),
            "row_total": int(row["row_total"]),
            "same_elective_percent": _safe_float(row["same_elective_percent"]),
            "different_elective_percent": _safe_float(
                row["different_elective_percent"]
            ),
        }
        for _, row in friend_crosstab.iterrows()
    ]

    return {
        "discussion_status": _variable_summary("discussed_elective_with_friends"),
        "best_friend_same_elective": _variable_summary("best_friend_same_elective"),
        "best_friend_choice_reason": _variable_summary("best_friend_choice_reason"),
        "best_friend_marks_range": _variable_summary("best_friend_marks_range"),
        "discussion_vs_friend_same_elective": {
            "test_used": discussion_stat["test_used"],
            "test_statistic": _safe_float(discussion_stat["test_statistic"]),
            "sample_odds_ratio": odds_ratio,
            "sample_odds_ratio_ci_lower": odds_ci_lower,
            "sample_odds_ratio_ci_upper": odds_ci_upper,
            "sample_odds_ratio_ci_method": discussion_stat.get("sample_odds_ratio_ci_method", "not available"),
            "p_value": discussion_p_value,
            "sample_size": int(discussion_stat["sample_size"]),
            "denominator": int(discussion_stat["denominator"]),
            "effect_size_name": discussion_stat["effect_size_name"],
            "effect_size": _safe_float(discussion_stat["effect_size"]),
            "interpretation": discussion_interpretation,
            "note": discussion_test_note,
        },
        "discussion_friend_crosstab": {
            "rows": crosstab_rows,
            "sample_size": int(discussion_stat["sample_size"]),
            "denominator": int(discussion_stat["denominator"]),
            "discussion_missing_count": int(
                discussion_stat["discussion_missing_count"]
            ),
            "friend_choice_missing_count": int(
                discussion_stat["friend_choice_missing_count"]
            ),
            "discussion_invalid_count": int(
                discussion_stat["discussion_invalid_count"]
            ),
            "friend_choice_invalid_count": int(
                discussion_stat["friend_choice_invalid_count"]
            ),
        },
        "interpretation_note": (
            "Counts refer to response records, not verified distinct people. "
            "The survey records whether respondents discussed the elective with friends. "
            "It does not identify discussion partners; "
            "no observed peer-influence network can be constructed from these data."
        ),
    }


# ---------------------------------------------------------------------------
# GET /api/analytics/academic
# ---------------------------------------------------------------------------

@router.get("/academic")
async def get_academic():
    """
    Descriptive academic outcome distributions and exploratory statistics.
    """
    try:
        results = academic_summary()
    except DataUnavailableError as exc:
        raise _503(str(exc)) from exc

    summary_df = results["summary"]

    def _variable_summary(variable: str) -> list[dict]:
        rows = summary_df[summary_df["variable"] == variable]
        return [
            {
                "category": r["category"],
                "response_class": r["response_class"],
                "count": int(r["respondent_count"]),
                "percent": _safe_float(r["percent_of_denominator"]),
                "denominator": int(r["denominator"]),
                "missing_count": int(r["missing_count"]),
            }
            for _, r in rows.iterrows()
        ]

    stats_df = results["ordinal_pairwise_statistics"]
    saved_ordinal = robustness_outputs().get("academic_spearman_statistics")
    ordinal_analysis_names = {
        "study_hours_by_ordered_academic_outcome",
        "final_score_by_ordered_academic_outcome",
        "final_score_by_ordered_study_hours",
    }

    def _association_interpretation(p_value: float | None) -> str:
        if p_value is None:
            return "Association could not be estimated from at least three complete, rankable observations."
        if p_value < 0.05:
            return (
                "Evidence of a monotonic association at the Holm-adjusted 0.05 "
                "level in this sample; this exploratory result is not causal or predictive."
            )
        return (
            "No association was detected at the Holm-adjusted 0.05 level in this "
            "sample; this does not establish that no association exists."
        )

    ordinal_stats = []
    for _, row in stats_df[stats_df["analysis"].isin(ordinal_analysis_names)].iterrows():
        saved_match = (
            saved_ordinal[saved_ordinal["analysis"] == row["analysis"]]
            if saved_ordinal is not None
            else None
        )
        saved_row = saved_match.iloc[0] if saved_match is not None and not saved_match.empty else row
        p_value = _safe_float(row["p_value"])
        adjusted_p_value = _safe_float(saved_row.get("p_value_holm"))
        ordinal_stats.append(
            {
                "analysis": row["analysis"],
                "x_variable": row["x_variable"],
                "y_variable": row["y_variable"],
                "sample_size": int(row["sample_size"]),
                "denominator": int(row["denominator"]),
                "excluded_count": int(row.get("excluded_count", 0)),
                "x_missing_count": int(row["x_missing_count"]),
                "y_missing_count": int(row["y_missing_count"]),
                "x_unranked_count": int(row["x_unranked_count"]),
                "y_unranked_count": int(row["y_unranked_count"]),
                "spearman_rho": _safe_float(saved_row.get("spearman_rho", row["effect_size"])),
                "spearman_ci_lower": _safe_float(saved_row.get("spearman_ci_lower")),
                "spearman_ci_upper": _safe_float(saved_row.get("spearman_ci_upper")),
                "p_value_raw": _safe_float(saved_row.get("p_value_raw", row["p_value"])),
                "p_value_holm": adjusted_p_value,
                "bootstrap_valid_resamples": int(saved_row.get("bootstrap_valid_resamples", 0)),
                "bootstrap_resamples_requested": int(saved_row.get("bootstrap_resamples_requested", 5000)),
                "bootstrap_seed": int(saved_row.get("bootstrap_seed", 42)),
                "p_value": p_value,
                "p_value_method": row["p_value_method"],
                "test_used": row["test_used"],
                "interpretation": _association_interpretation(adjusted_p_value),
            }
        )

    association_by_name = {
        association["analysis"]: association for association in ordinal_stats
    }
    ordinal_pair_data = []
    for _, row in results["ordinal_pair_data"].iterrows():
        association = association_by_name[row["analysis"]]
        ordinal_pair_data.append(
            {
                "analysis": row["analysis"],
                "x_variable": row["x_variable"],
                "y_variable": row["y_variable"],
                "x_categories": row["x_categories"],
                "y_categories": row["y_categories"],
                "points": row["points"],
                "sample_size": association["sample_size"],
                "denominator": association["denominator"],
                "excluded_count": association["excluded_count"],
                "spearman_rho": association["spearman_rho"],
                "p_value": association["p_value"],
                "spearman_ci_lower": association["spearman_ci_lower"],
                "spearman_ci_upper": association["spearman_ci_upper"],
                "p_value_raw": association["p_value_raw"],
                "p_value_holm": association["p_value_holm"],
                "bootstrap_valid_resamples": association["bootstrap_valid_resamples"],
            }
        )

    community_score_rows = [
        {
            "threshold": float(row["threshold"]),
            "algorithm": row["algorithm"],
            "community_id": row["community_id"],
            "community_size": int(row["community_size"]),
            "valid_score_count": int(row["valid_score_count"]),
            "missing_score_count": int(row["missing_score_count"]),
            "unranked_score_count": int(row["unranked_score_count"]),
            "score_min_rank": _safe_float(row["score_min_rank"]),
            "score_q1_rank": _safe_float(row["score_q1_rank"]),
            "score_median_rank": _safe_float(row["score_median_rank"]),
            "score_q3_rank": _safe_float(row["score_q3_rank"]),
            "score_max_rank": _safe_float(row["score_max_rank"]),
            "score_distribution": row["score_distribution"],
        }
        for _, row in results["community_score_distributions"].iterrows()
    ]

    return {
        "academic_outcome": _variable_summary("academic_outcome"),
        "course_difficulty": _variable_summary("course_difficulty"),
        "final_score_range": _variable_summary("final_score_range"),
        "study_hours_per_week": _variable_summary("study_hours_per_week"),
        "score_met_expectations": _variable_summary("score_met_expectations"),
        "ordinal_associations": ordinal_stats,
        "ordinal_pair_data": ordinal_pair_data,
        "community_score_distributions": community_score_rows,
        "interpretation_note": (
            "Counts refer to response records, not verified distinct people. "
            "All figures are descriptive. "
            "Sparse expected counts prevent formal chi-square tests for most cross-tabulations. "
            "Spearman estimates are exploratory with permutation p-values; "
            "cross-sectional associations are not causal or predictive. Ordinal ranks "
            "represent category order, not equal score intervals; unknown, inapplicable, "
            "invalid and missing responses are excluded and counted."
        ),
    }


# ---------------------------------------------------------------------------
# GET /api/analytics/survey-distributions
# ---------------------------------------------------------------------------

@router.get("/survey-distributions")
async def get_survey_distributions():
    """Aggregate survey distributions for the 61-record active dataset."""
    import pandas as pd
    from api.data_loader import DATA_PATH

    if not DATA_PATH.exists():
        raise _503(
            "Survey data file not found. "
            "Place survey_responses_anonymized.csv in data/raw/."
        )

    df = pd.read_csv(DATA_PATH)
    total = len(df)
    cohort = df["analysis_cohort"].astype("string").str.strip().str.casefold() if "analysis_cohort" in df else pd.Series("", index=df.index)
    branch = df["branch"].astype("string").str.strip()
    engineering_mask = (
        cohort.eq("engineering")
        & df["branch"].notna()
        & branch.ne("")
        & ~branch.str.casefold().eq("law")
    )
    eng_df = df.loc[engineering_mask].copy()
    eng_total = len(eng_df)

    def _missing_mask(frame: pd.DataFrame, col: str) -> pd.Series:
        values = frame[col].astype("string").str.strip()
        return frame[col].isna() | values.eq("") | values.str.casefold().eq("nan")

    def _dist(frame: pd.DataFrame, col: str) -> dict:
        missing_mask = _missing_mask(frame, col)
        valid = frame.loc[~missing_mask, col]
        counts = valid.value_counts(sort=True)
        valid_count = int(valid.count())
        return {
            "denominator": len(frame),
            "valid_count": valid_count,
            "missing_count": int(missing_mask.sum()),
            "items": [
                {
                    "label": str(label),
                    "count": int(count),
                    "percent": round(100.0 * int(count) / valid_count, 1) if valid_count else 0.0,
                }
                for label, count in counts.items()
            ],
        }

    def _crosstab(frame: pd.DataFrame, row_col: str, col_col: str) -> dict:
        row_missing = _missing_mask(frame, row_col)
        col_missing = _missing_mask(frame, col_col)
        valid = ~(row_missing | col_missing)
        sub = frame.loc[valid, [row_col, col_col]].copy()
        sub[row_col] = sub[row_col].astype(str).str.strip()
        sub[col_col] = sub[col_col].astype(str).str.strip()
        grouped = sub.groupby([row_col, col_col], dropna=False).size().reset_index(name="count")
        grouped = grouped.sort_values([row_col, col_col])
        return {
            "denominator": len(frame),
            "valid_count": int(valid.sum()),
            "missing_pair_count": int((~valid).sum()),
            "missing_row_count": int(row_missing.sum()),
            "missing_column_count": int(col_missing.sum()),
            "rows": grouped.to_dict("records"),
        }

    return {
        "sample_size_all": total,
        "sample_size_engineering": eng_total,
        "data_limitations": {
            "no_actual_elective_selection": (
                "The survey does not record which elective each respondent actually "
                "selected or enrolled in. preferred_subject_category is a "
                "self-reported subject preference, not an elective selection. "
                "Charts using this field are labelled as 'preferred subject category', "
                "not 'actual elective selected'."
            ),
            "no_friendship_nominations": (
                "best_friend_same_elective and discussed_elective_with_friends are "
                "self-reported responses about unnamed friends. They do not identify "
                "other survey respondents by ID, and cannot be used to construct a "
                "friendship or peer-influence network."
            ),
        },
        "preferred_subject_category": _dist(df, "preferred_subject_category"),
        "preferred_subject_category_engineering": _dist(eng_df, "preferred_subject_category"),
        "primary_reason": _dist(df, "primary_reason"),
        "primary_reason_engineering": _dist(eng_df, "primary_reason"),
        "branch": _dist(df, "branch"),
        "branch_engineering": _dist(eng_df, "branch"),
        "year": _dist(df, "year"),
        "year_engineering": _dist(eng_df, "year"),
        "discussed_elective_with_friends": _dist(df, "discussed_elective_with_friends"),
        "discussed_elective_with_friends_engineering": _dist(eng_df, "discussed_elective_with_friends"),
        "best_friend_same_elective": _dist(df, "best_friend_same_elective"),
        "best_friend_same_elective_engineering": _dist(eng_df, "best_friend_same_elective"),
        "best_friend_choice_reason": _dist(df, "best_friend_choice_reason"),
        "best_friend_choice_reason_engineering": _dist(eng_df, "best_friend_choice_reason"),
        "best_friend_marks_range": _dist(df, "best_friend_marks_range"),
        "best_friend_marks_range_engineering": _dist(eng_df, "best_friend_marks_range"),
        "outside_interest_requirements": _dist(df, "outside_interest_due_to_requirements_or_recommendations"),
        "faculty_recommended_programming": _dist(df, "response_to_faculty_recommended_programming"),
        "study_hours_per_week": _dist(df, "study_hours_per_week"),
        "final_score_range": _dist(df, "final_score_range"),
        "score_met_expectations": _dist(df, "score_met_expectations"),
        "course_difficulty": _dist(df, "course_difficulty"),
        "academic_outcome": _dist(df, "academic_outcome"),
        # --- Engineering cohort cross-tabulations (n=60) ---
        "branch_by_preferred_subject": _crosstab(eng_df, "branch", "preferred_subject_category"),
        "year_by_preferred_subject": _crosstab(eng_df, "year", "preferred_subject_category"),
        "preferred_subject_by_primary_reason": _crosstab(
            eng_df, "preferred_subject_category", "primary_reason"
        ),
    }


# ---------------------------------------------------------------------------
# GET /api/analytics/coselection-network
# ---------------------------------------------------------------------------

@router.get("/coselection-network")
async def get_coselection_network():
    """
    Preferred Subject Category Co-Preference Network.

    DATA LIMITATION — read before using this endpoint:
    - The survey records no actual elective selections; preferred_subject_category
      is a self-reported subject preference only.
    - There are no respondent-to-respondent friendship nominations. The field
      best_friend_same_elective does not identify another survey respondent.
    - Nodes represent anonymised engineering response records (n=60), not
      verified distinct individuals.
    - Two records are connected when they reported the same preferred_subject_category.
    - This is a co-selection / co-preference network. It is NOT a friendship
      network, peer network, or social-influence network.

    The existing weighted elective-profile similarity network (GET /api/analytics/network)
    is a separate graph using a different methodology and is NOT affected by this endpoint.
    """
    import pandas as pd
    import networkx as nx
    from itertools import combinations
    from api.data_loader import DATA_PATH

    if not DATA_PATH.exists():
        raise _503(
            "Survey data file not found. "
            "Place survey_responses_anonymized.csv in data/raw/."
        )

    df = pd.read_csv(DATA_PATH)

    cohort = df["analysis_cohort"].astype("string").str.strip().str.casefold() if "analysis_cohort" in df else pd.Series("", index=df.index)
    branch = df["branch"].astype("string").str.strip()
    engineering_mask = (
        cohort.eq("engineering")
        & df["branch"].notna()
        & branch.ne("")
        & ~branch.str.casefold().eq("law")
    )
    df = df.loc[engineering_mask].copy()

    if "response_case_id" not in df.columns:
        raise _503("An anonymised response-case ID column is missing from the survey data.")
    df["response_case_id"] = df["response_case_id"].astype("string").str.strip()
    missing_ids = df["response_case_id"].isna() | df["response_case_id"].eq("") | df["response_case_id"].str.casefold().eq("nan")
    if missing_ids.any():
        raise HTTPException(
            status_code=500,
            detail={
                "error": "data_quality",
                "message": f"{missing_ids.sum()} engineering records have missing response-case IDs; network cannot be constructed.",
            },
        )
    duplicate_ids = df["response_case_id"].duplicated()
    if duplicate_ids.any():
        raise HTTPException(
            status_code=500,
            detail={
                "error": "data_quality",
                "message": f"{duplicate_ids.sum()} duplicate respondent IDs detected; network cannot be constructed.",
            },
        )

    # Drop records missing preferred_subject_category
    before = len(df)
    df = df.dropna(subset=["preferred_subject_category"]).copy()
    df = df[df["preferred_subject_category"].str.strip().ne("")].copy()
    missing_category_count = before - len(df)

    # Build nodes
    nodes = [
        {
            "id": row["response_case_id"],
            "branch": str(row["branch"]) if pd.notna(row["branch"]) else None,
            "year": str(row["year"]) if pd.notna(row["year"]) else None,
            "preferred_subject_category": str(row["preferred_subject_category"]),
        }
        for _, row in df.iterrows()
    ]

    # Build edges: same preferred_subject_category
    rows_list = df.to_dict("records")
    edges = []
    for rec_a, rec_b in combinations(rows_list, 2):
        if rec_a["preferred_subject_category"] == rec_b["preferred_subject_category"]:
            edges.append(
                {
                    "source": rec_a["response_case_id"],
                    "target": rec_b["response_case_id"],
                    "shared_category": rec_a["preferred_subject_category"],
                }
            )

    cat_counts: dict[str, int] = df["preferred_subject_category"].value_counts().to_dict()
    # Degree per node
    degree_map: dict[str, int] = {node["id"]: 0 for node in nodes}
    for edge in edges:
        degree_map[edge["source"]] += 1
        degree_map[edge["target"]] += 1
    for node in nodes:
        node["degree"] = degree_map[node["id"]]

    graph = nx.Graph()
    graph.add_nodes_from(degree_map)
    graph.add_edges_from((edge["source"], edge["target"]) for edge in edges)
    components = sorted(nx.connected_components(graph), key=len, reverse=True)
    largest_component = graph.subgraph(components[0]).copy() if components else graph
    clustering = nx.average_clustering(graph) if graph.number_of_nodes() else 0.0
    degree_distribution = {
        str(degree): int(count)
        for degree, count in sorted(
            __import__("collections").Counter(degree_map.values()).items()
        )
    }
    eigenvector = nx.eigenvector_centrality(graph, max_iter=1000) if graph.number_of_edges() else {node: 0.0 for node in graph}
    kcore = nx.core_number(graph)
    core_clique_groups = []
    for category in sorted(cat_counts):
        category_nodes = [
            node["id"] for node in nodes
            if node["preferred_subject_category"] == category
        ]
        core_clique_groups.append({
            "category": category,
            "node_count": len(category_nodes),
            "edge_count": len(category_nodes) * (len(category_nodes) - 1) // 2,
        })
    metrics = {
        "degree_distribution": degree_distribution,
        "density": _safe_float(nx.density(graph)) if graph.number_of_nodes() else 0.0,
        "average_degree": _safe_float(sum(degree_map.values()) / len(degree_map)) if degree_map else 0.0,
        "connected_component_count": len(components),
        "largest_component_size": len(components[0]) if components else 0,
        "isolated_node_count": len(list(nx.isolates(graph))),
        "average_clustering": _safe_float(clustering),
        "largest_component_average_shortest_path": _safe_float(nx.average_shortest_path_length(largest_component)) if len(largest_component) > 1 else 0.0,
        "largest_component_diameter": int(nx.diameter(largest_component)) if len(largest_component) > 1 else 0,
        "maximum_k_core": int(max(kcore.values())) if kcore else 0,
        "eigenvector_centrality": {
            node_id: _safe_float(value)
            for node_id, value in eigenvector.items()
        },
        "k_core_by_node": {
            node_id: int(value)
            for node_id, value in kcore.items()
        },
        "category_clique_summary": core_clique_groups,
    }

    return {
        "network_type": "preferred_subject_category_coselection",
        "network_name": "Preferred Subject Category Co-Preference Network",
        "data_limitation": (
            "The survey does not record actual elective selections. "
            "No respondent-to-respondent friendship nominations exist in the data. "
            "best_friend_same_elective is each respondent's self-report about an "
            "unnamed friend and does not identify another survey respondent. "
            "This network connects engineering response records that share the same "
            "preferred_subject_category. It is a co-preference network — not a "
            "friendship network, peer network, or social-influence network."
        ),
        "construction_note": (
            "Nodes: 60 engineering response records with valid response-case IDs "
            "and a valid preferred_subject_category. Edges: a pair of records "
            "shares an edge when its reported category is identical. This "
            "one-mode projection is unweighted and creates clique-like groups "
            "within each shared category."
        ),
        "node_count": len(nodes),
        "edge_count": len(edges),
        "excluded_missing_category": missing_category_count,
        "category_sizes": cat_counts,
        "metrics": metrics,
        "nodes": nodes,
        "edges": edges,
    }


# ---------------------------------------------------------------------------
# Affiliation graphs (Graphs A, B, C)
#
# These are affiliation (two-mode / three-mode) graphs built only from
# self-reported fields in the active dataset. An edge means "this anonymised
# response case reported this category / reason". Edges are NOT friendship,
# peer-influence, enrolment, or social relationships, and Graph C never
# connects a category directly to a reason.
# ---------------------------------------------------------------------------

AFFILIATION_GRAPH_KEYS = (
    "case_category_bipartite",
    "case_reason_bipartite",
    "case_category_reason_tripartite",
)

_AFFILIATION_NODE_TYPES = (
    "response_case",
    "preferred_subject_category",
    "primary_reason",
)

_AFFILIATION_LIMITATION = (
    "These affiliation graphs connect anonymised engineering response cases "
    "only to the preferred subject category and/or primary reason that the "
    "case itself reported. The survey records no actual elective selection "
    "or enrolment, so preferred_subject_category is a self-reported subject "
    "preference, not an elective taken. There are no respondent-to-"
    "respondent friendship nominations: best_friend_same_elective and "
    "discussed_elective_with_friends describe unnamed friends and cannot "
    "identify another survey respondent. Response cases are not verified "
    "distinct students. These graphs must not be interpreted as friendship, "
    "peer-influence, or social-relationship networks, and no relationship "
    "between a category and a reason is asserted."
)


def _affiliation_clean(value: object) -> str | None:
    """Return a stripped label, or None for missing/blank/'nan' values."""
    if value is None:
        return None
    try:
        import pandas as pd

        if pd.isna(value):
            return None
    except Exception:
        pass
    text = str(value).strip()
    if text == "" or text.casefold() == "nan" or text == "<NA>":
        return None
    return text


def build_affiliation_graph(frame, graph_key: str) -> dict:
    """
    Build one affiliation-graph payload from a raw survey frame.

    Pure with respect to ``frame`` (no file I/O) so it can be unit-tested
    with synthetic records. Filtering, ID validation and missing-value
    handling are applied identically for every graph:

    - Keep only ``analysis_cohort == "engineering"`` records with a
      non-empty, non-Law branch (the Law record is non-engineering anyway).
    - Exclude records with a missing response-case ID and report the count.
    - Exclude *all* records sharing a duplicated response-case ID (the
      identity is ambiguous, so no record is arbitrarily kept) and report
      both the distinct duplicated IDs and the excluded record count.
    - Missing preferred categories and missing primary reasons are handled
      independently per graph (see each graph below).
    """
    import pandas as pd
    import networkx as nx
    from collections import Counter

    if graph_key not in AFFILIATION_GRAPH_KEYS:
        raise ValueError(f"Unknown affiliation graph key: {graph_key!r}")

    required_columns = [
        "response_case_id",
        "branch",
        "analysis_cohort",
        "preferred_subject_category",
        "primary_reason",
    ]
    missing_columns = [c for c in required_columns if c not in frame.columns]
    if missing_columns:
        raise DataUnavailableError(
            "Survey data is missing required column(s): "
            + ", ".join(missing_columns)
            + "."
        )

    total_records = int(len(frame))
    cohort = frame["analysis_cohort"].astype("string").str.strip().str.casefold()
    branch_raw = frame["branch"].astype("string").str.strip()
    engineering_mask = (
        cohort.eq("engineering")
        & frame["branch"].notna()
        & branch_raw.ne("")
        & ~branch_raw.str.casefold().eq("law")
        & ~branch_raw.str.casefold().eq("nan")
    )
    engineering_records = int(engineering_mask.sum())
    eng = frame.loc[engineering_mask].copy()

    # Normalised per-record fields (None when missing/blank).
    case_ids = eng["response_case_id"].map(_affiliation_clean)
    categories = eng["preferred_subject_category"].map(_affiliation_clean)
    reasons = eng["primary_reason"].map(_affiliation_clean)
    branches = eng["branch"].map(_affiliation_clean)
    years = (
        eng["year"].map(_affiliation_clean) if "year" in eng.columns else pd.Series(None, index=eng.index)
    )

    records = []
    for idx in eng.index:
        records.append(
            {
                "response_case_id": case_ids.loc[idx],
                "branch": branches.loc[idx],
                "year": years.loc[idx],
                "preferred_subject_category": categories.loc[idx],
                "primary_reason": reasons.loc[idx],
            }
        )

    missing_id_count = sum(1 for r in records if r["response_case_id"] is None)
    with_id = [r for r in records if r["response_case_id"] is not None]
    id_counts = Counter(r["response_case_id"] for r in with_id)
    duplicate_ids = {cid for cid, n in id_counts.items() if n > 1}
    duplicate_record_count = sum(1 for r in with_id if r["response_case_id"] in duplicate_ids)
    base = [r for r in with_id if r["response_case_id"] not in duplicate_ids]

    missing_category_count = sum(1 for r in base if r["preferred_subject_category"] is None)
    missing_reason_count = sum(1 for r in base if r["primary_reason"] is None)

    # Per-graph inclusion and edges.
    if graph_key == "case_category_bipartite":
        included = [r for r in base if r["preferred_subject_category"] is not None]
        excluded_missing_category = len(base) - len(included)
        excluded_missing_reason = 0
        use_category, use_reason = True, False
        graph_name = "Response Case–Preferred Category Bipartite Graph"
        graph_type = "bipartite"
        construction_note = (
            "Nodes: anonymised engineering response cases with a valid, unique "
            "response-case ID and a non-missing preferred_subject_category, plus "
            "one node per reported preferred subject category. Edges: each "
            "included response case is connected only to the single preferred "
            "subject category it reported."
        )
        density_definition = (
            "Bipartite density = edges / (response_cases × preferred_categories), "
            "the number of case–category pairs that could be connected in this graph."
        )
    elif graph_key == "case_reason_bipartite":
        included = [r for r in base if r["primary_reason"] is not None]
        excluded_missing_category = 0
        excluded_missing_reason = len(base) - len(included)
        use_category, use_reason = False, True
        graph_name = "Response Case–Primary Reason Bipartite Graph"
        graph_type = "bipartite"
        construction_note = (
            "Nodes: anonymised engineering response cases with a valid, unique "
            "response-case ID and a non-missing primary_reason, plus one node "
            "per reported primary reason. Edges: each included response case "
            "is connected only to the single primary reason it reported."
        )
        density_definition = (
            "Bipartite density = edges / (response_cases × primary_reasons), "
            "the number of case–reason pairs that could be connected in this graph."
        )
    else:
        included = list(base)
        excluded_missing_category = 0
        excluded_missing_reason = 0
        use_category, use_reason = True, True
        graph_name = "Integrated Tripartite Affiliation Graph"
        graph_type = "tripartite"
        construction_note = (
            "Nodes: all engineering response cases with a valid, unique "
            "response-case ID, plus one node per reported preferred subject "
            "category and one per reported primary reason. Edges: each "
            "response case is connected to its reported category (when not "
            "missing) and to its reported primary reason (when not missing), "
            "handled independently. A case missing both values appears as an "
            "isolated node. No edge ever connects a category directly to a "
            "reason."
        )
        density_definition = (
            "Tripartite affiliation density = edges / "
            "(response_cases × preferred_categories + response_cases × primary_reasons). "
            "Only case–category and case–reason pairs are possible in this graph; "
            "category–reason pairs are not counted because such edges are not "
            "constructed."
        )

    included_sorted = sorted(included, key=lambda r: str(r["response_case_id"]))
    category_labels = sorted(
        {r["preferred_subject_category"] for r in included_sorted if r["preferred_subject_category"] is not None}
    ) if use_category else []
    reason_labels = sorted(
        {r["primary_reason"] for r in included_sorted if r["primary_reason"] is not None}
    ) if use_reason else []

    def _case_node_id(record: dict) -> str:
        return f"case:{record['response_case_id']}"

    def _category_node_id(label: str) -> str:
        return f"category:{label}"

    def _reason_node_id(label: str) -> str:
        return f"reason:{label}"

    edges: list[dict] = []
    for record in included_sorted:
        case_node = _case_node_id(record)
        if use_category and record["preferred_subject_category"] is not None:
            target = _category_node_id(record["preferred_subject_category"])
            edges.append(
                {
                    "id": f"{case_node}->category:{record['preferred_subject_category']}",
                    "source": case_node,
                    "target": target,
                    "type": "case_category",
                    "label": "reported preferred subject category",
                }
            )
        if use_reason and record["primary_reason"] is not None:
            target = _reason_node_id(record["primary_reason"])
            edges.append(
                {
                    "id": f"{case_node}->reason:{record['primary_reason']}",
                    "source": case_node,
                    "target": target,
                    "type": "case_reason",
                    "label": "reported primary reason",
                }
            )
    edges.sort(key=lambda e: (e["source"], e["target"]))

    graph = nx.Graph()
    node_type_by_id: dict[str, str] = {}
    for record in included_sorted:
        nid = _case_node_id(record)
        graph.add_node(nid)
        node_type_by_id[nid] = "response_case"
    for label in category_labels:
        nid = _category_node_id(label)
        graph.add_node(nid)
        node_type_by_id[nid] = "preferred_subject_category"
    for label in reason_labels:
        nid = _reason_node_id(label)
        graph.add_node(nid)
        node_type_by_id[nid] = "primary_reason"
    graph.add_edges_from((e["source"], e["target"]) for e in edges)

    degree_by_id = dict(graph.degree())

    nodes: list[dict] = []
    for record in included_sorted:
        nid = _case_node_id(record)
        nodes.append(
            {
                "id": nid,
                "type": "response_case",
                "label": str(record["response_case_id"]),
                "degree": int(degree_by_id.get(nid, 0)),
                "branch": record["branch"],
                "year": record["year"],
                "preferred_subject_category": record["preferred_subject_category"],
                "primary_reason": record["primary_reason"],
            }
        )
    for label in category_labels:
        nid = _category_node_id(label)
        nodes.append(
            {
                "id": nid,
                "type": "preferred_subject_category",
                "label": label,
                "degree": int(degree_by_id.get(nid, 0)),
                "branch": None,
                "year": None,
                "preferred_subject_category": label,
                "primary_reason": None,
            }
        )
    for label in reason_labels:
        nid = _reason_node_id(label)
        nodes.append(
            {
                "id": nid,
                "type": "primary_reason",
                "label": label,
                "degree": int(degree_by_id.get(nid, 0)),
                "branch": None,
                "year": None,
                "preferred_subject_category": None,
                "primary_reason": label,
            }
        )

    node_counts_by_type = {t: 0 for t in _AFFILIATION_NODE_TYPES}
    for node in nodes:
        node_counts_by_type[node["type"]] += 1
    edge_counts_by_type = {"case_category": 0, "case_reason": 0}
    for edge in edges:
        edge_counts_by_type[edge["type"]] += 1

    degree_distribution_by_type: dict[str, dict[str, int]] = {}
    for node_type in _AFFILIATION_NODE_TYPES:
        counts = Counter(node["degree"] for node in nodes if node["type"] == node_type)
        degree_distribution_by_type[node_type] = {
            str(degree): int(counts[degree]) for degree in sorted(counts)
        }

    def _affiliation_sizes(node_type: str) -> list[dict]:
        rows = [
            {
                "id": node["id"],
                "label": node["label"],
                "count": int(node["degree"]),
            }
            for node in nodes
            if node["type"] == node_type
        ]
        return sorted(rows, key=lambda r: (-r["count"], r["label"]))

    components = list(nx.connected_components(graph)) if graph.number_of_nodes() else []
    isolated_ids = list(nx.isolates(graph)) if graph.number_of_nodes() else []
    isolated_by_type = {t: 0 for t in _AFFILIATION_NODE_TYPES}
    for nid in isolated_ids:
        isolated_by_type[node_type_by_id.get(nid, "")] = (
            isolated_by_type.get(node_type_by_id.get(nid, ""), 0) + 1
        )

    if graph_type == "bipartite" and use_category:
        possible_edges = node_counts_by_type["response_case"] * node_counts_by_type["preferred_subject_category"]
    elif graph_type == "bipartite":
        possible_edges = node_counts_by_type["response_case"] * node_counts_by_type["primary_reason"]
    else:
        possible_edges = (
            node_counts_by_type["response_case"] * node_counts_by_type["preferred_subject_category"]
            + node_counts_by_type["response_case"] * node_counts_by_type["primary_reason"]
        )
    density = (len(edges) / possible_edges) if possible_edges else 0.0

    return {
        "graph_key": graph_key,
        "graph_name": graph_name,
        "graph_type": graph_type,
        "population_unit": "response_case",
        "distinct_person_count_verified": False,
        "data_limitation": _AFFILIATION_LIMITATION,
        "construction_note": construction_note,
        "cohort": {
            "total_records": total_records,
            "engineering_records": engineering_records,
            "excluded_non_engineering_records": int(total_records - engineering_records),
        },
        "engineering_record_count": engineering_records,
        "valid_case_count": int(len(included_sorted)),
        "exclusions": {
            "total_records": total_records,
            "engineering_records": engineering_records,
            "excluded_non_engineering_records": int(total_records - engineering_records),
            "excluded_missing_response_case_id": int(missing_id_count),
            "excluded_duplicate_response_case_id_records": int(duplicate_record_count),
            "duplicate_response_case_id_count": int(len(duplicate_ids)),
            "missing_preferred_subject_category_count": int(missing_category_count),
            "missing_primary_reason_count": int(missing_reason_count),
            "excluded_from_this_graph_missing_preferred_subject_category": int(excluded_missing_category),
            "excluded_from_this_graph_missing_primary_reason": int(excluded_missing_reason),
        },
        "node_count": int(len(nodes)),
        "edge_count": int(len(edges)),
        "node_counts_by_type": node_counts_by_type,
        "edge_counts_by_type": edge_counts_by_type,
        "metrics": {
            "density": _safe_float(density),
            "possible_edge_count": int(possible_edges),
            "density_definition": density_definition,
            "connected_component_count": int(len(components)),
            "largest_component_size": int(max((len(c) for c in components), default=0)),
            "isolated_node_count": int(len(isolated_ids)),
            "isolated_by_type": isolated_by_type,
            "degree_distribution_by_type": degree_distribution_by_type,
            "affiliation_sizes": {
                "preferred_subject_category": _affiliation_sizes("preferred_subject_category"),
                "primary_reason": _affiliation_sizes("primary_reason"),
            },
        },
        "metric_explanations": {
            "density": density_definition + " A higher density means a larger share of the possible affiliations in this graph are present; it does not measure friendship or influence.",
            "degree": "Degree counts the edges attached to a node. For a response case it is the number of reported affiliations shown in this graph (0, 1, or 2 in the tripartite graph; 1 in each bipartite graph). For a category or reason node it equals that node's affiliation size.",
            "affiliation_size": "Affiliation size counts how many included response cases reported that preferred subject category (or primary reason). Larger values simply mean more cases in this graph reported the same value.",
            "connected_components": "Connected components are groups of nodes linked by edges with no edges to other groups. In the bipartite graphs each component is centred on one category or reason; in the tripartite graph, shared reasons can link several categories through response cases.",
            "isolated_nodes": "Isolated nodes have degree zero (no edges in this graph). The bipartite graphs have none by construction because included cases always have their one edge; in the tripartite graph an isolated case reported neither a category nor a reason.",
        },
        "nodes": nodes,
        "edges": edges,
    }


def _load_affiliation_graph(graph_key: str) -> dict:
    import pandas as pd
    from api.data_loader import DATA_PATH

    if not DATA_PATH.exists():
        raise _503(
            "Survey data file not found. "
            "Place survey_responses_anonymized.csv in data/raw/."
        )
    frame = pd.read_csv(DATA_PATH)
    return build_affiliation_graph(frame, graph_key)


# ---------------------------------------------------------------------------
# GET /api/analytics/affiliation/case-category  (Graph A)
# ---------------------------------------------------------------------------

@router.get("/affiliation/case-category")
async def get_affiliation_case_category():
    """
    Graph A: response cases connected to their reported preferred category.

    Bipartite affiliation graph only — no case–case, category–category, or
    friendship/influence edges.
    """
    try:
        return _load_affiliation_graph("case_category_bipartite")
    except DataUnavailableError as exc:
        raise _503(str(exc)) from exc


# ---------------------------------------------------------------------------
# GET /api/analytics/affiliation/case-reason  (Graph B)
# ---------------------------------------------------------------------------

@router.get("/affiliation/case-reason")
async def get_affiliation_case_reason():
    """
    Graph B: response cases connected to their reported primary reason.

    Bipartite affiliation graph only — no case–case, reason–reason, or
    friendship/influence edges.
    """
    try:
        return _load_affiliation_graph("case_reason_bipartite")
    except DataUnavailableError as exc:
        raise _503(str(exc)) from exc


# ---------------------------------------------------------------------------
# GET /api/analytics/affiliation/tripartite  (Graph C)
# ---------------------------------------------------------------------------

@router.get("/affiliation/tripartite")
async def get_affiliation_tripartite():
    """
    Graph C: response cases connected to both their reported preferred
    category and their reported primary reason.

    Tripartite affiliation graph. Category–reason edges are never created.
    """
    try:
        return _load_affiliation_graph("case_category_reason_tripartite")
    except DataUnavailableError as exc:
        raise _503(str(exc)) from exc



# ---------------------------------------------------------------------------
# GET /api/analytics/friendship
# ---------------------------------------------------------------------------

@router.get("/friendship")
async def get_friendship_analytics():
    """
    Friendship-network, individual influence, and academic performance analysis
    from the recreated friendship survey dataset.
    """
    import json
    from pathlib import Path
    from src.analyze_friendship_network import REPORTS_DIR, run_friendship_analysis

    summary_path = Path(REPORTS_DIR) / "friendship_analysis_summary.json"
    if not summary_path.exists():
        return run_friendship_analysis()
    with open(summary_path, "r", encoding="utf-8") as f:
        return json.load(f)


# ---------------------------------------------------------------------------
# GET /api/analytics/advanced-sna
# ---------------------------------------------------------------------------

@router.get("/advanced-sna")
async def get_advanced_sna():
    """Return the 6-module Advanced Social Network Analysis results."""
    import json
    from pathlib import Path
    from src.analyze_friendship_network import REPORTS_DIR
    from src.analyze_advanced_sna import run_advanced_sna

    summary_path = Path(REPORTS_DIR) / "advanced_sna_summary.json"
    if not summary_path.exists():
        return run_advanced_sna()
    with open(summary_path, "r", encoding="utf-8") as f:
        return json.load(f)


@router.get("/advanced-sna/path")
async def get_advanced_sna_path(source: str, target: str):
    """Compute directed and undirected shortest path between two students."""
    from src.analyze_advanced_sna import find_shortest_path
    return find_shortest_path(source=source, target=target)


@router.get("/advanced-sna/k-core")
async def get_advanced_sna_k_core(
    k: Optional[int] = Query(default=None, ge=0, description="Optional k-core level to highlight."),
):
    """Compute k-core decomposition on the undirected friendship projection."""
    from src.analyze_advanced_sna_ext import compute_k_core
    return compute_k_core(k=k)


@router.get("/advanced-sna/link-prediction")
async def get_advanced_sna_link_prediction(
    algorithm: Literal[
        "common_neighbors", "jaccard", "adamic_adar", "preferential_attachment"
    ] = Query(default="common_neighbors"),
    top_n: int = Query(default=15, ge=1, le=100),
):
    """Compute structural link prediction scores on unconnected node pairs."""
    from src.analyze_advanced_sna_ext import compute_link_prediction
    return compute_link_prediction(algorithm=algorithm, top_n=top_n)


@router.get("/advanced-sna/motifs")
async def get_advanced_sna_motifs():
    """Compute directed triad census and dyad census on the friendship network."""
    from src.analyze_advanced_sna_ext import compute_network_motifs
    return compute_network_motifs()


@router.get("/advanced-sna/structural-equivalence")
async def get_advanced_sna_structural_equivalence(
    n_clusters: int = Query(default=4, ge=2, le=20),
):
    """Compute structural equivalence clusters and similarity matrix."""
    from src.analyze_advanced_sna_ext import compute_structural_equivalence
    return compute_structural_equivalence(n_clusters=n_clusters)


@router.get("/advanced-sna/robustness")
async def get_advanced_sna_robustness(
    seed: int = Query(default=42, ge=0),
):
    """Simulate random and adaptive targeted node/edge removal."""
    from src.analyze_advanced_sna_ext import compute_network_robustness
    return compute_network_robustness(seed=seed)


# ---------------------------------------------------------------------------
# GET /api/analytics/peer-influence-performance
# ---------------------------------------------------------------------------

@router.get("/peer-influence-performance")
async def get_peer_influence_performance(
    branch: Optional[str] = Query(default=None),
    year: Optional[str] = Query(default=None),
):
    """
    Peer Influence and Academic Performance Analysis from the actual
    friendship survey dataset (data/processed/friendship_individual_influence.csv).
    Compares Influenced vs Not Influenced students without fabricating data
    or treating missing values as zero.
    """
    from pathlib import Path
    import pandas as pd

    csv_path = Path("data/processed/friendship_individual_influence.csv")
    if not csv_path.exists():
        raise HTTPException(
            status_code=404,
            detail={
                "error": "dataset_not_found",
                "message": "friendship_individual_influence.csv not found.",
            },
        )

    df_all = pd.read_csv(csv_path)
    available_branches = sorted(df_all["branch"].dropna().astype(str).unique().tolist())
    available_years = sorted(df_all["year"].dropna().astype(str).unique().tolist())

    df = df_all.copy()
    if branch and branch != "All":
        df = df[df["branch"].astype(str) == branch]
    if year and year != "All":
        df = df[df["year"].astype(str) == year]

    total_respondents = int(len(df))

    # Clean numeric scores and valid grades without treating missing as 0
    df["score_num"] = pd.to_numeric(df["score_midpoint"], errors="coerce")
    invalid_grades = {"- Prefer not to say", "Prefer not to say", "nan", "None", ""}
    df["grade_clean"] = df["academic_outcome"].astype(str).str.strip()
    df.loc[df["academic_outcome"].isna() | df["grade_clean"].isin(invalid_grades), "grade_clean"] = None

    influenced_df = df[df["influence_group"] == "Influenced"]
    not_influenced_df = df[df["influence_group"] == "Not Influenced"]
    not_sure_df = df[df["influence_group"] == "Not Sure"]
    unanswered_df = df[~df["influence_group"].isin(["Influenced", "Not Influenced", "Not Sure"])]

    def _group_stats(sub: pd.DataFrame, label: str) -> dict:
        n_total = int(len(sub))
        valid_scores = sub["score_num"].dropna()
        n_scores = int(len(valid_scores))
        n_missing_scores = n_total - n_scores
        valid_grades = sub["grade_clean"].dropna()
        n_grades = int(len(valid_grades))
        n_missing_grades = n_total - n_grades

        return {
            "group": label,
            "count": n_total,
            "valid_score_count": n_scores,
            "missing_score_count": n_missing_scores,
            "mean_score": round(float(valid_scores.mean()), 2) if n_scores > 0 else None,
            "median_score": round(float(valid_scores.median()), 2) if n_scores > 0 else None,
            "std_score": round(float(valid_scores.std(ddof=1)), 2) if n_scores > 1 else None,
            "min_score": round(float(valid_scores.min()), 2) if n_scores > 0 else None,
            "max_score": round(float(valid_scores.max()), 2) if n_scores > 0 else None,
            "valid_grade_count": n_grades,
            "missing_grade_count": n_missing_grades,
        }

    group_stats = [
        _group_stats(influenced_df, "Influenced"),
        _group_stats(not_influenced_df, "Not Influenced"),
    ]

    # Grade distribution comparison across Influenced and Not Influenced
    grade_order = [
        "S — Outstanding",
        "A — Excellent",
        "B — Very Good",
        "C — Good",
        "D — Average / Above Average*",
    ]
    observed_grades = set(
        pd.concat([influenced_df["grade_clean"], not_influenced_df["grade_clean"]])
        .dropna()
        .unique()
        .tolist()
    )
    ordered_grades = [g for g in grade_order if g in observed_grades] + sorted(
        [g for g in observed_grades if g not in grade_order]
    )

    inf_grade_counts = influenced_df["grade_clean"].value_counts().to_dict()
    not_inf_grade_counts = not_influenced_df["grade_clean"].value_counts().to_dict()
    inf_valid_n = int(influenced_df["grade_clean"].dropna().shape[0])
    not_inf_valid_n = int(not_influenced_df["grade_clean"].dropna().shape[0])

    grade_distribution = []
    for g in ordered_grades:
        ic = int(inf_grade_counts.get(g, 0))
        nic = int(not_inf_grade_counts.get(g, 0))
        grade_distribution.append({
            "grade": g,
            "influenced_count": ic,
            "not_influenced_count": nic,
            "influenced_pct": round((ic / inf_valid_n) * 100, 1) if inf_valid_n > 0 else 0.0,
            "not_influenced_pct": round((nic / not_inf_valid_n) * 100, 1) if not_inf_valid_n > 0 else 0.0,
        })

    # Reported influence patterns (using only actual recorded categories in influence_way)
    two_group_df = df[df["influence_group"].isin(["Influenced", "Not Influenced"])]
    way_counts_all = (
        two_group_df["influence_way"]
        .dropna()
        .astype(str)
        .str.strip()
    )
    way_counts_all = way_counts_all[way_counts_all != ""]
    unique_ways = way_counts_all.value_counts().index.tolist()

    influence_patterns = []
    for way in unique_ways:
        inf_c = int((influenced_df["influence_way"].astype(str).str.strip() == way).sum())
        not_inf_c = int((not_influenced_df["influence_way"].astype(str).str.strip() == way).sum())
        influence_patterns.append({
            "pattern": way,
            "total_count": inf_c + not_inf_c,
            "influenced_count": inf_c,
            "not_influenced_count": not_inf_c,
        })

    return {
        "filters": {
            "branch": branch or "All",
            "year": year or "All",
            "available_branches": available_branches,
            "available_years": available_years,
        },
        "data_quality": {
            "total_respondents": total_respondents,
            "compared_respondents": int(len(influenced_df) + len(not_influenced_df)),
            "excluded_not_sure_count": int(len(not_sure_df)),
            "excluded_unanswered_count": int(len(unanswered_df)),
            "missing_score_total": int(df["score_num"].isna().sum()),
            "missing_grade_total": int(df["grade_clean"].isna().sum()),
        },
        "group_stats": group_stats,
        "grade_distribution": grade_distribution,
        "influence_patterns": influence_patterns,
        "interpretation": {
            "summary": (
                "This analysis compares observed academic scores (score_midpoint) and "
                "self-reported grades between students who reported being influenced by "
                "friends and those who reported not being influenced."
            ),
            "limitations": [
                "Association vs. Causation: Any observed difference in mean scores or grade distributions reflects an observational association in this sample, not a causal effect of peer influence.",
                "Sample Size: The friendship survey dataset is small (n=26 total respondents; 'Not Sure' responses are excluded from the two-group comparison).",
                "Self-Reported Data: Both peer influence status and academic outcomes/score ranges are self-reported, and missing/undeclared scores are excluded rather than imputed as zero.",
            ],
        },
    }
