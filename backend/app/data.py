from __future__ import annotations

import json
import pathlib
from functools import lru_cache
from typing import Any

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
ASSESSMENT_DATA_PATH = REPO_ROOT / "data" / "actual" / "assessment_data.json"
SOURCES_DATA_PATH = REPO_ROOT / "data" / "sources.json"


@lru_cache(maxsize=1)
def load_assessment_data() -> dict[str, Any]:
    if not ASSESSMENT_DATA_PATH.exists():
        raise FileNotFoundError(
            f"Missing {ASSESSMENT_DATA_PATH}. Run `python ml/build_actual_data.py` first."
        )
    with open(ASSESSMENT_DATA_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


@lru_cache(maxsize=1)
def load_sources_data() -> dict[str, Any]:
    if not SOURCES_DATA_PATH.exists():
        raise FileNotFoundError(
            f"Missing {SOURCES_DATA_PATH}. Run `python ml/build_actual_data.py` first."
        )
    with open(SOURCES_DATA_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def clear_data_caches() -> None:
    load_assessment_data.cache_clear()
    load_sources_data.cache_clear()


def get_zones() -> list[dict[str, Any]]:
    return list(load_assessment_data().get("zones", []))


def get_humaid_model() -> dict[str, Any]:
    return dict(load_assessment_data().get("humaid_model", {}))


def get_onnx_summary() -> dict[str, Any]:
    return dict(load_assessment_data().get("onnx_damage_spotter", {}))


def get_default_weights() -> dict[str, float]:
    w = load_assessment_data().get("default_weights", {})
    return {
        "imagery": float(w.get("imagery", 0.50)),
        "text": float(w.get("text", 0.30)),
        "context": float(w.get("context", 0.20)),
    }


def get_disclaimers() -> dict[str, Any]:
    return dict(load_assessment_data().get("disclaimers", {}))
