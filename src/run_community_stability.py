"""Create a separate aggregate snapshot of multi-seed community stability."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from src.analyze_engineering_similarity_communities import (
    LOUVAIN_STABILITY_SEEDS,
    RANDOM_SEED,
    THRESHOLDS,
    analyze_louvain_stability,
)
from src.build_engineering_similarity_network import load_engineering_population
from src.dataset_paths import ROOT, VERSIONED_ANALYSIS_DATA_PATH
from src.rebuild_analysis_v2 import _analysis_provenance


ROBUSTNESS_VERSION = 1
OUTPUT_DIR = ROOT / "data" / "processed" / f"robustness_v{ROBUSTNESS_VERSION}"
SUMMARY_FILENAME = "community_stability_summary.csv"
MANIFEST_FILENAME = "robustness_manifest_v1.json"


def write_community_stability_snapshot(
    summary,
    output_dir: Path = OUTPUT_DIR,
    dataset_path: Path = VERSIONED_ANALYSIS_DATA_PATH,
) -> dict[str, Any]:
    """Write an aggregate-only snapshot, refusing to reuse any existing folder."""
    output_dir = Path(output_dir)
    if output_dir.exists():
        raise FileExistsError(
            f"Refusing to overwrite existing robustness output directory: {output_dir}"
        )
    if not dataset_path.is_file():
        raise FileNotFoundError(f"Validated analysis dataset not found: {dataset_path}")

    manifest_path = output_dir / MANIFEST_FILENAME
    try:
        dataset_label = str(dataset_path.relative_to(ROOT))
    except ValueError:
        dataset_label = str(dataset_path)

    manifest = {
        **_analysis_provenance(dataset_path, output_version=ROBUSTNESS_VERSION),
        "robustness_version": ROBUSTNESS_VERSION,
        "analysis": "Louvain community detection seed stability",
        "thresholds": list(THRESHOLDS),
        "louvain_seeds": list(LOUVAIN_STABILITY_SEEDS),
        "reference_seed": RANDOM_SEED,
        "pairwise_comparisons_per_threshold": len(LOUVAIN_STABILITY_SEEDS)
        * (len(LOUVAIN_STABILITY_SEEDS) - 1)
        // 2,
        "partition_metrics": ["adjusted_rand_index", "normalized_mutual_information"],
        "quantiles": {"lower": 0.10, "upper": 0.90, "method": "linear interpolation, type 7"},
        "greedy_modularity_role": "separate algorithm comparison, not independent validation",
        "output_scope": "aggregate only; no response-case-level robustness records",
        "dataset": dataset_label,
        "output_file": SUMMARY_FILENAME,
    }

    output_dir.mkdir(parents=True, exist_ok=False)
    summary.to_csv(output_dir / SUMMARY_FILENAME, index=False)
    manifest_path.write_text(
        json.dumps(manifest, indent=2, allow_nan=False),
        encoding="utf-8",
    )
    return manifest


def run(output_dir: Path = OUTPUT_DIR) -> dict[str, Any]:
    """Calculate the approved Phase 2.1 summaries and save a new version."""
    if output_dir.exists():
        raise FileExistsError(
            f"Refusing to overwrite existing robustness output directory: {output_dir}"
        )
    if not VERSIONED_ANALYSIS_DATA_PATH.is_file():
        raise FileNotFoundError(
            "The validated v2 survey dataset is required for the robustness analysis."
        )
    respondents = load_engineering_population(VERSIONED_ANALYSIS_DATA_PATH)
    summary = analyze_louvain_stability(respondents)
    return write_community_stability_snapshot(summary, output_dir)


def main() -> None:
    manifest = run()
    print(
        f"Saved aggregate community stability for {len(manifest['thresholds'])} "
        f"thresholds and {len(manifest['louvain_seeds'])} Louvain seeds to "
        f"{OUTPUT_DIR}."
    )


if __name__ == "__main__":
    main()
