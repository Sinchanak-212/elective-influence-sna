from fastapi.testclient import TestClient

from main import app
from src.analyze_friendship_network import run_friendship_analysis


def test_friendship_pipeline_runs_and_returns_expected_counts():
    summary = run_friendship_analysis()
    assert summary["total_responses"] == 26
    assert summary["network_summary"]["directed_edges"] == 19
    assert summary["network_summary"]["reciprocal_pairs"] == 5
    assert summary["positive_negative_analysis"]["positive_negative_recorded"] is False


def test_friendship_api_endpoint():
    client = TestClient(app)
    resp = client.get("/api/analytics/friendship")
    assert resp.status_code == 200
    data = resp.json()
    assert data["total_responses"] == 26
    assert "nodes" in data
    assert "edges" in data
    assert "individual_records" in data


def test_advanced_sna_endpoint():
    client = TestClient(app)
    resp = client.get("/api/analytics/advanced-sna")
    assert resp.status_code == 200
    data = resp.json()
    assert data["module2_triadic_closure"]["undirected_triangles"] == 0
    assert data["module2_triadic_closure"]["open_triads"] == 6
    assert len(data["module5_multiplex"]["layers"]) == 3


def test_advanced_sna_path_endpoint():
    client = TestClient(app)
    resp = client.get("/api/analytics/advanced-sna/path?source=1BM24AD063&target=1BM24AD022")
    assert resp.status_code == 200
    data = resp.json()
    assert data["reachable_directed"] is True
    assert data["directed_length"] == 1
