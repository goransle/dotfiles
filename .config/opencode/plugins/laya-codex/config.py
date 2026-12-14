"""Validated environment settings for the Laya Codex adapter."""

from collections.abc import Mapping
from dataclasses import dataclass
import math
import os
from pathlib import Path
import re


class ConfigurationError(ValueError):
    """Invalid configuration, reported without private input values."""


@dataclass(frozen=True)
class Settings:
    python: Path
    model_dir: Path
    mode: str
    min_safe: float
    timeout_seconds: int


def _path(value: str, *, executable: bool) -> Path:
    code = "python_invalid" if executable else "model_dir_invalid"
    if not value or "\x00" in value:
        raise ConfigurationError(code)
    try:
        path = Path(value)
        valid = path.is_absolute() and (
            path.is_file() and os.access(path, os.X_OK)
            if executable else path.is_dir()
        )
    except (OSError, ValueError, RuntimeError):
        raise ConfigurationError(code) from None
    if not valid:
        raise ConfigurationError(code)
    return path


def load_settings(env: Mapping[str, str] | None = None) -> Settings:
    """Parse explicit paths and fail closed on invalid environment values."""
    source = os.environ if env is None else env
    python = _path(source.get("LAYA_PYTHON", ""), executable=True)
    model_dir = _path(source.get("LAYA_MODEL_DIR", ""), executable=False)

    mode = source.get("LAYA_MODE", "shadow")
    if mode not in ("shadow", "auto"):
        raise ConfigurationError("mode_invalid")

    raw_min_safe = source.get("LAYA_MIN_SAFE", "0.8")
    if not re.fullmatch(r"[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?", raw_min_safe):
        raise ConfigurationError("min_safe_invalid")
    try:
        min_safe = float(raw_min_safe)
    except ValueError:
        raise ConfigurationError("min_safe_invalid") from None
    if not math.isfinite(min_safe) or not 0.5 < min_safe <= 1:
        raise ConfigurationError("min_safe_invalid")

    raw_timeout = source.get("LAYA_TIMEOUT_SECONDS", "15")
    if not re.fullmatch(r"[0-9]+", raw_timeout):
        raise ConfigurationError("timeout_invalid")
    try:
        timeout_seconds = int(raw_timeout)
    except ValueError:
        raise ConfigurationError("timeout_invalid") from None
    if not 1 <= timeout_seconds <= 30:
        raise ConfigurationError("timeout_invalid")

    return Settings(python, model_dir, mode, min_safe, timeout_seconds)
