"""Explore engineering survey academic outcomes without causal claims."""

from pathlib import Path
import sys
import textwrap

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd

from src.survey_analysis_utils import (
    categorical_association,
    crosstab_matrix,
    crosstab_rows,
    frequency_rows,
    load_engineering_survey,
    missing_response_mask,
    ordered_academic_outcome,
    ordered_final_score,
    ordered_study_hours,
    holm_adjust,
    paired_bootstrap_spearman,
    spearman_permutation,
)
from src.build_engineering_similarity_network import profile_eligible_population


REPORT_DIR = ROOT / "outputs" / "reports"
GRAPH_DIR = ROOT / "outputs" / "graphs"
SUMMARY_PATH = REPORT_DIR / "engineering_academic_summary.csv"
CROSSTAB_PATH = REPORT_DIR / "engineering_academic_crosstabs.csv"
STATISTICS_PATH = REPORT_DIR / "engineering_academic_statistics.csv"
FIGURE_PATH = GRAPH_DIR / "engineering_academic_analysis.png"

REQUIRED_COLUMNS = (
    "respondent_id",
    "preferred_subject_category",
    "primary_reason",
    "academic_outcome",
    "course_difficulty",
    "final_score_range",
    "score_met_expectations",
    "study_hours_per_week",
)
CROSS_TABULATIONS = (
    (
        "preferred_subject_category",
        "academic_outcome",
        "preferred_subject_by_academic_outcome",
    ),
    (
        "primary_reason",
        "academic_outcome",
        "primary_reason_by_academic_outcome",
    ),
    (
        "course_difficulty",
        "academic_outcome",
        "course_difficulty_by_academic_outcome",
    ),
    (
        "final_score_range",
        "score_met_expectations",
        "final_score_by_expectations_met",
    ),
    (
        "study_hours_per_week",
        "academic_outcome",
        "study_hours_by_academic_outcome",
    ),
)
FREQUENCY_COLUMNS = (
    "preferred_subject_category",
    "primary_reason",
    "academic_outcome",
    "course_difficulty",
    "final_score_range",
    "score_met_expectations",
    "study_hours_per_week",
)
SPEARMAN_BOOTSTRAP_RESAMPLES = 5000
SPEARMAN_BOOTSTRAP_SEEDS = (42, 43, 44)


def _ordinal_association_statistics(
    respondents: pd.DataFrame,
) -> list[dict[str, object]]:
    test_specs = (
        (
            "study_hours_per_week",
            "academic_outcome",
            respondents["study_hours_per_week"].map(ordered_study_hours),
            respondents["academic_outcome"].map(ordered_academic_outcome),
            "study_hours_by_ordered_academic_outcome",
        ),
        (
            "final_score_range",
            "academic_outcome",
            respondents["final_score_range"].map(ordered_final_score),
            respondents["academic_outcome"].map(ordered_academic_outcome),
            "final_score_by_ordered_academic_outcome",
        ),
        (
            "final_score_range",
            "study_hours_per_week",
            respondents["final_score_range"].map(ordered_final_score),
            respondents["study_hours_per_week"].map(ordered_study_hours),
            "final_score_by_ordered_study_hours",
        ),
    )
    results = []
    for test_index, (x_variable, y_variable, x_values, y_values, analysis) in enumerate(test_specs):
        paired = [
            (int(first), int(second))
            for first, second in zip(x_values, y_values)
            if pd.notna(first) and pd.notna(second)
        ]
        if len(paired) < 3:
            result = {
                "analysis": analysis,
                "sample_size": len(paired),
                "denominator": len(respondents),
                "excluded_count": len(respondents) - len(paired),
                "test_used": "not_performed",
                "test_statistic": float("nan"),
                "p_value": float("nan"),
                "p_value_method": "",
                "effect_size_name": "Spearman rho",
                "effect_size": float("nan"),
                "test_selection_reason": (
                    "At least three complete, rankable observations are required."
                ),
            }
        else:
            result = spearman_permutation(
                [first for first, _ in paired],
                [second for _, second in paired],
                analysis,
                seed=42,
                permutations=9999,
                denominator=len(respondents),
            )
        bootstrap = (
            paired_bootstrap_spearman(
                [first for first, _ in paired],
                [second for _, second in paired],
                resamples=SPEARMAN_BOOTSTRAP_RESAMPLES,
                seed=SPEARMAN_BOOTSTRAP_SEEDS[test_index],
            )
            if len(paired) >= 3
            else {"ci_lower": float("nan"), "ci_upper": float("nan"), "valid_resamples": 0}
        )
        result["spearman_rho"] = result.get("effect_size", float("nan"))
        result["spearman_ci_lower"] = bootstrap["ci_lower"]
        result["spearman_ci_upper"] = bootstrap["ci_upper"]
        result["bootstrap_valid_resamples"] = bootstrap["valid_resamples"]
        result["bootstrap_resamples_requested"] = SPEARMAN_BOOTSTRAP_RESAMPLES
        result["bootstrap_seed"] = SPEARMAN_BOOTSTRAP_SEEDS[test_index]
        result["p_value_raw"] = result.get("p_value", float("nan"))
        result["excluded_count"] = len(respondents) - len(paired)
        result["x_variable"] = x_variable
        result["y_variable"] = y_variable
        x_missing = missing_response_mask(respondents[x_variable])
        y_missing = missing_response_mask(respondents[y_variable])
        result["x_missing_count"] = int(x_missing.sum())
        result["y_missing_count"] = int(y_missing.sum())
        result["x_unranked_count"] = int(
            (x_values.isna() & ~x_missing).sum()
        )
        result["y_unranked_count"] = int(
            (y_values.isna() & ~y_missing).sum()
        )
        results.append(result)
    raw_values = [
        float(row["p_value_raw"])
        if pd.notna(row["p_value_raw"]) and pd.notna(row["spearman_rho"])
        else 1.0
        for row in results
    ]
    adjusted = holm_adjust(raw_values)
    for row, value in zip(results, adjusted):
        row["p_value_holm"] = value if pd.notna(row["p_value_raw"]) and pd.notna(row["spearman_rho"]) else float("nan")
        row["multiple_testing_family"] = "three predefined Spearman comparisons"
    return results


def _ordinal_statistics(respondents: pd.DataFrame) -> list[dict[str, object]]:
    """Return the two existing academic-outcome associations unchanged."""
    return _ordinal_association_statistics(respondents)[:2]


def _ordinal_pair_data(respondents: pd.DataFrame) -> pd.DataFrame:
    """Return observed category-pair counts for three rankable academic pairs."""
    variable_specs = (
        (
            "final_score_range",
            "academic_outcome",
            ordered_final_score,
            ordered_academic_outcome,
            "final_score_by_ordered_academic_outcome",
        ),
        (
            "study_hours_per_week",
            "academic_outcome",
            ordered_study_hours,
            ordered_academic_outcome,
            "study_hours_by_ordered_academic_outcome",
        ),
        (
            "final_score_range",
            "study_hours_per_week",
            ordered_final_score,
            ordered_study_hours,
            "final_score_by_ordered_study_hours",
        ),
    )
    rows = []
    for x_variable, y_variable, x_mapper, y_mapper, analysis in variable_specs:
        x_ranks = respondents[x_variable].map(x_mapper)
        y_ranks = respondents[y_variable].map(y_mapper)
        x_labels = {
            int(rank): str(label).strip()
            for label, rank in zip(respondents[x_variable], x_ranks)
            if pd.notna(rank)
        }
        y_labels = {
            int(rank): str(label).strip()
            for label, rank in zip(respondents[y_variable], y_ranks)
            if pd.notna(rank)
        }
        valid = x_ranks.notna() & y_ranks.notna()
        paired = pd.DataFrame(
            {
                "x_rank": x_ranks[valid].astype(int),
                "y_rank": y_ranks[valid].astype(int),
            }
        )
        counts = paired.groupby(["x_rank", "y_rank"], sort=True).size()
        points = [
            {
                "x_rank": int(x_rank),
                "x_label": x_labels[int(x_rank)],
                "y_rank": int(y_rank),
                "y_label": y_labels[int(y_rank)],
                "count": int(count),
            }
            for (x_rank, y_rank), count in counts.items()
        ]
        rows.append(
            {
                "analysis": analysis,
                "x_variable": x_variable,
                "y_variable": y_variable,
                "x_categories": [
                    {"rank": rank, "label": x_labels[rank]}
                    for rank in sorted(x_labels)
                ],
                "y_categories": [
                    {"rank": rank, "label": y_labels[rank]}
                    for rank in sorted(y_labels)
                ],
                "points": points,
            }
        )
    return pd.DataFrame(rows)


def community_score_distributions(respondents: pd.DataFrame) -> pd.DataFrame:
    """Summarize ordinal final-score ranges by existing 0.50 communities."""
    from src.analyze_engineering_similarity_communities import analyze_communities
    from src.build_engineering_similarity_network import PRIMARY_THRESHOLD

    network_respondents = profile_eligible_population(respondents)
    assignments = analyze_communities(
        network_respondents,
        thresholds=(PRIMARY_THRESHOLD,),
    )["assignments"]
    score_ranks = respondents["final_score_range"].map(ordered_final_score)
    labels_by_rank = {
        int(rank): str(label).strip()
        for label, rank in zip(respondents["final_score_range"], score_ranks)
        if pd.notna(rank)
    }
    score_by_respondent = respondents.set_index("respondent_id")[
        "final_score_range"
    ]
    rows = []
    for (algorithm, community_id), members in assignments.groupby(
        ["algorithm", "community_id"],
        sort=True,
    ):
        scores = score_by_respondent.reindex(members["respondent_id"])
        ranks = scores.map(ordered_final_score)
        score_missing = missing_response_mask(scores)
        valid_ranks = ranks.dropna().astype(int)
        score_counts = valid_ranks.value_counts().sort_index()
        rows.append(
            {
                "threshold": PRIMARY_THRESHOLD,
                "algorithm": algorithm,
                "community_id": community_id,
                "community_size": int(len(members)),
                "valid_score_count": int(valid_ranks.size),
                "missing_score_count": int(score_missing.sum()),
                "unranked_score_count": int((ranks.isna() & ~score_missing).sum()),
                "score_min_rank": (
                    int(valid_ranks.min()) if not valid_ranks.empty else None
                ),
                "score_q1_rank": (
                    float(valid_ranks.quantile(0.25, interpolation="nearest"))
                    if not valid_ranks.empty
                    else None
                ),
                "score_median_rank": (
                    float(valid_ranks.quantile(0.50, interpolation="nearest"))
                    if not valid_ranks.empty
                    else None
                ),
                "score_q3_rank": (
                    float(valid_ranks.quantile(0.75, interpolation="nearest"))
                    if not valid_ranks.empty
                    else None
                ),
                "score_max_rank": (
                    int(valid_ranks.max()) if not valid_ranks.empty else None
                ),
                "score_distribution": [
                    {
                        "rank": int(rank),
                        "label": labels_by_rank[int(rank)],
                        "count": int(count),
                    }
                    for rank, count in score_counts.items()
                ],
            }
        )
    return pd.DataFrame(rows)


def analyze_academic_outcomes(
    respondents: pd.DataFrame,
) -> dict[str, pd.DataFrame]:
    """Create frequency, cross-tabulation and appropriately selected tests."""
    summaries = frequency_rows(
        respondents,
        FREQUENCY_COLUMNS,
        "academic",
    )
    cross_tab_rows = [
        row
        for row_variable, column_variable, analysis in CROSS_TABULATIONS
        for row in crosstab_rows(
            respondents,
            row_variable,
            column_variable,
            analysis,
        )
    ]

    statistical_rows = []
    for row_variable, column_variable, analysis in CROSS_TABULATIONS:
        _, _, table = crosstab_matrix(respondents, row_variable, column_variable)
        statistical_rows.append(
            categorical_association(
                table,
                analysis,
                denominator=len(respondents),
            )
        )
    ordinal_associations = _ordinal_association_statistics(respondents)
    statistical_rows.extend(ordinal_associations[:2])

    return {
        "summary": pd.DataFrame(summaries),
        "crosstabs": pd.DataFrame(cross_tab_rows),
        "statistics": pd.DataFrame(statistical_rows),
        "ordinal_pairwise_statistics": pd.DataFrame(ordinal_associations),
        "ordinal_pair_data": _ordinal_pair_data(respondents),
    }


def _outcome_order(label: object) -> tuple[int, str]:
    prefix = str(label)[:1].upper()
    order = {"D": 0, "C": 1, "B": 2, "A": 3, "S": 4}
    if prefix in order:
        return order[prefix], str(label)
    return 99, str(label)


def _draw_stacked_crosstab(
    axis: plt.Axes,
    respondents: pd.DataFrame,
    row_variable: str,
    column_variable: str,
    title: str,
) -> None:
    rows, columns, matrix = crosstab_matrix(
        respondents,
        row_variable,
        column_variable,
    )
    table = pd.DataFrame(matrix, index=rows, columns=columns)
    if column_variable == "academic_outcome":
        table = table.reindex(
            columns=sorted(table.columns, key=_outcome_order),
            fill_value=0,
        )
    table = table.loc[table.sum(axis=1).sort_values(ascending=True).index]
    table.index = [textwrap.fill(str(label), 24) for label in table.index]
    table.plot(
        kind="barh",
        stacked=True,
        ax=axis,
        colormap="tab10",
        width=0.76,
    )
    axis.set_title(f"{title} (n={len(respondents)})", loc="left", fontsize=10)
    axis.set_xlabel("Respondents")
    axis.set_ylabel("")
    axis.legend(
        title=column_variable.replace("_", " "),
        fontsize=7,
        title_fontsize=7,
        loc="lower right",
    )
    axis.grid(axis="x", alpha=0.2)


def create_academic_figure(
    respondents: pd.DataFrame,
    output_path: Path = FIGURE_PATH,
) -> None:
    """Plot observed counts for academic outcomes and related survey variables."""
    fig, axes = plt.subplots(3, 2, figsize=(16, 17))
    _draw_stacked_crosstab(
        axes[0, 0],
        respondents,
        "preferred_subject_category",
        "academic_outcome",
        "Preferred subject by academic outcome",
    )
    _draw_stacked_crosstab(
        axes[0, 1],
        respondents,
        "primary_reason",
        "academic_outcome",
        "Primary decision reason by academic outcome",
    )
    _draw_stacked_crosstab(
        axes[1, 0],
        respondents,
        "course_difficulty",
        "academic_outcome",
        "Course difficulty response by academic outcome",
    )
    _draw_stacked_crosstab(
        axes[1, 1],
        respondents,
        "study_hours_per_week",
        "academic_outcome",
        "Study-hours response by academic outcome",
    )
    _draw_stacked_crosstab(
        axes[2, 0],
        respondents,
        "final_score_range",
        "score_met_expectations",
        "Final score response by expectations response",
    )

    outcome_counts = (
        respondents["academic_outcome"]
        .fillna("Missing response")
        .value_counts()
        .reindex(
            sorted(
                respondents["academic_outcome"].fillna("Missing response").unique(),
                key=_outcome_order,
            ),
            fill_value=0,
        )
    )
    outcome_counts.index = [
        textwrap.fill(str(label), 24) for label in outcome_counts.index
    ]
    outcome_counts.sort_values(ascending=True).plot(
        kind="barh",
        ax=axes[2, 1],
        color="#3B82A0",
    )
    axes[2, 1].set_title(
        f"Self-reported academic outcome distribution (n={len(respondents)})",
        loc="left",
        fontsize=10,
    )
    axes[2, 1].set_xlabel("Respondents")
    axes[2, 1].set_ylabel("")
    axes[2, 1].grid(axis="x", alpha=0.2)

    fig.suptitle(
        "Exploratory academic patterns among engineering respondents",
        fontsize=15,
        fontweight="bold",
        y=0.995,
    )
    fig.text(
        0.5,
        0.006,
        "Counts are descriptive. Unreported, unknown, and not-applicable categories "
        "are retained; cross-sectional associations are not causal.",
        ha="center",
        fontsize=9,
        color="#475467",
    )
    fig.tight_layout(rect=(0.02, 0.02, 0.98, 0.98))
    fig.savefig(output_path, dpi=250, bbox_inches="tight")
    plt.close(fig)


def main() -> None:
    respondents = load_engineering_survey(REQUIRED_COLUMNS)
    results = analyze_academic_outcomes(respondents)
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    GRAPH_DIR.mkdir(parents=True, exist_ok=True)
    results["summary"].to_csv(SUMMARY_PATH, index=False)
    results["crosstabs"].to_csv(CROSSTAB_PATH, index=False)
    results["statistics"].to_csv(STATISTICS_PATH, index=False)
    create_academic_figure(respondents)

    print(f"Engineering respondents: {len(respondents)}")
    print("Academic outcomes:")
    print(respondents["academic_outcome"].value_counts().to_string())
    print("Summary:", SUMMARY_PATH)
    print("Cross-tabs:", CROSSTAB_PATH)
    print("Statistics:", STATISTICS_PATH)
    print("Figure:", FIGURE_PATH)
    print("\nStatistical analysis selection:")
    print(
        results["statistics"][
            [
                "analysis",
                "sample_size",
                "denominator",
                "test_used",
                "test_statistic",
                "p_value",
                "effect_size",
                "test_selection_reason",
            ]
        ].to_string(index=False)
    )


if __name__ == "__main__":
    main()
