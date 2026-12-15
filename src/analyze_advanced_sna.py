"""Advanced Social Network Analysis (6-module extension).

Builds on the validated friendship nomination graph from
`src/analyze_friendship_network.py` without modifying any raw datasets
or the original similarity-network pipeline.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import networkx as nx
import pandas as pd

from src.analyze_friendship_network import (
    FRIENDSHIP_RAW_PATH,
    REPORTS_DIR,
    _clean_id,
    _clean_str,
)


def _build_validated_graph(raw_path: Path = FRIENDSHIP_RAW_PATH) -> tuple[nx.DiGraph, pd.DataFrame]:
    df = pd.read_csv(raw_path)
    col_id = "Enter your anonymous Student ID."
    col_branch = "Which engineering branch are you studying?"
    col_year = "Which year are you currently studying in?"
    col_pref = "If you had complete freedom, which subject category would you prefer?"
    col_outcome = "What is your current academic outcome ?"
    col_name = "Name"
    col_nom_id = "Q6. Enter the anonymous student ID with whom you have discussed elective selection"
    col_inf = "Have your friends influenced your elective selection?"
    col_same_dept = "Does this friend belong to the same department as you?"

    G = nx.DiGraph()
    rows: list[dict[str, Any]] = []

    for idx, row in df.iterrows():
        raw_sid = _clean_id(row.get(col_id))
        node_key = raw_sid if raw_sid else f"ANON_R{idx + 1:02d}"
        nom_id = _clean_id(row.get(col_nom_id))
        inf_str = _clean_str(row.get(col_inf)) or "Unknown"

        rec = {
            "node_id": node_key,
            "name": _clean_str(row.get(col_name)) or node_key,
            "branch": _clean_str(row.get(col_branch)) or "Unknown",
            "year": _clean_str(row.get(col_year)) or "Unknown",
            "preferred_category": _clean_str(row.get(col_pref)) or "Unknown",
            "academic_outcome": _clean_str(row.get(col_outcome)) or "Unknown",
            "nominated_friend_id": nom_id,
            "influenced": inf_str,
            "same_department": _clean_str(row.get(col_same_dept)) or "Unknown",
            "is_respondent": True,
        }
        rows.append(rec)
        G.add_node(
            node_key,
            label=rec["name"],
            branch=rec["branch"],
            year=rec["year"],
            preferred_category=rec["preferred_category"],
            academic_outcome=rec["academic_outcome"],
            is_respondent=True,
        )

    for rec in rows:
        src = rec["node_id"]
        tgt = rec["nominated_friend_id"]
        if not tgt or src == tgt:
            continue
        if tgt not in G:
            G.add_node(
                tgt,
                label=tgt,
                branch="External / Non-respondent",
                year="Unknown",
                preferred_category="Unknown",
                academic_outcome="Not surveyed",
                is_respondent=False,
            )
        G.add_edge(
            src,
            tgt,
            influenced=rec["influenced"],
            same_department=rec["same_department"],
            reciprocal=False,
        )

    for u, v in G.edges():
        if G.has_edge(v, u):
            G[u][v]["reciprocal"] = True

    return G, pd.DataFrame(rows)


def _safe_float(val: Any) -> float | None:
    if val is None:
        return None
    try:
        f = float(val)
        if math.isnan(f) or math.isinf(f):
            return None
        return round(f, 4)
    except (TypeError, ValueError):
        return None


def run_advanced_sna(raw_path: Path = FRIENDSHIP_RAW_PATH) -> dict[str, Any]:
    """Compute all 6 Advanced SNA modules on the validated friendship graph."""
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    G, _ = _build_validated_graph(raw_path)
    G_undir = G.to_undirected()

    # ------------------------------------------------------------------
    # Module 1: Ego Network Analysis
    # ------------------------------------------------------------------
    ego_profiles: dict[str, Any] = {}
    for n in G.nodes():
        incoming = sorted(G.predecessors(n))
        outgoing = sorted(G.successors(n))
        reciprocal = sorted(set(incoming) & set(outgoing))
        first_deg = set(incoming) | set(outgoing)

        second_deg_set: set[str] = set()
        for nbr in first_deg:
            for n2 in set(G.predecessors(nbr)) | set(G.successors(nbr)):
                if n2 != n and n2 not in first_deg:
                    second_deg_set.add(n2)

        ego_sub = G.subgraph(first_deg | {n})
        ego_undir = G_undir.subgraph(first_deg)
        ego_profiles[n] = {
            "node_id": n,
            "label": G.nodes[n].get("label", n),
            "incoming": incoming,
            "outgoing": outgoing,
            "reciprocal": reciprocal,
            "first_degree_count": len(first_deg),
            "second_degree": sorted(second_deg_set),
            "second_degree_count": len(second_deg_set),
            "ego_network_size": len(first_deg) + 1,
            "local_density": round(nx.density(ego_sub), 4) if ego_sub.number_of_nodes() > 1 else 0.0,
            "alter_alter_ties": ego_undir.number_of_edges(),
            "mutual_connections": len(reciprocal),
        }

    # ------------------------------------------------------------------
    # Module 2: Triadic Closure & Transitivity
    # ------------------------------------------------------------------
    tri_map = nx.triangles(G_undir)
    total_triangles = sum(tri_map.values()) // 3
    global_transitivity = round(float(nx.transitivity(G_undir)), 4)
    avg_clustering = round(float(nx.average_clustering(G_undir)), 4)
    # Connected triples (wedges) = sum(deg*(deg-1)/2)
    connected_triples = sum(d * (d - 1) // 2 for _, d in G_undir.degree())
    open_triads = max(connected_triples - 3 * total_triangles, 0)
    triangle_nodes = [n for n, c in tri_map.items() if c > 0]

    # Enumerate actual open triads (wedges) on undirected projection
    open_triad_list: list[dict[str, Any]] = []
    for center in sorted(G_undir.nodes()):
        nbrs = sorted(G_undir.neighbors(center))
        for i in range(len(nbrs)):
            for j in range(i + 1, len(nbrs)):
                u, v = nbrs[i], nbrs[j]
                if not G_undir.has_edge(u, v):
                    open_triad_list.append({
                        "id": f"triad-{len(open_triad_list) + 1}",
                        "center": center,
                        "center_label": G.nodes[center].get("label", center),
                        "leaf1": u,
                        "leaf1_label": G.nodes[u].get("label", u),
                        "leaf2": v,
                        "leaf2_label": G.nodes[v].get("label", v),
                    })

    triadic_closure = {
        "undirected_triangles": int(total_triangles),
        "connected_triples": int(connected_triples),
        "open_triads": int(open_triads),
        "open_triad_list": open_triad_list,
        "global_transitivity": global_transitivity,
        "average_local_clustering": avg_clustering,
        "nodes_in_triangles": triangle_nodes,
        "interpretation": (
            "No closed triangles exist in the current 19-edge friendship network; "
            f"there are {open_triads} open triads (connected triples without closure), "
            "yielding 0.0 global transitivity."
            if total_triangles == 0
            else f"Detected {total_triangles} closed triangles and {open_triads} open triads."
        ),
    }

    # ------------------------------------------------------------------
    # Module 3: Homophily & Assortativity
    # ------------------------------------------------------------------
    resp_nodes = [n for n, d in G.nodes(data=True) if d.get("is_respondent")]
    G_resp = G.subgraph(resp_nodes)
    homophily_attrs = ["branch", "year", "preferred_category", "academic_outcome"]
    assortativity_results: list[dict[str, Any]] = []
    for attr in homophily_attrs:
        coeff = None
        if G_resp.number_of_edges() > 0:
            try:
                coeff = _safe_float(nx.attribute_assortativity_coefficient(G_resp, attr))
            except Exception:
                coeff = None
        same_count = 0
        total_comp = 0
        for u, v in G_resp.edges():
            au = G_resp.nodes[u].get(attr, "Unknown")
            av = G_resp.nodes[v].get(attr, "Unknown")
            if au != "Unknown" and av != "Unknown":
                total_comp += 1
                if au == av:
                    same_count += 1
        assortativity_results.append({
            "attribute": attr,
            "assortativity_coefficient": coeff,
            "comparable_edges": total_comp,
            "same_attribute_edges": same_count,
            "same_attribute_pct": round(same_count / total_comp * 100, 1) if total_comp > 0 else 0.0,
        })

    # Mixing matrices for each attribute
    mixing_matrices: dict[str, Any] = {}
    for attr in homophily_attrs:
        cats = sorted({
            str(G_resp.nodes[n].get(attr, "Unknown"))
            for n in G_resp.nodes()
            if G_resp.nodes[n].get(attr, "Unknown") != "Unknown"
        })
        matrix = {c1: {c2: 0 for c2 in cats} for c1 in cats}
        for u, v in G_resp.edges():
            au = str(G_resp.nodes[u].get(attr, "Unknown"))
            av = str(G_resp.nodes[v].get(attr, "Unknown"))
            if au in matrix and av in matrix[au]:
                matrix[au][av] += 1
        mixing_matrices[attr] = {"categories": cats, "matrix": matrix}

    # ------------------------------------------------------------------
    # Module 4: Brokerage & Structural Holes
    # ------------------------------------------------------------------
    betw = nx.betweenness_centrality(G)
    constraint = nx.constraint(G_undir)
    eff_size = nx.effective_size(G_undir)
    brokerage_rows: list[dict[str, Any]] = []
    for n in G.nodes():
        c_val = _safe_float(constraint.get(n))
        e_val = _safe_float(eff_size.get(n))
        b_val = round(float(betw.get(n, 0.0)), 4)
        brokerage_rows.append({
            "node_id": n,
            "label": G.nodes[n].get("label", n),
            "betweenness_centrality": b_val,
            "burts_constraint": c_val,
            "effective_size": e_val,
            "is_potential_broker": b_val > 0 or (e_val is not None and e_val > 1.0),
        })
    brokerage_rows.sort(key=lambda r: (-r["betweenness_centrality"], -(r["effective_size"] or 0)))

    # ------------------------------------------------------------------
    # Module 5: Multiplex Network Analysis
    # ------------------------------------------------------------------
    influence_edges = [
        (u, v)
        for u, v, d in G.edges(data=True)
        if str(d.get("influenced", "")).lower().startswith("yes")
    ]
    G_inf = nx.DiGraph()
    G_inf.add_nodes_from(G.nodes(data=True))
    G_inf.add_edges_from(influence_edges)

    multiplex_layers = [
        {
            "layer_id": "friendship_discussion",
            "name": "Friendship & Elective Discussion",
            "available": True,
            "nodes": G.number_of_nodes(),
            "edges": G.number_of_edges(),
            "active_nodes": sum(1 for n in G.nodes() if G.degree(n) > 0),
            "description": "Directed nominations from Q6 (elective discussion / friendship).",
        },
        {
            "layer_id": "peer_influence",
            "name": "Reported Peer Influence",
            "available": True,
            "nodes": G_inf.number_of_nodes(),
            "edges": G_inf.number_of_edges(),
            "active_nodes": sum(1 for n in G_inf.nodes() if G_inf.degree(n) > 0),
            "description": "Subset of nominations where respondent reported friends influenced their elective choice.",
        },
        {
            "layer_id": "academic_collaboration",
            "name": "Academic Collaboration",
            "available": False,
            "nodes": 0,
            "edges": 0,
            "active_nodes": 0,
            "description": "Unavailable: the survey does not capture project/study collaboration partner IDs.",
        },
    ]

    # ------------------------------------------------------------------
    # Module 6: Network Reachability & Path Analysis
    # ------------------------------------------------------------------
    harmonic = nx.harmonic_centrality(G_undir)
    wcc_stats: list[dict[str, Any]] = []
    for cid, comp in enumerate(nx.weakly_connected_components(G)):
        if len(comp) > 1:
            sub_u = G_undir.subgraph(comp)
            avg_spl = round(float(nx.average_shortest_path_length(sub_u)), 4)
            wcc_stats.append({
                "component_id": cid,
                "size": len(comp),
                "undirected_avg_shortest_path": avg_spl,
                "diameter": int(nx.diameter(sub_u)),
            })

    summary = {
        "nodes": [
            {
                "id": n,
                "label": G.nodes[n].get("label", n),
                "is_respondent": G.nodes[n].get("is_respondent", False),
                "branch": G.nodes[n].get("branch", ""),
                "harmonic_centrality": round(float(harmonic.get(n, 0.0)), 4),
            }
            for n in G.nodes()
        ],
        "edges": [
            {
                "source": u,
                "target": v,
                "reciprocal": bool(d.get("reciprocal", False)),
                "influenced": d.get("influenced", ""),
            }
            for u, v, d in G.edges(data=True)
        ],
        "module1_ego": ego_profiles,
        "module2_triadic_closure": triadic_closure,
        "module3_homophily": assortativity_results,
        "module3_mixing_matrices": mixing_matrices,
        "module4_brokerage": brokerage_rows,
        "module5_multiplex": {
            "layers": multiplex_layers,
            "influence_edge_list": [{"source": u, "target": v} for u, v in influence_edges],
        },
        "module6_reachability": {
            "weakly_connected_components": nx.number_weakly_connected_components(G),
            "non_trivial_components": wcc_stats,
        },
    }

    with open(REPORTS_DIR / "advanced_sna_summary.json", "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2, ensure_ascii=False)

    return summary


def find_shortest_path(source: str, target: str) -> dict[str, Any]:
    """Compute directed and undirected shortest path between two nodes."""
    G, _ = _build_validated_graph()
    if source not in G or target not in G:
        return {"reachable_directed": False, "reachable_undirected": False, "error": "Node not found"}
    dir_path = None
    undir_path = None
    try:
        dir_path = nx.shortest_path(G, source=source, target=target)
    except nx.NetworkXNoPath:
        dir_path = None
    try:
        undir_path = nx.shortest_path(G.to_undirected(), source=source, target=target)
    except nx.NetworkXNoPath:
        undir_path = None

    return {
        "source": source,
        "target": target,
        "reachable_directed": dir_path is not None,
        "directed_path": dir_path,
        "directed_length": len(dir_path) - 1 if dir_path else None,
        "reachable_undirected": undir_path is not None,
        "undirected_path": undir_path,
        "undirected_length": len(undir_path) - 1 if undir_path else None,
    }


if __name__ == "__main__":
    res = run_advanced_sna()
    print("Advanced SNA computed:", {
        "triangles": res["module2_triadic_closure"]["undirected_triangles"],
        "open_triads": res["module2_triadic_closure"]["open_triads"],
        "non_trivial_wcc": len(res["module6_reachability"]["non_trivial_components"]),
    })
