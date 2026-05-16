# -- Путь -----------------------------------------------------------------
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent))

# -- Метаданные -----------------------------------------------------------
project = "xrdplot"
author = "Ваше имя"
release = "0.1.0"
language = "ru"

# -- Расширения -----------------------------------------------------------
extensions = [
    "sphinx.ext.autodoc",        # читает docstrings
    "sphinx.ext.napoleon",       # Google/NumPy стиль
    "sphinx.ext.viewcode",       # ссылки «[source]»
    "sphinx.ext.intersphinx",    # ссылки на numpy, matplotlib docs
    "sphinx_autodoc_typehints",  # типы из аннотаций → документация
]

# -- napoleon: Google-стиль -----------------------------------------------
napoleon_google_docstring = True
napoleon_numpy_docstring = False
napoleon_include_init_with_doc = True
napoleon_attr_annotations = True

# -- autodoc --------------------------------------------------------------
autodoc_default_options = {
    "members": True,
    "undoc-members": False,      # пропускать без docstring
    "show-inheritance": True,
}
autodoc_typehints = "description"   # типы в секцию Parameters/Returns
autodoc_typehints_format = "short"  # np.ndarray вместо numpy.ndarray

# -- intersphinx ----------------------------------------------------------
intersphinx_mapping = {
    "python": ("https://docs.python.org/3", None),
    "numpy":  ("https://numpy.org/doc/stable", None),
    "matplotlib": ("https://matplotlib.org/stable", None),
}

# -- Тема -----------------------------------------------------------------
html_theme = "furo"
html_static_path = ["_static"]
