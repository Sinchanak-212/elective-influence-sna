"""
API integration tests.

Run with:
    pytest api/tests/ -v

These tests use FastAPI's TestClient (synchronous HTTPX).  Analytics endpoints
that require the survey CSV will return 503 when the file is absent; the tests
assert on that graceful failure rather than skipping.
"""

from __future__ import annotations

import json
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Ensure project root is on sys.path before importing main
import sys
ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from main import app  # noqa: E402
from api.data_loader import (  # noqa: E402
    build_communities,
    build_network,
    threshold_recommendation,
)

client = TestClient(app, raise_server_exceptions=False)


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------

class TestHealth:
    def test_root_health(self):
        r = client.get("/api/health")
        assert r.status_code == 200
        assert r.json()["status"] == "ok"

    def test_analytics_health(self):
        r = client.get("/api/analytics/health")
        assert r.status_code == 200


# ---------------------------------------------------------------------------
# Analytics — graceful degradation when CSV is absent
# ---------------------------------------------------------------------------

class TestAnalytics:
    def test_active_dataset_survey_distributions_cohorts(self):
        r = client.get("/api/analytics/survey-distributions")
        assert r.status_code == 200
        body = r.json()
        assert body["sample_size_all"] == 61
        assert body["sample_size_engineering"] == 60
        assert body["preferred_subject_category"]["denominator"] == 61
        assert body["preferred_subject_category_engineering"]["denominator"] == 60
        assert body["branch_by_preferred_subject"]["valid_count"] <= 60

    def test_preferred_subject_copreference_network(self):
        r = client.get("/api/analytics/coselection-network")
        assert r.status_code == 200
        body = r.json()
        assert body["network_name"] == "Preferred Subject Category Co-Preference Network"
        assert body["node_count"] == 60
        assert body["edge_count"] > 0
        assert body["excluded_missing_category"] == 0
        assert len(body["nodes"]) == 60
        assert len({node["id"] for node in body["nodes"]}) == 60
        assert all("respondent_id" not in node for node in body["nodes"])
        assert body["metrics"]["connected_component_count"] >= 1
        assert body["metrics"]["isolated_node_count"] == 0

    def test_overview_counts_are_response_records(self):
        r = client.get("/api/analytics/overview")
        assert r.status_code in (200, 503)
        if r.status_code == 503:
            assert r.json()["detail"]["error"] == "data_unavailable"
        else:
            body = r.json()
            assert body["engineering_response_records"] == body["total_respondents"]
            assert body["profile_network_eligible_records"] <= body["engineering_response_records"]
            assert body["distinct_person_count_verified"] is False
            assert body["total_source_response_rows"] >= body["engineering_response_records"]
            assert "student IDs" in body["note"]

    def test_network_valid_threshold(self):
        r = client.get("/api/analytics/network?threshold=0.50")
        assert r.status_code in (200, 503)

    def test_network_invalid_threshold(self):
        r = client.get("/api/analytics/network?threshold=1.01")
        assert r.status_code == 422
        r = client.get("/api/analytics/network?threshold=nan")
        assert r.status_code == 422

    def test_communities_valid_threshold(self):
        r = client.get("/api/analytics/communities?threshold=0.30")
        assert r.status_code in (200, 503)

    def test_network_recommended_threshold_is_supported(self):
        recommendation = threshold_recommendation()
        threshold = recommendation["recommended_threshold"]
        r = client.get(f"/api/analytics/network?threshold={threshold:.2f}")
        assert r.status_code in (200, 503)
        if r.status_code == 200:
            body = r.json()
            assert body["threshold"] == threshold
            expected_population, expected_graph, expected_tables = build_network(threshold)
            assert body["population_unit"] == "response_case"
            assert body["distinct_person_count_verified"] is False
            assert body["graph_summary"]["node_count"] == len(expected_population)
            assert body["graph_summary"]["edge_count"] == expected_graph.number_of_edges()
            assert len(body["nodes"]) == len(expected_population)
            assert len(body["edges"]) == expected_graph.number_of_edges()
            assert all(edge["weight"] >= threshold for edge in body["edges"])
            assert all(
                not {"student_id", "name", "email", "timestamp"}.intersection(node)
                for node in body["nodes"]
            )

            expected_network = expected_tables
            expected_edges = {
                frozenset((row["student_1"], row["student_2"])): (
                    row["similarity_score"],
                    row["shared_attributes"],
                )
                for _, row in expected_network["edges"].iterrows()
            }
            actual_edges = {
                frozenset((edge["source"], edge["target"])): (
                    edge["weight"],
                    edge["shared_attributes"],
                )
                for edge in body["edges"]
            }
            assert actual_edges == expected_edges

            expected_assignments = build_communities(threshold)["assignments"]
            expected_communities = {}
            for _, row in expected_assignments[
                expected_assignments["threshold"] == threshold
            ].iterrows():
                expected_communities.setdefault(row["respondent_id"], {})[
                    row["algorithm"]
                ] = row["community_id"]
            actual_communities = {
                node["id"]: node["community_ids"] for node in body["nodes"]
            }
            assert actual_communities == expected_communities

    @pytest.mark.parametrize("threshold", [0.30, 0.50, 0.60])
    def test_network_manual_threshold_edges(self, threshold):
        response = client.get(f"/api/analytics/network?threshold={threshold:.2f}")
        assert response.status_code in (200, 503)
        if response.status_code == 200:
            body = response.json()
            expected_graph = build_network(threshold)[1]
            assert body["graph_summary"]["edge_count"] == expected_graph.number_of_edges()
            assert len(body["edges"]) == expected_graph.number_of_edges()
            assert all(edge["weight"] >= threshold for edge in body["edges"])

    def test_communities_recommended_threshold_is_supported(self):
        r = client.get("/api/analytics/communities?threshold=0.20")
        assert r.status_code in (200, 503)
        if r.status_code == 200:
            body = r.json()
            assert body["threshold"] == 0.20
            assert {row["algorithm"] for row in body["algorithms"]} == {
                "Louvain",
                "Greedy modularity",
            }

    def test_communities_invalid_threshold(self):
        r = client.get("/api/analytics/communities?threshold=-0.01")
        assert r.status_code == 422

    def test_threshold_sensitivity(self):
        r = client.get("/api/analytics/threshold-sensitivity")
        assert r.status_code in (200, 503)
        if r.status_code == 200:
            assert [
                (row["threshold"], row["edge_count"])
                for row in r.json()["thresholds"]
            ] == [
                (threshold, build_network(threshold)[1].number_of_edges())
                for threshold in (0.3, 0.5, 0.6)
            ]

    def test_threshold_recommendation(self):
        r = client.get("/api/analytics/threshold-recommendation")
        assert r.status_code in (200, 503)
        if r.status_code == 200:
            body = r.json()
            expected = threshold_recommendation()
            selected = min(
                body["candidate_evaluations"],
                key=lambda row: (
                    abs(row["average_degree"] - body["target_average_degree"]),
                    -row["threshold"],
                ),
            )
            assert body["recommended_threshold"] == expected["recommended_threshold"]
            assert body["selection_method"] == "target_average_degree"
            assert body["target_average_degree"] == 4.0
            assert body["recommended_threshold"] == selected["threshold"]
            assert body["recommended_metrics"]["average_degree"] == selected["average_degree"]
            assert body["manual_primary_threshold"] == 0.5
            assert body["is_fallback"] is False
            assert all(
                row["average_degree"] == 2 * row["edge_count"] / body["recommended_metrics"]["node_count"]
                for row in body["comparison_evaluations"]
            )
            assert [
                (row["threshold"], row["edge_count"])
                for row in body["comparison_evaluations"]
            ] == [
                (
                    row["threshold"],
                    build_network(row["threshold"])[1].number_of_edges(),
                )
                for row in expected["comparison_evaluations"]
            ]
            assert body["pareto_thresholds"]
            assert "target an average degree of 4.0" in body["explanation"]
            assert "reported as diagnostics, not used to select" in body["explanation"]

    def test_peer_discussion(self):
        r = client.get("/api/analytics/peer-discussion")
        assert r.status_code in (200, 503)
        if r.status_code == 200:
            body = r.json()
            comparison = body["discussion_friend_crosstab"]
            denominator = body["discussion_status"][0]["denominator"]
            assert comparison["denominator"] == denominator
            assert comparison["sample_size"] == sum(
                row["row_total"] for row in comparison["rows"]
            )
            assert comparison["discussion_missing_count"] == 0
            assert comparison["friend_choice_missing_count"] == 0
            rows = {row["discussion_status"]: row for row in comparison["rows"]}
            assert body["discussion_vs_friend_same_elective"]["test_used"] == "Fisher exact (two-sided)"
            assert 0 <= body["discussion_vs_friend_same_elective"]["p_value"] <= 1

    def test_academic(self):
        r = client.get("/api/analytics/academic")
        assert r.status_code in (200, 503)
        if r.status_code == 200:
            body = r.json()
            associations = {row["analysis"]: row for row in body["ordinal_associations"]}
            assert associations["final_score_by_ordered_academic_outcome"]["sample_size"] > 0
            assert associations["study_hours_by_ordered_academic_outcome"]["sample_size"] > 0
            assert associations["final_score_by_ordered_study_hours"]["sample_size"] > 0
            assert len(body["ordinal_pair_data"]) == 3
            assert {row["threshold"] for row in body["community_score_distributions"]} == {0.5}
            assert all("respondent_id" not in row for row in body["community_score_distributions"])


# ---------------------------------------------------------------------------
# Electives
# ---------------------------------------------------------------------------

class TestElectives:
    def test_list_electives(self):
        r = client.get("/api/electives")
        assert r.status_code == 200
        body = r.json()
        assert "electives" in body
        assert "count" in body
        assert isinstance(body["electives"], list)

    def test_get_known_elective(self):
        # Assumes EL001 is in the catalogue; skip gracefully if catalogue is empty
        r_list = client.get("/api/electives")
        electives = r_list.json().get("electives", [])
        if not electives:
            pytest.skip("Catalogue is empty; nothing to fetch by ID")
        eid = electives[0]["id"]
        r = client.get(f"/api/electives/{eid}")
        assert r.status_code == 200
        assert r.json()["id"] == eid

    def test_get_unknown_elective(self):
        r = client.get("/api/electives/DOES_NOT_EXIST")
        assert r.status_code == 404
        assert r.json()["detail"]["error"] == "not_found"

    def test_materials_known(self):
        r_list = client.get("/api/electives")
        electives = r_list.json().get("electives", [])
        if not electives:
            pytest.skip("Catalogue is empty")
        eid = electives[0]["id"]
        r = client.get(f"/api/electives/{eid}/materials")
        assert r.status_code == 200
        body = r.json()
        assert "materials" in body
        assert "materials_available" in body

    def test_materials_unknown(self):
        r = client.get("/api/electives/DOES_NOT_EXIST/materials")
        assert r.status_code == 404


# ---------------------------------------------------------------------------
# Planner
# ---------------------------------------------------------------------------

class TestPlanner:
    @pytest.fixture(autouse=True)
    def isolate_profile_store(self, tmp_path, monkeypatch):
        from api.routers import planner

        monkeypatch.setattr(planner, "PROFILES_PATH", tmp_path / "profiles.json")

    @pytest.fixture()
    def token(self) -> str:
        return uuid.uuid4().hex  # 32 hex chars — valid token format

    def test_create_profile(self, token):
        r = client.post("/api/planner/profile", json={"token": token})
        assert r.status_code == 201
        assert r.json()["token"] == token

    def test_create_profile_duplicate(self, token):
        client.post("/api/planner/profile", json={"token": token})
        r = client.post("/api/planner/profile", json={"token": token})
        assert r.status_code == 409

    def test_get_profile(self, token):
        client.post("/api/planner/profile", json={
            "token": token,
            "branch": "CSE",
            "year": "3",
            "interests": ["AI", "data"],
        })
        r = client.get(f"/api/planner/profile/{token}")
        assert r.status_code == 200
        body = r.json()
        assert body["branch"] == "CSE"
        assert "AI" in body["interests"]

    def test_get_missing_profile(self, token):
        r = client.get(f"/api/planner/profile/{token}")
        assert r.status_code == 404

    def test_update_profile(self, token):
        client.post("/api/planner/profile", json={"token": token})
        r = client.patch(f"/api/planner/profile/{token}", json={
            "token": token,
            "branch": "ECE",
            "year": "4",
            "interests": ["embedded", "IoT"],
        })
        assert r.status_code == 200
        updated = client.get(f"/api/planner/profile/{token}").json()
        assert updated["branch"] == "ECE"

    def test_preferred_topics_and_skills_persist(self, token):
        client.post("/api/planner/profile", json={"token": token})
        response = client.patch(f"/api/planner/profile/{token}", json={
            "token": token,
            "preferred_topics": ["graphs"],
            "preferred_skills": ["SQL"],
        })
        assert response.status_code == 200
        profile = client.get(f"/api/planner/profile/{token}").json()
        assert profile["preferred_topics"] == ["graphs"]
        assert profile["preferred_skills"] == ["SQL"]

    def test_shortlist(self, token):
        client.post("/api/planner/profile", json={"token": token})
        r = client.put(
            f"/api/planner/profile/{token}/shortlist",
            json={"elective_ids": ["EL001", "EL003"]},
        )
        assert r.status_code == 200
        got = client.get(f"/api/planner/profile/{token}/shortlist").json()
        assert set(got["shortlisted_electives"]) == {"EL001", "EL003"}
        removed = client.put(f"/api/planner/profile/{token}/shortlist", json={"elective_ids": ["EL003"]})
        assert removed.json()["shortlisted_electives"] == ["EL003"]

    def test_shortlist_choice_category_is_persisted_and_unique(self, token):
        client.post("/api/planner/profile", json={"token": token})
        client.put(f"/api/planner/profile/{token}/shortlist", json={"elective_ids": ["EL001", "EL002"]})
        first = client.put(f"/api/planner/profile/{token}/shortlist/EL001/category", json={"category": "first_preference"})
        assert first.status_code == 200
        second = client.put(f"/api/planner/profile/{token}/shortlist/EL002/category", json={"category": "first_preference"})
        assert second.status_code == 200
        profile = client.get(f"/api/planner/profile/{token}").json()
        assert profile["choice_categories"] == {"EL001": "preferred", "EL002": "first_preference"}
        assert client.put(f"/api/planner/profile/{token}/shortlist/UNKNOWN/category", json={"category": "backup"}).status_code == 404
        assert client.put(f"/api/planner/profile/{token}/shortlist/EL002/category", json={"category": "invalid"}).status_code == 422

    def test_comparison(self, token):
        client.post("/api/planner/profile", json={"token": token})
        r = client.post(
            f"/api/planner/profile/{token}/comparisons",
            json={"elective_ids": ["EL001", "EL002"]},
        )
        assert r.status_code == 200
        got = client.get(f"/api/planner/profile/{token}/comparisons").json()
        assert len(got["saved_comparisons"]) >= 1

    def test_remove_saved_comparison(self, token):
        client.post("/api/planner/profile", json={"token": token})
        client.post(f"/api/planner/profile/{token}/comparisons", json={"elective_ids": ["EL001", "EL002"]})
        removed = client.delete(f"/api/planner/profile/{token}/comparisons/0")
        assert removed.status_code == 200
        assert removed.json()["saved_comparisons"] == []
        assert client.delete(f"/api/planner/profile/{token}/comparisons/0").status_code == 404

    def test_comparison_rejects_more_than_four(self, token):
        client.post("/api/planner/profile", json={"token": token})
        response = client.post(f"/api/planner/profile/{token}/comparisons", json={"elective_ids": ["1", "2", "3", "4", "5"]})
        assert response.status_code == 422

    def test_comparison_too_few(self, token):
        client.post("/api/planner/profile", json={"token": token})
        r = client.post(
            f"/api/planner/profile/{token}/comparisons",
            json={"elective_ids": ["EL001"]},  # only one
        )
        assert r.status_code == 422

    def test_delete_profile(self, token):
        client.post("/api/planner/profile", json={"token": token})
        r = client.delete(f"/api/planner/profile/{token}")
        assert r.status_code == 200
        r2 = client.get(f"/api/planner/profile/{token}")
        assert r2.status_code == 404

    def test_invalid_token(self):
        r = client.post("/api/planner/profile", json={"token": "x"})  # too short
        assert r.status_code == 422


# ---------------------------------------------------------------------------
# Recommendations
# ---------------------------------------------------------------------------

class TestRecommendations:
    def test_match_explanations_include_topic_and_skill_overlap(self):
        from api.routers.recommendations import RecommendationRequest, _score_elective

        result = _score_elective({
            "id": "ELX", "name": "Example", "data_verified": False,
            "suitable_interests": [], "topics": ["Graph Theory"],
            "skills_gained": ["SQL"], "prerequisites": [],
        }, RecommendationRequest(preferred_topics=["graph theory"], preferred_skills=["sql"]))
        assert result is not None
        assert result["score"] == 2
        assert any("topic" in reason for reason in result["match_reasons"])
        assert any("skill" in reason for reason in result["match_reasons"])

    def test_preferred_subject_area_is_not_mislabeled_as_interest(self):
        from api.routers.recommendations import RecommendationRequest, _score_elective

        elective = {
            "id": "ELX", "name": "Example", "data_verified": False,
            "suitable_interests": ["data"], "topics": [],
            "skills_gained": [], "prerequisites": [],
        }
        result = _score_elective(
            elective, RecommendationRequest(preferred_subject_areas=["data"])
        )
        assert result is not None
        assert result["score"] == 2
        assert not any("Matches your interest(s)" in reason for reason in result["match_reasons"])
        assert any("preferred subject area" in reason for reason in result["match_reasons"])

    def test_interest_and_preferred_area_keep_existing_score(self):
        from api.routers.recommendations import RecommendationRequest, _score_elective

        elective = {
            "id": "ELX", "name": "Example", "data_verified": False,
            "suitable_interests": ["data"], "topics": [],
            "skills_gained": [], "prerequisites": [],
        }
        result = _score_elective(
            elective,
            RecommendationRequest(interests=["data"], preferred_subject_areas=["data"]),
        )
        assert result is not None
        assert result["score"] == 2
        assert any("Matches your interest(s): data." == reason for reason in result["match_reasons"])
        assert any("Aligns with your preferred subject area(s): data." == reason for reason in result["match_reasons"])

    def test_recommendation_with_interests(self):
        r = client.post("/api/recommendations", json={
            "interests": ["data", "AI", "statistics"],
            "preferred_subject_areas": ["data"],
        })
        assert r.status_code == 200
        body = r.json()
        assert "recommendations" in body
        assert "count" in body
        assert "methodology_note" in body
        assert all("description" in item for item in body["recommendations"])

    def test_recommendation_no_match(self):
        r = client.post("/api/recommendations", json={
            "interests": ["quantum_physics_xyz_no_match"],
        })
        assert r.status_code == 200
        body = r.json()
        # Catalogue either empty or fallback_note set
        if body["count"] == 0:
            assert body["fallback_note"] is not None

    def test_recommendation_exclude_completed(self):
        r = client.post("/api/recommendations", json={
            "interests": ["data", "AI"],
            "completed_electives": ["EL001"],
        })
        assert r.status_code == 200
        ids = [rec["elective_id"] for rec in r.json()["recommendations"]]
        assert "EL001" not in ids

    def test_recommendation_max_results(self):
        r = client.post("/api/recommendations", json={
            "interests": ["data", "AI", "programming", "networking", "hardware"],
            "max_results": 2,
        })
        assert r.status_code == 200
        assert len(r.json()["recommendations"]) <= 2

    def test_recommendation_invalid_max(self):
        r = client.post("/api/recommendations", json={
            "interests": ["data"],
            "max_results": 0,
        })
        assert r.status_code == 422

    def test_topic_skill_inputs_are_accepted_and_explained_when_catalogued(self):
        r = client.post("/api/recommendations", json={"preferred_topics": ["databases"], "preferred_skills": ["sql"]})
        assert r.status_code == 200
        assert "recommendations" in r.json()


class TestLearningResources:
    def test_resource_catalogue_has_official_https_links_and_existing_elective_ids(self):
        response = client.get("/api/resources")
        assert response.status_code == 200
        body = response.json()
        assert body["count"] == 5
        assert all(resource["url"].startswith("https://") for resource in body["resources"])
        assert all(resource["elective_ids"] for resource in body["resources"])

    def test_elective_materials_resolve_external_resources(self):
        response = client.get("/api/electives/EL001/materials")
        assert response.status_code == 200
        body = response.json()
        assert body["materials_available"] is True
        assert body["materials"][0]["provider"] == "Google for Developers"

    def test_resource_filter_by_elective(self):
        response = client.get("/api/resources?elective_id=EL004")
        assert response.status_code == 200
        assert response.json()["count"] == 1
        assert response.json()["resources"][0]["elective_ids"] == ["EL004"]

    def test_all_catalogue_electives_work_across_assistant_endpoints(self, tmp_path, monkeypatch):
        """Exercise every current catalogue ID through the shared API flows."""
        from api.routers import planner

        monkeypatch.setattr(planner, "PROFILES_PATH", tmp_path / "profiles.json")
        electives = client.get("/api/electives").json()["electives"]
        resources = client.get("/api/resources").json()["resources"]
        ids = [item["id"] for item in electives]
        assert len(ids) == len(set(ids))
        assert ids

        token = uuid.uuid4().hex
        assert client.post("/api/planner/profile", json={"token": token}).status_code == 201
        shortlisted = []
        for elective in electives:
            elective_id = elective["id"]
            detail = client.get(f"/api/electives/{elective_id}")
            assert detail.status_code == 200
            assert detail.json()["id"] == elective_id
            assert detail.json()["name"] == elective["name"]

            expected_resources = [item for item in resources if elective_id in item["elective_ids"]]
            materials = client.get(f"/api/electives/{elective_id}/materials")
            assert materials.status_code == 200
            assert materials.json()["materials"] == expected_resources
            filtered_resources = client.get(f"/api/resources?elective_id={elective_id}")
            assert filtered_resources.json()["resources"] == expected_resources

            tags = elective["suitable_interests"]
            if tags:
                recommendation = client.post(
                    "/api/recommendations",
                    json={"interests": [tags[0]], "max_results": 20},
                )
                assert recommendation.status_code == 200
                assert elective_id in {
                    row["elective_id"] for row in recommendation.json()["recommendations"]
                }

            shortlisted.append(elective_id)
            update = client.put(
                f"/api/planner/profile/{token}/shortlist",
                json={"elective_ids": shortlisted},
            )
            assert update.status_code == 200
            assert client.get(f"/api/planner/profile/{token}").json()["shortlisted_electives"] == shortlisted

        comparison_ids = ids[:4]
        if len(comparison_ids) >= 2:
            comparison_sets = [comparison_ids]
            if ids[-1] not in comparison_ids:
                comparison_sets.append([ids[0], ids[-1]])
            for comparison_ids in comparison_sets:
                comparison = client.post(
                    f"/api/planner/profile/{token}/comparisons",
                    json={"elective_ids": comparison_ids},
                )
                assert comparison.status_code == 200
            saved = client.get(f"/api/planner/profile/{token}/comparisons").json()["saved_comparisons"]
            assert all(comparison_ids in saved for comparison_ids in comparison_sets)
