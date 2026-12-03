"""
Lazy-load the survey data and analysis results.

The survey CSV is gitignored and may not be present in every environment.
All public functions return a clear DataUnavailableError when that happens,
so API endpoints can return an honest 503 rather than a crash.
"""

from __future__ import annotations

import sys
import json
import hashlib
from pathlib import Path
from typing import Optional

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.dataset_paths import (
    VERSIONED_ANALYSIS_DATA_PATH,
    active_analysis_data_path,
)


def robustness_outputs() -> dict[str, object]:
    """Load aggregate-only, versioned robustness tables without case identifiers."""
    import pandas as pd

    directory = ROOT / "data" / "processed"
    outputs: dict[str, object] = {}
    files = {
        "community_stability": directory / "robustness_v1" / "community_stability_summary.csv",
        "threshold_sensitivity_summary": directory / "robustness_v2" / "threshold_sensitivity_summary.csv",
        "threshold_adjacent_agreement": directory / "robustness_v2" / "threshold_adjacent_agreement.csv",
        "weight_sensitivity_summary": directory / "robustness_v2" / "weight_sensitivity_summary.csv",
        "centrality_rank_sensitivity": directory / "robustness_v2" / "centrality_rank_sensitivity.csv",
        "peer_discussion_statistics": directory / "robustness_v3" / "peer_discussion_statistics.csv",
        "academic_spearman_statistics": directory / "robustness_v3" / "academic_spearman_statistics.csv",
    }
    v3_manifest_path = directory / "robustness_v3" / "robustness_manifest_v3.json"
    v3_valid = False
    if VERSIONED_ANALYSIS_DATA_PATH.is_file() and v3_manifest_path.is_file():
        digest = hashlib.sha256(VERSIONED_ANALYSIS_DATA_PATH.read_bytes()).hexdigest()
        manifest = json.loads(v3_manifest_path.read_text(encoding="utf-8"))
        v3_valid = manifest.get("input_dataset_sha256") == digest
    for name, path in files.items():
        if name.startswith(("peer_discussion", "academic_")) and not v3_valid:
            continue
        if not path.is_file():
            continue
        frame = pd.read_csv(path)
        if any(
            token in column.casefold()
            for column in frame.columns
            for token in ("respondent_id", "student_id", "case_id")
        ):
            raise ValueError(f"Refusing to expose case-level field from {path.name}.")
        outputs[name] = frame
    return outputs

DATA_PATH = active_analysis_data_path()
VALIDATION_REPORT_PATH = (
    ROOT / "data" / "processed" / "survey_validation_v2.json"
)


class DataUnavailableError(RuntimeError):
    """Raised when the survey CSV has not been placed in data/raw/."""


# ---------------------------------------------------------------------------
# Population
# ---------------------------------------------------------------------------

def _load_population():
    """Return the engineering response-record DataFrame, or raise."""
    if not DATA_PATH.exists():
        raise DataUnavailableError(
            "Survey data file not found. "
            "Place a validated dataset in data/processed/ or the legacy "
            "survey_responses_anonymized.csv in data/raw/ to enable "
            "analytics endpoints."
        )
    from src.build_engineering_similarity_network import load_engineering_population
    return load_engineering_population(DATA_PATH)


# ---------------------------------------------------------------------------
# Network
# ---------------------------------------------------------------------------

def build_network(threshold: float = 0.50):
    """Build and return an nx.Graph at the requested threshold."""
    respondents = _load_population()
    from src.build_engineering_similarity_network import build_similarity_graph, analyze_similarity_graph
    graph = build_similarity_graph(respondents, threshold)
    tables = analyze_similarity_graph(graph, threshold)
    return respondents, graph, tables


# ---------------------------------------------------------------------------
# Communities
# ---------------------------------------------------------------------------

def build_communities(threshold: float = 0.50):
    """Return community analysis results at the requested threshold."""
    respondents = _load_population()
    from src.analyze_engineering_similarity_communities import (
        PRIMARY_THRESHOLD,
        analyze_communities,
    )
    thresholds = tuple(sorted({PRIMARY_THRESHOLD, threshold}))
    results = analyze_communities(respondents, thresholds=thresholds)
    return results


def threshold_recommendation():
    """Return data-driven profile-similarity threshold evaluations."""
    respondents = _load_population()
    from src.select_similarity_threshold import recommend_similarity_threshold
    return recommend_similarity_threshold(respondents)


# ---------------------------------------------------------------------------
# Peer discussion
# ---------------------------------------------------------------------------

def peer_discussion_summary():
    """Return peer-discussion analysis DataFrames."""
    if not DATA_PATH.exists():
        raise DataUnavailableError(
            "Survey data file not found. "
            "Place a validated dataset in data/processed/ or the legacy "
            "survey_responses_anonymized.csv in data/raw/ to enable "
            "analytics endpoints."
        )
    from src.analyze_peer_discussion import analyze_peer_discussion, REQUIRED_COLUMNS
    from src.survey_analysis_utils import load_engineering_survey
    respondents = load_engineering_survey(REQUIRED_COLUMNS, DATA_PATH)
    return analyze_peer_discussion(respondents)


# ---------------------------------------------------------------------------
# Academic outcomes
# ---------------------------------------------------------------------------

def academic_summary():
    """Return academic-outcome analysis DataFrames."""
    if not DATA_PATH.exists():
        raise DataUnavailableError(
            "Survey data file not found. "
            "Place a validated dataset in data/processed/ or the legacy "
            "survey_responses_anonymized.csv in data/raw/ to enable "
            "analytics endpoints."
        )
    from src.analyze_elective_grades import (
        analyze_academic_outcomes,
        community_score_distributions,
        REQUIRED_COLUMNS as ACADEMIC_COLS,
    )
    from src.survey_analysis_utils import load_engineering_survey
    respondents = load_engineering_survey(ACADEMIC_COLS, DATA_PATH)
    results = analyze_academic_outcomes(respondents)
    results["community_score_distributions"] = community_score_distributions(
        respondents
    )
    return results


# ---------------------------------------------------------------------------
# Overview counts (aggregate only)
# ---------------------------------------------------------------------------

def overview_counts() -> dict:
    """Return aggregate cohort counts and validation facts, without identifiers."""
    if not DATA_PATH.exists():
        raise DataUnavailableError(
            "Survey data file not found. Place a validated dataset in "
            "data/processed/ or the legacy anonymized file in data/raw/."
        )
    from src.build_engineering_similarity_network import (
        load_engineering_population,
        load_engineering_responses,
    )

    respondents = load_engineering_responses(DATA_PATH)
    total = len(respondents)
    report = {}
    if DATA_PATH == VERSIONED_ANALYSIS_DATA_PATH and VALIDATION_REPORT_PATH.exists():
        report = json.loads(VALIDATION_REPORT_PATH.read_text(encoding="utf-8"))
    source_row_count = report.get("response_rows")
    if source_row_count is None:
        import pandas as pd

        source_row_count = len(pd.read_csv(DATA_PATH))
    excluded_count = report.get("excluded_non_engineering_records")
    if excluded_count is None:
        excluded_count = source_row_count - total
    profile_eligible_count = report.get("analysis_sample_sizes", {}).get(
        "similarity_network_profile_eligible"
    )
    if profile_eligible_count is None:
        profile_eligible_count = len(load_engineering_population(DATA_PATH))
    branches = respondents["branch"].value_counts().to_dict()
    years = respondents["year"].value_counts().to_dict()
    subjects = respondents["preferred_subject_category"].value_counts().to_dict()
    primary_reasons = respondents["primary_reason"].value_counts().to_dict()
    return {
        "total_respondents": total,
        "engineering_response_records": total,
        "profile_network_eligible_records": profile_eligible_count,
        "total_source_response_rows": source_row_count,
        "excluded_non_engineering_records": excluded_count,
        "missing_source_student_id_count": report.get(
            "missing_source_student_id_count"
        ),
        "distinct_person_count_verified": False,
        "cohort": "engineering_only",
        "branches": branches,
        "years": years,
        "preferred_subject_categories": subjects,
        "primary_reasons": primary_reasons,
    }
