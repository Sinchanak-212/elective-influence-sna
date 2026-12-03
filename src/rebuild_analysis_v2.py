"""Rebuild versioned network, community, peer, and academic outputs."""

from __future__ import annotations

import json
import argparse
import hashlib
import importlib.metadata
from pathlib import Path
import platform
import subprocess
import sys
from datetime import datetime, timezone
from typing import Any

from src.analyze_elective_grades import (
    analyze_academic_outcomes,
    community_score_distributions,
)
from src.analyze_engineering_similarity_communities import analyze_communities
from src.analyze_peer_discussion import analyze_peer_discussion
from src.build_engineering_similarity_network import (
    analyze_similarity_graph,
    build_similarity_graph,
    load_engineering_population,
    load_engineering_responses,
)
from src.dataset_paths import ROOT, VERSIONED_ANALYSIS_DATA_PATH
from src.select_similarity_threshold import (
    MANUAL_COMPARISON_THRESHOLDS,
    recommend_similarity_threshold,
)


OUTPUT_DIR = ROOT / "data" / "processed" / "analysis_v2"
MANIFEST_PATH = OUTPUT_DIR / "analysis_manifest_v2.json"


def _write_tables(tables: dict[str, Any], prefix: str, output_dir: Path = OUTPUT_DIR) -> None:
    for name, table in tables.items():
        table.to_csv(output_dir / f"{prefix}_{name}.csv", index=False)


def _analysis_provenance(dataset_path: Path, output_version: int) -> dict[str, Any]:
    """Describe the inputs and runtime for a newly written snapshot."""
    digest = hashlib.sha256()
    with dataset_path.open("rb") as dataset_file:
        for chunk in iter(lambda: dataset_file.read(1024 * 1024), b""):
            digest.update(chunk)

    try:
        revision = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=ROOT,
            check=True,
            capture_output=True,
            text=True,
        ).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        revision = None
    try:
        worktree_dirty = bool(subprocess.run(
            ["git", "status", "--porcelain"],
            cwd=ROOT,
            check=True,
            capture_output=True,
            text=True,
        ).stdout.strip())
    except (OSError, subprocess.CalledProcessError):
        worktree_dirty = None

    packages = {}
    for package in (
        "pandas",
        "networkx",
        "numpy",
        "scipy",
        "matplotlib",
        "fastapi",
        "pydantic",
    ):
        try:
            packages[package] = importlib.metadata.version(package)
        except importlib.metadata.PackageNotFoundError:
            packages[package] = None

    from src.build_engineering_similarity_network import ATTRIBUTE_WEIGHTS, PRIMARY_THRESHOLD
    from src.select_similarity_threshold import TARGET_AVERAGE_DEGREE

    return {
        "input_dataset_sha256": digest.hexdigest(),
        "code_revision": revision,
        "code_worktree_dirty": worktree_dirty,
        "python_version": platform.python_version(),
        "package_versions": packages,
        "analysis_version": output_version,
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "similarity_specification": {
            "type": "weighted exact-match profile similarity",
            "attribute_weights": ATTRIBUTE_WEIGHTS,
            "manual_primary_threshold": PRIMARY_THRESHOLD,
            "edge_rule": "positive score greater than or equal to selected threshold",
        },
        "threshold_selection": {
            "method": "observed positive score nearest target average degree",
            "target_average_degree": TARGET_AVERAGE_DEGREE,
            "tie_break": "higher threshold",
        },
    }


def rebuild(output_dir: Path = OUTPUT_DIR, output_version: int = 2) -> dict[str, Any]:
    output_dir = Path(output_dir)
    if not output_dir.is_absolute():
        output_dir = ROOT / output_dir
    manifest_path = output_dir / f"analysis_manifest_v{output_version}.json"
    if not VERSIONED_ANALYSIS_DATA_PATH.is_file():
        raise FileNotFoundError(
            "Run src.prepare_survey_dataset with the latest export first."
        )
    if manifest_path.exists() or (output_dir.exists() and any(output_dir.iterdir())):
        raise FileExistsError(
            f"Refusing to overwrite existing versioned outputs in {output_dir}."
        )

    output_dir.mkdir(parents=True, exist_ok=True)
    survey_responses = load_engineering_responses(VERSIONED_ANALYSIS_DATA_PATH)
    profile_eligible = load_engineering_population(VERSIONED_ANALYSIS_DATA_PATH)
    recommendation = recommend_similarity_threshold(profile_eligible)
    thresholds = tuple(
        sorted(
            {
                recommendation["recommended_threshold"],
                *MANUAL_COMPARISON_THRESHOLDS,
            }
        )
    )

    for threshold in thresholds:
        graph = build_similarity_graph(profile_eligible, threshold)
        _write_tables(
            analyze_similarity_graph(graph, threshold),
            f"network_t{int(round(threshold * 100)):03d}",
            output_dir,
        )

    community_results = analyze_communities(profile_eligible, thresholds=thresholds)
    for key in ("assignments", "community_summary", "attribute_mixing", "threshold_sensitivity"):
        community_results[key].to_csv(
            output_dir / f"communities_{key}.csv",
            index=False,
        )

    with (output_dir / f"threshold_recommendation_v{output_version}.json").open(
        "w",
        encoding="utf-8",
    ) as file:
        json.dump(recommendation, file, indent=2, allow_nan=False)

    peer_results = analyze_peer_discussion(survey_responses)
    _write_tables(peer_results, "peer_discussion", output_dir)

    academic_results = analyze_academic_outcomes(survey_responses)
    academic_results["community_score_distributions"] = (
        community_score_distributions(survey_responses)
    )
    _write_tables(academic_results, "academic", output_dir)

    manifest = {
        **_analysis_provenance(VERSIONED_ANALYSIS_DATA_PATH, output_version),
        "dataset": str(VERSIONED_ANALYSIS_DATA_PATH.relative_to(ROOT)),
        "analysis_cohort": "engineering response records",
        "distinct_person_count_verified": False,
        "analysis_record_count": len(survey_responses),
        "profile_network_eligible_count": len(profile_eligible),
        "recommended_threshold": recommendation["recommended_threshold"],
        "manual_comparison_thresholds": list(MANUAL_COMPARISON_THRESHOLDS),
        "network_thresholds_written": list(thresholds),
        "pareto_thresholds": recommendation["pareto_thresholds"],
        "analysis_version": output_version,
        "outputs_directory": str(output_dir.relative_to(ROOT)),
    }
    with manifest_path.open("w", encoding="utf-8") as file:
        json.dump(manifest, file, indent=2, allow_nan=False)
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-version", type=int, default=2)
    args = parser.parse_args()
    output_dir = ROOT / "data" / "processed" / f"analysis_v{args.output_version}"
    manifest = rebuild(output_dir=output_dir, output_version=args.output_version)
    print(
        f"Rebuilt analyses for {manifest['analysis_record_count']} response "
        f"records; recommended threshold "
        f"{manifest['recommended_threshold']:.2f}."
    )
    print(f"Versioned aggregate outputs: {output_dir}")


if __name__ == "__main__":
    main()
