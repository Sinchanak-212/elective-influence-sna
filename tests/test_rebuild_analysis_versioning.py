from pathlib import Path
import hashlib

import pytest
import pandas as pd

from src import rebuild_analysis_v2
from src.build_engineering_similarity_network import (
    analyze_similarity_graph,
    build_similarity_graph,
    load_engineering_population,
)
from src.dataset_paths import ROOT, active_analysis_data_path


def test_rebuild_refuses_to_overwrite_existing_version_directory(tmp_path, monkeypatch):
    output_dir = tmp_path / "analysis_v3"
    output_dir.mkdir()
    marker = output_dir / "user_snapshot.txt"
    marker.write_text("preserve", encoding="utf-8")
    monkeypatch.setattr(rebuild_analysis_v2, "VERSIONED_ANALYSIS_DATA_PATH", tmp_path / "input.csv")
    (tmp_path / "input.csv").write_text("placeholder", encoding="utf-8")

    with pytest.raises(FileExistsError):
        rebuild_analysis_v2.rebuild(output_dir, output_version=3)

    assert marker.read_text(encoding="utf-8") == "preserve"


def test_relative_output_path_is_anchored_to_project_root(tmp_path, monkeypatch):
    monkeypatch.setattr(rebuild_analysis_v2, "VERSIONED_ANALYSIS_DATA_PATH", tmp_path / "missing.csv")
    with pytest.raises(FileNotFoundError):
        rebuild_analysis_v2.rebuild(Path("data/processed/analysis_v9"), output_version=9)


def test_provenance_captures_dataset_hash_and_analysis_configuration(tmp_path):
    dataset = tmp_path / "input.csv"
    dataset.write_text("a,b\n1,2\n", encoding="utf-8")

    provenance = rebuild_analysis_v2._analysis_provenance(dataset, output_version=7)

    assert provenance["input_dataset_sha256"] == hashlib.sha256(
        dataset.read_bytes()
    ).hexdigest()
    assert provenance["analysis_version"] == 7
    assert provenance["generated_at_utc"].endswith("+00:00")
    assert provenance["python_version"]
    assert "networkx" in provenance["package_versions"]
    assert "pandas" in provenance["package_versions"]
    assert provenance["similarity_specification"]["attribute_weights"] == {
        "preferred_subject_category": 0.50,
        "branch": 0.20,
        "primary_reason": 0.20,
        "year": 0.10,
    }
    assert provenance["threshold_selection"]["target_average_degree"] == 4.0


@pytest.mark.parametrize("version", [2, 3])
@pytest.mark.parametrize("threshold", [0.30, 0.50, 0.60])
def test_saved_network_snapshot_matches_live_network_metrics(version, threshold):
    dataset = active_analysis_data_path()
    snapshot = (
        ROOT
        / "data"
        / "processed"
        / f"analysis_v{version}"
        / f"network_t{int(round(threshold * 100)):03d}_summary.csv"
    )
    if not dataset.is_file() or not snapshot.is_file():
        pytest.skip("Validated dataset or saved network snapshot is unavailable")

    respondents = load_engineering_population(dataset)
    live_graph = build_similarity_graph(respondents, threshold)
    live = analyze_similarity_graph(live_graph, threshold)["summary"].iloc[0]
    saved = pd.read_csv(snapshot).iloc[0]

    for metric in (
        "node_count",
        "edge_count",
        "connected_component_count",
        "largest_component_size",
        "isolated_node_count",
    ):
        assert int(saved[metric]) == int(live[metric]), f"v{version} t={threshold}: {metric}"
    assert float(saved["density"]) == pytest.approx(float(live["density"]))
