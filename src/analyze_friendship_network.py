"""Friendship network, individual influence, and academic performance analysis.

Extends the Elective Influence SNA project with the newly collected
friendship survey dataset (`data/raw/friendship_survey_responses.csv`)
without modifying or overwriting the original similarity-network pipeline.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import networkx as nx
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
FRIENDSHIP_RAW_PATH = ROOT / "data" / "raw" / "friendship_survey_responses.csv"
PROCESSED_DIR = ROOT / "data" / "processed"
REPORTS_DIR = ROOT / "outputs" / "reports"
GRAPHS_DIR = ROOT / "outputs" / "graphs"

SCORE_MIDPOINTS: dict[str, float] = {
    "90–100": 95.0,
    "90-100": 95.0,
    "80–89": 84.5,
    "80-89": 84.5,
    "70–79": 74.5,
    "70-79": 74.5,
    "60–69": 64.5,
    "60-69": 64.5,
    "50–59": 54.5,
    "50-59": 54.5,
}


def _clean_str(val: Any) -> str:
    if val is None or (isinstance(val, float) and math.isnan(val)):
        return ""
    return str(val).strip()


def _clean_id(val: Any) -> str:
    s = _clean_str(val).upper()
    if s in {"", "NA", "N/A", "NONE", "NAN"}:
        return ""
    return s


def _score_midpoint(score_range: str) -> float | None:
    return SCORE_MIDPOINTS.get(_clean_str(score_range))


def _influence_group(val: str) -> str:
    v = _clean_str(val).lower()
    if v.startswith("yes"):
        return "Influenced"
    if v in {"no", "not applicable"}:
        return "Not Influenced"
    if v == "not sure":
        return "Not Sure"
    return "Unknown"


def run_friendship_analysis(
    raw_path: Path = FRIENDSHIP_RAW_PATH,
) -> dict[str, Any]:
    """Run the full friendship-network & influence analysis pipeline."""
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    GRAPHS_DIR.mkdir(parents=True, exist_ok=True)

    df = pd.read_csv(raw_path)

    # Column mapping from actual CSV headers
    col_id = "Enter your anonymous Student ID."
    col_college = "Name of your college"
    col_branch = "Which engineering branch are you studying?"
    col_year = "Which year are you currently studying in?"
    col_score = "What was your final score after selecting the elective course?"
    col_outcome = "What is your current academic outcome ?"
    col_best_same = "Did your bestfriend choose the same elective as yours ?"
    col_discussed = "Did you discuss elective selection with your friends before choosing?"
    col_name = "Name"
    col_nom_id = "Q6. Enter the anonymous student ID with whom you have discussed elective selection"
    col_freq = "How frequently do you interact with the friends you nominated?"
    col_inf = "Have your friends influenced your elective selection?"
    col_inf_way = "What was the main way your friends influenced your elective decision, if applicable?"
    col_closest = "Name your closest friend with whom you have discussed elective selection"
    col_same_dept = "Does this friend belong to the same department as you?"

    records: list[dict[str, Any]] = []
    G = nx.DiGraph()
    self_loops_excluded = 0
    missing_student_ids = 0

    for idx, row in df.iterrows():
        raw_sid = _clean_id(row.get(col_id))
        if not raw_sid:
            missing_student_ids += 1
            node_key = f"ANON_R{idx + 1:02d}"
        else:
            node_key = raw_sid

        nom_id = _clean_id(row.get(col_nom_id))
        score_str = _clean_str(row.get(col_score))
        score_mid = _score_midpoint(score_str)
        inf_str = _clean_str(row.get(col_inf)) or "Unknown"
        inf_group = _influence_group(inf_str)

        rec = {
            "respondent_key": node_key,
            "student_id": raw_sid if raw_sid else None,
            "has_student_id": bool(raw_sid),
            "name": _clean_str(row.get(col_name)) or node_key,
            "college": _clean_str(row.get(col_college)),
            "branch": _clean_str(row.get(col_branch)),
            "year": _clean_str(row.get(col_year)),
            "nominated_friend_id": nom_id if nom_id else None,
            "closest_friend_name": _clean_str(row.get(col_closest)) or None,
            "interaction_frequency": _clean_str(row.get(col_freq)) or "Not specified",
            "friends_influenced_selection": inf_str,
            "influence_group": inf_group,
            "influence_way": _clean_str(row.get(col_inf_way)) or "Not specified",
            "same_department": _clean_str(row.get(col_same_dept)) or "Not specified",
            "discussed_with_friends": _clean_str(row.get(col_discussed)) or "Not specified",
            "best_friend_same_elective": _clean_str(row.get(col_best_same)) or "Not specified",
            "final_score_range": score_str or "Not declared",
            "score_midpoint": score_mid,
            "academic_outcome": _clean_str(row.get(col_outcome)) or "Not specified",
        }
        records.append(rec)

        G.add_node(
            node_key,
            label=rec["name"],
            student_id=raw_sid or node_key,
            has_student_id=bool(raw_sid),
            branch=rec["branch"],
            year=rec["year"],
            influence_group=inf_group,
            friends_influenced=inf_str,
            score_range=rec["final_score_range"],
            score_midpoint=score_mid,
            academic_outcome=rec["academic_outcome"],
            is_respondent=True,
        )

    # Add directed edges for valid nominations
    for rec in records:
        src = rec["respondent_key"]
        tgt = rec["nominated_friend_id"]
        if not tgt:
            continue
        if src == tgt:
            self_loops_excluded += 1
            continue
        if tgt not in G:
            G.add_node(
                tgt,
                label=tgt,
                student_id=tgt,
                has_student_id=True,
                branch="External / Non-respondent",
                year="",
                influence_group="External",
                friends_influenced="Not surveyed",
                score_range="Not surveyed",
                score_midpoint=None,
                academic_outcome="Not surveyed",
                is_respondent=False,
            )
        G.add_edge(
            src,
            tgt,
            frequency=rec["interaction_frequency"],
            influenced=rec["friends_influenced_selection"],
            influence_group=rec["influence_group"],
            influence_way=rec["influence_way"],
            same_department=rec["same_department"],
            reciprocal=False,
        )

    # Mark reciprocal edges
    reciprocal_pairs: set[tuple[str, str]] = set()
    for u, v in G.edges():
        if G.has_edge(v, u):
            G[u][v]["reciprocal"] = True
            pair = (min(u, v), max(u, v))
            reciprocal_pairs.add(pair)

    # Network metrics
    G_undir = G.to_undirected()
    in_deg = dict(G.in_degree())
    out_deg = dict(G.out_degree())
    tot_deg = dict(G.degree())
    betw = nx.betweenness_centrality(G) if G.number_of_nodes() > 0 else {}
    close = nx.closeness_centrality(G_undir) if G_undir.number_of_nodes() > 0 else {}
    harmonic = nx.harmonic_centrality(G_undir) if G_undir.number_of_nodes() > 0 else {}

    # Connected components
    wcc_map: dict[str, int] = {}
    for cid, comp in enumerate(nx.weakly_connected_components(G)):
        for n in comp:
            wcc_map[n] = cid
    scc_count = nx.number_strongly_connected_components(G) if G.number_of_nodes() > 0 else 0

    # Community detection on undirected projection
    comm_map: dict[str, int] = {}
    comm_sizes: dict[int, int] = {}
    if G_undir.number_of_edges() > 0:
        communities = list(nx.community.greedy_modularity_communities(G_undir))
        for cid, comm in enumerate(communities):
            comm_sizes[cid] = len(comm)
            for n in comm:
                comm_map[n] = cid
    else:
        for idx_n, n in enumerate(G.nodes()):
            comm_map[n] = idx_n
            comm_sizes[idx_n] = 1

    # Build node list
    nodes_out: list[dict[str, Any]] = []
    for n, attrs in G.nodes(data=True):
        ind = in_deg.get(n, 0)
        outd = out_deg.get(n, 0)
        if ind > 0 and outd > 0:
            role = "Mutual / Bridge"
        elif ind > 0:
            role = "Nominated Influencer"
        elif outd > 0:
            role = "Nominating Student"
        else:
            role = "Isolated"

        nodes_out.append({
            "id": n,
            "label": attrs.get("label", n),
            "student_id": attrs.get("student_id", n),
            "has_student_id": attrs.get("has_student_id", False),
            "is_respondent": attrs.get("is_respondent", False),
            "branch": attrs.get("branch", ""),
            "year": attrs.get("year", ""),
            "influence_group": attrs.get("influence_group", "Unknown"),
            "friends_influenced": attrs.get("friends_influenced", ""),
            "score_range": attrs.get("score_range", ""),
            "score_midpoint": attrs.get("score_midpoint"),
            "academic_outcome": attrs.get("academic_outcome", ""),
            "in_degree": ind,
            "out_degree": outd,
            "total_degree": tot_deg.get(n, 0),
            "betweenness_centrality": round(betw.get(n, 0.0), 4),
            "closeness_centrality": round(close.get(n, 0.0), 4),
            "harmonic_centrality": round(harmonic.get(n, 0.0), 4),
            "component_id": wcc_map.get(n, -1),
            "community_id": comm_map.get(n, -1),
            "community_size": comm_sizes.get(comm_map.get(n, -1), 1),
            "role": role,
        })

    edges_out: list[dict[str, Any]] = []
    for u, v, attrs in G.edges(data=True):
        edges_out.append({
            "source": u,
            "target": v,
            "frequency": attrs.get("frequency", ""),
            "influenced": attrs.get("influenced", ""),
            "influence_group": attrs.get("influence_group", ""),
            "influence_way": attrs.get("influence_way", ""),
            "same_department": attrs.get("same_department", ""),
            "reciprocal": attrs.get("reciprocal", False),
        })

    # Save CSVs
    pd.DataFrame(nodes_out).to_csv(PROCESSED_DIR / "friendship_nodes.csv", index=False)
    pd.DataFrame(edges_out).to_csv(PROCESSED_DIR / "friendship_edges.csv", index=False)
    pd.DataFrame(records).to_csv(
        PROCESSED_DIR / "friendship_individual_influence.csv", index=False
    )

    # Influence vs Academic Performance
    rec_df = pd.DataFrame(records)

    def _group_stats(group_col: str) -> list[dict[str, Any]]:
        out = []
        for grp, sub in rec_df.groupby(group_col, dropna=False):
            scores = sub["score_midpoint"].dropna()
            out.append({
                "group": str(grp),
                "count": int(len(sub)),
                "percentage": round(len(sub) / len(rec_df) * 100, 1),
                "declared_scores_count": int(len(scores)),
                "mean_score_midpoint": round(float(scores.mean()), 2) if len(scores) > 0 else None,
                "median_score_midpoint": round(float(scores.median()), 2) if len(scores) > 0 else None,
                "min_score_midpoint": round(float(scores.min()), 2) if len(scores) > 0 else None,
                "max_score_midpoint": round(float(scores.max()), 2) if len(scores) > 0 else None,
            })
        return out

    influence_distribution = (
        rec_df["friends_influenced_selection"]
        .value_counts()
        .reset_index()
        .rename(columns={"index": "category", "friends_influenced_selection": "category", "count": "count"})
    )
    # Normalize pandas value_counts output across versions
    inf_dist_list = []
    for cat, cnt in rec_df["friends_influenced_selection"].value_counts().items():
        inf_dist_list.append({
            "category": str(cat),
            "count": int(cnt),
            "percentage": round(int(cnt) / len(rec_df) * 100, 1),
        })

    inf_way_list = []
    for way, cnt in rec_df["influence_way"].value_counts().items():
        inf_way_list.append({
            "way": str(way),
            "count": int(cnt),
            "percentage": round(int(cnt) / len(rec_df) * 100, 1),
        })

    # Generate static PNG visualization
    _plot_friendship_network(G, comm_map, GRAPHS_DIR / "friendship_network.png")

    summary: dict[str, Any] = {
        "total_responses": int(len(rec_df)),
        "respondents_with_student_id": int(rec_df["has_student_id"].sum()),
        "missing_student_ids": int(missing_student_ids),
        "self_loops_excluded": int(self_loops_excluded),
        "network_summary": {
            "total_nodes": int(G.number_of_nodes()),
            "respondent_nodes": int(sum(1 for n in nodes_out if n["is_respondent"])),
            "external_nominated_nodes": int(sum(1 for n in nodes_out if not n["is_respondent"])),
            "directed_edges": int(G.number_of_edges()),
            "reciprocal_pairs": int(len(reciprocal_pairs)),
            "reciprocity": round(float(nx.reciprocity(G)), 4) if G.number_of_edges() > 0 else 0.0,
            "weakly_connected_components": int(nx.number_weakly_connected_components(G)),
            "strongly_connected_components": int(scc_count),
            "communities_detected": int(len(set(comm_map.values()))),
            "non_singleton_communities": int(sum(1 for s in comm_sizes.values() if s > 1)),
            "community_sizes": [
                {"community_id": cid, "size": sz}
                for cid, sz in sorted(comm_sizes.items(), key=lambda x: -x[1])
            ],
            "average_in_degree": round(sum(in_deg.values()) / max(G.number_of_nodes(), 1), 3),
            "average_out_degree": round(sum(out_deg.values()) / max(G.number_of_nodes(), 1), 3),
            "average_clustering": round(float(nx.average_clustering(G_undir)), 4) if G_undir.number_of_nodes() > 0 else 0.0,
            "density": round(float(nx.density(G)), 4) if G.number_of_nodes() > 1 else 0.0,
        },
        "influence_distribution": inf_dist_list,
        "influence_ways": inf_way_list,
        "performance_by_influence_group": _group_stats("influence_group"),
        "performance_by_discussed_with_friends": _group_stats("discussed_with_friends"),
        "positive_negative_analysis": {
            "positive_negative_recorded": False,
            "explanation": (
                "The recreated friendship survey records whether friends influenced "
                "elective selection ('Yes, significantly', 'Yes, to some extent', 'No', "
                "'Not sure', 'Not applicable') and the way they influenced it, but does "
                "NOT include a question asking whether the influence was positive or negative. "
                "Therefore, responses are not artificially classified as positive or negative."
            ),
            "missing_information": (
                "A direct survey item asking respondents to rate the direction/valence of "
                "peer influence (e.g., Positive, Neutral, Negative) or post-elective "
                "satisfaction attributed specifically to friend influence."
            ),
        },
        "causation_note": (
            "Observed differences in score midpoints across influence groups reflect "
            "descriptive associations in a small sample (n=26) and do not establish "
            "that friendship influence caused higher or lower academic marks."
        ),
        "nodes": nodes_out,
        "edges": edges_out,
        "individual_records": records,
    }

    with open(REPORTS_DIR / "friendship_analysis_summary.json", "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2, ensure_ascii=False)

    return summary


def _plot_friendship_network(
    G: nx.DiGraph, comm_map: dict[str, int], out_path: Path
) -> None:
    plt.figure(figsize=(11, 8), facecolor="#0f1117")
    ax = plt.gca()
    ax.set_facecolor("#0f1117")

    if G.number_of_nodes() == 0:
        plt.savefig(out_path, dpi=150, bbox_inches="tight")
        plt.close()
        return

    pos = nx.spring_layout(G, seed=42, k=0.85)
    palette = ["#8b5cf6", "#22d3ee", "#10b981", "#f59e0b", "#ec4899", "#6366f1"]
    node_colors = [
        palette[comm_map.get(n, 0) % len(palette)] for n in G.nodes()
    ]
    node_sizes = [320 + 180 * G.in_degree(n) for n in G.nodes()]

    reciprocal_edges = [(u, v) for u, v, d in G.edges(data=True) if d.get("reciprocal")]
    one_way_edges = [(u, v) for u, v, d in G.edges(data=True) if not d.get("reciprocal")]

    nx.draw_networkx_edges(
        G, pos, edgelist=one_way_edges, edge_color="#64748b",
        arrows=True, arrowsize=14, width=1.4, alpha=0.75, ax=ax
    )
    nx.draw_networkx_edges(
        G, pos, edgelist=reciprocal_edges, edge_color="#22d3ee",
        arrows=True, arrowsize=16, width=2.4, alpha=0.95, ax=ax
    )
    nx.draw_networkx_nodes(
        G, pos, node_color=node_colors, node_size=node_sizes,
        edgecolors="#e2e8f0", linewidths=1.2, ax=ax
    )
    labels = {n: G.nodes[n].get("label", n) for n in G.nodes()}
    nx.draw_networkx_labels(
        G, pos, labels=labels, font_size=8, font_color="#e2e8f0", ax=ax
    )

    ax.set_title(
        "Friendship Nomination Network (Cyan = Reciprocal, Node Size = In-Degree)",
        color="#e2e8f0", fontsize=12, pad=12
    )
    ax.axis("off")
    plt.savefig(out_path, dpi=150, bbox_inches="tight", facecolor="#0f1117")
    plt.close()


if __name__ == "__main__":
    res = run_friendship_analysis()
    print(f"Processed {res['total_responses']} friendship responses.")
    print(f"Network: {res['network_summary']}")
