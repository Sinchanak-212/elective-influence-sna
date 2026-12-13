import pandas as pd
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
from src.dataset_paths import active_analysis_data_path

DATA_PATH = active_analysis_data_path()

df = pd.read_csv(DATA_PATH)

print("\n===== DATASET VALIDATION =====")
print("Total responses:", len(df))
print("Total columns:", len(df.columns))
print("Unique response-case IDs:", df["response_case_id"].nunique())

print("\n===== REQUIRED CHECKS =====")
print("Exactly 61 responses:", len(df) == 61)
print("Unique response-case IDs:", df["response_case_id"].is_unique)
print("Missing response-case IDs:", df["response_case_id"].isna().sum())

print("\n===== MISSING VALUES =====")
print(df.isnull().sum())

print("\n===== PREFERRED SUBJECT CATEGORIES =====")
print(df["preferred_subject_category"].value_counts())

print("\n===== ACADEMIC OUTCOMES =====")
print(df["academic_outcome"].value_counts())

print("\n===== VALIDATION COMPLETE =====")
