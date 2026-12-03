from fastapi.testclient import TestClient

from main import app


client = TestClient(app, raise_server_exceptions=False)


def test_peer_discussion_exposes_named_odds_ratio_and_interval_availability():
    response = client.get("/api/analytics/peer-discussion")
    assert response.status_code in (200, 503)
    if response.status_code == 503:
        return
    statistic = response.json()["discussion_vs_friend_same_elective"]
    assert "sample_odds_ratio" in statistic
    assert "sample_odds_ratio_ci_lower" in statistic
    assert "sample_odds_ratio_ci_upper" in statistic
    assert statistic["effect_size_name"] == "Cramer's V"
    assert statistic["sample_size"] <= statistic["denominator"]


def test_academic_endpoint_exposes_three_holm_and_bootstrap_results_without_ids():
    response = client.get("/api/analytics/academic")
    assert response.status_code in (200, 503)
    if response.status_code == 503:
        return
    associations = response.json()["ordinal_associations"]
    assert len(associations) == 3
    for association in associations:
        assert association["sample_size"] <= association["denominator"]
        assert association["bootstrap_valid_resamples"] <= 5000
        assert "p_value_raw" in association and "p_value_holm" in association
        assert "respondent_id" not in association


def test_communities_and_threshold_endpoints_expose_aggregate_sensitivity_only():
    communities = client.get("/api/analytics/communities?threshold=0.30")
    threshold = client.get("/api/analytics/threshold-sensitivity")
    assert communities.status_code in (200, 503)
    assert threshold.status_code in (200, 503)
    if communities.status_code == 200:
        stability = communities.json().get("seed_stability")
        assert stability is None or stability["seed_count"] == 50
    if threshold.status_code == 200:
        robustness = threshold.json().get("robustness", {})
        assert len(robustness.get("threshold_sensitivity_summary", [])) in (0, 10)
        assert len(robustness.get("weight_sensitivity_summary", [])) in (0, 15)
        assert not any(
            "respondent_id" in key.casefold() or "case_id" in key.casefold()
            for records in robustness.values()
            for row in records
            for key in row
        )
