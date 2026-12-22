from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from .fusion_engine import FusionResult


@dataclass
class ConfidenceAssessment:
    confidence_score: float | None
    confidence_category: str  # 'high' | 'moderate' | 'low' | 'insufficient_evidence'
    data_completeness: float
    uncertainty_factors: list[str]
    confidence_breakdown: dict[str, Any] = field(default_factory=dict)
    is_calibrated_probability: bool = False


def calculate_confidence(fusion: FusionResult) -> ConfidenceAssessment:
    """
    Calculates evidence confidence strictly separately from hazard severity,
    exposure, access difficulty, and response priority.
    Does not claim statistically calibrated probabilities (is_calibrated_probability=False).
    """
    n_unique = len(fusion.unique_evidence)
    completeness = round(min(1.0, len(fusion.modalities_present) / 4.0), 3)

    if n_unique == 0:
        return ConfidenceAssessment(
            confidence_score=None,
            confidence_category="insufficient_evidence",
            data_completeness=0.0,
            uncertainty_factors=["No evidence records supplied."],
            confidence_breakdown={
                "evidence_quality": 0.0,
                "evidence_freshness": 0.0,
                "geographic_precision": 0.0,
                "independent_corroboration": {"modalities_count": 0, "corroborated": False},
                "contradictory_evidence": {"conflict_count": 0, "penalty": 0.0},
                "missing_evidence": {"completeness": 0.0, "missing_modalities": fusion.missing_modalities},
            },
            is_calibrated_probability=False,
        )

    avg_rel = sum(e.reliability_weight for e in fusion.unique_evidence) / n_unique
    stale_ratio = len(fusion.stale_evidence_ids) / n_unique
    freshness = round(max(0.0, 1.0 - stale_ratio), 3)

    geo_precise_count = sum(
        1
        for e in fusion.unique_evidence
        if e.latitude is not None
        and e.longitude is not None
        and (e.gps_accuracy_m is None or e.gps_accuracy_m <= 100.0)
    )
    geo_precision = round(geo_precise_count / n_unique, 3)

    corroborated = len(fusion.modalities_present) >= 2
    corroboration_bonus = 0.15 if corroborated else 0.0
    conflict_penalty = min(0.35, 0.20 * len(fusion.conflicts))
    stale_penalty = min(0.20, 0.10 * len(fusion.stale_evidence_ids))

    score = max(
        0.0,
        min(
            1.0,
            avg_rel * 0.55
            + completeness * 0.20
            + geo_precision * 0.15
            + corroboration_bonus
            - conflict_penalty
            - stale_penalty,
        ),
    )
    score = round(score, 3)

    uncertainty: list[str] = []
    if fusion.missing_modalities:
        uncertainty.append(f"Missing modalities: {', '.join(fusion.missing_modalities)}")
    if geo_precision < 1.0:
        uncertainty.append(
            f"Geographic precision limited ({geo_precise_count}/{n_unique} observations have <=100m coordinates)."
        )
    if fusion.conflicts:
        uncertainty.append(f"{len(fusion.conflicts)} conflicting evidence pair(s) require human review.")
    if fusion.stale_evidence_ids:
        uncertainty.append(f"{len(fusion.stale_evidence_ids)} observation(s) exceed 72h freshness threshold.")

    if score >= 0.75 and not fusion.conflicts:
        cat = "high"
    elif score >= 0.45:
        cat = "moderate"
    else:
        cat = "low"

    return ConfidenceAssessment(
        confidence_score=score,
        confidence_category=cat,
        data_completeness=completeness,
        uncertainty_factors=uncertainty,
        confidence_breakdown={
            "evidence_quality": round(avg_rel, 3),
            "evidence_freshness": freshness,
            "geographic_precision": geo_precision,
            "independent_corroboration": {
                "modalities_count": len(fusion.modalities_present),
                "corroborated": corroborated,
                "bonus": corroboration_bonus,
            },
            "contradictory_evidence": {
                "conflict_count": len(fusion.conflicts),
                "penalty": conflict_penalty,
            },
            "missing_evidence": {
                "completeness": completeness,
                "missing_modalities": fusion.missing_modalities,
            },
        },
        is_calibrated_probability=False,
    )
