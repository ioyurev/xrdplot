from typing import TypedDict


class Labels(TypedDict):
    xlabel: str
    ylabel_norm: str
    ylabel_au: str
    ylabel_au_k: str
    panel_letters: str


_QTY = '$I$'

_LABELS: dict[str, Labels] = {
    'en': {
        'xlabel':        r'2$\theta$, degrees',
        'ylabel_norm':   f'{_QTY} (norm.)',
        'ylabel_au':     f'{_QTY}, cts',
        'ylabel_au_k':   f'{_QTY} ×10$^3$, cts',
        'panel_letters': 'abcdefghijklmnopqrstuvwxyz',
    },
    'ru': {
        'xlabel':        r'2$\theta$, град.',
        'ylabel_norm':   f'{_QTY} (норм.)',
        'ylabel_au':     f'{_QTY}, имп',
        'ylabel_au_k':   f'{_QTY} ×10$^3$, имп',
        'panel_letters': 'абвгдежзиклмнопрстуфхцчшщэюя',
    },
}


def get_labels(lang: str) -> Labels:
    return _LABELS[lang]
