"""White-list символов, которые vulture не видит в статическом графе импортов.

``main`` вызывается консольным скриптом ``xrdplot-gui`` из ``[project.scripts]``
``pyproject.toml``: ссылка на точку входа живёт в манифесте, а не в коде.
"""

from __future__ import annotations

from xrdplot.gui.app import main

__all__ = ["main"]
