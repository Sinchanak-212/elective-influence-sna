import json
import tempfile
import unittest
from pathlib import Path

import pandas as pd

from src.build_engineering_similarity_network import (
    load_engineering_population,
    load_engineering_responses,
)
from src.prepare_survey_dataset import (
    FORM_FIELDS,
    VALIDATION_REPORT_PATH,
    VERSIONED_ANALYSIS_DATA_PATH,
    prepare_dataset,
)
from src.survey_analysis_utils import load_engineering_survey


class DatasetPreparationTests(unittest.TestCase):
    def test_missing_profile_answer_only_excludes_case_from_network(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            path = Path(temporary_directory) / "responses.csv"
            pd.DataFrame(
                [
                    {
                        "response_case_id": "CASE-A",
                        "branch": "Engineering",
                        "year": "3rd",
                        "primary_reason": "Interest",
                        "preferred_subject_category": "AI",
                        "discussed_elective_with_friends": "Yes",
                    },
                    {
                        "response_case_id": "CASE-B",
                        "branch": "Engineering",
                        "year": None,
                        "primary_reason": "Interest",
                        "preferred_subject_category": "AI",
                        "discussed_elective_with_friends": "No",
                    },
                ]
            ).to_csv(path, index=False)

            responses = load_engineering_responses(path)
            network_population = load_engineering_population(path)
            peer_population = load_engineering_survey(
                ("respondent_id", "discussed_elective_with_friends"),
                path,
            )

            self.assertEqual(len(responses), 2)
            self.assertEqual(
                set(responses["discussed_elective_with_friends"]),
                {"Yes", "No"},
            )
            self.assertEqual(len(network_population), 1)
            self.assertEqual(network_population.iloc[0]["respondent_id"], "CASE-A")
            self.assertEqual(len(peer_population), 2)

    def test_retains_response_cases_normalizes_categories_and_omits_identifiers(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            temporary = Path(temporary_directory)
            source = temporary / "export.csv"
            output = temporary / "anonymized.csv"
            report_path = temporary / "validation.json"
            rows = []
            for branch, student_id, year, discussion in (
                ("  cse  ", "ID-A", "3rd Year", " yes "),
                ("Law", "", "2nd", "No"),
            ):
                row = {
                    "Timestamp": "2026-01-01 10:00:00",
                    "Name": "Private Name",
                    "Email Address": "private@example.test",
                    "Enter your anonymous Student ID.": student_id,
                }
                for column, header in FORM_FIELDS.items():
                    row[header] = {
                        "branch": branch,
                        "year": year,
                        "primary_reason": "Interest",
                        "preferred_subject_category": "AI",
                        "outside_interest_due_to_requirements_or_recommendations": "No",
                        "response_to_faculty_recommended_programming": "Try it",
                        "study_hours_per_week": "Less than 2 hours",
                        "final_score_range": "80-89",
                        "score_met_expectations": "Yes",
                        "course_difficulty": "Moderate",
                        "academic_outcome": "A - Excellent",
                        "best_friend_same_elective": "Yes",
                        "discussed_elective_with_friends": discussion,
                        "best_friend_choice_reason": "Interest",
                        "best_friend_marks_range": "80-89",
                    }[column]
                rows.append(row)
            pd.DataFrame(rows).to_csv(source, index=False, encoding="utf-8-sig")
            source_bytes_before = source.read_bytes()

            report = prepare_dataset(source, output, report_path)

            prepared = pd.read_csv(output)
            self.assertEqual(len(prepared), 2)
            self.assertEqual(report["response_rows"], 2)
            self.assertEqual(report["engineering_response_records"], 1)
            self.assertEqual(report["excluded_non_engineering_records"], 1)
            self.assertEqual(report["missing_source_student_id_count"], 1)
            self.assertEqual(
                report["analysis_response_eligibility"][
                    "discussion_by_best_friend_same_elective"
                ]["sample_size"],
                1,
            )
            self.assertEqual(prepared.loc[0, "branch"], "Computer Science and Engineering")
            self.assertEqual(prepared.loc[0, "year"], "3rd")
            self.assertEqual(prepared.loc[0, "discussed_elective_with_friends"], "Yes")
            self.assertEqual(
                set(prepared["analysis_cohort"]),
                {"engineering", "excluded_non_engineering"},
            )
            self.assertNotIn("Name", prepared.columns)
            self.assertNotIn("Email Address", prepared.columns)
            self.assertNotIn("Timestamp", prepared.columns)
            self.assertNotIn("student_id", prepared.columns)
            self.assertTrue(prepared["response_case_id"].is_unique)
            self.assertNotIn("ID-A", report_path.read_text(encoding="utf-8"))
            self.assertEqual(source.read_bytes(), source_bytes_before)
            self.assertEqual(
                json.loads(report_path.read_text(encoding="utf-8"))["response_rows"],
                2,
            )

    @unittest.skipUnless(
        VERSIONED_ANALYSIS_DATA_PATH.exists() and VALIDATION_REPORT_PATH.exists(),
        "versioned export is generated from the private latest source",
    )
    def test_canonical_export_validation_and_anonymization(self):
        report = json.loads(
            VALIDATION_REPORT_PATH.read_text(encoding="utf-8")
        )
        prepared = pd.read_csv(VERSIONED_ANALYSIS_DATA_PATH)

        self.assertEqual(report["response_rows"], 61)
        self.assertEqual(report["engineering_response_records"], 60)
        self.assertEqual(report["excluded_non_engineering_records"], 1)
        self.assertEqual(report["missing_source_student_id_count"], 32)
        self.assertEqual(report["missing_timestamp_count"], 25)
        self.assertEqual(report["unique_populated_source_student_id_count"], 29)
        self.assertEqual(report["exact_duplicate_source_rows_after_first"], 0)
        self.assertEqual(
            report["analysis_response_eligibility"][
                "final_score_by_academic_outcome"
            ]["sample_size"],
            44,
        )
        self.assertEqual(
            report["analysis_response_eligibility"][
                "study_hours_by_academic_outcome"
            ]["sample_size"],
            46,
        )
        self.assertEqual(len(prepared), 61)
        self.assertTrue(prepared["response_case_id"].is_unique)
        self.assertTrue(
            {
                "name",
                "email",
                "student_id",
                "timestamp",
                "college",
            }.isdisjoint({column.casefold() for column in prepared.columns})
        )

    def test_refuses_to_overwrite_a_versioned_dataset(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            temporary = Path(temporary_directory)
            source = temporary / "export.csv"
            output = temporary / "anonymized.csv"
            report_path = temporary / "validation.json"
            source.write_text("placeholder", encoding="utf-8")
            output.write_text("existing", encoding="utf-8")
            with self.assertRaises(FileExistsError):
                prepare_dataset(source, output, report_path)


if __name__ == "__main__":
    unittest.main()
