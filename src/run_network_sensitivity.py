"""Save Phase 2.2 aggregate threshold and similarity-weight sensitivity outputs."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from src.analyze_network_sensitivity import (
    ALTERNATIVE_WEIGHT_SCENARIOS,
    ATTRIBUTE_ORDER,
    FIXED_WEIGHT_THRESHOLDS,
    analyze_network_sensitivity,
    pairwise_similarity_scores,
)
from src.build_engineering_similarity_network import ATTRIBUTE_WEIGHTS, load_engineering_population
from src.dataset_paths import ROOT, VERSIONED_ANALYSIS_DATA_PATH
from src.rebuild_analysis_v2 import _analysis_provenance


ROBUSTNESS_VERSION = 2
OUTPUT_DIR = ROOT / "data" / "processed" / f"robustness_v{ROBUSTNESS_VERSION}"


def run(output_dir: Path = OUTPUT_DIR) -> dict[str, Any]:
    """Write new aggregate outputs without reusing or overwriting prior versions."""
    output_dir = Path(output_dir)
    if output_dir.exists():
        raise FileExistsError(
            f"Refusing to overwrite existing robustness output directory: {output_dir}"
        )
    if not VERSIONED_ANALYSIS_DATA_PATH.is_file():
        raise FileNotFoundError(
            "The validated v2 survey dataset is required for sensitivity analysis."
        )

    respondents = load_engineering_population(VERSIONED_ANALYSIS_DATA_PATH)
    results = analyze_network_sensitivity(respondents)
    observed_thresholds = sorted(
        {
            score
            for _, _, score, _ in pairwise_similarity_scores(respondents)
            if score > 0
        }
    )
    try:
        dataset_label = str(VERSIONED_ANALYSIS_DATA_PATH.relative_to(ROOT))
    except ValueError:
        dataset_label = str(VERSIONED_ANALYSIS_DATA_PATH)

    manifest = {
        **_analysis_provenance(VERSIONED_ANALYSIS_DATA_PATH, output_version=ROBUSTNESS_VERSION),
        "robustness_version": ROBUSTNESS_VERSION,
        "analysis": "baseline threshold and similarity-weight sensitivity",
        "baseline_weights": {
            attribute: ATTRIBUTE_WEIGHTS[attribute] for attribute in ATTRIBUTE_ORDER
        },
        "alternative_weight_scenarios": ALTERNATIVE_WEIGHT_SCENARIOS,
        "fixed_weight_comparison_thresholds": list(FIXED_WEIGHT_THRESHOLDS),
        "observed_positive_score_thresholds": observed_thresholds,
        "threshold_comparisons_include_references": [0.30, 0.50, 0.60],
        "historical_010_included_when_observed": True,
        "partition_seed": 42,
        "centrality_ties": "average ranks; top-k sets include all nodes tied at the kth cutoff",
        "centrality_interpretation": "rankings within constructed profile-similarity graphs, not influence rankings",
        "production_threshold_selector_changed": False,
        "production_network_defaults_changed": False,
        "output_scope": "aggregate only; no response-case-level robustness records",
        "dataset": dataset_label,
        "output_files": sorted(results),
    }

    output_dir.mkdir(parents=True, exist_ok=False)
    for name, table in results.items():
        table.to_csv(output_dir / f"{name}.csv", index=False)
    (output_dir / "robustness_manifest_v2.json").write_text(
        json.dumps(manifest, indent=2, allow_nan=False),
        encoding="utf-8",
    )
    return manifest


def main() -> None:
    manifest = run()
    print(
        f"Saved {len(manifest['output_files'])} aggregate sensitivity tables to "
        f"{OUTPUT_DIR}."
    )


if __name__ == "__main__":
    main()
