import io
from PIL import Image

from trinetra_assessment.confidence import calculate_confidence
from trinetra_assessment.explainer import build_grounded_explanation
from trinetra_assessment.fusion_engine import EvidenceItemInput, fuse_evidence
from trinetra_assessment.image_analyzer import analyze_field_image
from trinetra_assessment.priority import (
    PriorityWeights,
    calculate_priority,
    normalize_factor_0_100,
)
from trinetra_assessment.text_analyzer import analyze_incident_text


def _make_png_bytes(rgb: tuple[int, int, int]) -> bytes:
    img = Image.new("RGB", (32, 32), color=rgb)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_image_analyzer_valid_corrupted_and_unavailable():
    valid_res = analyze_field_image(_make_png_bytes((60, 110, 150)))
    assert valid_res.status == "analyzed"
    assert valid_res.structural_safety_conclusion is None  # Never declares safe/unsafe

    corrupted = analyze_field_image(b"not-an-image")
    assert corrupted.status == "invalid_image"

    unavailable = analyze_field_image(_make_png_bytes((60, 110, 150)), require_external_weights=True)
    assert unavailable.status == "model_unavailable"


def test_text_analyzer_english_empty_and_telugu():
    en = analyze_incident_text("Road submerged and bridge approach washed away; 45 people stranded.")
    assert "flooding" in en.detected_disaster_types
    assert "bridge" in en.infrastructure_references
    assert en.telugu_supported is False

    empty = analyze_incident_text("   ")
    assert empty.confidence_score == 0.0

    te = analyze_incident_text("వరద నీరు రోడ్డు పైకి వచ్చింది")
    assert te.language_detected == "te"
    assert te.telugu_supported is False


def test_priority_weights_formula_normalisation_and_missing_factors():
    # 1. Four approved weights sum to 100%
    w = PriorityWeights()
    w.validate()
    assert round(w.human_exposure + w.infrastructure_exposure + w.hazard_severity + w.access_difficulty, 4) == 1.0
    assert (w.human_exposure, w.infrastructure_exposure, w.hazard_severity, w.access_difficulty) == (
        0.30,
        0.25,
        0.25,
        0.20,
    )

    # 2. Normalisation onto 0-100 scale and exact weighted contribution
    h = normalize_factor_0_100(800, 0, 1000)   # 80.0
    i = normalize_factor_0_100(70, 0, 100)     # 70.0
    z = normalize_factor_0_100(90, 0, 100)     # 90.0
    a = normalize_factor_0_100(60, 0, 100)     # 60.0
    prio = calculate_priority(h, i, z, a, input_scale="0_100")
    # (80*0.30) + (70*0.25) + (90*0.25) + (60*0.20) = 24 + 17.5 + 22.5 + 12 = 76.0
    assert prio.priority_score_100 == 76.0
    assert prio.composite_priority_score == 0.76
    assert prio.priority_category == "Critical"

    # 3. Access difficulty is explicitly represented and never replaced by urgency
    labels = [c.label for c in prio.factor_contributions]
    assert labels == ["Human exposure", "Infrastructure exposure", "Hazard severity", "Access difficulty"]
    assert "never replaces Access difficulty" in prio.urgency_note
    assert [c.weighted_contribution for c in prio.factor_contributions] == [24.0, 17.5, 22.5, 12.0]

    # 4. Missing evidence does NOT automatically produce zero risk
    partial_prio = calculate_priority(None, 80.0, 90.0, None, input_scale="0_100")
    assert partial_prio.missing_factors == ["human_exposure", "access_difficulty"]
    # (80*0.25 + 90*0.25) / (0.25 + 0.25) = 85.0, not (0 + 20 + 22.5 + 0 = 42.5)
    assert partial_prio.priority_score_100 == 85.0
    assert partial_prio.priority_category == "Critical"

    # Insufficient data is separate from ordinary Low priority
    insuff = calculate_priority(None, None, None, None, has_sufficient_inputs=False, input_scale="0_100")
    assert insuff.priority_category == "Insufficient information"
    assert insuff.priority_score_100 is None

    # 7. Historical configuration version remains identifiable
    v1_hist = PriorityWeights(config_name="trinetra_default_v1", version=1)
    hist_prio = calculate_priority(50.0, 50.0, 50.0, 50.0, weights=v1_hist, input_scale="0_100")
    assert hist_prio.weights_used.config_name == "trinetra_default_v1"
    assert hist_prio.weights_used.version == 1


def test_confidence_independence_from_severity_and_priority():
    # 5. High severity / low confidence remains possible (stale, conflicting, missing geo)
    conflict_items = [
        EvidenceItemInput("ev-1", "satellite", "Sentinel-1", "2026-12-10T08:00:00Z", indicates_hazard=True, reliability_weight=0.5),
        EvidenceItemInput("ev-2", "field_observation", "Officer", "2026-12-22T09:30:00Z", indicates_hazard=False, reliability_weight=0.6),
    ]
    fusion_low_conf = fuse_evidence(conflict_items, "2026-12-22T10:00:00Z")
    low_conf = calculate_confidence(fusion_low_conf)
    assert low_conf.confidence_category == "low"
    assert low_conf.is_calibrated_probability is False
    assert set(low_conf.confidence_breakdown.keys()) == {
        "evidence_quality",
        "evidence_freshness",
        "geographic_precision",
        "independent_corroboration",
        "contradictory_evidence",
        "missing_evidence",
    }
    high_sev_prio = calculate_priority(85.0, 80.0, 95.0, 75.0, input_scale="0_100")
    assert high_sev_prio.priority_category == "Critical"

    # 6. Low severity / high confidence remains possible (fresh, geo-precise, multi-modal, no conflicts)
    corroborated_items = [
        EvidenceItemInput("ev-a", "satellite", "Sentinel-2", "2026-12-22T09:00:00Z", indicates_hazard=False, reliability_weight=0.95, latitude=16.5, longitude=80.6, gps_accuracy_m=10.0),
        EvidenceItemInput("ev-b", "image", "Field Photo", "2026-12-22T09:15:00Z", indicates_hazard=False, reliability_weight=0.92, latitude=16.5, longitude=80.6, gps_accuracy_m=8.0),
        EvidenceItemInput("ev-c", "field_observation", "Officer", "2026-12-22T09:30:00Z", indicates_hazard=False, reliability_weight=0.95, latitude=16.5, longitude=80.6, gps_accuracy_m=5.0),
        EvidenceItemInput("ev-d", "geospatial", "WorldPop", "2026-12-22T09:30:00Z", indicates_hazard=None, reliability_weight=0.90, latitude=16.5, longitude=80.6, gps_accuracy_m=20.0),
    ]
    fusion_high_conf = fuse_evidence(corroborated_items, "2026-12-22T10:00:00Z")
    high_conf = calculate_confidence(fusion_high_conf)
    assert high_conf.confidence_category == "high"
    low_sev_prio = calculate_priority(10.0, 15.0, 10.0, 10.0, input_scale="0_100")
    assert low_sev_prio.priority_category == "Low"


def test_fusion_deduplication_conflicts_confidence_and_priority():
    items = [
        EvidenceItemInput("ev-1", "satellite", "Sentinel-1", "2026-12-22T08:00:00Z", indicates_hazard=True, reliability_weight=0.8),
        EvidenceItemInput("ev-2", "image", "Field Photo", "2026-12-22T09:00:00Z", checksum_sha256="same-sha", indicates_hazard=True, reliability_weight=0.7),
        EvidenceItemInput("ev-2-dup", "image", "Duplicate Photo", "2026-12-22T09:05:00Z", checksum_sha256="same-sha", indicates_hazard=True, reliability_weight=0.7),
        EvidenceItemInput("ev-3", "field_observation", "Officer", "2026-12-22T09:30:00Z", indicates_hazard=False, reliability_weight=0.85),
    ]
    fusion = fuse_evidence(items, "2026-12-22T10:00:00Z")
    assert len(fusion.unique_evidence) == 3
    assert fusion.duplicate_evidence_ids == ["ev-2-dup"]
    assert len(fusion.conflicts) == 2

    conf = calculate_confidence(fusion)
    assert conf.confidence_category in ("low", "moderate")
    assert any("conflicting" in u for u in conf.uncertainty_factors)

    prio = calculate_priority(0.8, 0.7, 0.9, 0.6, has_sufficient_inputs=True)
    assert prio.priority_category == "Critical"
    assert prio.composite_priority_score == 0.76

    empty_fusion = fuse_evidence([], "2026-12-22T10:00:00Z")
    empty_conf = calculate_confidence(empty_fusion)
    assert empty_conf.confidence_category == "insufficient_evidence"

    exp = build_grounded_explanation("flooding", fusion, conf, prio)
    assert len(exp.contradictory_observations) == 2
