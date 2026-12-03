"""Write aggregate Phase 2.3 statistical uncertainty results without overwriting."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from src.analyze_elective_grades import (
    REQUIRED_COLUMNS as ACADEMIC_COLUMNS,
    SPEARMAN_BOOTSTRAP_RESAMPLES,
    SPEARMAN_BOOTSTRAP_SEEDS,
    analyze_academic_outcomes,
)
from src.analyze_peer_discussion import (
    REQUIRED_COLUMNS as PEER_COLUMNS,
    analyze_peer_discussion,
)
from src.dataset_paths import ROOT, VERSIONED_ANALYSIS_DATA_PATH
from src.rebuild_analysis_v2 import _analysis_provenance
from src.survey_analysis_utils import load_engineering_survey


OUTPUT_DIR = ROOT / "data" / "processed" / "robustness_v3"


def run(output_dir: Path = OUTPUT_DIR) -> dict[str, Any]:
    output_dir = Path(output_dir)
    if output_dir.exists():
        raise FileExistsError(f"Refusing to overwrite existing output directory: {output_dir}")
    if not VERSIONED_ANALYSIS_DATA_PATH.is_file():
        raise FileNotFoundError(f"Validated analysis data not found: {VERSIONED_ANALYSIS_DATA_PATH}")

    peer = analyze_peer_discussion(
        load_engineering_survey(PEER_COLUMNS, VERSIONED_ANALYSIS_DATA_PATH)
    )
    academic = analyze_academic_outcomes(
        load_engineering_survey(ACADEMIC_COLUMNS, VERSIONED_ANALYSIS_DATA_PATH)
    )
    tables = {
        "peer_discussion_statistics.csv": peer["statistics"],
        "academic_spearman_statistics.csv": academic["ordinal_pairwise_statistics"],
    }
    try:
        dataset_label = str(VERSIONED_ANALYSIS_DATA_PATH.relative_to(ROOT))
    except ValueError:
        dataset_label = str(VERSIONED_ANALYSIS_DATA_PATH)
    manifest = {
        **_analysis_provenance(VERSIONED_ANALYSIS_DATA_PATH, output_version=3),
        "robustness_version": 3,
        "analysis": "statistical uncertainty and multiple-testing adjustment",
        "bootstrap": {
            "method": "paired percentile bootstrap of Spearman rho; ties reranked per resample",
            "confidence_level": 0.95,
            "resamples": SPEARMAN_BOOTSTRAP_RESAMPLES,
            "seeds_by_comparison": dict(zip(
                academic["ordinal_pairwise_statistics"]["analysis"],
                SPEARMAN_BOOTSTRAP_SEEDS,
            )),
            "quantile_method": "linear interpolation, type 7",
        },
        "multiple_testing": {
            "method": "Holm step-down family-wise error correction",
            "family_size": 3,
            "family": list(academic["ordinal_pairwise_statistics"]["analysis"]),
            "undefined_tests_for_correction": "treated as p=1 in family calculation; adjusted output remains unavailable",
        },
        "peer_discussion_odds_ratio": {
            "name": "sample_odds_ratio",
            "p_value": "existing two-sided probability-ordered Fisher exact test retained",
            "confidence_interval": "SciPy exact conditional 95% interval when installed API supports it; unavailable in current environment because SciPy is not installed",
            "cramers_v": "retained as descriptive effect size",
        },
        "output_scope": "aggregate-only; no response-case identifiers or rankings",
        "dataset": dataset_label,
        "output_files": list(tables),
    }
    output_dir.mkdir(parents=True, exist_ok=False)
    for filename, table in tables.items():
        table.to_csv(output_dir / filename, index=False)
    (output_dir / "robustness_manifest_v3.json").write_text(
        json.dumps(manifest, indent=2, allow_nan=False), encoding="utf-8"
    )
    return manifest


if __name__ == "__main__":
    result = run()
    print(f"Saved {len(result['output_files'])} aggregate tables to {OUTPUT_DIR}")
