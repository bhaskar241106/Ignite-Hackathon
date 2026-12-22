from __future__ import annotations

import re
from dataclasses import dataclass, field

DISASTER_KEYWORDS: dict[str, list[str]] = {
    "flooding": ["flood", "inundat", "submerg", "waterlog", "overflow", "breach"],
    "road_blockage": ["road block", "cut off", "washed away", "impassable", "traffic halt"],
    "bridge_damage": ["bridge", "culvert", "abutment", "collapse"],
    "building_damage": ["building", "wall collapse", "roof", "house damaged"],
    "landslide": ["landslide", "mudslide", "slope failure", "rockfall"],
    "rescue_requirement": ["rescue", "stranded", "trapped", "evacuat", "boat"],
    "medical_emergency": ["medical", "injured", "casualty", "ambulance", "hospital"],
}

SEVERITY_KEYWORDS: dict[str, list[str]] = {
    "critical": ["critical", "stranded", "trapped", "collapsed", "life-threatening", "urgent rescue"],
    "high": ["submerged", "washed away", "breach", "major", "severe"],
    "moderate": ["waterlogged", "partially", "blocked", "moderate"],
    "low": ["minor", "receding", "low"],
}


@dataclass
class TextAnalysisResult:
    detected_disaster_types: list[str]
    severity_indicators: list[str]
    infrastructure_references: list[str]
    human_impact_statements: list[str]
    access_difficulties: list[str]
    missing_information: list[str]
    language_detected: str
    telugu_supported: bool
    confidence_score: float
    limitations: list[str] = field(default_factory=list)


def analyze_incident_text(text: str) -> TextAnalysisResult:
    """
    Deterministic rule-based NLP extractor for English incident descriptions and field reports.
    Explicitly reports Telugu as unsupported until a tested multilingual model is configured.
    """
    cleaned = (text or "").strip()
    if not cleaned:
        return TextAnalysisResult(
            detected_disaster_types=[],
            severity_indicators=[],
            infrastructure_references=[],
            human_impact_statements=[],
            access_difficulties=[],
            missing_information=["Empty text description; no narrative context provided."],
            language_detected="unknown",
            telugu_supported=False,
            confidence_score=0.0,
            limitations=["No text input supplied."],
        )

    # Detect Telugu Unicode block (U+0C00–U+0C7F) honestly
    has_telugu = bool(re.search(r"[\u0C00-\u0C7F]", cleaned))
    if has_telugu:
        return TextAnalysisResult(
            detected_disaster_types=[],
            severity_indicators=[],
            infrastructure_references=[],
            human_impact_statements=[],
            access_difficulties=[],
            missing_information=["Telugu text requires a validated multilingual NLP model (not yet loaded)."],
            language_detected="te",
            telugu_supported=False,
            confidence_score=0.0,
            limitations=["Telugu NLP extraction is not supported by the current English rule-based extractor."],
        )

    lower = cleaned.lower()
    detected_types = [
        dtype for dtype, kws in DISASTER_KEYWORDS.items() if any(kw in lower for kw in kws)
    ]
    sev_inds = [
        sev for sev, kws in SEVERITY_KEYWORDS.items() if any(kw in lower for kw in kws)
    ]

    infra_refs = [
        term for term in ["road", "bridge", "culvert", "hospital", "school", "embankment", "power", "shelter"]
        if term in lower
    ]
    access_diffs = [
        term for term in ["blocked", "submerged", "washed away", "impassable", "cut off", "stranded"]
        if term in lower
    ]
    human_impact = [
        m.group(0)
        for m in re.finditer(r"\b\d+\s+(?:people|persons|families|villagers|residents)\b", lower)
    ]

    missing: list[str] = []
    if not infra_refs:
        missing.append("No specific infrastructure reference mentioned in text.")
    if not human_impact:
        missing.append("No human exposure count mentioned in text.")

    return TextAnalysisResult(
        detected_disaster_types=detected_types,
        severity_indicators=sev_inds,
        infrastructure_references=infra_refs,
        human_impact_statements=human_impact,
        access_difficulties=access_diffs,
        missing_information=missing,
        language_detected="en",
        telugu_supported=False,
        confidence_score=0.65 if detected_types else 0.3,
        limitations=[
            "Deterministic keyword extractor (English only); unverified text remains officer/eyewitness-reported, not confirmed fact."
        ],
    )
