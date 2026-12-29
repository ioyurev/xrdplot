"""
Точка входа GUI (PyQt6 / PySide6).
Логика работает через те же модели и build_figure — GUI лишь управляет ими.

Архитектурный паттерн: MVP / MVC
  Model  → xrdplot.models (Diffractogram, PhaseParams, …) и xrdplot.render (Settings)
  View   → MainWindow + встроенный FigureCanvas
  Presenter/Controller → будет здесь
"""

from __future__ import annotations


def main() -> None:
    """Точка входа (project.scripts в pyproject.toml)."""
    try:
        from PyQt6.QtWidgets import QApplication, QLabel, QMainWindow
    except ImportError:
        print("GUI requires PyQt6: pip install xrdplot[gui]")
        return

    import sys

    app = QApplication(sys.argv)
    win = QMainWindow()
    win.setWindowTitle("xrdplot GUI — coming soon")
    win.setCentralWidget(QLabel("GUI в разработке"))
    win.resize(800, 600)
    win.show()
    sys.exit(app.exec())
