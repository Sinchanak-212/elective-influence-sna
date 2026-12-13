"""
Tests for the three affiliation graphs (Graphs A, B, C).

Unit tests exercise ``build_affiliation_graph`` directly with synthetic
records so filtering, missing-value, and duplicate-ID behaviour are pinned
down independently of the active dataset. Integration tests then verify the
HTTP payloads against the active 61-record dataset (60 engineering).
"""

from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from main import app  # noqa: E402
from api.routers.analytics import build_affiliation_graph  # noqa: E402

client = TestClient(app, raise_server_exceptions=False)


def _frame(rows: list[dict]) -> pd.DataFrame:
    base = {
        "branch": "Computer Science and Engineering",
        "year": "2nd",
        "analysis_cohort": "engineering",
        "preferred_subject_category": "Data Science",
        "primary_reason": "Personal interest in the subject",
    }
    merged = [{**base, **row} for row in rows]
    return pd.DataFrame(merged)


def _types_by_id(payload: dict) -> dict[str, str]:
    return {node["id"]: node["type"] for node in payload["nodes"]}


def _assert_no_category_reason_edges(payload: dict) -> None:
    types = _types_by_id(payload)
    for edge in payload["edges"]:
        pair = {types[edge["source"]], types[edge["target"]]}
        assert pair == {"response_case", "preferred_subject_category"} or pair == {
            "response_case",
            "primary_reason",
        }, f"unexpected edge types: {pair}"


# ---------------------------------------------------------------------------
# Synthetic filtering / missing-value / duplicate-ID behaviour
# ---------------------------------------------------------------------------

class TestAffiliationFiltering:
    def test_graph_a_nodes_edges_and_filtering(self):
        frame = _frame(
            [
                {"response_case_id": "CASE-a"},
                {"response_case_id": "CASE-b"},
                {"response_case_id": "CASE-c", "preferred_subject_category": "Physics and Chemistry"},
                # Non-engineering / Law / blank-branch records are excluded.
                {"response_case_id": "CASE-law", "branch": "Law", "analysis_cohort": "excluded_non_engineering"},
                {"response_case_id": "CASE-other", "analysis_cohort": "excluded_non_engineering"},
                {"response_case_id": "CASE-nobranch", "branch": ""},
                {"response_case_id": "CASE-lawbranch", "branch": "Law"},
            ]
        )
        payload = build_affiliation_graph(frame, "case_category_bipartite")

        assert payload["cohort"] == {
            "total_records": 7,
            "engineering_records": 3,
            "excluded_non_engineering_records": 4,
        }
        assert payload["node_counts_by_type"] == {
            "response_case": 3,
            "preferred_subject_category": 2,
            "primary_reason": 0,
        }
        assert payload["edge_count"] == 3
        assert payload["valid_case_count"] == 3
        _assert_no_category_reason_edges(payload)
        # Every case has exactly one category edge; sizes follow the data.
        case_degrees = {
            node["label"]: node["degree"]
            for node in payload["nodes"]
            if node["type"] == "response_case"
        }
        assert case_degrees == {"CASE-a": 1, "CASE-b": 1, "CASE-c": 1}
        sizes = {
            item["label"]: item["count"]
            for item in payload["metrics"]["affiliation_sizes"]["preferred_subject_category"]
        }
        assert sizes == {"Data Science": 2, "Physics and Chemistry": 1}
        # Law and non-engineering ids never appear.
        ids = {node["id"] for node in payload["nodes"]}
        assert not any("law" in node_id or "other" in node_id or "nobranch" in node_id for node_id in ids)

    def test_missing_category_excluded_from_a_but_included_in_b(self):
        frame = _frame(
            [
                {"response_case_id": "CASE-a"},
                {"response_case_id": "CASE-missing-cat", "preferred_subject_category": None},
                {"response_case_id": "CASE-missing-cat2", "preferred_subject_category": "  "},
            ]
        )
        payload_a = build_affiliation_graph(frame, "case_category_bipartite")
        assert payload_a["valid_case_count"] == 1
        assert payload_a["exclusions"]["missing_preferred_subject_category_count"] == 2
        assert payload_a["exclusions"]["excluded_from_this_graph_missing_preferred_subject_category"] == 2
        assert payload_a["metrics"]["possible_edge_count"] == 1 * 1
        assert payload_a["metrics"]["density"] == 1.0

        payload_b = build_affiliation_graph(frame, "case_reason_bipartite")
        assert payload_b["valid_case_count"] == 3
        assert payload_b["exclusions"]["missing_preferred_subject_category_count"] == 2
        assert payload_b["exclusions"]["excluded_from_this_graph_missing_primary_reason"] == 0
        assert payload_b["edge_count"] == 3

    def test_missing_reason_excluded_from_b_but_included_in_a(self):
        frame = _frame(
            [
                {"response_case_id": "CASE-a"},
                {"response_case_id": "CASE-missing-reason", "primary_reason": None},
            ]
        )
        payload_b = build_affiliation_graph(frame, "case_reason_bipartite")
        assert payload_b["valid_case_count"] == 1
        assert payload_b["exclusions"]["missing_primary_reason_count"] == 1
        assert payload_b["exclusions"]["excluded_from_this_graph_missing_primary_reason"] == 1

        payload_a = build_affiliation_graph(frame, "case_category_bipartite")
        assert payload_a["valid_case_count"] == 2
        assert payload_a["edge_count"] == 2

    def test_graph_c_handles_missing_values_independently(self):
        frame = _frame(
            [
                {"response_case_id": "CASE-both"},
                {"response_case_id": "CASE-no-cat", "preferred_subject_category": None},
                {"response_case_id": "CASE-no-reason", "primary_reason": None},
                {
                    "response_case_id": "CASE-neither",
                    "preferred_subject_category": None,
                    "primary_reason": None,
                },
            ]
        )
        payload = build_affiliation_graph(frame, "case_category_reason_tripartite")

        assert payload["valid_case_count"] == 4
        assert payload["node_counts_by_type"] == {
            "response_case": 4,
            "preferred_subject_category": 1,
            "primary_reason": 1,
        }
        assert payload["edge_counts_by_type"] == {"case_category": 2, "case_reason": 2}
        assert payload["edge_count"] == 4
        _assert_no_category_reason_edges(payload)

        degrees = {
            node["label"]: node["degree"]
            for node in payload["nodes"]
            if node["type"] == "response_case"
        }
        assert degrees == {
            "CASE-both": 2,
            "CASE-no-cat": 1,
            "CASE-no-reason": 1,
            "CASE-neither": 0,
        }
        assert payload["metrics"]["isolated_node_count"] == 1
        assert payload["metrics"]["isolated_by_type"]["response_case"] == 1
        assert payload["metrics"]["degree_distribution_by_type"]["response_case"] == {
            "0": 1,
            "1": 2,
            "2": 1,
        }
        # Denominator counts only case–category and case–reason pairs.
        assert payload["metrics"]["possible_edge_count"] == 4 * 1 + 4 * 1
        assert payload["metrics"]["density"] == 0.5
        # Nothing is excluded from the tripartite graph for a single missing value.
        assert payload["exclusions"]["excluded_from_this_graph_missing_preferred_subject_category"] == 0
        assert payload["exclusions"]["excluded_from_this_graph_missing_primary_reason"] == 0
        assert payload["exclusions"]["missing_preferred_subject_category_count"] == 2
        assert payload["exclusions"]["missing_primary_reason_count"] == 2

    def test_missing_and_duplicate_response_case_ids(self):
        frame = _frame(
            [
                {"response_case_id": "CASE-a"},
                {"response_case_id": None},
                {"response_case_id": ""},
                {"response_case_id": "CASE-dup"},
                {"response_case_id": "CASE-dup", "preferred_subject_category": "Physics and Chemistry"},
                {"response_case_id": "CASE-dup2"},
                {"response_case_id": "CASE-dup2"},
                {"response_case_id": "CASE-dup2"},
            ]
        )
        for key in (
            "case_category_bipartite",
            "case_reason_bipartite",
            "case_category_reason_tripartite",
        ):
            payload = build_affiliation_graph(frame, key)
            assert payload["exclusions"]["excluded_missing_response_case_id"] == 2, key
            assert payload["exclusions"]["duplicate_response_case_id_count"] == 2, key
            assert payload["exclusions"]["excluded_duplicate_response_case_id_records"] == 5, key
            assert payload["valid_case_count"] == 1, key
            case_ids = {
                node["id"] for node in payload["nodes"] if node["type"] == "response_case"
            }
            assert case_ids == {"case:CASE-a"}, key

    def test_unknown_graph_key_rejected(self):
        frame = _frame([{"response_case_id": "CASE-a"}])
        try:
            build_affiliation_graph(frame, "friendship_network")
            raised = False
        except ValueError:
            raised = True
        assert raised


# ---------------------------------------------------------------------------
# Integration against the active dataset (61 records, 60 engineering)
# ---------------------------------------------------------------------------

class TestAffiliationEndpoints:
    def test_graph_a_endpoint(self):
        r = client.get("/api/analytics/affiliation/case-category")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["graph_key"] == "case_category_bipartite"
        assert body["graph_type"] == "bipartite"
        assert body["population_unit"] == "response_case"
        assert body["distinct_person_count_verified"] is False
        assert body["valid_case_count"] == 60
        assert body["engineering_record_count"] == 60
        assert body["cohort"] == {
            "total_records": 61,
            "engineering_records": 60,
            "excluded_non_engineering_records": 1,
        }
        assert body["node_counts_by_type"] == {
            "response_case": 60,
            "preferred_subject_category": 9,
            "primary_reason": 0,
        }
        assert body["node_count"] == 69
        assert body["edge_count"] == 60
        assert len(body["nodes"]) == 69
        assert len(body["edges"]) == 60
        assert body["edge_counts_by_type"] == {"case_category": 60, "case_reason": 0}
        assert body["metrics"]["possible_edge_count"] == 60 * 9
        assert body["metrics"]["density"] == round(60 / 540, 6)
        assert body["metrics"]["connected_component_count"] == 9
        assert body["metrics"]["largest_component_size"] == 11
        assert body["metrics"]["isolated_node_count"] == 0
        assert body["metrics"]["degree_distribution_by_type"]["response_case"] == {"1": 60}
        assert all(node["degree"] == 1 for node in body["nodes"] if node["type"] == "response_case")
        _assert_no_category_reason_edges(body)
        assert "friendship" in body["data_limitation"]
        assert "enrolment" in body["data_limitation"]

    def test_graph_b_endpoint(self):
        r = client.get("/api/analytics/affiliation/case-reason")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["graph_key"] == "case_reason_bipartite"
        assert body["valid_case_count"] == 60
        assert body["node_counts_by_type"] == {
            "response_case": 60,
            "preferred_subject_category": 0,
            "primary_reason": 7,
        }
        assert body["node_count"] == 67
        assert body["edge_count"] == 60
        assert len(body["nodes"]) == 67
        assert len(body["edges"]) == 60
        assert body["edge_counts_by_type"] == {"case_category": 0, "case_reason": 60}
        assert body["metrics"]["possible_edge_count"] == 60 * 7
        assert body["metrics"]["density"] == round(60 / 420, 6)
        assert body["metrics"]["connected_component_count"] == 7
        assert body["metrics"]["largest_component_size"] == 17
        assert body["metrics"]["isolated_node_count"] == 0
        assert body["metrics"]["degree_distribution_by_type"]["response_case"] == {"1": 60}
        _assert_no_category_reason_edges(body)

    def test_graph_c_endpoint_has_no_category_reason_edges(self):
        r = client.get("/api/analytics/affiliation/tripartite")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["graph_key"] == "case_category_reason_tripartite"
        assert body["graph_type"] == "tripartite"
        assert body["valid_case_count"] == 60
        assert body["node_counts_by_type"] == {
            "response_case": 60,
            "preferred_subject_category": 9,
            "primary_reason": 7,
        }
        assert body["node_count"] == 76
        assert body["edge_count"] == 120
        assert len(body["nodes"]) == 76
        assert len(body["edges"]) == 120
        assert body["edge_counts_by_type"] == {"case_category": 60, "case_reason": 60}
        assert body["metrics"]["possible_edge_count"] == 60 * 9 + 60 * 7
        assert body["metrics"]["density"] == round(120 / 960, 6)
        assert body["metrics"]["connected_component_count"] == 1
        assert body["metrics"]["largest_component_size"] == 76
        assert body["metrics"]["isolated_node_count"] == 0
        assert body["metrics"]["degree_distribution_by_type"]["response_case"] == {"2": 60}
        assert all(node["degree"] == 2 for node in body["nodes"] if node["type"] == "response_case")
        _assert_no_category_reason_edges(body)
        # Case ids are anonymised response-case codes, never student ids/api fields.
        assert all("respondent_id" not in node and "student_id" not in node for node in body["nodes"])
        assert all(node["id"].startswith(("case:", "category:", "reason:")) for node in body["nodes"])
        assert body["exclusions"]["excluded_missing_response_case_id"] == 0
        assert body["exclusions"]["duplicate_response_case_id_count"] == 0
        assert body["exclusions"]["missing_preferred_subject_category_count"] == 0
        assert body["exclusions"]["missing_primary_reason_count"] == 0
