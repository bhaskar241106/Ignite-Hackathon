from __future__ import annotations

import re
from dataclasses import dataclass, field

UUID_RE = re.compile(
    r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b",
    re.IGNORECASE,
)

FOLLOWUP_RE = re.compile(r"\b(first one|that incident|this incident|above incident)\b", re.IGNORECASE)


@dataclass
class QueryUnderstandingResult:
    intent: str
    incident_id: str | None = None
    keywords: list[str] = field(default_factory=list)
    is_empty: bool = False
    needs_clarification: bool = False
    clarification_prompt: str | None = None


def understand_query(
    question: str,
    context_incident_id: str | None = None,
    last_incident_ids: list[str] | None = None,
) -> QueryUnderstandingResult:
    q = (question or "").strip()
    if not q:
        return QueryUnderstandingResult(
            intent="empty_query",
            is_empty=True,
            needs_clarification=True,
            clarification_prompt="Please enter an operational question about TRINETRA incidents, evidence, satellite data, exposure, or assessments.",
        )

    lower = q.lower()
    uuid_match = UUID_RE.search(q)
    resolved_incident_id = uuid_match.group(0) if uuid_match else None

    if not resolved_incident_id and FOLLOWUP_RE.search(q):
        if last_incident_ids and len(last_incident_ids) > 0:
            resolved_incident_id = last_incident_ids[0]
        elif context_incident_id:
            resolved_incident_id = context_incident_id
    elif not resolved_incident_id and context_incident_id:
        resolved_incident_id = context_incident_id

    if any(k in lower for k in ("conflict", "disagree", "contradict")):
        intent = "conflict_detection"
    elif any(k in lower for k in ("satellite", "sentinel", "ndwi", "mndwi", "imagery", "water extent")):
        intent = "satellite_intelligence"
    elif any(k in lower for k in ("population", "exposure", "hospital", "facility", "facilities", "road", "building")):
        intent = "geographical_exposure"
    elif any(k in lower for k in ("priority", "critical", "confidence", "assessment", "why is")):
        intent = "assessment_explanation"
    elif any(k in lower for k in ("verify", "verification", "missing", "what should officers")):
        intent = "verification_recommendations"
    elif any(k in lower for k in ("compare", "comparison")):
        intent = "incident_comparison"
    elif any(k in lower for k in ("summarise", "summarize", "summary", "situation")):
        intent = "situation_summary"
    elif any(k in lower for k in ("incident", "flood", "road", "bridge", "landslide", "recent", "updated")):
        intent = "incident_discovery"
    else:
        intent = "unsupported"

    keywords = [w for w in ("flood", "road", "bridge", "landslide", "critical", "high") if w in lower]

    return QueryUnderstandingResult(
        intent=intent,
        incident_id=resolved_incident_id,
        keywords=keywords,
    )
