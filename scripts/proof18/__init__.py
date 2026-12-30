"""Read-only historical evidence audit. No training, solver updates or export."""

from .archive import Archive
from .bindings import verify, verify_games

__all__ = ["Archive", "verify", "verify_games"]
