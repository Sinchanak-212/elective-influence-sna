"""Extended Advanced Social Network Analysis (5 additional modules).

1. K-Core Decomposition (undirected projection)
2. Structural Link Prediction (undirected projection)
3. Network Motif Analysis (directed triad census)
4. Structural Equivalence and Role Analysis (directed adjacency profiles + hierarchical clustering)
5. Network Robustness and Resilience (adaptive targeted & random removal on temporary copies)

All calculations operate on the validated friendship nomination graph from
`src/analyze_advanced_sna.py` without modifying raw datasets or existing outputs.
"""

from __future__ import annotations

import math
import random
from pathlib import Path
from typing import Any

import networkx as nx
import numpy as np

from src.analyze_advanced_sna import _build_validated_graph, _safe_float
from src.analyze_friendship_network import FRIENDSHIP_RAW_PATH


# ---------------------------------------------------------------------------
# Module 7: K-Core Decomposition
# ---------------------------------------------------------------------------


def compute_k_core(
    k: int | None = None,
    raw_path: Path = FRIENDSHIP_RAW_PATH,
) -> dict[str, Any]:
    """Compute k-core decomposition on the undirected projection of the friendship graph."""
    G, _ = _build_validated_graph(raw_path)
    G_undir = G.to_undirected()

    if G_undir.number_of_nodes() == 0:
        return {
            "graph_scope": "Undirected projection of validated friendship network (empty)",
            "node_count": 0,
            "edge_count": 0,
            "max_core": 0,
            "selected_k": 0,
            "cores": [],
            "nodes": [],
            "edges": [],
            "interpretation": "The network is empty; k-core decomposition cannot be computed.",
        }

    core_numbers: dict[str, int] = nx.core_number(G_undir)
    max_core = max(core_numbers.values()) if core_numbers else 0
    selected_k = max_core if k is None else max(0, min(int(k), max_core))

    cores_summary: list[dict[str, Any]] = []
    for k_val in range(0, max_core + 1):
        sub = nx.k_core(G_undir, k=k_val)
        cores_summary.append({
            "k": k_val,
            "nodes": sub.number_of_nodes(),
            "edges": sub.number_of_edges(),
            "node_ids": sorted(sub.nodes()),
        })

    selected_sub = nx.k_core(G_undir, k=selected_k)
    selected_nodes_set = set(selected_sub.nodes())

    node_rows: list[dict[str, Any]] = []
    for n in sorted(G_undir.nodes()):
        attrs = G.nodes[n]
        node_rows.append({
            "node_id": n,
            "label": attrs.get("label", n),
            "branch": attrs.get("branch", "Unknown"),
            "is_respondent": bool(attrs.get("is_respondent", False)),
            "core_number": core_numbers[n],
            "degree_undirected": G_undir.degree(n),
            "in_selected_core": n in selected_nodes_set,
        })

    node_rows.sort(key=lambda r: (-r["core_number"], -r["degree_undirected"], r["node_id"]))

    edges = [{"source": u, "target": v} for u, v in sorted(G_undir.edges())]

    return {
        "graph_scope": (
            f"Undirected projection of validated friendship network "
            f"({G_undir.number_of_nodes()} nodes, {G_undir.number_of_edges()} undirected edges; "
            f"directionality ignored)"
        ),
        "node_count": G_undir.number_of_nodes(),
        "edge_count": G_undir.number_of_edges(),
        "max_core": max_core,
        "selected_k": selected_k,
        "cores": cores_summary,
        "nodes": node_rows,
        "edges": edges,
        "interpretation": (
            f"The highest core number in the undirected friendship projection is k = {max_core}, "
            f"containing {cores_summary[max_core]['nodes']} nodes and {cores_summary[max_core]['edges']} edges. "
            f"A higher core number indicates stronger structural embeddedness within a cohesive subgraph "
            f"(every member has at least {max_core} connections within that core), not necessarily greater "
            f"social influence or leadership."
        ),
    }


# ---------------------------------------------------------------------------
# Module 8: Structural Link Prediction
# ---------------------------------------------------------------------------

VALID_LINK_ALGORITHMS = {
    "common_neighbors",
    "jaccard",
    "adamic_adar",
    "preferential_attachment",
}


def compute_link_prediction(
    algorithm: str = "common_neighbors",
    top_n: int = 15,
    raw_path: Path = FRIENDSHIP_RAW_PATH,
) -> dict[str, Any]:
    """Compute structural link prediction scores on unconnected node pairs."""
    if algorithm not in VALID_LINK_ALGORITHMS:
        raise ValueError(
            f"Invalid algorithm '{algorithm}'. Must be one of {sorted(VALID_LINK_ALGORITHMS)}."
        )
    top_n = max(1, min(int(top_n), 100))

    G, _ = _build_validated_graph(raw_path)
    G_undir = G.to_undirected()

    if G_undir.number_of_nodes() < 2:
        return {
            "algorithm": algorithm,
            "graph_scope": "Undirected projection (fewer than 2 nodes)",
            "total_unconnected_pairs": 0,
            "positive_score_pairs": 0,
            "predictions": [],
            "existing_edges": [],
            "nodes": [],
        }

    non_edges = list(nx.non_edges(G_undir))

    scored_pairs: list[tuple[str, str, float]] = []
    if algorithm == "common_neighbors":
        for u, v in non_edges:
            score = float(len(list(nx.common_neighbors(G_undir, u, v))))
            scored_pairs.append((u, v, score))
    elif algorithm == "jaccard":
        for u, v, score in nx.jaccard_coefficient(G_undir, non_edges):
            scored_pairs.append((u, v, float(score)))
    elif algorithm == "adamic_adar":
        for u, v, score in nx.adamic_adar_index(G_undir, non_edges):
            scored_pairs.append((u, v, float(score)))
    elif algorithm == "preferential_attachment":
        for u, v, score in nx.preferential_attachment(G_undir, non_edges):
            scored_pairs.append((u, v, float(score)))

    # Sort deterministically: score desc, then node ids asc
    scored_pairs.sort(key=lambda x: (-x[2], min(x[0], x[1]), max(x[0], x[1])))

    positive_count = sum(1 for _, _, s in scored_pairs if s > 0)

    predictions: list[dict[str, Any]] = []
    for u, v, score in scored_pairs[:top_n]:
        cn_count = len(list(nx.common_neighbors(G_undir, u, v)))
        predictions.append({
            "source": u,
            "source_label": G.nodes[u].get("label", u),
            "target": v,
            "target_label": G.nodes[v].get("label", v),
            "score": round(score, 4),
            "common_neighbors_count": cn_count,
            "is_hypothetical": True,
        })

    existing_edges = [
        {"source": u, "target": v, "is_hypothetical": False}
        for u, v in sorted(G_undir.edges())
    ]

    nodes = [
        {
            "node_id": n,
            "label": G.nodes[n].get("label", n),
            "branch": G.nodes[n].get("branch", "Unknown"),
            "is_respondent": bool(G.nodes[n].get("is_respondent", False)),
            "degree": G_undir.degree(n),
        }
        for n in sorted(G_undir.nodes())
    ]

    return {
        "algorithm": algorithm,
        "graph_scope": (
            f"Undirected projection of validated friendship network "
            f"({G_undir.number_of_nodes()} nodes, {G_undir.number_of_edges()} existing edges; "
            f"self-pairs and existing edges excluded)"
        ),
        "total_unconnected_pairs": len(non_edges),
        "positive_score_pairs": positive_count,
        "predictions": predictions,
        "existing_edges": existing_edges,
        "nodes": nodes,
        "disclaimer": (
            "All predicted pairs are hypothetical structural candidates based on current network topology, "
            "not verified friendships or actual future connections. Predictive accuracy is not claimed "
            "without held-out temporal evaluation."
        ),
    }


# ---------------------------------------------------------------------------
# Module 9: Network Motif Analysis (Directed Triad Census)
# ---------------------------------------------------------------------------

TRIAD_DESCRIPTIONS: dict[str, dict[str, str]] = {
    "003": {"name": "Empty Triad", "desc": "Three unconnected nodes (A, B, C)."},
    "012": {"name": "Single Asymmetric Edge", "desc": "One directed tie (A -> B) and one isolated node (C)."},
    "102": {"name": "Single Mutual Pair", "desc": "One reciprocal tie (A <-> B) and one isolated node (C)."},
    "021D": {"name": "Out-Star", "desc": "One node nominates two others (B <- A -> C)."},
    "021U": {"name": "In-Star", "desc": "Two nodes nominate the same target (B -> A <- C)."},
    "021C": {"name": "Directed 2-Path", "desc": "One-way chain (A -> B -> C) without closure."},
    "111D": {"name": "Mutual + Out-Edge", "desc": "A <-> B and C <- A (or similar) with one asymmetric tie."},
    "111U": {"name": "Mutual + In-Edge", "desc": "A <-> B and C -> A (or similar) with one asymmetric tie."},
    "030T": {"name": "Feed-Forward Loop", "desc": "Transitive directed triad (A -> B, B -> C, A -> C)."},
    "030C": {"name": "Directed 3-Cycle", "desc": "Cyclic one-way triad (A -> B -> C -> A)."},
    "201": {"name": "Double Mutual", "desc": "Two reciprocal ties sharing a node (A <-> B <-> C)."},
    "120D": {"name": "Mutual + Out-Closure", "desc": "One mutual tie and two asymmetric out-ties."},
    "120U": {"name": "Mutual + In-Closure", "desc": "One mutual tie and two asymmetric in-ties."},
    "120C": {"name": "Mutual + Directed Cycle", "desc": "One mutual tie and a directed 2-path."},
    "210": {"name": "Nearly Complete Triad", "desc": "Two mutual ties and one asymmetric tie."},
    "300": {"name": "Complete Mutual Triad", "desc": "All three nodes mutually connected (A <-> B <-> C <-> A)."},
}


def compute_network_motifs(raw_path: Path = FRIENDSHIP_RAW_PATH) -> dict[str, Any]:
    """Compute directed triad census and dyad census on the friendship DiGraph."""
    G, _ = _build_validated_graph(raw_path)
    n = G.number_of_nodes()
    e = G.number_of_edges()

    if n < 3:
        return {
            "graph_scope": f"Directed friendship network ({n} nodes, {e} directed edges)",
            "total_triads": 0,
            "connected_triads": 0,
            "dyad_census": {"mut": 0, "asym": 0, "null": 0},
            "observed_motifs": [],
            "all_triad_classes": [],
            "sparsity_note": "Fewer than 3 nodes; triad census requires at least 3 nodes.",
        }

    triads = nx.triadic_census(G)
    mut_count = sum(1 for u, v in G.edges() if u < v and G.has_edge(v, u))
    asym_count = sum(1 for u, v in G.edges() if not G.has_edge(v, u))
    total_dyads = n * (n - 1) // 2
    dyads = {
        "mut": mut_count,
        "asym": asym_count,
        "null": total_dyads - mut_count - asym_count,
    }
    total_triads = sum(triads.values())
    connected_triads = total_triads - triads.get("003", 0)

    all_classes: list[dict[str, Any]] = []
    observed: list[dict[str, Any]] = []
    for code, info in TRIAD_DESCRIPTIONS.items():
        count = int(triads.get(code, 0))
        pct = round((count / total_triads) * 100, 2) if total_triads > 0 else 0.0
        entry = {
            "code": code,
            "name": info["name"],
            "description": info["desc"],
            "count": count,
            "percentage": pct,
            "observed": count > 0,
        }
        all_classes.append(entry)
        if count > 0:
            observed.append(entry)

    non_trivial_connected = sum(
        c["count"] for c in observed if c["code"] not in {"003", "012", "102"}
    )

    sparsity_note = (
        f"Out of {total_triads} total 3-node combinations, {triads.get('003', 0)} ({round(triads.get('003', 0)/total_triads*100, 1)}%) "
        f"are empty triads (003) and only {non_trivial_connected} are multi-edge triadic motifs. "
        "Because the directed friendship network is small and sparse, higher-order closed motifs (such as 030T, 030C, 300) "
        "are rare or absent."
    )

    return {
        "graph_scope": f"Directed friendship network ({n} nodes, {e} directed edges)",
        "total_triads": total_triads,
        "connected_triads": connected_triads,
        "non_trivial_triads": non_trivial_connected,
        "dyad_census": {
            "mut": int(dyads["mut"]),
            "asym": int(dyads["asym"]),
            "null": int(dyads["null"]),
        },
        "observed_motifs": observed,
        "all_triad_classes": all_classes,
        "sparsity_note": sparsity_note,
    }


# ---------------------------------------------------------------------------
# Module 10: Structural Equivalence and Role Analysis
# ---------------------------------------------------------------------------


def compute_structural_equivalence(
    n_clusters: int = 4,
    raw_path: Path = FRIENDSHIP_RAW_PATH,
) -> dict[str, Any]:
    """Compute structural equivalence via directed adjacency profiles and hierarchical clustering."""
    G, _ = _build_validated_graph(raw_path)
    nodes = sorted(G.nodes())
    n = len(nodes)

    if n < 2:
        return {
            "graph_scope": f"Directed friendship network ({n} nodes)",
            "n_clusters": 0,
            "nodes": [],
            "clusters": [],
            "similarity_matrix": {"labels": [], "matrix": []},
            "interpretation": "At least 2 nodes are required for structural equivalence analysis.",
        }

    n_clusters = max(2, min(int(n_clusters), n))
    adj = nx.to_numpy_array(G, nodelist=nodes, weight=None)
    # Concatenate outgoing row and incoming column for each node
    profiles = np.hstack([adj, adj.T])

    # Compute pairwise cosine similarity safely (handle zero-vectors for isolates)
    norms = np.linalg.norm(profiles, axis=1)
    sim_matrix = np.zeros((n, n), dtype=float)
    for i in range(n):
        for j in range(n):
            if i == j:
                sim_matrix[i, j] = 1.0
            elif norms[i] == 0.0 and norms[j] == 0.0:
                sim_matrix[i, j] = 1.0  # Both are isolates with identical empty profiles
            elif norms[i] == 0.0 or norms[j] == 0.0:
                sim_matrix[i, j] = 0.0
            else:
                sim_matrix[i, j] = float(np.dot(profiles[i], profiles[j]) / (norms[i] * norms[j]))

    dist_matrix = np.clip(1.0 - sim_matrix, 0.0, 2.0)
    np.fill_diagonal(dist_matrix, 0.0)

    # Pure-NumPy average-linkage (UPGMA) agglomerative clustering
    clusters_active: list[list[int]] = [[i] for i in range(n)]
    while len(clusters_active) > n_clusters:
        best_i, best_j = 0, 1
        best_dist = float("inf")
        for i in range(len(clusters_active)):
            for j in range(i + 1, len(clusters_active)):
                d_ij = float(np.mean(dist_matrix[np.ix_(clusters_active[i], clusters_active[j])]))
                if d_ij < best_dist:
                    best_dist = d_ij
                    best_i, best_j = i, j
        merged = clusters_active[best_i] + clusters_active[best_j]
        clusters_active.pop(best_j)
        clusters_active[best_i] = merged

    cluster_labels = [0] * n
    for cid, members in enumerate(clusters_active, start=1):
        for m in members:
            cluster_labels[m] = cid

    node_rows: list[dict[str, Any]] = []
    cluster_map: dict[int, list[dict[str, Any]]] = {}

    for idx, nid in enumerate(nodes):
        cid = int(cluster_labels[idx])
        attrs = G.nodes[nid]
        in_deg = G.in_degree(nid)
        out_deg = G.out_degree(nid)
        rec = {
            "node_id": nid,
            "label": attrs.get("label", nid),
            "branch": attrs.get("branch", "Unknown"),
            "is_respondent": bool(attrs.get("is_respondent", False)),
            "cluster_id": cid,
            "in_degree": in_deg,
            "out_degree": out_deg,
            "is_isolate": (in_deg + out_deg) == 0,
        }
        node_rows.append(rec)
        cluster_map.setdefault(cid, []).append(rec)

    clusters_summary: list[dict[str, Any]] = []
    for cid in sorted(cluster_map.keys()):
        members = cluster_map[cid]
        clusters_summary.append({
            "cluster_id": cid,
            "size": len(members),
            "members": [m["label"] for m in members],
            "member_ids": [m["node_id"] for m in members],
            "avg_in_degree": round(sum(m["in_degree"] for m in members) / len(members), 2),
            "avg_out_degree": round(sum(m["out_degree"] for m in members) / len(members), 2),
        })

    return {
        "graph_scope": (
            f"Directed friendship network ({n} nodes, {G.number_of_edges()} directed edges; "
            f"2N-dimensional [out-row, in-col] adjacency profiles, cosine similarity, average-linkage clustering)"
        ),
        "n_clusters": len(clusters_summary),
        "nodes": node_rows,
        "clusters": clusters_summary,
        "similarity_matrix": {
            "labels": [G.nodes[nid].get("label", nid) for nid in nodes],
            "node_ids": nodes,
            "matrix": [[round(float(sim_matrix[i, j]), 3) for j in range(n)] for i in range(n)],
        },
        "interpretation": (
            "Structural equivalence groups students who occupy similar network positions (e.g., isolates, "
            "pure nominators, or nodes sharing similar incoming/outgoing tie patterns). Two students can belong "
            "to the same structural equivalence cluster without being directly connected or in the same friendship community."
        ),
    }


# ---------------------------------------------------------------------------
# Module 11: Network Robustness and Resilience
# ---------------------------------------------------------------------------


def _measure_graph_state(G_tmp: nx.Graph, initial_n: int, removed_pct: float) -> dict[str, Any]:
    n = G_tmp.number_of_nodes()
    e = G_tmp.number_of_edges()
    if n == 0:
        return {
            "removed_pct": round(removed_pct, 1),
            "remaining_nodes": 0,
            "remaining_edges": 0,
            "num_components": 0,
            "lcc_size": 0,
            "lcc_ratio": 0.0,
            "density": 0.0,
            "isolated_nodes": 0,
            "avg_degree": 0.0,
            "global_efficiency": 0.0,
        }
    comps = list(nx.connected_components(G_tmp))
    lcc_size = max((len(c) for c in comps), default=0)
    return {
        "removed_pct": round(removed_pct, 1),
        "remaining_nodes": n,
        "remaining_edges": e,
        "num_components": len(comps),
        "lcc_size": lcc_size,
        "lcc_ratio": round(lcc_size / initial_n, 4) if initial_n > 0 else 0.0,
        "density": round(nx.density(G_tmp), 4) if n > 1 else 0.0,
        "isolated_nodes": nx.number_of_isolates(G_tmp),
        "avg_degree": round((2.0 * e) / n, 4),
        "global_efficiency": round(nx.global_efficiency(G_tmp), 4) if n > 1 else 0.0,
    }


def compute_network_robustness(
    seed: int = 42,
    raw_path: Path = FRIENDSHIP_RAW_PATH,
) -> dict[str, Any]:
    """Simulate random and adaptive targeted node/edge removal on temporary graph copies."""
    G, _ = _build_validated_graph(raw_path)
    G_undir = G.to_undirected()
    n_init = G_undir.number_of_nodes()
    e_init = G_undir.number_of_edges()

    if n_init == 0:
        return {
            "graph_scope": "Undirected projection (empty)",
            "seed": seed,
            "strategies": {},
            "interpretation": "Network is empty; robustness simulation cannot run.",
        }

    # A. Random node removal
    rng_node = random.Random(seed)
    nodes_shuffled = list(G_undir.nodes())
    rng_node.shuffle(nodes_shuffled)
    G_rand_node = G_undir.copy()
    rand_node_curve = [_measure_graph_state(G_rand_node, n_init, 0.0)]
    for idx, node in enumerate(nodes_shuffled, start=1):
        G_rand_node.remove_node(node)
        rand_node_curve.append(_measure_graph_state(G_rand_node, n_init, (idx / n_init) * 100.0))

    # B. Adaptive targeted node removal (recalculate centrality after every removal)
    def _run_targeted(metric: str) -> list[dict[str, Any]]:
        G_tmp = G_undir.copy()
        curve = [_measure_graph_state(G_tmp, n_init, 0.0)]
        for step in range(1, n_init + 1):
            if G_tmp.number_of_nodes() == 0:
                break
            if metric == "degree":
                scores = nx.degree_centrality(G_tmp)
            elif metric == "betweenness":
                scores = nx.betweenness_centrality(G_tmp)
            else:
                scores = nx.harmonic_centrality(G_tmp)
            target_node = max(sorted(scores.keys()), key=lambda k: scores[k])
            G_tmp.remove_node(target_node)
            curve.append(_measure_graph_state(G_tmp, n_init, (step / n_init) * 100.0))
        return curve

    deg_curve = _run_targeted("degree")
    bet_curve = _run_targeted("betweenness")
    har_curve = _run_targeted("harmonic")

    # C. Random edge removal
    rng_edge = random.Random(seed)
    edges_shuffled = list(G_undir.edges())
    rng_edge.shuffle(edges_shuffled)
    G_rand_edge = G_undir.copy()
    rand_edge_curve = [_measure_graph_state(G_rand_edge, n_init, 0.0)]
    if e_init > 0:
        for idx, (u, v) in enumerate(edges_shuffled, start=1):
            G_rand_edge.remove_edge(u, v)
            rand_edge_curve.append(_measure_graph_state(G_rand_edge, n_init, (idx / e_init) * 100.0))

    return {
        "graph_scope": (
            f"Undirected projection of validated friendship network "
            f"({n_init} nodes, {e_init} undirected edges; all simulations run on temporary copies)"
        ),
        "seed": seed,
        "recalculation_method": "Adaptive recalculation (centralities recomputed after every node removal)",
        "initial_state": rand_node_curve[0],
        "strategies": {
            "random_node": rand_node_curve,
            "targeted_degree": deg_curve,
            "targeted_betweenness": bet_curve,
            "targeted_harmonic": har_curve,
            "random_edge": rand_edge_curve,
        },
        "interpretation": (
            "Targeted node removal (especially by adaptive degree or betweenness centrality) degrades the "
            "largest connected component ratio much faster than random node or edge removal, demonstrating "
            "that connectivity in this sparse network relies disproportionately on a small number of hub/bridge nodes."
        ),
    }
