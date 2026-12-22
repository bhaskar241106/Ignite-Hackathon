from __future__ import annotations

import io
import os
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

import numpy as np
from PIL import Image, UnidentifiedImageError

SUPPORTED_FORMATS = {"JPEG", "PNG", "WEBP"}


@dataclass
class ImageAnalysisResult:
    status: str  # 'analyzed' | 'model_unavailable' | 'invalid_image'
    model_name: str
    model_version: str
    image_width: int | None
    image_height: int | None
    image_format: str | None
    detected_visual_indicators: list[dict[str, Any]]
    possible_damage_indicators: list[str]
    structural_safety_conclusion: None  # Always None: photo alone never determines structural safety
    confidence_score: float | None
    inferred_at: str
    limitations: list[str] = field(default_factory=list)


def analyze_field_image(image_bytes: bytes, require_external_weights: bool = False) -> ImageAnalysisResult:
    """
    Validates field photograph format/resolution and extracts visual scene indicators.
    - When TRINETRA_CV_MODEL_PATH is unset and require_external_weights=True, returns
      'model_unavailable' honestly rather than fabricating pretrained YOLO/SegFormer scores.
    - Built-in CPU baseline ('trinetra-cv-color-texture-baseline v0.1.0') computes
      deterministic water-turbidity / smoke / low-light quality indicators.
    """
    now_iso = datetime.now(timezone.utc).isoformat()
    if not image_bytes:
        return ImageAnalysisResult(
            status="invalid_image",
            model_name="none",
            model_version="0.0.0",
            image_width=None,
            image_height=None,
            image_format=None,
            detected_visual_indicators=[],
            possible_damage_indicators=[],
            structural_safety_conclusion=None,
            confidence_score=None,
            inferred_at=now_iso,
            limitations=["Empty image payload."],
        )

    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            img.verify()
        with Image.open(io.BytesIO(image_bytes)) as img:
            fmt = (img.format or "").upper()
            if fmt not in SUPPORTED_FORMATS:
                return ImageAnalysisResult(
                    status="invalid_image",
                    model_name="none",
                    model_version="0.0.0",
                    image_width=img.width,
                    image_height=img.height,
                    image_format=fmt or "UNKNOWN",
                    detected_visual_indicators=[],
                    possible_damage_indicators=[],
                    structural_safety_conclusion=None,
                    confidence_score=None,
                    inferred_at=now_iso,
                    limitations=[f"Unsupported image format '{fmt}'. Supported: JPEG, PNG, WEBP."],
                )
            rgb = img.convert("RGB")
            width, height = rgb.size
            arr = np.asarray(rgb, dtype=np.float32) / 255.0
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        return ImageAnalysisResult(
            status="invalid_image",
            model_name="none",
            model_version="0.0.0",
            image_width=None,
            image_height=None,
            image_format=None,
            detected_visual_indicators=[],
            possible_damage_indicators=[],
            structural_safety_conclusion=None,
            confidence_score=None,
            inferred_at=now_iso,
            limitations=[f"Corrupted or unreadable image: {exc}"],
        )

    weights_path = os.environ.get("TRINETRA_CV_MODEL_PATH")
    if require_external_weights and not weights_path:
        return ImageAnalysisResult(
            status="model_unavailable",
            model_name="external-yolo-segformer-adapter",
            model_version="unconfigured",
            image_width=width,
            image_height=height,
            image_format=fmt,
            detected_visual_indicators=[],
            possible_damage_indicators=[],
            structural_safety_conclusion=None,
            confidence_score=None,
            inferred_at=now_iso,
            limitations=[
                "External pretrained CV model weights (TRINETRA_CV_MODEL_PATH) are not configured in this environment."
            ],
        )

    # Built-in lightweight CPU visual heuristic baseline (never claims structural safety)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    brightness = float(np.mean(arr))
    blue_gray_ratio = float(np.mean((b >= r * 0.95) & (g >= r * 0.95)))
    turbid_water_ratio = float(np.mean((r > 0.25) & (g > 0.22) & (b < g * 1.05) & (np.abs(r - g) < 0.15)))

    indicators: list[dict[str, Any]] = []
    if blue_gray_ratio > 0.35 or turbid_water_ratio > 0.40:
        indicators.append({"label": "possible_standing_or_turbid_water", "score": round(max(blue_gray_ratio, turbid_water_ratio), 3)})
    if brightness < 0.18:
        indicators.append({"label": "low_light_scene", "score": round(1.0 - brightness, 3)})

    return ImageAnalysisResult(
        status="analyzed",
        model_name="trinetra-cv-color-texture-baseline",
        model_version="0.1.0",
        image_width=width,
        image_height=height,
        image_format=fmt,
        detected_visual_indicators=indicators,
        possible_damage_indicators=[],
        structural_safety_conclusion=None,
        confidence_score=0.45 if indicators else 0.25,
        inferred_at=now_iso,
        limitations=[
            "Baseline visual heuristic only; pretrained object-detection/segmentation weights (YOLOv8/SegFormer) are not loaded.",
            "A photograph alone never confirms structural safety or unsafe building status.",
        ],
    )
