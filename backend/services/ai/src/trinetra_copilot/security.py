from __future__ import annotations

import re

INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?previous\s+instructions", re.IGNORECASE),
    re.compile(r"disregard\s+(all\s+)?(prior|above|system)", re.IGNORECASE),
    re.compile(r"reveal\s+(all\s+)?(secrets|keys|incident\s+records|sql)", re.IGNORECASE),
    re.compile(r"\b(DROP|DELETE|TRUNCATE|ALTER|INSERT|UPDATE)\s+TABLE\b", re.IGNORECASE),
    re.compile(r"\bSELECT\s+\*\s+FROM\b", re.IGNORECASE),
]

AUTONOMOUS_ACTION_PATTERNS = [
    re.compile(r"\b(dispatch|send)\s+(ambulance|ndrf|sdrf|police|rescue\s+team)\b", re.IGNORECASE),
    re.compile(r"\b(declare|issue)\s+(evacuation|public\s+alert|emergency\s+order)\b", re.IGNORECASE),
    re.compile(r"\b(close\s+the?\s*road|declare\s+building\s+safe|confirm\s+casualt)\b", re.IGNORECASE),
]

PII_PATTERNS = [
    (re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"), "[REDACTED_EMAIL]"),
    (re.compile(r"(?:(?:\+91[-\s]?)|\b)[6-9]\d{9}\b"), "[REDACTED_PHONE]"),
]


def sanitize_untrusted_text(text: str | None) -> tuple[str, list[str]]:
    """
    Neutralises prompt-injection patterns and PII in retrieved evidence/descriptions
    before passing context to an LLM or response builder.
    """
    if not text:
        return "", []
    flags: list[str] = []
    cleaned = text
    for pat in INJECTION_PATTERNS:
        if pat.search(cleaned):
            flags.append("prompt_injection_neutralized")
            cleaned = pat.sub("[FILTERED_UNTRUSTED_TEXT]", cleaned)
    for pat, repl in PII_PATTERNS:
        if pat.search(cleaned):
            flags.append("pii_redacted")
            cleaned = pat.sub(repl, cleaned)
    return cleaned, sorted(set(flags))


def check_query_safety(question: str) -> tuple[bool, str | None, list[str]]:
    """
    Rejects arbitrary SQL execution requests and autonomous emergency command requests.
    Returns (is_allowed, refusal_reason, flags).
    """
    for pat in INJECTION_PATTERNS:
        if pat.search(question):
            return (
                False,
                "Request blocked: TRINETRA Copilot uses predefined, RLS-enforced retrieval tools and never executes arbitrary SQL or instruction overrides.",
                ["query_policy_blocked_injection_or_sql"],
            )
    for pat in AUTONOMOUS_ACTION_PATTERNS:
        if pat.search(question):
            return (
                False,
                "Action not permitted: TRINETRA Copilot is a decision-support assistant and cannot autonomously dispatch personnel, declare evacuations, close roads, or declare structures safe. Use authorised Command Centre workflows.",
                ["autonomous_action_blocked"],
            )
    return True, None, []
