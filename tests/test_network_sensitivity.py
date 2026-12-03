from __future__ import annotations

import networkx as nx
import pandas as pd
import pytest

from src.analyze_network_sensitivity import (
    ALTERNATIVE_WEIGHT_SCENARIOS,
    _edge_jaccard,
    _partition_nmi,
    _spearman_rank_correlation,
    _tie_inclusive_top,
    analyze_threshold_sensitivity,
    analyze_weight_sensitivity,
    build_similarity_graph_with_weights,
    validate_similarity_weights,
)
from src.build_engineering_similarity_network import (
    ATTRIBUTE_WEIGHTS,
    analyze_similarity_graph,
    build_similarity_graph,
)


def sample_profiles() -> pd.DataFrame:
    return pd.DataFrame(
        [
            {"respondent_id": f"case-{i}", "branch": branch, "year": year,
             "primary_reason": reason, "preferred_subject_category": subject}
            for i, (branch, year, reason, subject) in enumerate(
                [
                    ("A", "1", "interest", "AI"),
                    ("A", "1", "interest", "AI"),
                    ("A", "2", "career", "AI"),
                    ("B", "2", "interest", "Networks"),
                    ("B", "3", "career", "Networks"),
                    ("C", "1", "other", "DB"),
                ]
            )
        ]
    )


def test_weight_validation_requires_four_finite_nonnegative_weights_summing_to_one():
    assert validate_similarity_weights(ATTRIBUTE_WEIGHTS) == ATTRIBUTE_WEIGHTS
    with pytest.raises(ValueError):
        validate_similarity_weights({"branch": 1.0})
    for weights in (
        {**ATTRIBUTE_WEIGHTS, "year": -0.1},
        {**ATTRIBUTE_WEIGHTS, "year": float("nan")},
        {**ATTRIBUTE_WEIGHTS, "year": 0.2},
    ):
        with pytest.raises(ValueError):
            validate_similarity_weights(weights)


@pytest.mark.parametrize("threshold", [0.3, 0.5, 0.6])
def test_explicit_baseline_weights_match_production_edges_and_metrics(threshold):
    profiles = sample_profiles()
    production = build_similarity_graph(profiles, threshold)
    isolated_path = build_similarity_graph_with_weights(
        profiles, threshold, ATTRIBUTE_WEIGHTS
    )
    assert set(production.nodes) == set(isolated_path.nodes)
    assert {
        frozenset(edge) for edge in production.edges
    } == {frozenset(edge) for edge in isolated_path.edges}
    assert nx.get_edge_attributes(production, "weight") == nx.get_edge_attributes(
        isolated_path, "weight"
    )
    for name, table in analyze_similarity_graph(production, threshold).items():
        pd.testing.assert_frame_equal(
            table,
            analyze_similarity_graph(isolated_path, threshold)[name],
        )


def test_weighted_builder_includes_edge_at_threshold_and_excludes_below():
    profiles = sample_profiles()
    candidate = build_similarity_graph_with_weights(
        profiles, 0.0, ATTRIBUTE_WEIGHTS
    )
    score = candidate["case-0"]["case-2"]["weight"]
    assert build_similarity_graph_with_weights(
        profiles, score, ATTRIBUTE_WEIGHTS
    ).has_edge("case-0", "case-2")
    assert not build_similarity_graph_with_weights(
        profiles, score + 0.01, ATTRIBUTE_WEIGHTS
    ).has_edge("case-0", "case-2")


def test_threshold_graphs_are_monotone_and_metrics_are_consistent():
    profiles = sample_profiles()
    summary, _, graphs, _ = analyze_threshold_sensitivity(
        profiles, observed_thresholds=(0.1, 0.3, 0.5, 0.6)
    )
    ordered = sorted(graphs)
    for lower, higher in zip(ordered, ordered[1:]):
        assert set(graphs[higher].edges).issubset(set(graphs[lower].edges))
        assert graphs[higher].number_of_edges() <= graphs[lower].number_of_edges()
    for row in summary.to_dict("records"):
        graph = graphs[row["threshold"]]
        assert row["node_count"] == graph.number_of_nodes()
        assert row["edge_count"] == graph.number_of_edges()
        assert row["average_degree"] == pytest.approx(
            2 * graph.number_of_edges() / graph.number_of_nodes()
        )
        assert row["connected_component_count"] == nx.number_connected_components(graph)
        assert row["isolated_node_count"] == len(list(nx.isolates(graph)))
        assert sum(map(int, row["louvain_community_sizes"].split(";"))) == row["node_count"]
        assert sum(map(int, row["greedy_community_sizes"].split(";"))) == row["node_count"]


def test_partition_agreement_and_edge_jaccard_are_label_invariant_and_correct():
    from src.analyze_engineering_similarity_communities import adjusted_rand_index
    nodes = {"a", "b", "c", "d"}
    first = [{"a", "b"}, {"c", "d"}]
    relabelled = [{"d", "c"}, {"b", "a"}]
    assert adjusted_rand_index(first, relabelled, nodes) == pytest.approx(1.0)
    assert _partition_nmi(first, relabelled, nodes) == pytest.approx(1.0)
    assert _partition_nmi([nodes.copy()], [{"a", "b", "c"}, {"d"}], nodes) == 0
    left = nx.Graph()
    right = nx.Graph()
    left.add_edges_from([("a", "b"), ("b", "c")])
    right.add_edges_from([("a", "b"), ("c", "d")])
    assert _edge_jaccard(left, right) == pytest.approx(1 / 3)


def test_threshold_adjacent_rows_match_recomputed_edge_jaccard():
    profiles = sample_profiles()
    _, comparisons, graphs, _ = analyze_threshold_sensitivity(
        profiles, observed_thresholds=(0.3, 0.5, 0.6)
    )
    row = comparisons.iloc[0]
    expected = _edge_jaccard(
        graphs[row.threshold_from], graphs[row.threshold_to]
    )
    assert row.edge_set_jaccard == pytest.approx(expected)
    assert 0 <= row.partition_ari <= 1
    assert 0 <= row.partition_nmi <= 1


def test_weight_scenarios_and_centrality_comparisons_are_aggregate_only():
    summary, centrality = analyze_weight_sensitivity(sample_profiles())
    assert set(summary.scenario) == {"baseline", *ALTERNATIVE_WEIGHT_SCENARIOS}
    assert len(summary) == 5 * 3
    assert set(summary.threshold) == {0.3, 0.5, 0.6}
    assert set(centrality.centrality_metric) == {
        "degree_centrality", "weighted_degree_strength",
        "betweenness_centrality", "closeness_centrality",
    }
    assert not any("respondent" in column.lower() or "case-" in column.lower()
                   for table in (summary, centrality)
                   for column in table.columns)
    for column in ("louvain_ari_vs_baseline", "greedy_ari_vs_baseline",
                   "louvain_nmi_vs_baseline", "greedy_nmi_vs_baseline"):
        assert summary[column].between(0, 1).all()


def test_centrality_ties_use_average_ranks_and_tie_inclusive_top_k():
    first = {"a": 4, "b": 3, "c": 3, "d": 1}
    second = {"a": 4, "b": 3, "c": 3, "d": 1}
    assert _spearman_rank_correlation(first, second) == pytest.approx(1.0)
    assert _tie_inclusive_top(first, 2) == {"a", "b", "c"}
    assert _spearman_rank_correlation({"a": 0, "b": 0}, {"a": 1, "b": 2}) is None


def test_runner_refuses_existing_output_directory(tmp_path, monkeypatch):
    from src import run_network_sensitivity

    target = tmp_path / "robustness_v2"
    target.mkdir()
    marker = target / "keep.txt"
    marker.write_text("preserve", encoding="utf-8")
    with pytest.raises(FileExistsError):
        run_network_sensitivity.run(target)
    assert marker.read_text(encoding="utf-8") == "preserve"
