import json

import networkx as nx
import pandas as pd
import pytest

from src.analyze_engineering_similarity_communities import (
    LOUVAIN_STABILITY_SEEDS,
    RANDOM_SEED,
    THRESHOLDS,
    adjusted_rand_index,
    analyze_louvain_stability,
    detect_communities,
    run_louvain,
)
from src.build_engineering_similarity_network import build_similarity_graph
from src.run_community_stability import write_community_stability_snapshot
from src.select_similarity_threshold import _normalized_mutual_information


def _respondents() -> pd.DataFrame:
    return pd.DataFrame(
        [
            ("CASE-A", "Engineering", "1st", "Interest", "ML"),
            ("CASE-B", "Engineering", "1st", "Interest", "ML"),
            ("CASE-C", "Engineering", "2nd", "Career", "ML"),
            ("CASE-D", "Science", "2nd", "Career", "Networks"),
            ("CASE-E", "Science", "3rd", "Research", "Networks"),
            ("CASE-F", "Arts", "3rd", "Research", "Databases"),
        ],
        columns=[
            "respondent_id",
            "branch",
            "year",
            "primary_reason",
            "preferred_subject_category",
        ],
    )


def _as_partition(partition):
    return {frozenset(group) for group in partition}


def test_predefined_seed_set_contains_50_seeds_including_reference_seed():
    assert len(LOUVAIN_STABILITY_SEEDS) == 50
    assert len(set(LOUVAIN_STABILITY_SEEDS)) == 50
    assert RANDOM_SEED == 42
    assert RANDOM_SEED in LOUVAIN_STABILITY_SEEDS


def test_ari_and_nmi_are_label_and_order_invariant():
    nodes = {"a", "b", "c", "d", "e"}
    first = [{"a", "b"}, {"c", "d", "e"}]
    relabeled_reordered = [{"e", "d", "c"}, {"b", "a"}]
    second = [{"a", "c"}, {"b", "d", "e"}]

    assert adjusted_rand_index(first, relabeled_reordered, nodes) == pytest.approx(1.0)
    assert _normalized_mutual_information(first, relabeled_reordered, nodes) == pytest.approx(1.0)
    assert adjusted_rand_index(first, second, nodes) == pytest.approx(
        adjusted_rand_index(second, first, nodes)
    )
    assert _normalized_mutual_information(first, second, nodes) == pytest.approx(
        _normalized_mutual_information(second, first, nodes)
    )


def test_partition_metrics_are_bounded_and_reject_incomplete_or_overlapping_partitions():
    nodes = {"a", "b", "c", "d"}
    first = [{"a", "b"}, {"c", "d"}]
    second = [{"a", "c"}, {"b", "d"}]
    ari = adjusted_rand_index(first, second, nodes)
    nmi = _normalized_mutual_information(first, second, nodes)
    assert -1 <= ari <= 1
    assert 0 <= nmi <= 1
    with pytest.raises(ValueError, match="cover"):
        adjusted_rand_index([{"a", "b"}], second, nodes)
    with pytest.raises(ValueError, match="overlap"):
        adjusted_rand_index([{"a", "b"}, {"b", "c", "d"}], second, nodes)


def test_louvain_stability_is_reproducible_and_summarizes_reference_and_greedy():
    respondents = _respondents()
    seeds = (42, 1, 13, 27, 50)
    first = analyze_louvain_stability(respondents, thresholds=(0.5,), seeds=seeds)
    second = analyze_louvain_stability(respondents, thresholds=(0.5,), seeds=seeds)
    pd.testing.assert_frame_equal(first, second)

    row = first.iloc[0]
    graph = build_similarity_graph(respondents, 0.5)
    existing = detect_communities(graph, seed=42)
    reference = _as_partition(existing["Louvain"])
    greedy = _as_partition(existing["Greedy modularity"])
    assert _as_partition(run_louvain(graph, seed=42)) == reference
    assert sorted(
        [len(group) for group in existing["Louvain"]], reverse=True
    ) == [int(value) for value in row["reference_louvain_community_sizes"].split(";")]
    assert int(row["reference_louvain_community_count"]) == len(reference)
    assert int(row["greedy_community_count"]) == len(greedy)
    assert row["reference_louvain_modularity"] == pytest.approx(
        nx.community.modularity(graph, existing["Louvain"], weight="weight")
    )
    assert row["greedy_modularity"] == pytest.approx(
        nx.community.modularity(graph, existing["Greedy modularity"], weight="weight")
    )
    assert row["louvain_seed_count"] == len(seeds)
    assert row["pairwise_comparison_count"] == len(seeds) * (len(seeds) - 1) // 2
    assert row["pairwise_ari_min"] <= row["pairwise_ari_median"] <= row["pairwise_ari_max"]
    assert row["pairwise_nmi_min"] <= row["pairwise_nmi_median"] <= row["pairwise_nmi_max"]
    assert row["louvain_modularity_min"] <= row["louvain_modularity_median"] <= row["louvain_modularity_max"]
    assert row["louvain_community_count_min"] <= row["louvain_community_count_median"] <= row["louvain_community_count_max"]
    assert "respondent_id" not in first.columns
    assert "CASE-A" not in first.to_csv(index=False)


def test_all_existing_manual_thresholds_are_supported_with_partition_summary_consistency():
    results = analyze_louvain_stability(_respondents(), seeds=(42, 7, 11))
    assert results["threshold"].tolist() == list(THRESHOLDS)
    assert results["node_count"].eq(len(_respondents())).all()
    assert results["pairwise_comparison_count"].eq(3).all()
    for _, row in results.iterrows():
        sizes = [int(value) for value in row["reference_louvain_community_sizes"].split(";")]
        greedy_sizes = [int(value) for value in row["greedy_community_sizes"].split(";")]
        assert sum(sizes) == len(_respondents())
        assert sum(greedy_sizes) == len(_respondents())
        assert len(sizes) == row["reference_louvain_community_count"]
        assert len(greedy_sizes) == row["greedy_community_count"]


def test_seed_list_validation_requires_seed_42_and_unique_seeds():
    respondents = _respondents()
    with pytest.raises(ValueError, match="reference seed"):
        analyze_louvain_stability(respondents, thresholds=(0.5,), seeds=(1, 2))
    with pytest.raises(ValueError, match="unique"):
        analyze_louvain_stability(respondents, thresholds=(0.5,), seeds=(42, 42))


def test_aggregate_snapshot_is_versioned_and_refuses_to_overwrite(tmp_path):
    output_dir = tmp_path / "robustness_v1"
    dataset = tmp_path / "data.csv"
    dataset.write_text("response_case_id\nCASE-A\n", encoding="utf-8")
    summary = analyze_louvain_stability(_respondents(), thresholds=(0.5,), seeds=(42, 1, 2))

    manifest = write_community_stability_snapshot(summary, output_dir, dataset)
    saved = pd.read_csv(output_dir / "community_stability_summary.csv")
    saved_manifest = json.loads((output_dir / "robustness_manifest_v1.json").read_text(encoding="utf-8"))
    assert len(saved) == 1
    assert "respondent_id" not in saved.columns
    assert "CASE-A" not in (output_dir / "community_stability_summary.csv").read_text(encoding="utf-8")
    assert manifest == saved_manifest
    assert manifest["output_scope"].startswith("aggregate only")
    with pytest.raises(FileExistsError, match="Refusing to overwrite"):
        write_community_stability_snapshot(summary, output_dir, dataset)
