"""Aggregate threshold and profile-weight sensitivity analyses.

This module is deliberately separate from the production network builder. Its
weight-aware builder reproduces the default production specification when
given the baseline weights, while alternative weights are used only here.
"""

from __future__ import annotations

import math
from itertools import combinations
from typing import Any

import networkx as nx
import pandas as pd

from src.analyze_engineering_similarity_communities import (
    adjusted_rand_index,
    run_louvain,
)
from src.build_engineering_similarity_network import (
    ATTRIBUTE_WEIGHTS,
    REQUIRED_COLUMNS,
    analyze_similarity_graph,
    build_similarity_graph,
    pairwise_similarity_scores,
)


ATTRIBUTE_ORDER = tuple(ATTRIBUTE_WEIGHTS)
FIXED_WEIGHT_THRESHOLDS = (0.30, 0.50, 0.60)
ALTERNATIVE_WEIGHT_SCENARIOS: dict[str, dict[str, float]] = {
    "equal_weights": {
        "preferred_subject_category": 0.25,
        "branch": 0.25,
        "primary_reason": 0.25,
        "year": 0.25,
    },
    "higher_branch_emphasis": {
        "preferred_subject_category": 0.35,
        "branch": 0.35,
        "primary_reason": 0.20,
        "year": 0.10,
    },
    "higher_primary_reason_emphasis": {
        "preferred_subject_category": 0.35,
        "branch": 0.20,
        "primary_reason": 0.35,
        "year": 0.10,
    },
    "subject_category_only": {
        "preferred_subject_category": 1.00,
        "branch": 0.00,
        "primary_reason": 0.00,
        "year": 0.00,
    },
}
CENTRALITY_METRICS = (
    "degree_centrality",
    "weighted_degree_strength",
    "betweenness_centrality",
    "closeness_centrality",
)


def validate_similarity_weights(weights: dict[str, float]) -> dict[str, float]:
    """Validate and normalize representation of a four-attribute weight set."""
    if set(weights) != set(ATTRIBUTE_ORDER):
        raise ValueError(f"Weights must specify exactly these attributes: {ATTRIBUTE_ORDER}.")
    validated = {attribute: float(weights[attribute]) for attribute in ATTRIBUTE_ORDER}
    if any(not math.isfinite(value) or value < 0 for value in validated.values()):
        raise ValueError("Similarity weights must be finite and nonnegative.")
    if not math.isclose(sum(validated.values()), 1.0, rel_tol=0.0, abs_tol=1e-9):
        raise ValueError("Similarity weights must sum to 1.")
    return validated


def build_similarity_graph_with_weights(
    respondents: pd.DataFrame,
    threshold: float,
    weights: dict[str, float],
) -> nx.Graph:
    """Build an isolated sensitivity graph with explicit alternative weights."""
    validated = validate_similarity_weights(weights)
    if not math.isfinite(threshold) or not 0 <= threshold <= 1:
        raise ValueError("Similarity threshold must be a finite value from 0 to 1.")
    missing_columns = sorted(set(REQUIRED_COLUMNS) - set(respondents.columns))
    if missing_columns:
        raise ValueError(f"Survey is missing required columns: {missing_columns}")

    graph = nx.Graph()
    for row in respondents.to_dict("records"):
        respondent_id = row["respondent_id"]
        graph.add_node(
            respondent_id,
            **{
                column: row[column]
                for column in REQUIRED_COLUMNS
                if column != "respondent_id"
            },
        )

    records = respondents.to_dict("records")
    for index, first in enumerate(records):
        for second in records[index + 1 :]:
            shared = tuple(
                attribute
                for attribute in ATTRIBUTE_ORDER
                if first[attribute] == second[attribute]
            )
            score = round(
                sum(validated[attribute] for attribute in shared),
                2,
            )
            if score > 0 and score >= threshold:
                graph.add_edge(
                    first["respondent_id"],
                    second["respondent_id"],
                    weight=score,
                    distance=1 / score,
                    shared_attributes=", ".join(shared),
                )
    return graph


def _partition_metrics(
    graph: nx.Graph,
    partition: list[set[str]],
) -> tuple[float, int, str]:
    sizes = sorted((len(group) for group in partition), reverse=True)
    modularity = (
        float(nx.community.modularity(graph, partition, weight="weight"))
        if graph.number_of_edges()
        else 0.0
    )
    return modularity, len(sizes), ";".join(map(str, sizes))


def _run_partitions(graph: nx.Graph) -> dict[str, list[set[str]]]:
    nodes = set(graph.nodes)
    louvain = run_louvain(graph, seed=42)
    greedy = [
        set(group)
        for group in nx.community.greedy_modularity_communities(
            graph,
            weight="weight",
        )
    ]
    for method, partition in (("Louvain", louvain), ("Greedy Modularity", greedy)):
        seen: set[str] = set()
        for group in partition:
            if seen.intersection(group):
                raise ValueError(f"{method} communities overlap.")
            seen.update(group)
        if seen != nodes:
            raise ValueError(f"{method} partition does not cover all graph nodes.")
    return {"Louvain": louvain, "Greedy Modularity": greedy}


def _graph_metrics(graph: nx.Graph) -> dict[str, Any]:
    summary = analyze_similarity_graph(graph)["summary"].iloc[0]
    partitions = _run_partitions(graph)
    louvain_modularity, louvain_count, louvain_sizes = _partition_metrics(
        graph, partitions["Louvain"]
    )
    greedy_modularity, greedy_count, greedy_sizes = _partition_metrics(
        graph, partitions["Greedy Modularity"]
    )
    node_count = int(summary["node_count"])
    edge_count = int(summary["edge_count"])
    return {
        "node_count": node_count,
        "edge_count": edge_count,
        "density": float(summary["density"]),
        "average_degree": (2 * edge_count / node_count) if node_count else 0.0,
        "connected_component_count": int(summary["connected_component_count"]),
        "largest_component_size": int(summary["largest_component_size"]),
        "isolated_node_count": int(summary["isolated_node_count"]),
        "louvain_modularity": louvain_modularity,
        "louvain_community_count": louvain_count,
        "louvain_community_sizes": louvain_sizes,
        "greedy_modularity": greedy_modularity,
        "greedy_community_count": greedy_count,
        "greedy_community_sizes": greedy_sizes,
        "partitions": partitions,
    }


def _edge_jaccard(first: nx.Graph, second: nx.Graph) -> float:
    first_edges = {frozenset(edge) for edge in first.edges}
    second_edges = {frozenset(edge) for edge in second.edges}
    union = first_edges | second_edges
    return len(first_edges & second_edges) / len(union) if union else 1.0


def _partition_nmi(
    first: list[set[str]],
    second: list[set[str]],
    nodes: set[str],
) -> float:
    """Label-invariant geometric-mean NMI, including degenerate partitions."""
    def labels(partition: list[set[str]]) -> dict[str, int]:
        result: dict[str, int] = {}
        for community, group in enumerate(partition):
            if result.keys() & group:
                raise ValueError("Partition communities must not overlap.")
            result.update({node: community for node in group})
        if set(result) != nodes:
            raise ValueError("Partitions must cover the same graph nodes.")
        return result

    if not nodes:
        return 1.0
    first_labels = labels(first)
    second_labels = labels(second)
    first_sizes: dict[int, int] = {}
    second_sizes: dict[int, int] = {}
    intersections: dict[tuple[int, int], int] = {}
    for node in nodes:
        left, right = first_labels[node], second_labels[node]
        first_sizes[left] = first_sizes.get(left, 0) + 1
        second_sizes[right] = second_sizes.get(right, 0) + 1
        intersections[(left, right)] = intersections.get((left, right), 0) + 1
    count = len(nodes)
    entropy_first = -sum((size / count) * math.log(size / count) for size in first_sizes.values())
    entropy_second = -sum((size / count) * math.log(size / count) for size in second_sizes.values())
    if entropy_first == 0 or entropy_second == 0:
        return float(entropy_first == 0 and entropy_second == 0 and
                     {frozenset(group) for group in first} ==
                     {frozenset(group) for group in second})
    mutual_information = sum(
        (value / count) * math.log(
            value * count / (first_sizes[left] * second_sizes[right])
        )
        for (left, right), value in intersections.items()
    )
    return max(0.0, min(1.0, mutual_information / math.sqrt(entropy_first * entropy_second)))


def analyze_threshold_sensitivity(
    respondents: pd.DataFrame,
    observed_thresholds: tuple[float, ...] | None = None,
) -> tuple[pd.DataFrame, pd.DataFrame, dict[float, nx.Graph], dict[float, dict[str, Any]]]:
    """Analyze all baseline observed-score cutoffs plus fixed references."""
    if observed_thresholds is None:
        observed_thresholds = tuple(
            sorted(
                {
                    score
                    for _, _, score, _ in pairwise_similarity_scores(respondents)
                    if score > 0
                }
            )
        )
    observed = {float(value) for value in observed_thresholds}
    thresholds = sorted(observed | set(FIXED_WEIGHT_THRESHOLDS))
    graphs: dict[float, nx.Graph] = {}
    analyses: dict[float, dict[str, Any]] = {}
    summary_rows = []
    for threshold in thresholds:
        graph = build_similarity_graph(respondents, threshold)
        analysis = _graph_metrics(graph)
        graphs[threshold] = graph
        analyses[threshold] = analysis
        summary_rows.append(
            {
                "threshold": threshold,
                "is_observed_positive_score": threshold in observed,
                "is_reference_threshold": threshold in FIXED_WEIGHT_THRESHOLDS,
                "is_historical_010_comparison": math.isclose(threshold, 0.10),
                **{key: value for key, value in analysis.items() if key != "partitions"},
            }
        )

    adjacent_rows = []
    for first_threshold, second_threshold in zip(thresholds, thresholds[1:]):
        first = analyses[first_threshold]
        second = analyses[second_threshold]
        first_graph = graphs[first_threshold]
        second_graph = graphs[second_threshold]
        first_nodes = set(first_graph.nodes)
        for method, metric_prefix in (
            ("Louvain", "louvain"),
            ("Greedy Modularity", "greedy"),
        ):
            first_partition = first["partitions"][method]
            second_partition = second["partitions"][method]
            adjacent_rows.append(
                {
                    "threshold_from": first_threshold,
                    "threshold_to": second_threshold,
                    "algorithm": method,
                    "edge_set_jaccard": _edge_jaccard(first_graph, second_graph),
                    "partition_ari": adjusted_rand_index(
                        first_partition,
                        second_partition,
                        first_nodes,
                    ),
                    "partition_nmi": _partition_nmi(
                        first_partition,
                        second_partition,
                        first_nodes,
                    ),
                }
            )
    return (
        pd.DataFrame(summary_rows),
        pd.DataFrame(adjacent_rows),
        graphs,
        analyses,
    )


def _average_ranks(values: dict[str, float]) -> dict[str, float]:
    ordered = sorted(values.items(), key=lambda item: item[1])
    ranks: dict[str, float] = {}
    cursor = 0
    while cursor < len(ordered):
        end = cursor + 1
        while end < len(ordered) and ordered[end][1] == ordered[cursor][1]:
            end += 1
        average = (cursor + 1 + end) / 2
        for index in range(cursor, end):
            ranks[ordered[index][0]] = average
        cursor = end
    return ranks


def _spearman_rank_correlation(
    first: dict[str, float],
    second: dict[str, float],
) -> float | None:
    """Pearson correlation of average ranks; return None for constant ranks."""
    if set(first) != set(second) or not first:
        raise ValueError("Centrality maps must contain the same nonempty node set.")
    first_ranks = _average_ranks(first)
    second_ranks = _average_ranks(second)
    size = len(first_ranks)
    first_mean = sum(first_ranks.values()) / size
    second_mean = sum(second_ranks.values()) / size
    covariance = sum(
        (first_ranks[node] - first_mean) * (second_ranks[node] - second_mean)
        for node in first_ranks
    )
    first_ss = sum((value - first_mean) ** 2 for value in first_ranks.values())
    second_ss = sum((value - second_mean) ** 2 for value in second_ranks.values())
    denominator = math.sqrt(first_ss * second_ss)
    return None if denominator == 0 else max(-1.0, min(1.0, covariance / denominator))


def _tie_inclusive_top(values: dict[str, float], k: int) -> set[str]:
    """Include every node tied at the kth cutoff, avoiding ID-based tie breaks."""
    if k < 1:
        raise ValueError("Top-k must be a positive integer.")
    if not values:
        return set()
    cutoff_index = min(k, len(values)) - 1
    cutoff = sorted(values.values(), reverse=True)[cutoff_index]
    return {node for node, value in values.items() if value >= cutoff}


def _centrality_maps(graph: nx.Graph, threshold: float) -> dict[str, dict[str, float]]:
    nodes = analyze_similarity_graph(graph, threshold)["nodes"]
    return {
        metric: dict(zip(nodes["respondent_id"], nodes[metric].astype(float)))
        for metric in CENTRALITY_METRICS
    }


def _centrality_comparison_rows(
    first_graph: nx.Graph,
    first_threshold: float,
    second_graph: nx.Graph,
    second_threshold: float,
    *,
    comparison_type: str,
    scenario: str,
) -> list[dict[str, Any]]:
    first_maps = _centrality_maps(first_graph, first_threshold)
    second_maps = _centrality_maps(second_graph, second_threshold)
    rows = []
    for metric in CENTRALITY_METRICS:
        first = first_maps[metric]
        second = second_maps[metric]
        row: dict[str, Any] = {
            "comparison_type": comparison_type,
            "scenario": scenario,
            "baseline_threshold": first_threshold,
            "comparison_threshold": second_threshold,
            "centrality_metric": metric,
            "spearman_rank_correlation": _spearman_rank_correlation(first, second),
        }
        for k in (5, 10):
            first_top = _tie_inclusive_top(first, k)
            second_top = _tie_inclusive_top(second, k)
            intersection = len(first_top & second_top)
            union = len(first_top | second_top)
            row[f"top_{k}_baseline_tie_inclusive_count"] = len(first_top)
            row[f"top_{k}_comparison_tie_inclusive_count"] = len(second_top)
            row[f"top_{k}_intersection_count"] = intersection
            row[f"top_{k}_union_count"] = union
            row[f"top_{k}_overlap_jaccard"] = intersection / union if union else 1.0
        rows.append(row)
    return rows


def analyze_weight_sensitivity(
    respondents: pd.DataFrame,
    thresholds: tuple[float, ...] = FIXED_WEIGHT_THRESHOLDS,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Compare approved alternative weights against baseline at fixed cutoffs."""
    if len(set(thresholds)) != len(thresholds):
        raise ValueError("Threshold values must be unique.")
    scenarios = {"baseline": validate_similarity_weights(ATTRIBUTE_WEIGHTS)}
    scenarios.update(
        {
            name: validate_similarity_weights(weights)
            for name, weights in ALTERNATIVE_WEIGHT_SCENARIOS.items()
        }
    )
    graphs: dict[tuple[str, float], nx.Graph] = {}
    analyses: dict[tuple[str, float], dict[str, Any]] = {}
    rows = []

    for threshold in thresholds:
        for scenario, weights in scenarios.items():
            graph = (
                build_similarity_graph(respondents, threshold)
                if scenario == "baseline"
                else build_similarity_graph_with_weights(respondents, threshold, weights)
            )
            analysis = _graph_metrics(graph)
            graphs[(scenario, threshold)] = graph
            analyses[(scenario, threshold)] = analysis
            baseline = analyses[("baseline", threshold)] if scenario != "baseline" else analysis
            partitions = analysis["partitions"]
            baseline_partitions = baseline["partitions"]
            baseline_graph = graphs[("baseline", threshold)] if scenario != "baseline" else graph
            row: dict[str, Any] = {
                "scenario": scenario,
                "threshold": threshold,
                "weights": ";".join(f"{key}={weights[key]:.2f}" for key in ATTRIBUTE_ORDER),
                "edge_set_jaccard_vs_baseline": _edge_jaccard(baseline_graph, graph),
            }
            row.update({key: value for key, value in analysis.items() if key != "partitions"})
            for method, prefix in (("Louvain", "louvain"), ("Greedy Modularity", "greedy")):
                row[f"{prefix}_ari_vs_baseline"] = adjusted_rand_index(
                    baseline_partitions[method],
                    partitions[method],
                    set(baseline_graph.nodes),
                )
                row[f"{prefix}_nmi_vs_baseline"] = _partition_nmi(
                    baseline_partitions[method],
                    partitions[method],
                    set(baseline_graph.nodes),
                )
            rows.append(row)

    centrality_rows = []
    for first_threshold, second_threshold in combinations(thresholds, 2):
        centrality_rows.extend(
            _centrality_comparison_rows(
                graphs[("baseline", first_threshold)],
                first_threshold,
                graphs[("baseline", second_threshold)],
                second_threshold,
                comparison_type="baseline_thresholds",
                scenario="baseline",
            )
        )
    for scenario in ALTERNATIVE_WEIGHT_SCENARIOS:
        for threshold in thresholds:
            centrality_rows.extend(
                _centrality_comparison_rows(
                    graphs[("baseline", threshold)],
                    threshold,
                    graphs[(scenario, threshold)],
                    threshold,
                    comparison_type="weight_scenario_vs_baseline",
                    scenario=scenario,
                )
            )
    return pd.DataFrame(rows), pd.DataFrame(centrality_rows)


def analyze_network_sensitivity(
    respondents: pd.DataFrame,
) -> dict[str, pd.DataFrame]:
    """Return aggregate-only baseline threshold and alternative-weight results."""
    observed_thresholds = tuple(
        sorted(
            {
                score
                for _, _, score, _ in pairwise_similarity_scores(respondents)
                if score > 0
            }
        )
    )
    threshold_summary, threshold_agreement, _, _ = analyze_threshold_sensitivity(
        respondents,
        observed_thresholds,
    )
    weight_summary, centrality_summary = analyze_weight_sensitivity(respondents)
    return {
        "threshold_sensitivity_summary": threshold_summary,
        "threshold_adjacent_agreement": threshold_agreement,
        "weight_sensitivity_summary": weight_summary,
        "centrality_rank_sensitivity": centrality_summary,
    }
