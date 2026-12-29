"""Полоса ожидаемого разброса счётной статистики (±3σ).

Проверяется не только факт появления заливки, но и то, что полоса участвует в
компоновке: без этого её срезал бы ``ylim`` и рисунок врал бы молча.
"""

import logging
from typing import Any, NamedTuple

import numpy as np
import pytest
from matplotlib.collections import PolyCollection

from xrdplot.models import Diffractogram
from xrdplot.plot import Plot
from xrdplot.render import Settings, build_figure

N_POINTS = 200


def _diffractogram(sigma=None):
    x = np.linspace(20.0, 60.0, N_POINTS)
    obs = 100.0 + 500.0 * np.exp(-0.5 * ((x - 30.0) / 0.2) ** 2)
    calc = 100.0 + 480.0 * np.exp(-0.5 * ((x - 30.0) / 0.2) ** 2)
    return Diffractogram(x=x, i_obs=obs, i_calc=calc, sigma=sigma)


class _Plotted(NamedTuple):
    fig: Any
    plot: Plot


def _plot(diff, **kwargs) -> _Plotted:
    import matplotlib.pyplot as plt

    fig = plt.figure()
    ax = fig.add_subplot(111)
    return _Plotted(fig=fig, plot=Plot(ax=ax, diffractogram=diff, **kwargs))


def test_sigma_defaults_to_poisson_from_observed_counts():
    diff = _diffractogram()
    plot = _plot(diff).plot
    assert np.allclose(plot.sigma, np.sqrt(diff.i_obs))


def test_explicit_sigma_is_used_and_scaled_by_normalization():
    diff = _diffractogram(sigma=np.full(N_POINTS, 10.0))
    plot = _plot(diff, normalize=True).plot
    assert np.allclose(plot.sigma, 10.0 / float(np.max(diff.i_obs)))


def test_sigma_shape_mismatch_is_refused():
    diff = _diffractogram(sigma=np.full(5, 1.0))
    with pytest.raises(ValueError, match="sigma has shape"):
        _plot(diff)


def test_band_lowers_the_layout_so_it_is_not_clipped():
    plot = _plot(_diffractogram(), show_sigma_band=True).plot
    layout = plot.calculate_layout(show_diff=True)
    assert layout.depth_below == pytest.approx(-3.0 * float(np.max(plot.sigma)))

    plain = _plot(_diffractogram()).plot
    assert plain.calculate_layout(show_diff=True).depth_below == pytest.approx(float(np.min(plain.i_diff)))


def test_band_is_drawn_only_when_requested():
    shared = {
        "show_bragg": False,
        "report_path": None,
        "legend_no_overlap": False,
        "xlim": (20.0, 60.0),
    }
    fig_on = build_figure([_diffractogram()], Settings(show_sigma_band=True, **shared))
    fig_off = build_figure([_diffractogram()], Settings(show_sigma_band=False, **shared))

    def bands(fig):
        main_axis = next(iter(fig.axes))
        return [c for c in main_axis.collections if isinstance(c, PolyCollection)]

    assert len(bands(fig_on)) == 1
    assert len(bands(fig_off)) == 0


def test_band_is_refused_under_nonlinear_yscale(caplog):
    with caplog.at_level(logging.WARNING):
        _plot(_diffractogram(), show_sigma_band=True, yscale=np.sqrt)
    assert any("linear intensity axis" in record.message for record in caplog.records)


def test_report_is_written_as_a_file_and_stdout_stays_clean(tmp_path, capsys, monkeypatch):
    """Сводка больше не печатается: она уходит в единый markdown-файл.

    Проверяется одновременно три вещи, каждая из которых была бы дефектом при
    односторонней реализации: файл создан, в нём есть метрики, а stdout пуст.
    """
    monkeypatch.chdir(tmp_path)
    build_figure([_diffractogram()], Settings())

    assert capsys.readouterr().out == ""
    report = tmp_path / "xrdplot_report.md"
    assert report.exists()
    assert "Rwp" in report.read_text(encoding="utf-8")
    # .docx не появляется без явного save_docx=True
    assert not (tmp_path / "xrdplot_report.docx").exists()


def test_sigma_band_keeps_clear_of_the_data_zone():
    """При малой невязке полоса ±3σ не должна налезать на профиль.

    Низ зоны данных стоял на diff_max + gap, а полоса тянется до +3σ: при
    diff_max < 3σ они пересекались. Проба численная, а не «на глаз».
    """
    diff = _diffractogram(sigma=np.full(N_POINTS, 50.0))
    plot = _plot(diff, show_sigma_band=True).plot
    layout = plot.calculate_layout(show_diff=True)

    band_top = 3.0 * float(np.max(plot.sigma))
    data_bottom = float(np.min(np.maximum(plot.i_obs, plot.i_calc))) + layout.data_baseline
    assert data_bottom >= band_top, (data_bottom, band_top)
