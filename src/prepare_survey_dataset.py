"""Validate and anonymize a Google Forms export without changing its source."""

from __future__ import annotations

import argparse
import json
import re
import secrets
import unicodedata
from pathlib import Path
from typing import Any

import pandas as pd

from src.dataset_paths import ROOT, VERSIONED_ANALYSIS_DATA_PATH
from src.survey_analysis_utils import (
    ordered_academic_outcome,
    ordered_final_score,
    ordered_study_hours,
)


VALIDATION_REPORT_PATH = (
    ROOT / "data" / "processed" / "survey_validation_v2.json"
)
CASE_ID_COLUMN = "response_case_id"

FORM_FIELDS = {
    "branch": "Which engineering branch are you studying?",
    "year": "Which year are you currently studying in?",
    "primary_reason": "What was the primary reason for choosing your Elective course?",
    "preferred_subject_category": (
        "If you had complete freedom, which subject category would you prefer?"
    ),
    "outside_interest_due_to_requirements_or_recommendations": (
        "Did you select a course outside your area of interest because of "
        "academic requirements or faculty recommendations?"
    ),
    "response_to_faculty_recommended_programming": (
        "If you are not interested in programming, but your faculty recommends "
        "a programming-based course, what would you do?"
    ),
    "study_hours_per_week": (
        "How many hours did you spend studying for the course per week?"
    ),
    "final_score_range": "What was your final score after selecting the elective course?",
    "score_met_expectations": "Did your actual score meet your expectations?",
    "course_difficulty": (
        "How would you rate the difficulty of the course after completing it?"
    ),
    "academic_outcome": "What is your current academic outcome ?",
    "best_friend_same_elective": (
        "Did your bestfriend choose the same elective as yours ?"
    ),
    "discussed_elective_with_friends": (
        "Did you discuss elective selection with your friends before choosing?"
    ),
    "best_friend_choice_reason": (
        "Did your best friend choose their elective based on what?"
    ),
    "best_friend_marks_range": (
        "What is your best friend's approximate marks (out of 100)?"
    ),
}

BRANCH_CANONICAL = {
    "artificial intelligence and data science": (
        "Artificial Intelligence and Data Science"
    ),
    "aid": "Artificial Intelligence and Data Science",
    "computer science and engineering": "Computer Science and Engineering",
    "cse": "Computer Science and Engineering",
    "civil engineering": "Civil Engineering",
    "civil": "Civil Engineering",
    "electronics and communication engineering": (
        "Electronics and Communication Engineering"
    ),
    "ece": "Electronics and Communication Engineering",
    "information science and engineering": "Information Science and Engineering",
    "ise": "Information Science and Engineering",
    "computer science and business system": "Computer Science and Business System",
    "csbs": "Computer Science and Business System",
    "artificial intelligence and machine learning": (
        "Artificial Intelligence and Machine Learning"
    ),
    "aiml": "Artificial Intelligence and Machine Learning",
    "computer science and artificial intelligence": (
        "Computer Science and Artificial Intelligence"
    ),
    "iot and cyber security including blockchain technology": (
        "IoT and Cyber Security including Blockchain Technology"
    ),
    "electrical and electronics engineering": (
        "Electrical and Electronics Engineering"
    ),
    "eee": "Electrical and Electronics Engineering",
    "mechanical engineering": "Mechanical Engineering",
    "mech": "Mechanical Engineering",
    "other": "Other",
    "law": "Law",
}


def _header_key(value: object) -> str:
    return re.sub(r"\s+", " ", str(value)).strip().casefold()


def normalize_response_value(value: object, column: str) -> str | None:
    if pd.isna(value):
        return None
    text = unicodedata.normalize("NFKC", str(value))
    text = (
        text.replace("\ufffd", "-")
        .replace("\u2013", "-")
        .replace("\u2014", "-")
        .replace("\u2212", "-")
    )
    text = re.sub(r"\s+", " ", text).strip()
    if text.startswith("- "):
        text = text[2:].strip()
    if not text:
        return None

    if column == "branch":
        return BRANCH_CANONICAL.get(text.casefold(), text)
    if column in {"best_friend_same_elective", "discussed_elective_with_friends"}:
        return {"yes": "Yes", "no": "No"}.get(text.casefold(), text)
    if column == "year":
        match = re.fullmatch(r"([1-4])(?:st|nd|rd|th)?(?:\s+year)?", text, re.I)
        if match:
            year = int(match.group(1))
            suffix = {1: "st", 2: "nd", 3: "rd", 4: "th"}[year]
            return f"{year}{suffix}"
    if column == "academic_outcome":
        text = re.sub(r"\s*\*\s*$", "", text)
    return text


def _missing(value: object) -> bool:
    return value is None or pd.isna(value) or not str(value).strip()


def _pair_eligibility(
    frame: pd.DataFrame,
    first_column: str,
    first_mapper,
    second_column: str,
    second_mapper,
) -> dict[str, int]:
    first_values = frame[first_column]
    second_values = frame[second_column]
    first_ranks = first_values.map(first_mapper)
    second_ranks = second_values.map(second_mapper)
    valid_pair = first_ranks.notna() & second_ranks.notna()
    first_missing = first_values.isna()
    second_missing = second_values.isna()
    return {
        "denominator": int(len(frame)),
        "sample_size": int(valid_pair.sum()),
        "excluded_pair_count": int(len(frame) - valid_pair.sum()),
        "first_missing_count": int(first_missing.sum()),
        "second_missing_count": int(second_missing.sum()),
        "first_unranked_count": int((first_ranks.isna() & ~first_missing).sum()),
        "second_unranked_count": int((second_ranks.isna() & ~second_missing).sum()),
    }


def prepare_dataset(
    source_path: Path,
    output_path: Path = VERSIONED_ANALYSIS_DATA_PATH,
    report_path: Path = VALIDATION_REPORT_PATH,
) -> dict[str, Any]:
    """Create a PII-free versioned case dataset and aggregate validation report."""
    if not source_path.is_file():
        raise FileNotFoundError(f"Survey export not found: {source_path}")
    if output_path.exists() or report_path.exists():
        raise FileExistsError(
            "Version 2 dataset or validation report already exists; "
            "refusing to overwrite versioned data."
        )

    raw = pd.read_csv(
        source_path,
        dtype="string",
        keep_default_na=False,
        encoding="utf-8-sig",
    )
    normalized_headers: dict[str, str] = {}
    for column in raw.columns:
        key = _header_key(column)
        if key in normalized_headers:
            raise ValueError("Survey export has ambiguous duplicate column headers.")
        normalized_headers[key] = column

    id_header = _header_key("Enter your anonymous Student ID.")
    timestamp_header = _header_key("Timestamp")
    branch_header = _header_key(FORM_FIELDS["branch"])
    required_headers = {
        _header_key(label) for label in FORM_FIELDS.values()
    } | {id_header, timestamp_header, branch_header}
    missing_headers = required_headers - set(normalized_headers)
    if missing_headers:
        raise ValueError(
            f"Survey export is missing {len(missing_headers)} required columns."
        )

    dataset = pd.DataFrame(index=raw.index)
    dataset[CASE_ID_COLUMN] = [
        f"CASE-{secrets.token_hex(8)}" for _ in range(len(raw))
    ]
    for analysis_column, source_header in FORM_FIELDS.items():
        source_column = normalized_headers[_header_key(source_header)]
        dataset[analysis_column] = raw[source_column].map(
            lambda value: normalize_response_value(value, analysis_column)
        )

    dataset["analysis_cohort"] = dataset["branch"].map(
        lambda value: (
            "excluded_invalid_branch"
            if _missing(value)
            else (
                "excluded_non_engineering"
                if value.casefold() == "law"
                else "engineering"
            )
        )
    )

    engineering = dataset.loc[
        dataset["analysis_cohort"] == "engineering"
    ].copy()
    profile_fields = (
        "preferred_subject_category",
        "branch",
        "primary_reason",
        "year",
    )
    profile_eligible = engineering[list(profile_fields)].notna().all(axis=1)
    discussion_pair_valid = engineering[
        ["discussed_elective_with_friends", "best_friend_same_elective"]
    ].isin({"Yes", "No"}).all(axis=1)
    ordinal_eligibility = {
        "final_score_by_academic_outcome": _pair_eligibility(
            engineering,
            "final_score_range",
            ordered_final_score,
            "academic_outcome",
            ordered_academic_outcome,
        ),
        "study_hours_by_academic_outcome": _pair_eligibility(
            engineering,
            "study_hours_per_week",
            ordered_study_hours,
            "academic_outcome",
            ordered_academic_outcome,
        ),
        "final_score_by_study_hours": _pair_eligibility(
            engineering,
            "final_score_range",
            ordered_final_score,
            "study_hours_per_week",
            ordered_study_hours,
        ),
    }
    discussion_values = engineering["discussed_elective_with_friends"]
    friend_values = engineering["best_friend_same_elective"]
    discussion_valid = discussion_values.isin({"Yes", "No"})
    friend_valid = friend_values.isin({"Yes", "No"})

    raw_ids = raw[normalized_headers[id_header]].astype("string").str.strip()
    raw_timestamps = raw[normalized_headers[timestamp_header]].astype("string").str.strip()
    answer_source_columns = [
        normalized_headers[_header_key(header)] for header in FORM_FIELDS.values()
    ]
    duplicate_payloads = raw[answer_source_columns].apply(
        lambda row: tuple(
            normalize_response_value(
                row[normalized_headers[_header_key(header)]],
                column,
            )
            for column, header in FORM_FIELDS.items()
        ),
        axis=1,
    )

    report = {
        "dataset_version": 2,
        "response_rows": int(len(raw)),
        "engineering_response_records": int(len(engineering)),
        "excluded_non_engineering_records": int(
            dataset["analysis_cohort"].eq("excluded_non_engineering").sum()
        ),
        "excluded_unclassifiable_branch_records": int(
            dataset["analysis_cohort"].eq("excluded_invalid_branch").sum()
        ),
        "total_excluded_from_engineering_analyses": int(
            (dataset["analysis_cohort"] != "engineering").sum()
        ),
        "missing_source_student_id_count": int(raw_ids.eq("").sum()),
        "unique_populated_source_student_id_count": int(
            raw_ids[raw_ids.ne("")].nunique()
        ),
        "duplicate_populated_source_id_rows_after_first": int(
            raw_ids[raw_ids.ne("")].duplicated().sum()
        ),
        "missing_timestamp_count": int(raw_timestamps.eq("").sum()),
        "exact_duplicate_source_rows_after_first": int(raw.duplicated().sum()),
        "duplicate_answer_payload_rows_after_first": int(
            duplicate_payloads.duplicated().sum()
        ),
        "missing_fields_by_analysis_column": {
            column: int(engineering[column].isna().sum())
            for column in FORM_FIELDS
        },
        "analysis_sample_sizes": {
            "engineering_response_records": int(len(engineering)),
            "similarity_network_profile_eligible": int(profile_eligible.sum()),
            "valid_elective_preference": int(
                engineering["preferred_subject_category"].notna().sum()
            ),
            "discussion_frequency": int(
                engineering["discussed_elective_with_friends"].notna().sum()
            ),
            "best_friend_choice_frequency": int(
                engineering["best_friend_same_elective"].notna().sum()
            ),
            "discussion_by_best_friend_complete_binary_pair": int(
                discussion_pair_valid.sum()
            ),
            "academic_outcome_available": int(
                engineering["academic_outcome"].notna().sum()
            ),
            "course_difficulty_available": int(
                engineering["course_difficulty"].notna().sum()
            ),
            "final_score_by_academic_outcome_rankable": ordinal_eligibility[
                "final_score_by_academic_outcome"
            ]["sample_size"],
            "study_hours_by_academic_outcome_rankable": ordinal_eligibility[
                "study_hours_by_academic_outcome"
            ]["sample_size"],
            "final_score_by_study_hours_rankable": ordinal_eligibility[
                "final_score_by_study_hours"
            ]["sample_size"],
        },
        "analysis_response_eligibility": {
            "discussion_by_best_friend_same_elective": {
                "denominator": int(len(engineering)),
                "sample_size": int((discussion_valid & friend_valid).sum()),
                "discussion_missing_count": int(discussion_values.isna().sum()),
                "friend_choice_missing_count": int(friend_values.isna().sum()),
                "discussion_invalid_count": int(
                    (discussion_values.notna() & ~discussion_valid).sum()
                ),
                "friend_choice_invalid_count": int(
                    (friend_values.notna() & ~friend_valid).sum()
                ),
            },
            **ordinal_eligibility,
        },
        "identity_and_exclusion_notes": [
            (
                "Random response-case codes are not student identifiers and have "
                "no stored identity crosswalk."
            ),
            (
                "Rows with missing student IDs are retained; their distinct-person "
                "count cannot be established."
            ),
            (
                "No records are merged with the previous anonymised dataset because "
                "there is no verified identity crosswalk."
            ),
            (
                "The non-engineering Law response is retained in the anonymised "
                "dataset and excluded from engineering analyses."
            ),
            (
                "No friendship network is produced because no source-target "
                "friendship nominations are present."
            ),
        ],
    }

    output_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.parent.mkdir(parents=True, exist_ok=True)
    dataset.to_csv(output_path, index=False, encoding="utf-8")
    report_path.write_text(
        json.dumps(report, indent=2, ensure_ascii=False, allow_nan=False),
        encoding="utf-8",
    )
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--input",
        type=Path,
        required=True,
        help="Path to the latest Google Forms CSV export.",
    )
    args = parser.parse_args()
    report = prepare_dataset(args.input)
    print(
        "Prepared dataset version 2: "
        f"{report['response_rows']} response records, "
        f"{report['engineering_response_records']} engineering records, "
        f"{report['excluded_non_engineering_records']} excluded."
    )
    print(f"Anonymized dataset: {VERSIONED_ANALYSIS_DATA_PATH}")
    print(f"Validation report: {VALIDATION_REPORT_PATH}")


if __name__ == "__main__":
    main()
