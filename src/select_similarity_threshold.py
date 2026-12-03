"""Recommend a profile-similarity threshold using target average degree."""

from __future__ import annotations

import math
from itertools import combinations
from typing import Any

import networkx as nx
import pandas as pd

from src.analyze_engineering_similarity_communities import METHODS, detect_communities
from src.build_engineering_similarity_network import (
    PRIMARY_THRESHOLD,
    build_similarity_graph,
    pairwise_similarity_scores,
)

MANUAL_COMPARISON_THRESHOLDS = (0.30, 0.50, 0.60)
TARGET_AVERAGE_DEGREE = 4.0
ROBUSTNESS_FACTOR_KEYS = (
    "stability_score",
    "density_balance_score",
    "connected_pair_fraction",
    "community_pair_fraction",
)


def _pair_fraction(group_sizes: list[int], node_count: int) -> float:
    """Return the share of all node pairs contained within the given groups."""
    possible_pairs = node_count * (node_count - 1) // 2
    if possible_pairs == 0:
        return 0.0
    grouped_pairs = sum(size * (size - 1) // 2 for size in group_sizes)
    return grouped_pairs / possible_pairs


def _partition_labels(
    communities: list[set[Any]],
) -> dict[Any, int]:
    return {
        node: community_id
        for community_id, community in enumerate(communities)
        for node in community
    }


def _normalized_mutual_information(
    first: list[set[Any]],
    second: list[set[Any]],
    nodes: set[Any],
) -> float:
    """Compare two complete partitions without an external dependency."""
    node_count = len(nodes)
    if node_count == 0:
        return 1.0

    first_labels = _partition_labels(first)
    second_labels = _partition_labels(second)
    if set(first_labels) != nodes or set(second_labels) != nodes:
        raise ValueError("Community partitions must cover the same graph nodes.")

    first_sizes: dict[int, int] = {}
    second_sizes: dict[int, int] = {}
    intersections: dict[tuple[int, int], int] = {}
    for node in nodes:
        first_label = first_labels[node]
        second_label = second_labels[node]
        first_sizes[first_label] = first_sizes.get(first_label, 0) + 1
        second_sizes[second_label] = second_sizes.get(second_label, 0) + 1
        key = (first_label, second_label)
        intersections[key] = intersections.get(key, 0) + 1

    first_entropy = -sum(
        (size / node_count) * math.log(size / node_count)
        for size in first_sizes.values()
    )
    second_entropy = -sum(
        (size / node_count) * math.log(size / node_count)
        for size in second_sizes.values()
    )
    if first_entropy == 0 or second_entropy == 0:
        return 1.0 if first == second else 0.0

    mutual_information = sum(
        (count / node_count)
        * math.log(
            (count * node_count)
            / (first_sizes[first_label] * second_sizes[second_label])
        )
        for (first_label, second_label), count in intersections.items()
    )
    normalized = mutual_information / math.sqrt(first_entropy * second_entropy)
    return min(1.0, max(0.0, normalized))


def _edge_jaccard(first: nx.Graph, second: nx.Graph) -> float:
    first_edges = {frozenset(edge) for edge in first.edges}
    second_edges = {frozenset(edge) for edge in second.edges}
    union = first_edges | second_edges
    if not union:
        return 1.0
    return len(first_edges & second_edges) / len(union)


def pareto_optimal_thresholds(
    evaluations: list[dict[str, Any]],
) -> list[float]:
    """Return thresholds not dominated across the four robustness factors."""
    eligible = [
        evaluation
        for evaluation in evaluations
        if all(
            isinstance(evaluation.get(key), (int, float))
            and math.isfinite(evaluation[key])
            for key in ROBUSTNESS_FACTOR_KEYS
        )
    ]
    frontier = []
    for candidate in eligible:
        candidate_factors = [
            float(candidate[key]) for key in ROBUSTNESS_FACTOR_KEYS
        ]
        is_dominated = any(
            all(
                float(other[key]) >= candidate_factor
                for key, candidate_factor in zip(
                    ROBUSTNESS_FACTOR_KEYS, candidate_factors
                )
            )
            and any(
                float(other[key]) > candidate_factor
                for key, candidate_factor in zip(
                    ROBUSTNESS_FACTOR_KEYS, candidate_factors
                )
            )
            for other in eligible
            if other is not candidate
        )
        if not is_dominated:
            frontier.append(float(candidate["threshold"]))
    return sorted(frontier)


def _evaluate_graph(
    graph: nx.Graph,
    threshold: float,
    partitions: dict[str, list[set[Any]]] | None = None,
) -> dict[str, Any]:
    node_count = graph.number_of_nodes()
    component_sizes = sorted(
        (len(component) for component in nx.connected_components(graph)),
        reverse=True,
    )
    if partitions is None:
        partitions = detect_communities(graph)

    edge_count = graph.number_of_edges()
    density = float(nx.density(graph))
    density_balance = (
        0.0
        if density in (0.0, 1.0)
        else -(
            density * math.log(density)
            + (1 - density) * math.log(1 - density)
        )
        / math.log(2)
    )
    community_results = []
    community_pair_fractions = []
    total_weight = sum(
        float(attributes.get("weight", 1.0))
        for _, _, attributes in graph.edges(data=True)
    )
    for method in METHODS:
        communities = partitions[method]
        community_sizes = sorted(
            (len(community) for community in communities),
            reverse=True,
        )
        pair_fraction = _pair_fraction(community_sizes, node_count)
        community_pair_fractions.append(pair_fraction)
        modularity = (
            nx.community.modularity(graph, communities, weight="weight")
            if edge_count and total_weight > 0
            else None
        )
        community_results.append(
            {
                "algorithm": method,
                "community_count": len(communities),
                "community_sizes": community_sizes,
                "singleton_community_count": sum(
                    size == 1 for size in community_sizes
                ),
                "community_pair_fraction": pair_fraction,
                "weighted_modularity": (
                    float(modularity)
                    if modularity is not None and math.isfinite(modularity)
                    else None
                ),
            }
        )

    return {
        "threshold": threshold,
        "node_count": node_count,
        "edge_count": edge_count,
        "density": density,
        "density_balance_score": density_balance,
        "average_degree": (2 * edge_count / node_count) if node_count else 0.0,
        "connected_component_count": len(component_sizes),
        "component_sizes": component_sizes,
        "isolated_node_count": sum(
            degree == 0 for _, degree in graph.degree()
        ),
        "connected_pair_fraction": _pair_fraction(component_sizes, node_count),
        "community_pair_fraction": sum(community_pair_fractions)
        / len(community_pair_fractions)
        if community_pair_fractions
        else 0.0,
        "community_methods": community_results,
        "neighbor_comparisons": [],
        "stability_score": None,
        "robustness_score": None,
    }


def _select_by_target_average_degree(
    evaluations: list[dict[str, Any]],
) -> dict[str, Any]:
    """Choose the closest average-degree candidate; ties favour sparser graphs."""
    return min(
        evaluations,
        key=lambda evaluation: (
            abs(evaluation["average_degree"] - TARGET_AVERAGE_DEGREE),
            -evaluation["threshold"],
        ),
    )


def recommend_similarity_threshold(
    respondents: pd.DataFrame,
) -> dict[str, Any]:
    """Choose the observed score threshold nearest the target average degree.

    Candidate thresholds are the distinct positive pairwise similarity scores.
    The recommendation minimizes the absolute difference between each
    candidate graph's average degree and ``TARGET_AVERAGE_DEGREE``. Exact ties
    prefer the higher, sparser threshold. Stability, density balance,
    connected-pair fraction, community-pair cohesion, modularity, and the
    Pareto frontier remain diagnostics; they do not choose the threshold.
    """
    pairwise_scores = pairwise_similarity_scores(respondents)
    candidates = sorted(
        {
            score
            for _, _, score, _ in pairwise_scores
            if score > 0
        }
    )
    evaluations: list[dict[str, Any]] = []
    graphs: list[nx.Graph] = []
    partitions_by_candidate: list[dict[str, list[set[Any]]]] = []

    for threshold in candidates:
        graph = build_similarity_graph(
            respondents,
            threshold,
            pairwise_scores=pairwise_scores,
        )
        partitions = detect_communities(graph)
        graphs.append(graph)
        partitions_by_candidate.append(partitions)
        evaluations.append(_evaluate_graph(graph, threshold, partitions))

    if len(candidates) > 1:
        for index in range(len(candidates) - 1):
            first_partitions = partitions_by_candidate[index]
            second_partitions = partitions_by_candidate[index + 1]
            node_set = set(graphs[index].nodes)
            edge_stability = _edge_jaccard(graphs[index], graphs[index + 1])
            louvain_stability = _normalized_mutual_information(
                first_partitions["Louvain"],
                second_partitions["Louvain"],
                node_set,
            )
            greedy_stability = _normalized_mutual_information(
                first_partitions["Greedy modularity"],
                second_partitions["Greedy modularity"],
                node_set,
            )
            comparison = {
                "neighbor_threshold": candidates[index + 1],
                "edge_jaccard": edge_stability,
                "louvain_nmi": louvain_stability,
                "greedy_modularity_nmi": greedy_stability,
            }
            evaluations[index]["neighbor_comparisons"].append(comparison)
            evaluations[index + 1]["neighbor_comparisons"].append(
                {
                    **comparison,
                    "neighbor_threshold": candidates[index],
                }
            )

        for evaluation in evaluations:
            comparisons = evaluation["neighbor_comparisons"]
            stability_values = [
                value
                for comparison in comparisons
                for value in (
                    comparison["edge_jaccard"],
                    comparison["louvain_nmi"],
                    comparison["greedy_modularity_nmi"],
                )
            ]
            stability = sum(stability_values) / len(stability_values)
            evaluation["stability_score"] = stability
            evaluation["robustness_score"] = (
                stability
                * evaluation["density_balance_score"]
                * evaluation["connected_pair_fraction"]
                * evaluation["community_pair_fraction"]
            ) ** (1 / 4)

    is_fallback = not evaluations
    if is_fallback:
        recommended_threshold = PRIMARY_THRESHOLD
        graph = build_similarity_graph(
            respondents,
            recommended_threshold,
            pairwise_scores=pairwise_scores,
        )
        recommended_metrics = _evaluate_graph(graph, recommended_threshold)
        explanation = (
            "No positive pairwise similarity scores were observed, so a "
            f"target-average-degree threshold cannot be estimated. The existing "
            f"manual primary threshold of {PRIMARY_THRESHOLD:.2f} is returned as "
            "a clearly marked fallback, not an automatic optimum. These results "
            "describe profile similarity only, not observed friendships or peer "
            "influence."
        )
        selection_method = "manual_primary_fallback"
    else:
        selected = _select_by_target_average_degree(evaluations)
        recommended_threshold = selected["threshold"]
        recommended_metrics = selected
        degree_difference = abs(
            selected["average_degree"] - TARGET_AVERAGE_DEGREE
        )
        explanation = (
            f"Selected {recommended_threshold:.2f} from {len(evaluations)} "
            f"distinct positive observed-score candidates to target an average "
            f"degree of {TARGET_AVERAGE_DEGREE:.1f}. The selected graph's "
            f"average degree is {selected['average_degree']:.3f} "
            f"(density {selected['density']:.3f}; {selected['edge_count']} "
            f"edges), an absolute difference of {degree_difference:.3f}. "
            "Selection minimizes distance to the target; exact ties prefer the "
            "higher, sparser threshold. It does not force the graph to be "
            "connected or retain edges below the selected threshold. Stability, "
            "density balance, connected-pair fraction, community-pair cohesion, "
            "and modularity are reported as diagnostics, not used to select the "
            "threshold. This is an exploratory graph-sparsification heuristic, "
            "not a statistically validated optimum; edges represent profile "
            "similarity, not observed friendships or peer influence."
        )
        selection_method = "target_average_degree"

    return {
        "recommended_threshold": recommended_threshold,
        "target_average_degree": TARGET_AVERAGE_DEGREE,
        "manual_primary_threshold": PRIMARY_THRESHOLD,
        "is_fallback": is_fallback,
        "selection_method": selection_method,
        "explanation": explanation,
        "recommended_metrics": recommended_metrics,
        "candidate_evaluations": evaluations,
        "pareto_thresholds": pareto_optimal_thresholds(evaluations),
        "comparison_evaluations": _comparison_evaluations(
            respondents,
            pairwise_scores,
            evaluations,
            recommended_threshold,
        ),
    }


def _comparison_evaluations(
    respondents: pd.DataFrame,
    pairwise_scores: list[tuple[object, object, float, tuple[str, ...]]],
    evaluations: list[dict[str, Any]],
    recommended_threshold: float,
) -> list[dict[str, Any]]:
    """Summarize the recommendation and fixed manual thresholds for comparison."""
    evaluations_by_threshold = {
        evaluation["threshold"]: evaluation for evaluation in evaluations
    }
    thresholds = sorted(
        {*MANUAL_COMPARISON_THRESHOLDS, recommended_threshold}
    )
    comparisons = []
    for threshold in thresholds:
        evaluation = evaluations_by_threshold.get(threshold)
        if evaluation is None:
            graph = build_similarity_graph(
                respondents,
                threshold,
                pairwise_scores=pairwise_scores,
            )
            evaluation = _evaluate_graph(graph, threshold)
        comparisons.append(
            {
                "threshold": threshold,
                "is_recommended": threshold == recommended_threshold,
                "is_manual": threshold in MANUAL_COMPARISON_THRESHOLDS,
                "edge_count": evaluation["edge_count"],
                "density": evaluation["density"],
                "average_degree": evaluation["average_degree"],
                "stability_score": evaluation["stability_score"],
                "density_balance_score": evaluation["density_balance_score"],
                "connected_pair_fraction": evaluation[
                    "connected_pair_fraction"
                ],
                "community_pair_fraction": evaluation[
                    "community_pair_fraction"
                ],
                "robustness_score": evaluation["robustness_score"],
                "modularity_by_method": [
                    {
                        "algorithm": method["algorithm"],
                        "weighted_modularity": method["weighted_modularity"],
                    }
                    for method in evaluation["community_methods"]
                ],
            }
        )
    return comparisons
