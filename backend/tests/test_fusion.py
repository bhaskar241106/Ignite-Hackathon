from __future__ import annotations

import csv
import io
import json

from fastapi.testclient import TestClient

from backend.app.fusion import app

client = TestClient(app)


def test_ranking_defaults_contributions_and_disagreement():
    resp = client.post("/api/ranking", json={})
    assert resp.status_code == 200
    body = resp.json()
    assert body["ok"] is True
    assert body["total_zones"] == 8
    assert body["filtered_zones"] == 8
    assert body["normalized_weights"] == {"imagery": 0.5, "text": 0.3, "context": 0.2}

    zones = body["zones"]
    # Sorted descending by rank_score
    rank_scores = [z["rank_score"] for z in zones]
    assert rank_scores == sorted(rank_scores, reverse=True)

    for z in zones:
        assert z["is_calibrated_probability"] is False
        contrib_sum = round(
            z["contributions"]["imagery"]
            + z["contributions"]["text"]
            + z["contributions"]["context"],
            6,
        )
        assert abs(contrib_sum - z["priority"]) <= 1e-5

        delta = abs(z["scores"]["imagery"] - z["scores"]["text"])
        if delta > 0.35:
            assert z["disagreement"]["flagged"] is True
            assert z["disagreement"]["status"] == "VERIFY FIRST"
            assert abs(z["rank_score"] - round(z["priority"] * 0.82, 6)) <= 1e-5
            assert "VERIFY FIRST" in z["explanation"]
        else:
            assert z["disagreement"]["flagged"] is False
            assert abs(z["rank_score"] - z["priority"]) <= 1e-5


def test_weight_toggle_renormalisation_and_confidence_filter():
    # Disable text, keep imagery=0.6 and context=0.2 -> renormalised 0.75 / 0.0 / 0.25
    resp = client.post(
        "/api/ranking",
        json={
            "weights": {"imagery": 0.6, "text": 0.3, "context": 0.2},
            "enabled": {"imagery": True, "text": False, "context": True},
            "min_confidence": 0.6,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["normalized_weights"] == {"imagery": 0.75, "text": 0.0, "context": 0.25}
    for z in body["zones"]:
        assert z["confidence"] >= 0.6
        assert z["contributions"]["text"] == 0.0
        assert z["disagreement"]["flagged"] is False

    # Disabling all modalities returns 400
    bad = client.post(
        "/api/ranking",
        json={"enabled": {"imagery": False, "text": False, "context": False}},
    )
    assert bad.status_code == 400


def test_report_inference_and_top_terms():
    resp = client.post(
        "/api/reports",
        json={
            "text": "Urgent rescue needed: bridge collapsed and 35 families trapped in floodwater.",
            "zone_id": "vzg-4867",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["ok"] is True
    inf = body["inference"]
    assert 0.0 <= inf["text_score"] <= 1.0
    assert inf["predicted_urgent"] is True
    assert len(inf["top_terms"]) >= 2
    assert body["zone_preview"]["text_evidence"]["is_custom_override"] is True


def test_ablation_and_humaid_held_out():
    resp = client.post("/api/ablation", json={})
    assert resp.status_code == 200
    body = resp.json()
    assert body["reference_name"] == "visakhapatnam_proxy_reference_v1"
    variants = {v["variant"]: v for v in body["variants"]}
    assert set(variants.keys()) == {"imagery", "text", "context", "fused"}
    for v in variants.values():
        assert 0.0 <= v["precision"] <= 1.0
        assert 0.0 <= v["recall"] <= 1.0
        assert 0.0 <= v["f1"] <= 1.0
        assert -1.0 <= v["spearman"] <= 1.0
    assert body["humaid_held_out"]["f1"] > 0.80


def test_exports_reflect_current_dashboard_state():
    payload = {
        "weights": {"imagery": 0.5, "text": 0.3, "context": 0.2},
        "enabled": {"imagery": True, "text": True, "context": True},
        "disagreements_only": True,
    }
    csv_resp = client.post("/api/export/csv", json=payload)
    assert csv_resp.status_code == 200
    rows = list(csv.DictReader(io.StringIO(csv_resp.text)))
    assert len(rows) >= 1
    assert all(r["disagreement_status"] == "VERIFY FIRST" for r in rows)

    gj_resp = client.post("/api/export/geojson", json=payload)
    assert gj_resp.status_code == 200
    gj = json.loads(gj_resp.text)
    assert gj["type"] == "FeatureCollection"
    assert len(gj["features"]) == len(rows)
    assert all(f["properties"]["disagreement_flagged"] is True for f in gj["features"])


def test_sources_and_audit_ps4_limitations():
    src_resp = client.get("/api/sources")
    assert src_resp.status_code == 200
    src_body = src_resp.json()
    assert len(src_body["sources"]) == 11
    for s in src_body["sources"]:
        assert s["url"].startswith("https://")
        assert len(s["sha256"]) == 64
        assert s["size_bytes"] > 0
        assert s["licence"]
        assert s["date"]

    aud_resp = client.get("/api/audit")
    assert aud_resp.status_code == 200
    aud = aud_resp.json()
    assert len(aud["ps4_limitations"]) == 9
    assert len(aud["zone_mappings"]) == 8
    assert len(aud["onnx_runtime"]["hero_pairs"]) == 3
    assert "CUDAExecutionProvider" in aud["onnx_runtime"]["providers"]
    assert aud["claims_boundary"]["team_trained"] is False
    assert aud["claims_boundary"]["live_feed"] is False
    assert aud["claims_boundary"]["field_validated"] is False
    assert aud["claims_boundary"]["human_verification_required"] is True
    assert aud["claims_boundary"]["confidence_is_calibrated"] is False
