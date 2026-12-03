from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
VERSIONED_ANALYSIS_DATA_PATH = (
    ROOT / "data" / "processed" / "survey_responses_anonymized_v2.csv"
)
LEGACY_RAW_DATA_PATH = ROOT / "data" / "raw" / "survey_responses_anonymized.csv"


def active_analysis_data_path() -> Path:
    """Prefer the validated versioned export; retain the legacy fallback."""
    if VERSIONED_ANALYSIS_DATA_PATH.exists():
        return VERSIONED_ANALYSIS_DATA_PATH
    return LEGACY_RAW_DATA_PATH
