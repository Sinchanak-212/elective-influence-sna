"""Tests for the 5 extended Advanced SNA modules and their API endpoints."""

from fastapi.testclient import TestClient

from main import app
from src.analyze_advanced_sna_ext import (
    compute_k_core,
    compute_link_prediction,
    compute_network_motifs,
    compute_network_robustness,
    compute_structural_equivalence,
)

client = TestClient(app)


def test_k_core_decomposition():
    res = compute_k_core(k=1)
    assert res["node_count"] > 0
    assert res["edge_count"] > 0
    assert res["max_core"] >= 1
    assert res["selected_k"] == 1
    assert len(res["nodes"]) == res["node_count"]
    assert all("core_number" in n for n in res["nodes"])
    assert any(n["in_selected_core"] for n in res["nodes"])


def test_link_prediction_algorithms():
    for alg in ["common_neighbors", "jaccard", "adamic_adar", "preferential_attachment"]:
        res = compute_link_prediction(algorithm=alg, top_n=10)
        assert res["algorithm"] == alg
        assert res["total_unconnected_pairs"] > 0
        assert len(res["predictions"]) <= 10
        existing_pairs = {
            tuple(sorted([e["source"], e["target"]])) for e in res["existing_edges"]
        }
        seen_pred = set()
        for p in res["predictions"]:
            assert p["is_hypothetical"] is True
            assert p["source"] != p["target"]
            pair = tuple(sorted([p["source"], p["target"]]))
            assert pair not in existing_pairs
            assert pair not in seen_pred
            seen_pred.add(pair)


def test_network_motifs():
    res = compute_network_motifs()
    assert res["total_triads"] > 0
    assert len(res["all_triad_classes"]) == 16
    assert sum(c["count"] for c in res["all_triad_classes"]) == res["total_triads"]
    assert "dyad_census" in res
    assert set(res["dyad_census"].keys()) == {"mut", "asym", "null"}


def test_structural_equivalence():
    res = compute_structural_equivalence(n_clusters=4)
    assert len(res["nodes"]) > 0
    assert res["n_clusters"] == 4
    assert len(res["clusters"]) == 4
    n = len(res["nodes"])
    assert len(res["similarity_matrix"]["matrix"]) == n
    assert len(res["similarity_matrix"]["matrix"][0]) == n


def test_network_robustness():
    res = compute_network_robustness(seed=42)
    strategies = res["strategies"]
    assert set(strategies.keys()) == {
        "random_node",
        "targeted_degree",
        "targeted_betweenness",
        "targeted_harmonic",
        "random_edge",
    }
    for name, curve in strategies.items():
        assert len(curve) > 1
        assert curve[0]["removed_pct"] == 0.0
        assert curve[-1]["removed_pct"] == 100.0
        assert 0.0 <= curve[0]["lcc_ratio"] <= 1.0


def test_extended_advanced_sna_api_endpoints():
    r1 = client.get("/api/analytics/advanced-sna/k-core?k=1")
    assert r1.status_code == 200
    assert r1.json()["selected_k"] == 1

    r2 = client.get("/api/analytics/advanced-sna/link-prediction?algorithm=jaccard&top_n=5")
    assert r2.status_code == 200
    assert r2.json()["algorithm"] == "jaccard"
    assert len(r2.json()["predictions"]) <= 5

    r3 = client.get("/api/analytics/advanced-sna/motifs")
    assert r3.status_code == 200
    assert len(r3.json()["all_triad_classes"]) == 16

    r4 = client.get("/api/analytics/advanced-sna/structural-equivalence?n_clusters=3")
    assert r4.status_code == 200
    assert r4.json()["n_clusters"] == 3

    r5 = client.get("/api/analytics/advanced-sna/robustness?seed=42")
    assert r5.status_code == 200
    assert "targeted_degree" in r5.json()["strategies"]
