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
