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
