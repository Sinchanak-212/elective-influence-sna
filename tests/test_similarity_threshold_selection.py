import unittest
from pathlib import Path

import pandas as pd

from src.build_engineering_similarity_network import (
    build_similarity_graph,
    load_engineering_population,
)
from src.select_similarity_threshold import (
    TARGET_AVERAGE_DEGREE,
    _select_by_target_average_degree,
    pareto_optimal_thresholds,
    recommend_similarity_threshold,
)
from src.build_engineering_similarity_network import pairwise_similarity_scores
from src.dataset_paths import active_analysis_data_path


ROOT = Path(__file__).resolve().parents[1]
DATA_PATH = active_analysis_data_path()


def _respondents(rows: list[tuple[str, str, str, str, str]]) -> pd.DataFrame:
    return pd.DataFrame(
        rows,
        columns=[
            "respondent_id",
            "branch",
            "year",
            "primary_reason",
            "preferred_subject_category",
        ],
    )


class SimilarityThresholdSelectionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.respondents = load_engineering_population(DATA_PATH)

    def test_observed_candidates_are_stable_and_select_with_both_methods(self) -> None:
        result = recommend_similarity_threshold(self.respondents)
        candidates = result["candidate_evaluations"]

        self.assertEqual(
            [row["threshold"] for row in candidates],
            sorted(
                {
                    score
                    for _, _, score, _ in pairwise_similarity_scores(self.respondents)
                    if score > 0
                }
            ),
        )
        self.assertIn(
            result["recommended_threshold"],
            [row["threshold"] for row in candidates],
        )
        self.assertFalse(result["is_fallback"])
        self.assertEqual(result["selection_method"], "target_average_degree")
        self.assertEqual(result["target_average_degree"], TARGET_AVERAGE_DEGREE)
        self.assertIs(
            min(
                candidates,
                key=lambda row: (
                    abs(row["average_degree"] - TARGET_AVERAGE_DEGREE),
                    -row["threshold"],
                ),
            ),
            next(
                row
                for row in candidates
                if row["threshold"] == result["recommended_threshold"]
            ),
        )
        self.assertEqual(
            {method["algorithm"] for method in result["recommended_metrics"]["community_methods"]},
            {"Louvain", "Greedy modularity"},
        )
        for index, candidate in enumerate(candidates):
            self.assertGreater(candidate["edge_count"], 0)
            self.assertEqual(candidate["node_count"], len(self.respondents))
            self.assertGreaterEqual(candidate["stability_score"], 0)
            self.assertLessEqual(candidate["stability_score"], 1)
            self.assertGreaterEqual(candidate["robustness_score"], 0)
            self.assertLessEqual(candidate["robustness_score"], 1)
            expected_score = (
                candidate["stability_score"]
                * candidate["density_balance_score"]
                * candidate["connected_pair_fraction"]
                * candidate["community_pair_fraction"]
            ) ** 0.25
            self.assertAlmostEqual(candidate["robustness_score"], expected_score)
            self.assertEqual(
                len(candidate["neighbor_comparisons"]),
                1 if index in (0, len(candidates) - 1) else 2,
            )
            for comparison in candidate["neighbor_comparisons"]:
                for metric in ("edge_jaccard", "louvain_nmi", "greedy_modularity_nmi"):
                    self.assertGreaterEqual(comparison[metric], 0)
                    self.assertLessEqual(comparison[metric], 1)
            self.assertEqual(
                {method["algorithm"] for method in candidate["community_methods"]},
                {"Louvain", "Greedy modularity"},
            )
        self.assertIn("reported as diagnostics, not used to select", result["explanation"])
        self.assertEqual(result["manual_primary_threshold"], 0.5)

    def test_target_degree_selection_does_not_follow_dense_outlier_threshold(self) -> None:
        evaluations = [
            {
                "threshold": 0.1,
                "average_degree": 35.9,
                "connected_pair_fraction": 1.0,
            },
            {
                "threshold": 0.6,
                "average_degree": 3.8,
                "connected_pair_fraction": 0.8,
            },
        ]

        self.assertEqual(
            _select_by_target_average_degree(evaluations)["threshold"],
            0.6,
        )

    def test_target_degree_exact_tie_prefers_sparser_threshold(self) -> None:
        evaluations = [
            {"threshold": 0.4, "average_degree": 4.5},
            {"threshold": 0.6, "average_degree": 3.5},
        ]

        self.assertEqual(
            _select_by_target_average_degree(evaluations)["threshold"],
            0.6,
        )

    def test_pareto_frontier_uses_only_four_robustness_factors(self) -> None:
        evaluations = [
            {
                "threshold": 0.2,
                "stability_score": 0.8,
                "density_balance_score": 0.8,
                "connected_pair_fraction": 0.8,
                "community_pair_fraction": 0.8,
                "modularity": 0.1,
            },
            {
                "threshold": 0.3,
                "stability_score": 0.9,
                "density_balance_score": 0.9,
                "connected_pair_fraction": 0.9,
                "community_pair_fraction": 0.9,
                "modularity": -1.0,
            },
            {
                "threshold": 0.5,
                "stability_score": 0.9,
                "density_balance_score": 0.9,
                "connected_pair_fraction": 0.9,
                "community_pair_fraction": 0.9,
                "modularity": 1.0,
            },
            {
                "threshold": 0.6,
                "stability_score": None,
                "density_balance_score": 1.0,
                "connected_pair_fraction": 1.0,
                "community_pair_fraction": 1.0,
            },
        ]

        self.assertEqual(pareto_optimal_thresholds(evaluations), [0.3, 0.5])

    def test_comparison_evaluations_include_recommendation_and_manual_results(self) -> None:
        result = recommend_similarity_threshold(self.respondents)
        comparison = result["comparison_evaluations"]

        self.assertEqual(
            [row["threshold"] for row in comparison],
            sorted({result["recommended_threshold"], 0.3, 0.5, 0.6}),
        )
        self.assertEqual(
            [row["edge_count"] for row in comparison],
            [
                build_similarity_graph(self.respondents, row["threshold"]).number_of_edges()
                for row in comparison
            ],
        )
        self.assertEqual(
            [row["is_recommended"] for row in comparison],
            [
                row["threshold"] == result["recommended_threshold"]
                for row in comparison
            ],
        )
        self.assertEqual(
            [row["is_manual"] for row in comparison],
            [row["threshold"] in {0.3, 0.5, 0.6} for row in comparison],
        )
        required_metrics = {
            "density",
            "average_degree",
            "stability_score",
            "density_balance_score",
            "connected_pair_fraction",
            "community_pair_fraction",
            "robustness_score",
            "modularity_by_method",
        }
        for row in comparison:
            self.assertTrue(required_metrics.issubset(row))
            self.assertAlmostEqual(
                row["average_degree"],
                2 * row["edge_count"] / len(self.respondents),
            )
            self.assertEqual(
                {method["algorithm"] for method in row["modularity_by_method"]},
                {"Louvain", "Greedy modularity"},
            )
        self.assertEqual(
            result["pareto_thresholds"],
            sorted(
                row["threshold"]
                for row in result["candidate_evaluations"]
                if row["threshold"] in result["pareto_thresholds"]
            ),
        )

    def test_single_candidate_is_selected_instead_of_manual_fallback(self) -> None:
        respondents = _respondents(
            [
                ("A", "branch-a", "3", "reason-a", "subject-a"),
                ("B", "branch-b", "4", "reason-b", "subject-a"),
                ("C", "branch-c", "5", "reason-c", "subject-c"),
                ("D", "branch-c", "5", "reason-c", "subject-d"),
            ]
        )
        result = recommend_similarity_threshold(respondents)
        metrics = result["recommended_metrics"]

        self.assertFalse(result["is_fallback"])
        self.assertEqual(result["selection_method"], "target_average_degree")
        self.assertEqual(len(result["candidate_evaluations"]), 1)
        self.assertEqual(metrics["threshold"], 0.5)
        self.assertEqual(metrics["edge_count"], 2)
        self.assertEqual(metrics["connected_component_count"], 2)
        self.assertEqual(metrics["isolated_node_count"], 0)
        for method in metrics["community_methods"]:
            self.assertEqual(method["community_sizes"], [2, 2])
            self.assertEqual(method["community_count"], 2)
            self.assertIsNotNone(method["weighted_modularity"])

    def test_no_positive_scores_handles_isolates_and_undefined_modularity(self) -> None:
        respondents = _respondents(
            [
                ("A", "A", "1", "reason-a", "subject-a"),
                ("B", "B", "2", "reason-b", "subject-b"),
                ("C", "C", "3", "reason-c", "subject-c"),
            ]
        )
        result = recommend_similarity_threshold(respondents)
        metrics = result["recommended_metrics"]

        self.assertTrue(result["is_fallback"])
        self.assertEqual(result["recommended_threshold"], 0.5)
        self.assertEqual(result["candidate_evaluations"], [])
        self.assertEqual(metrics["node_count"], 3)
        self.assertEqual(metrics["edge_count"], 0)
        self.assertEqual(metrics["density"], 0)
        self.assertEqual(metrics["average_degree"], 0)
        self.assertEqual(metrics["connected_component_count"], 3)
        self.assertEqual(metrics["isolated_node_count"], 3)
        for method in metrics["community_methods"]:
            self.assertEqual(method["community_sizes"], [1, 1, 1])
            self.assertEqual(method["singleton_community_count"], 3)
            self.assertIsNone(method["weighted_modularity"])

        zero_threshold_graph = build_similarity_graph(respondents, threshold=0)
        self.assertEqual(zero_threshold_graph.number_of_edges(), 0)

    def test_empty_population_returns_manual_fallback_without_crashing(self) -> None:
        respondents = _respondents([])
        result = recommend_similarity_threshold(respondents)
        metrics = result["recommended_metrics"]

        self.assertTrue(result["is_fallback"])
        self.assertEqual(result["recommended_threshold"], 0.5)
        self.assertEqual(metrics["node_count"], 0)
        self.assertEqual(metrics["edge_count"], 0)
        self.assertEqual(metrics["connected_component_count"], 0)
        self.assertEqual(metrics["community_methods"][0]["community_sizes"], [])
        self.assertIsNone(metrics["community_methods"][0]["weighted_modularity"])

    def test_graph_builder_rejects_nonfinite_and_out_of_range_thresholds(self) -> None:
        for threshold in (float("nan"), -0.01, 1.01):
            with self.subTest(threshold=threshold):
                with self.assertRaisesRegex(ValueError, "finite value from 0 to 1"):
                    build_similarity_graph(self.respondents, threshold)


if __name__ == "__main__":
    unittest.main()
