import math

import pandas as pd
import pytest

from src.survey_analysis_utils import (
    _fisher_exact_2x2,
    categorical_association,
    holm_adjust,
    paired_bootstrap_spearman,
)


def test_fisher_sample_odds_ratio_and_existing_two_sided_p_value_are_preserved():
    odds_ratio, p_value = _fisher_exact_2x2([[1, 9], [11, 3]])
    result = categorical_association([[1, 9], [11, 3]], "two_by_two")
    assert odds_ratio == pytest.approx(1 * 3 / (9 * 11))
    assert p_value == pytest.approx(result["p_value"])
    assert result["sample_odds_ratio"] == pytest.approx(odds_ratio)
    assert result["test_statistic"] == pytest.approx(odds_ratio)
    assert result["effect_size_name"] == "Cramer's V"


@pytest.mark.parametrize(
    ("table", "expected"),
    [([[0, 5], [4, 3]], 0.0), ([[4, 0], [1, 5]], math.inf)],
)
def test_zero_cell_odds_ratio_is_explicit(table, expected):
    odds_ratio, _ = _fisher_exact_2x2(table)
    assert odds_ratio == expected


def test_scipy_exact_interval_is_unavailable_cleanly_when_scipy_is_not_installed():
    result = categorical_association([[1, 9], [11, 3]], "no_scipy")
    assert pd.isna(result["sample_odds_ratio_ci_lower"])
    assert pd.isna(result["sample_odds_ratio_ci_upper"])
    assert "SciPy is not installed" in result["sample_odds_ratio_ci_method"]


def test_exact_fisher_interval_bounds_when_the_installed_scipy_supports_them():
    scipy = pytest.importorskip("scipy.stats")
    result = scipy.fisher_exact([[1, 9], [11, 3]], alternative="two-sided")
    interval_method = getattr(result, "confidence_interval", None)
    if interval_method is None:
        pytest.skip("Installed SciPy does not expose exact Fisher intervals.")
    interval = interval_method(confidence_level=0.95)
    assert interval.low <= result.statistic <= interval.high
    assert interval.low <= interval.high


def test_holm_adjustment_is_monotone_and_handles_tied_p_values():
    assert holm_adjust([0.01, 0.01, 0.20]) == pytest.approx([0.03, 0.03, 0.20])
    assert holm_adjust([0.20, 0.01, 0.10]) == pytest.approx([0.20, 0.03, 0.20])


def test_paired_bootstrap_is_reproducible_with_ties_and_valid_counts():
    x = [1, 1, 2, 3, 3, 4]
    y = [2, 2, 1, 4, 3, 3]
    first = paired_bootstrap_spearman(x, y, resamples=500, seed=73)
    second = paired_bootstrap_spearman(x, y, resamples=500, seed=73)
    assert first == second
    assert 0 <= first["valid_resamples"] <= 500
    assert first["ci_lower"] <= first["ci_upper"]


def test_constant_bootstrap_resamples_are_excluded_and_undefined_interval_is_nan():
    result = paired_bootstrap_spearman([1, 1, 1], [2, 2, 2], resamples=50, seed=5)
    assert result["valid_resamples"] == 0
    assert math.isnan(result["ci_lower"])
    assert math.isnan(result["ci_upper"])


def test_holm_and_bootstrap_outputs_are_added_to_exact_three_academic_tests():
    from src.analyze_elective_grades import _ordinal_association_statistics

    frame = pd.DataFrame(
        {
            "study_hours_per_week": ["Less than 2 hours", "2–4 hours", "4–6 hours", "6–8 hours", "More than 8 hours"],
            "academic_outcome": ["F - Fail", "D - Pass", "C - Average", "B - Good", "A - Excellent"],
            "final_score_range": ["0–39", "40–49", "50–59", "60–69", "70–79"],
        }
    )
    results = _ordinal_association_statistics(frame)
    assert len(results) == 3
    assert all(row["bootstrap_resamples_requested"] == 5000 for row in results)
    assert all(row["denominator"] == len(frame) for row in results)
    assert all(0 <= row["bootstrap_valid_resamples"] <= 5000 for row in results)
    assert all(row["p_value_raw"] == row["p_value"] for row in results)
    assert all(row["p_value_holm"] >= row["p_value_raw"] for row in results)


def test_robustness_v3_runner_refuses_existing_output_directory(tmp_path):
    from src.run_statistical_robustness import run

    target = tmp_path / "robustness_v3"
    target.mkdir()
    marker = target / "preserve.txt"
    marker.write_text("keep", encoding="utf-8")
    with pytest.raises(FileExistsError):
        run(target)
    assert marker.read_text(encoding="utf-8") == "keep"
