from __future__ import annotations

import hashlib
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any


@dataclass
class EvidenceItemInput:
    evidence_id: str
    modality: str  # 'satellite' | 'image' | 'field_observation' | 'text' | 'geospatial'
    source: str
    acquired_at: str | None
    checksum_sha256: str | None = None
    text_content: str | None = None
    indicates_hazard: bool | None = None  # True = hazard/water present, False = dry/no hazard, None = context
    reliability_weight: float = 0.7
    latitude: float | None = None
    longitude: float | None = None
    gps_accuracy_m: float | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass
class FusionConflict:
    evidence_a_id: str
    evidence_b_id: str
    conflict_type: str
    description: str


@dataclass
class FusionResult:
    unique_evidence: list[EvidenceItemInput]
    duplicate_evidence_ids: list[str]
    conflicts: list[FusionConflict]
    stale_evidence_ids: list[str]
    modalities_present: list[str]
    missing_modalities: list[str]
    corroborated_hazard: bool | None


EXPECTED_CORE_MODALITIES = {"satellite", "image", "field_observation", "geospatial"}


def fuse_evidence(
    items: list[EvidenceItemInput],
    reference_time_iso: str,
    stale_threshold_hours: float = 72.0,
) -> FusionResult:
    """
    Deduplicates identical photographs/text by checksum/hash without merging
    genuinely distinct reports, detects stale observations, and preserves
    conflicting evidence (e.g., satellite water vs. field officer dry report).
    """
    seen_checksums: set[str] = set()
    seen_text_hashes: set[str] = set()
    unique: list[EvidenceItemInput] = []
    duplicates: list[str] = []
    stale_ids: list[str] = []

    ref_dt = datetime.fromisoformat(reference_time_iso.replace("Z", "+00:00"))

    for item in items:
        if item.checksum_sha256:
            if item.checksum_sha256 in seen_checksums:
                duplicates.append(item.evidence_id)
                continue
            seen_checksums.add(item.checksum_sha256)
        elif item.text_content and item.modality == "text":
            th = hashlib.sha256(item.text_content.strip().lower().encode("utf-8")).hexdigest()
            if th in seen_text_hashes:
                duplicates.append(item.evidence_id)
                continue
            seen_text_hashes.add(th)

        if item.acquired_at:
            try:
                acq_dt = datetime.fromisoformat(item.acquired_at.replace("Z", "+00:00"))
                age_hours = abs((ref_dt - acq_dt).total_seconds()) / 3600.0
                if age_hours > stale_threshold_hours:
                    stale_ids.append(item.evidence_id)
            except ValueError:
                pass

        unique.append(item)

    positives = [e for e in unique if e.indicates_hazard is True]
    negatives = [e for e in unique if e.indicates_hazard is False]

    conflicts: list[FusionConflict] = []
    if positives and negatives:
        for pos in positives:
            for neg in negatives:
                conflicts.append(
                    FusionConflict(
                        evidence_a_id=pos.evidence_id,
                        evidence_b_id=neg.evidence_id,
                        conflict_type="hazard_presence_disagreement",
                        description=(
                            f"{pos.modality} ({pos.source}) indicates hazard/water present, "
                            f"while {neg.modality} ({neg.source}) indicates dry/no hazard."
                        ),
                    )
                )

    present_modalities = sorted({e.modality for e in unique})
    missing_modalities = sorted(EXPECTED_CORE_MODALITIES - set(present_modalities))

    if positives and not negatives:
        corroborated = True
    elif negatives and not positives:
        corroborated = False
    else:
        corroborated = None

    return FusionResult(
        unique_evidence=unique,
        duplicate_evidence_ids=duplicates,
        conflicts=conflicts,
        stale_evidence_ids=stale_ids,
        modalities_present=present_modalities,
        missing_modalities=missing_modalities,
        corroborated_hazard=corroborated,
    )
