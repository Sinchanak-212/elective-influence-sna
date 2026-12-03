"""Compare communities and attribute mixing in engineering profile networks."""

import json
import math
from itertools import combinations
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import networkx as nx
import pandas as pd

from src.build_engineering_similarity_network import (
    PRIMARY_THRESHOLD,
    build_similarity_graph,
    load_engineering_population,
)


REPORT_DIR = ROOT / "outputs" / "reports"
GRAPH_DIR = ROOT / "outputs" / "graphs"

ASSIGNMENTS_PATH = REPORT_DIR / "engineering_community_assignments.csv"
SUMMARY_PATH = REPORT_DIR / "engineering_community_summary.csv"
MIXING_PATH = REPORT_DIR / "engineering_attribute_mixing.csv"
SENSITIVITY_PATH = REPORT_DIR / "engineering_threshold_sensitivity.csv"
FIGURE_PATH = GRAPH_DIR / "engineering_community_comparison.png"

THRESHOLDS = (0.30, PRIMARY_THRESHOLD, 0.60)
RANDOM_SEED = 42
METHODS = ("Louvain", "Greedy modularity")
LOUVAIN_STABILITY_SEEDS = tuple(range(1, 51))
MIXING_ATTRIBUTES = (
    "preferred_subject_category",
    "branch",
    "primary_reason",
)


def adjusted_rand_index(
    first: list[set[str]],
    second: list[set[str]],
    nodes: set[str],
) -> float:
    """Compare two complete partitions with the label-invariant adjusted Rand index."""
    def labels_for(partition: list[set[str]]) -> dict[str, int]:
        labels: dict[str, int] = {}
        for label, group in enumerate(partition):
            if labels.keys() & group:
                raise ValueError("Partition communities must not overlap.")
            labels.update({node: label for node in group})
        if set(labels) != nodes:
            raise ValueError("Partitions must cover the same graph nodes.")
        return labels

    if not nodes:
        return 1.0
    first_labels = labels_for(first)
    second_labels = labels_for(second)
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

    def choose_two(count: int) -> int:
        return count * (count - 1) // 2

    pair_count = choose_two(len(nodes))
    if pair_count == 0:
        return 1.0
    index = sum(choose_two(count) for count in intersections.values())
    first_sum = sum(choose_two(count) for count in first_sizes.values())
    second_sum = sum(choose_two(count) for count in second_sizes.values())
    expected = first_sum * second_sum / pair_count
    maximum = (first_sum + second_sum) / 2
    denominator = maximum - expected
    if denominator == 0:
        same_partition = {
            frozenset(group) for group in first
        } == {frozenset(group) for group in second}
        return 1.0 if same_partition else 0.0
    return max(-1.0, min(1.0, (index - expected) / denominator))


def _quantile(values: list[float], probability: float) -> float:
    """Return a linearly interpolated quantile (Hyndman-Fan type 7)."""
    if not values:
        return math.nan
    if not 0 <= probability <= 1:
        raise ValueError("Quantile probability must be between 0 and 1.")
    ordered = sorted(values)
    position = (len(ordered) - 1) * probability
    lower = math.floor(position)
    upper = math.ceil(position)
    fraction = position - lower
    return ordered[lower] + fraction * (ordered[upper] - ordered[lower])


def _summarize(values: list[float], prefix: str) -> dict[str, float]:
    return {
        f"{prefix}_min": min(values),
        f"{prefix}_q10": _quantile(values, 0.10),
        f"{prefix}_median": _quantile(values, 0.50),
        f"{prefix}_q90": _quantile(values, 0.90),
        f"{prefix}_max": max(values),
    }


def analyze_louvain_stability(
    respondents: pd.DataFrame,
    thresholds: tuple[float, ...] = THRESHOLDS,
    seeds: tuple[int, ...] = LOUVAIN_STABILITY_SEEDS,
) -> pd.DataFrame:
    """Summarize multi-seed Louvain stability without exposing case-level results."""
    if not seeds or len(set(seeds)) != len(seeds):
        raise ValueError("Louvain stability seeds must be nonempty and unique.")
    if RANDOM_SEED not in seeds:
        raise ValueError(f"The reference seed {RANDOM_SEED} must be included.")
    if len(set(thresholds)) != len(thresholds):
        raise ValueError("Threshold values must be unique.")

    from src.select_similarity_threshold import _normalized_mutual_information

    rows: list[dict[str, object]] = []
    for threshold in thresholds:
        graph = build_similarity_graph(respondents, threshold)
        nodes = set(graph.nodes)
        louvain_runs: dict[int, list[set[str]]] = {}
        modularities: list[float] = []
        community_counts: list[float] = []
        smallest_sizes: list[float] = []
        largest_sizes: list[float] = []
        median_sizes: list[float] = []
        mean_sizes: list[float] = []

        for seed in seeds:
            partition = run_louvain(graph, seed)
            labels = set().union(*partition) if partition else set()
            if labels != nodes or sum(map(len, partition)) != len(nodes):
                raise ValueError(f"Louvain seed {seed} did not partition every graph node once.")
            louvain_runs[seed] = partition
            sizes = [len(group) for group in partition]
            community_counts.append(float(len(sizes)))
            smallest_sizes.append(float(min(sizes, default=0)))
            largest_sizes.append(float(max(sizes, default=0)))
            median_sizes.append(float(_quantile([float(size) for size in sizes], 0.50)))
            mean_sizes.append(len(nodes) / len(sizes) if sizes else 0.0)
            modularities.append(
                float(nx.community.modularity(graph, partition, weight="weight"))
                if graph.number_of_edges()
                else 0.0
            )

        ari_values: list[float] = []
        nmi_values: list[float] = []
        for first_seed, second_seed in combinations(seeds, 2):
            first = louvain_runs[first_seed]
            second = louvain_runs[second_seed]
            ari_values.append(adjusted_rand_index(first, second, nodes))
            nmi_values.append(_normalized_mutual_information(first, second, nodes))

        reference = louvain_runs[RANDOM_SEED]
        greedy = [
            set(group)
            for group in nx.community.greedy_modularity_communities(
                graph,
                weight="weight",
            )
        ]
        if (set().union(*greedy) if greedy else set()) != nodes or sum(
            map(len, greedy)
        ) != len(nodes):
            raise ValueError("Greedy Modularity did not partition every graph node once.")

        reference_sizes = sorted((len(group) for group in reference), reverse=True)
        greedy_sizes = sorted((len(group) for group in greedy), reverse=True)
        reference_modularity = (
            float(nx.community.modularity(graph, reference, weight="weight"))
            if graph.number_of_edges()
            else 0.0
        )
        greedy_modularity = (
            float(nx.community.modularity(graph, greedy, weight="weight"))
            if graph.number_of_edges()
            else 0.0
        )
        row: dict[str, object] = {
            "threshold": threshold,
            "node_count": len(nodes),
            "louvain_seed_count": len(seeds),
            "pairwise_comparison_count": len(ari_values),
            "reference_seed": RANDOM_SEED,
            "reference_louvain_community_count": len(reference_sizes),
            "reference_louvain_community_sizes": ";".join(map(str, reference_sizes)),
            "reference_louvain_modularity": reference_modularity,
            "greedy_community_count": len(greedy_sizes),
            "greedy_community_sizes": ";".join(map(str, greedy_sizes)),
            "greedy_modularity": greedy_modularity,
            "algorithm_comparison_note": "Greedy Modularity is a separate algorithm comparison, not independent validation.",
        }
        row.update(_summarize(ari_values, "pairwise_ari"))
        row.update(_summarize(nmi_values, "pairwise_nmi"))
        row.update(_summarize(modularities, "louvain_modularity"))
        row.update(_summarize(community_counts, "louvain_community_count"))
        row.update(_summarize(smallest_sizes, "louvain_smallest_community_size"))
        row.update(_summarize(largest_sizes, "louvain_largest_community_size"))
        row.update(_summarize(median_sizes, "louvain_median_community_size"))
        row.update(_summarize(mean_sizes, "louvain_mean_community_size"))
        rows.append(row)

    return pd.DataFrame(rows)


def canonicalize_communities(
    communities: list[set[str]],
) -> list[tuple[str, set[str]]]:
    """Return deterministically ordered, labeled communities."""
    ordered = sorted(communities, key=lambda group: tuple(sorted(group)))
    return [
        (f"C{index:02d}", group)
        for index, group in enumerate(ordered, start=1)
    ]


def detect_communities(
    graph: nx.Graph,
    seed: int = RANDOM_SEED,
) -> dict[str, list[set[str]]]:
    """Run Louvain and greedy modularity, retaining every graph node."""
    if graph.is_directed():
        raise ValueError("Community analysis requires an undirected graph.")

    detected = {
        "Louvain": run_louvain(graph, seed),
        "Greedy modularity": [
            set(group)
            for group in nx.community.greedy_modularity_communities(
                graph,
                weight="weight",
            )
        ],
    }

    expected_nodes = set(graph.nodes)
    for method, groups in detected.items():
        seen: set[str] = set()
        for group in groups:
            if seen.intersection(group):
                raise ValueError(f"{method} returned overlapping communities.")
            seen.update(group)
        if seen != expected_nodes:
            missing = sorted(expected_nodes - seen)
            unexpected = sorted(seen - expected_nodes)
            raise ValueError(
                f"{method} did not partition all graph nodes; "
                f"missing={missing}, unexpected={unexpected}"
            )

    return detected


def run_louvain(graph: nx.Graph, seed: int = RANDOM_SEED) -> list[set[str]]:
    """Return the existing weighted Louvain partition for one seed."""
    if graph.is_directed():
        raise ValueError("Community analysis requires an undirected graph.")
    return [
        set(group)
        for group in nx.community.louvain_communities(
            graph,
            weight="weight",
            seed=seed,
        )
    ]


def _weighted_categorical_assortativity(
    graph: nx.Graph,
    attribute: str,
) -> tuple[float, bool, str]:
    """Calculate weighted categorical assortativity from edge mixing."""
    edge_values = {
        graph.nodes[node][attribute]
        for edge in graph.edges
        for node in edge
    }
    if graph.number_of_edges() == 0:
        return math.nan, False, "no_edges"
    if len(edge_values) < 2:
        return math.nan, False, "fewer_than_two_edge_endpoint_categories"

    categories = sorted(edge_values)
    index = {category: position for position, category in enumerate(categories)}
    mixing = [
        [0.0 for _ in categories]
        for _ in categories
    ]
    for first, second, data in graph.edges(data=True):
        weight = float(data.get("weight", 1.0))
        if not math.isfinite(weight) or weight < 0:
            raise ValueError("Mixing weights must be finite and nonnegative.")
        first_index = index[graph.nodes[first][attribute]]
        second_index = index[graph.nodes[second][attribute]]
        mixing[first_index][second_index] += weight
        mixing[second_index][first_index] += weight

    total = sum(sum(row) for row in mixing)
    if total <= 0:
        return math.nan, False, "nonpositive_total_edge_weight"

    matrix = [[value / total for value in row] for row in mixing]
    row_marginals = [sum(row) for row in matrix]
    column_marginals = [
        sum(matrix[row][column] for row in range(len(categories)))
        for column in range(len(categories))
    ]
    expected_agreement = sum(
        row_marginals[position] * column_marginals[position]
        for position in range(len(categories))
    )
    denominator = 1 - expected_agreement
    if denominator <= 1e-12:
        return math.nan, False, "assortativity_denominator_is_zero"

    observed_agreement = sum(
        matrix[position][position]
        for position in range(len(categories))
    )
    coefficient = (observed_agreement - expected_agreement) / denominator
    return coefficient, True, ""


def summarize_attribute_mixing(
    graph: nx.Graph,
    threshold: float,
) -> list[dict[str, object]]:
    """Summarize same-category ties and weighted categorical assortativity."""
    rows = []
    for attribute in MIXING_ATTRIBUTES:
        if any(attribute not in graph.nodes[node] for node in graph.nodes):
            raise ValueError(f"Network nodes are missing attribute {attribute!r}.")

        edge_count = graph.number_of_edges()
        matching_edges = [
            (first, second, data)
            for first, second, data in graph.edges(data=True)
            if graph.nodes[first][attribute] == graph.nodes[second][attribute]
        ]
        total_weight = sum(
            float(data.get("weight", 1.0))
            for _, _, data in graph.edges(data=True)
        )
        matching_weight = sum(
            float(data.get("weight", 1.0))
            for _, _, data in matching_edges
        )
        assortativity, defined, undefined_reason = (
            _weighted_categorical_assortativity(graph, attribute)
        )
        endpoint_categories = {
            graph.nodes[node][attribute]
            for edge in graph.edges
            for node in edge
        }
        rows.append(
            {
                "threshold": threshold,
                "is_primary_threshold": threshold == PRIMARY_THRESHOLD,
                "attribute": attribute,
                "edge_count": edge_count,
                "matching_edge_count": len(matching_edges),
                "matching_edge_fraction": (
                    len(matching_edges) / edge_count if edge_count else math.nan
                ),
                "total_edge_weight": total_weight,
                "matching_edge_weight": matching_weight,
                "matching_edge_weight_fraction": (
                    matching_weight / total_weight if total_weight else math.nan
                ),
                "edge_endpoint_category_count": len(endpoint_categories),
                "weighted_categorical_assortativity": assortativity,
                "assortativity_defined": defined,
                "assortativity_undefined_reason": undefined_reason,
            }
        )
    return rows


def _dominant_category(counts: pd.Series) -> tuple[object, int, float]:
    """Return a unique mode and its share, or None when the mode is tied."""
    maximum = int(counts.max())
    leaders = sorted(value for value, count in counts.items() if count == maximum)
    dominant = leaders[0] if len(leaders) == 1 else None
    return dominant, maximum, maximum / int(counts.sum())


def analyze_communities(
    respondents: pd.DataFrame,
    thresholds: tuple[float, ...] = THRESHOLDS,
    seed: int = RANDOM_SEED,
) -> dict[str, pd.DataFrame]:
    """Analyze both community algorithms at each requested threshold."""
    if PRIMARY_THRESHOLD not in thresholds:
        raise ValueError("Threshold analysis must include the primary threshold 0.50.")
    if len(set(thresholds)) != len(thresholds):
        raise ValueError("Threshold values must be unique.")

    assignment_rows: list[dict[str, object]] = []
    community_summary_rows: list[dict[str, object]] = []
    sensitivity_rows: list[dict[str, object]] = []
    mixing_rows: list[dict[str, object]] = []
    graphs: dict[float, nx.Graph] = {}
    partitions: dict[tuple[float, str], list[set[str]]] = {}
    attribute_by_id = respondents.set_index("respondent_id").to_dict("index")

    for threshold in thresholds:
        graph = build_similarity_graph(respondents, threshold)
        graphs[threshold] = graph
        communities_by_method = detect_communities(graph, seed=seed)
        mixing_rows.extend(summarize_attribute_mixing(graph, threshold))
        component_count = nx.number_connected_components(graph)

        for method in METHODS:
            communities = communities_by_method[method]
            partitions[(threshold, method)] = communities
            canonical = canonicalize_communities(communities)
            modularity = (
                nx.community.modularity(graph, communities, weight="weight")
                if graph.number_of_edges()
                else math.nan
            )
            community_sizes = sorted(
                (len(group) for group in communities),
                reverse=True,
            )
            sensitivity_rows.append(
                {
                    "threshold": threshold,
                    "is_primary_threshold": threshold == PRIMARY_THRESHOLD,
                    "algorithm": method,
                    "node_count": graph.number_of_nodes(),
                    "edge_count": graph.number_of_edges(),
                    "density": nx.density(graph),
                    "connected_component_count": component_count,
                    "community_count": len(communities),
                    "community_sizes": ";".join(
                        str(size) for size in community_sizes
                    ),
                    "weighted_modularity": modularity,
                    "random_seed": seed if method == "Louvain" else "",
                }
            )

            for community_id, members in canonical:
                member_attributes = pd.DataFrame(
                    [attribute_by_id[node] for node in sorted(members)]
                )
                subject_counts = member_attributes[
                    "preferred_subject_category"
                ].value_counts().sort_index()
                branch_counts = member_attributes["branch"].value_counts().sort_index()
                dominant_subject, subject_count, subject_share = _dominant_category(
                    subject_counts
                )
                dominant_branch, branch_count, branch_share = _dominant_category(
                    branch_counts
                )
                community_summary_rows.append(
                    {
                        "threshold": threshold,
                        "is_primary_threshold": threshold == PRIMARY_THRESHOLD,
                        "algorithm": method,
                        "community_id": community_id,
                        "community_size": len(members),
                        "member_respondent_ids": ";".join(sorted(members)),
                        "dominant_preferred_subject_category": dominant_subject,
                        "dominant_subject_count": subject_count,
                        "dominant_subject_share": subject_share,
                        "preferred_subject_category_counts": json.dumps(
                            subject_counts.to_dict(),
                            ensure_ascii=False,
                            sort_keys=True,
                        ),
                        "dominant_branch": dominant_branch,
                        "dominant_branch_count": branch_count,
                        "dominant_branch_share": branch_share,
                        "branch_counts": json.dumps(
                            branch_counts.to_dict(),
                            ensure_ascii=False,
                            sort_keys=True,
                        ),
                        "weighted_modularity": modularity,
                    }
                )
                for respondent_id in sorted(members):
                    attributes = attribute_by_id[respondent_id]
                    assignment_rows.append(
                        {
                            "threshold": threshold,
                            "is_primary_threshold": threshold == PRIMARY_THRESHOLD,
                            "algorithm": method,
                            "community_id": community_id,
                            "community_size": len(members),
                            "respondent_id": respondent_id,
                            "preferred_subject_category": attributes[
                                "preferred_subject_category"
                            ],
                            "branch": attributes["branch"],
                        }
                    )

    return {
        "assignments": pd.DataFrame(assignment_rows),
        "community_summary": pd.DataFrame(community_summary_rows),
        "attribute_mixing": pd.DataFrame(mixing_rows),
        "threshold_sensitivity": pd.DataFrame(sensitivity_rows),
        "graphs": graphs,
        "partitions": partitions,
    }


def write_results(results: dict[str, object]) -> None:
    """Write all community analysis tables and the comparison figure."""
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    GRAPH_DIR.mkdir(parents=True, exist_ok=True)
    results["assignments"].to_csv(ASSIGNMENTS_PATH, index=False)
    results["community_summary"].to_csv(SUMMARY_PATH, index=False)
    results["attribute_mixing"].to_csv(MIXING_PATH, index=False)
    results["threshold_sensitivity"].to_csv(SENSITIVITY_PATH, index=False)
    draw_community_comparison(
        results["graphs"],
        results["partitions"],
        FIGURE_PATH,
    )


def draw_community_comparison(
    graphs: dict[float, nx.Graph],
    partitions: dict[tuple[float, str], list[set[str]]],
    output_path: Path = FIGURE_PATH,
) -> None:
    """Draw comparable community partitions using a shared node layout."""
    layout_graph = graphs[0.30]
    positions = nx.spring_layout(
        layout_graph,
        seed=RANDOM_SEED,
        weight="weight",
        k=1.1,
        iterations=400,
    )
    panels = (
        (0.30, "Louvain"),
        (PRIMARY_THRESHOLD, "Louvain"),
        (0.60, "Louvain"),
        (PRIMARY_THRESHOLD, "Greedy modularity"),
    )
    fig, axes = plt.subplots(2, 2, figsize=(15, 12))

    for ax, (threshold, method) in zip(axes.flat, panels):
        graph = graphs[threshold]
        communities = canonicalize_communities(
            partitions[(threshold, method)]
        )
        community_for_node = {
            node: community_id
            for community_id, members in communities
            for node in members
        }
        palette = plt.get_cmap("tab20")
        color_by_community = {
            community_id: palette(index % 20)
            for index, (community_id, _) in enumerate(communities)
        }
        nx.draw_networkx_edges(
            graph,
            positions,
            ax=ax,
            edge_color="#667085",
            alpha=0.30,
            width=[
                0.6 + 2.2 * graph[first][second]["weight"]
                for first, second in graph.edges
            ],
        )
        nx.draw_networkx_nodes(
            graph,
            positions,
            ax=ax,
            node_color=[
                color_by_community[community_for_node[node]]
                for node in graph.nodes
            ],
            node_size=260,
            edgecolors="white",
            linewidths=0.9,
        )
        nx.draw_networkx_labels(
            graph,
            positions,
            ax=ax,
            font_size=6,
            font_weight="bold",
            font_color="#182230",
        )
        modularity = nx.community.modularity(
            graph,
            partitions[(threshold, method)],
            weight="weight",
        )
        ax.set_title(
            f"{method} — threshold {threshold:.2f}\n"
            f"{len(communities)} communities; weighted modularity {modularity:.3f}",
            fontsize=11,
            fontweight="semibold",
            pad=10,
        )
        ax.axis("off")

    fig.suptitle(
        "Communities in engineering student profile-similarity networks",
        fontsize=15,
        fontweight="bold",
        y=0.98,
    )
    fig.text(
        0.5,
        0.02,
        "Fixed layout across panels; edge width reflects similarity score. "
        "Communities indicate profile similarity, not observed friendships or influence.",
        ha="center",
        fontsize=9,
        color="#475467",
    )
    fig.tight_layout(rect=(0.02, 0.05, 0.98, 0.95))
    fig.savefig(output_path, dpi=300, bbox_inches="tight")
    plt.close(fig)


def main() -> None:
    respondents = load_engineering_population()
    results = analyze_communities(respondents)
    write_results(results)

    print("Engineering respondents:", len(respondents))
    print("Primary threshold:", f"{PRIMARY_THRESHOLD:.2f}")
    print("Community assignments:", ASSIGNMENTS_PATH)
    print("Community profiles:", SUMMARY_PATH)
    print("Attribute mixing:", MIXING_PATH)
    print("Threshold sensitivity:", SENSITIVITY_PATH)
    print("Community comparison figure:", FIGURE_PATH)
    print("\nThreshold and method comparison:")
    print(
        results["threshold_sensitivity"][
            [
                "threshold",
                "algorithm",
                "edge_count",
                "community_count",
                "community_sizes",
                "weighted_modularity",
            ]
        ].to_string(index=False)
    )


if __name__ == "__main__":
    main()
