import unittest
from pathlib import Path

import networkx as nx
import pandas as pd

from src.build_engineering_similarity_network import (
    analyze_similarity_graph,
    build_similarity_graph,
    load_engineering_population,
)
from src.dataset_paths import active_analysis_data_path


ROOT = Path(__file__).resolve().parents[1]
DATA_PATH = active_analysis_data_path()


class EngineeringSimilarityNetworkTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.respondents = load_engineering_population(DATA_PATH)

    def test_population_excludes_law_and_keeps_engineering_cohort(self) -> None:
        source = pd.read_csv(DATA_PATH)
        self.assertEqual(len(self.respondents), len(source) - int(source["branch"].str.casefold().eq("law").sum()))
        self.assertFalse(self.respondents["branch"].str.casefold().eq("law").any())

    def test_raw_data_threshold_edge_counts(self) -> None:
        for threshold in (0.30, 0.50, 0.60):
            with self.subTest(threshold=threshold):
                graph = build_similarity_graph(self.respondents, threshold)
                self.assertEqual(graph.number_of_nodes(), len(self.respondents))
                self.assertTrue(
                    all(data["weight"] >= threshold for _, _, data in graph.edges(data=True))
                )

    def test_primary_analysis_exports_required_metrics_and_components(self) -> None:
        graph = build_similarity_graph(self.respondents)
        tables = analyze_similarity_graph(graph)

        self.assertEqual(len(tables["nodes"]), len(self.respondents))
        self.assertEqual(len(tables["edges"]), graph.number_of_edges())
        self.assertEqual(len(tables["components"]), len(self.respondents))
        self.assertTrue(
            {
                "degree_centrality",
                "betweenness_centrality",
                "closeness_centrality",
                "weighted_degree_strength",
                "is_isolated",
            }.issubset(tables["nodes"].columns)
        )
        summary = tables["summary"].iloc[0]
        self.assertEqual(
            summary["connected_component_count"],
            len(list(nx.connected_components(graph))),
        )
        self.assertEqual(
            summary["isolated_node_count"],
            len(list(nx.isolates(graph))),
        )
        self.assertAlmostEqual(summary["density"], nx.density(graph))
        self.assertEqual(
            int(tables["nodes"]["is_isolated"].sum()),
            summary["isolated_node_count"],
        )

    def test_outputs_are_dataframes(self) -> None:
        tables = analyze_similarity_graph(
            build_similarity_graph(self.respondents)
        )
        self.assertTrue(all(isinstance(table, pd.DataFrame) for table in tables.values()))


if __name__ == "__main__":
    unittest.main()
