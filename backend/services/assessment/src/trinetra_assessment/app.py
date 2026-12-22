from __future__ import annotations

from datetime import datetime, timezone
from fastapi import FastAPI
from pydantic import BaseModel

from .confidence import calculate_confidence
from .explainer import build_grounded_explanation
from .fusion_engine import EvidenceItemInput, fuse_evidence
from .priority import PriorityWeights, calculate_priority

app = FastAPI(title="TRINETRA Multimodal AI Assessment Service", version="0.2.0")


class EvidencePayload(BaseModel):
    evidence_id: str
    modality: str
    source: str
    acquired_at: str | None = None
    checksum_sha256: str | None = None
    text_content: str | None = None
    indicates_hazard: bool | None = None
    reliability_weight: float = 0.7
    latitude: float | None = None
    longitude: float | None = None
    gps_accuracy_m: float | None = None


class AssessRequest(BaseModel):
    disaster_type: str = "flooding"
    evidence: list[EvidencePayload]
    human_exposure_score: float | None = None
    infrastructure_exposure_score: float | None = None
    hazard_severity_score: float | None = None
    access_difficulty_score: float | None = None
    input_scale: str = "0_100"


@app.get("/health")
def health():
    return {"ok": True, "service": "trinetra-assessment", "algorithm_version": "0.2.0"}


@app.post("/assess")
def run_assessment(req: AssessRequest):
    now_iso = datetime.now(timezone.utc).isoformat()
    items = [EvidenceItemInput(**e.model_dump()) for e in req.evidence]
    fusion = fuse_evidence(items, now_iso)
    conf = calculate_confidence(fusion)
    prio = calculate_priority(
        req.human_exposure_score,
        req.infrastructure_exposure_score,
        req.hazard_severity_score,
        req.access_difficulty_score,
        has_sufficient_inputs=len(fusion.unique_evidence) > 0,
        weights=PriorityWeights(),
        input_scale=req.input_scale,
    )
    exp = build_grounded_explanation(req.disaster_type, fusion, conf, prio)
    return {
        "ok": True,
        "fusion": {
            "unique_count": len(fusion.unique_evidence),
            "duplicate_ids": fusion.duplicate_evidence_ids,
            "conflicts": [c.__dict__ for c in fusion.conflicts],
            "missing_modalities": fusion.missing_modalities,
        },
        "confidence": conf.__dict__,
        "priority": {
            "human_exposure_score": prio.human_exposure_score,
            "infrastructure_exposure_score": prio.infrastructure_exposure_score,
            "hazard_severity_score": prio.hazard_severity_score,
            "access_difficulty_score": prio.access_difficulty_score,
            "priority_score_100": prio.priority_score_100,
            "composite_priority_score": prio.composite_priority_score,
            "priority_category": prio.priority_category,
            "missing_factors": prio.missing_factors,
            "factor_contributions": [fc.__dict__ for fc in prio.factor_contributions],
            "weights_used": prio.weights_used.to_dict(),
            "config_name": prio.weights_used.config_name,
            "scoring_methodology": prio.scoring_methodology,
            "urgency_note": prio.urgency_note,
        },
        "explanation": exp.__dict__,
    }
