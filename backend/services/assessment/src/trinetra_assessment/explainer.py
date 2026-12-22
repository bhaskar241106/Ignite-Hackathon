from __future__ import annotations

from dataclasses import dataclass

from .confidence import ConfidenceAssessment
from .fusion_engine import FusionResult
from .priority import PriorityResult


@dataclass
class AssessmentExplanation:
    assessment_headline: str
    supporting_observations: list[str]
    contradictory_observations: list[str]
    uncertainty: list[str]
    recommended_verification: list[str]


def build_grounded_explanation(
    disaster_type: str,
    fusion: FusionResult,
    confidence: ConfidenceAssessment,
    priority: PriorityResult,
) -> AssessmentExplanation:
    supporting = [
        f"[{e.evidence_id}] {e.modality} ({e.source})"
        for e in fusion.unique_evidence
        if e.indicates_hazard is not False
    ]
    contradictory = [c.description for c in fusion.conflicts]
    uncertainty = list(confidence.uncertainty_factors)
    uncertainty.append(
        "Geospatial building/population figures represent estimated exposure, not confirmed damage or live headcounts."
    )

    recommendations = []
    if fusion.conflicts:
        recommendations.append("Resolve conflicting observations via authorised field verification.")
    if "field_observation" in fusion.missing_modalities:
        recommendations.append("Request updated ground-level field officer observation.")
    if priority.access_difficulty_norm >= 0.5:
        recommendations.append("Verify road accessibility and critical facility operational status.")
    if not recommendations:
        recommendations.append("Review evidence provenance and confirm priority ranking.")

    return AssessmentExplanation(
        assessment_headline=f"Potential {disaster_type.replace('_', ' ')} impact — Priority: {priority.priority_category} (Confidence: {confidence.confidence_category})",
        supporting_observations=supporting,
        contradictory_observations=contradictory,
        uncertainty=uncertainty,
        recommended_verification=recommendations,
    )
