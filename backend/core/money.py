"""Montants en millimes entiers (1 DT = 1000 millimes). Jamais de float."""


def percent_of(amount_millimes: int, percent: int) -> int:
    """Pourcentage arrondi à l'inférieur (au millime)."""
    if amount_millimes < 0 or not 0 <= percent <= 100:
        raise ValueError("montant ou pourcentage invalide")
    return (amount_millimes * percent) // 100


def format_tnd(millimes: int) -> str:
    """124000 -> '124,000 DT' (3 décimales, virgule française)."""
    sign = "-" if millimes < 0 else ""
    m = abs(int(millimes))
    return f"{sign}{m // 1000},{m % 1000:03d} DT"
