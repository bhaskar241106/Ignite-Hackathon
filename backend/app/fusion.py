from __future__ import annotations

import csv
import io
import json
import math
import re
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field

from .operational_zones import router as operational_zones_router

from .data import (
    get_default_weights,
    get_disclaimers,
    get_humaid_model,
    get_onnx_summary,
    get_zones,
    load_assessment_data,
    load_sources_data,
)

MODALITIES = ("imagery", "text", "context")
DISAGREEMENT_THRESHOLD = 0.35
DISAGREEMENT_MULTIPLIER = 0.82

PS4_LIMITATIONS: list[dict[str, str]] = [
    {
        "id": "L1",
        "title": "Proxy Cross-Region Satellite Imagery",
        "detail": (
            "Imagery scores come from pretrained damage-spotter ONNX inference on xBD hero tiles "
            "(Palu, Santa Rosa, Hurricane Matthew) mapped as documented benchmark cells onto Visakhapatnam "
            "mandals — not live Visakhapatnam post-disaster satellite acquisitions."
        ),
    },
    {
        "id": "L2",
        "title": "English Crisis Tweet Domain & No Telugu NLP",
        "detail": (
            "The HumAID TF-IDF + Logistic Regression model is trained exclusively on English crisis tweets; "
            "Telugu/regional-language reports and official Andhra Pradesh field terminology are not covered."
        ),
    },
    {
        "id": "L3",
        "title": "WorldPop 2020 Residential Baseline Lag",
        "detail": (
            "Population and density context use WorldPop 2020 1km UN-adjusted estimates, which do not "
            "capture post-2020 urban growth, seasonal migration, or daytime occupancy shifts."
        ),
    },
    {
        "id": "L4",
        "title": "INT8 Quantization & Minor/Major Damage Ambiguity",
        "detail": (
            "damage_int8.onnx applies INT8 convolution quantization and inherits xBD domain constraints: "
            "minor and major damage levels show substantially lower F1 than destroyed/no-damage on unseen disasters."
        ),
    },
    {
        "id": "L5",
        "title": "Bag-of-Words Linear Text Limitations",
        "detail": (
            "TF-IDF unigram/bigram logistic regression cannot parse complex negation, sarcasm, multi-sentence "
            "coreference, or geographic disambiguation."
        ),
    },
    {
        "id": "L6",
        "title": "Uncalibrated Evidence-Agreement Confidence",
        "detail": (
            "Reported confidence is a deterministic evidence-agreement and modality-coverage heuristic "
            "(is_calibrated_probability=false), not a statistically calibrated posterior probability."
        ),
    },
    {
        "id": "L7",
        "title": "Proxy Ablation Reference (Not Field Ground Truth)",
        "detail": (
            "Zone-level ablation metrics (precision, recall, F1, Spearman) compare against a documented named "
            "proxy benchmark reference (visakhapatnam_proxy_reference_v1), not field-surveyed ground truth."
        ),
    },
    {
        "id": "L8",
        "title": "Administrative Boundary & 1km Raster Resolution Boundaries",
        "detail": (
            "LGD subdistrict layer marks Visakhapatnam (Urban) as lgd_status='not_in_lgd' upstream, and 1km "
            "WorldPop raster masking along coastal/urban mandal boundaries introduces edge aggregation approximation."
        ),
    },
    {
        "id": "L9",
        "title": "Human Verification Required — Decision Support Only",
        "detail": (
            "No team-trained deep models, live feeds, or field validation are claimed. Outputs are decision-support "
            "leads only; VERIFY FIRST flags and all priority rankings require authorised human verification."
        ),
    },
]


class WeightsInput(BaseModel):
    imagery: float = Field(default=0.50, ge=0.0)
    text: float = Field(default=0.30, ge=0.0)
    context: float = Field(default=0.20, ge=0.0)


class EnabledInput(BaseModel):
    imagery: bool = True
    text: bool = True
    context: bool = True


class RankingRequest(BaseModel):
    weights: WeightsInput = Field(default_factory=WeightsInput)
    enabled: EnabledInput = Field(default_factory=EnabledInput)
    min_confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    disagreements_only: bool = False
    report_overrides: dict[str, str] = Field(default_factory=dict)


class ReportInferenceRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=4000)
    zone_id: str | None = None
    top_k: int = Field(default=8, ge=1, le=25)


class AblationRequest(BaseModel):
    weights: WeightsInput = Field(default_factory=WeightsInput)
    enabled: EnabledInput = Field(default_factory=EnabledInput)
    threshold: float = Field(default=0.34, ge=0.0, le=1.0)


def normalize_weights(
    weights: dict[str, float] | WeightsInput,
    enabled: dict[str, bool] | EnabledInput,
) -> dict[str, float]:
    w_dict = weights.model_dump() if isinstance(weights, WeightsInput) else dict(weights)
    e_dict = enabled.model_dump() if isinstance(enabled, EnabledInput) else dict(enabled)

    active: dict[str, float] = {}
    for m in MODALITIES:
        val = max(0.0, float(w_dict.get(m, 0.0)))
        active[m] = val if bool(e_dict.get(m, True)) else 0.0

    total = sum(active.values())
    if total <= 0.0:
        raise HTTPException(
            status_code=400,
            detail="At least one modality must be enabled with positive weight.",
        )
    norm = {m: active[m] / total for m in MODALITIES}
    # Keep exact sum = 1.0
    rounded = {m: round(norm[m], 6) for m in MODALITIES}
    max_m = max(MODALITIES, key=lambda m: rounded[m])
    rounded[max_m] = round(1.0 - sum(v for k, v in rounded.items() if k != max_m), 6)
    return rounded


def score_report_text(text: str, top_k: int = 8) -> dict[str, Any]:
    cleaned = (text or "").strip()
    if not cleaned:
        raise HTTPException(status_code=400, detail="Report text must not be empty.")

    humaid = get_humaid_model()
    vec = humaid.get("vectorizer", {})
    clf = humaid.get("classifier", {})
    vocab: dict[str, int] = vec.get("vocabulary", {})
    idf: list[float] = vec.get("idf", [])
    coef: list[float] = clf.get("coef", [])
    intercept: float = float(clf.get("intercept", 0.0))

    has_telugu = bool(re.search(r"[\u0C00-\u0C7F]", cleaned))
    tokens = re.findall(r"(?u)\b\w\w+\b", cleaned.lower())
    bigrams = [f"{tokens[i]} {tokens[i + 1]}" for i in range(len(tokens) - 1)]

    counts: dict[int, int] = {}
    for tok in tokens + bigrams:
        idx = vocab.get(tok)
        if idx is not None:
            counts[idx] = counts.get(idx, 0) + 1

    if not counts:
        prob = 1.0 / (1.0 + math.exp(-max(-40.0, min(40.0, intercept))))
        return {
            "text": cleaned,
            "text_score": round(prob, 6),
            "predicted_urgent": prob >= 0.5,
            "matched_features": 0,
            "telugu_script_detected": has_telugu,
            "top_terms": [],
            "model_info": humaid.get("model_type", "TfidfVectorizer + LogisticRegression"),
            "disclaimer": (
                "English HumAID TF-IDF logistic regression inference only; "
                + ("Telugu script is not supported by this model. " if has_telugu else "")
                + "Human verification required."
            ),
        }

    raw_vec: dict[int, float] = {}
    norm_sq = 0.0
    for idx, cnt in counts.items():
        tf = 1.0 + math.log(cnt)
        val = tf * float(idf[idx])
        raw_vec[idx] = val
        norm_sq += val * val
    norm = math.sqrt(norm_sq) or 1.0

    inv_vocab = {idx: term for term, idx in vocab.items()}
    logit = intercept
    terms = []
    for idx, val in raw_vec.items():
        tfidf_val = val / norm
        c = float(coef[idx])
        contrib = tfidf_val * c
        logit += contrib
        terms.append(
            {
                "term": inv_vocab[idx],
                "tfidf": round(tfidf_val, 4),
                "coef": round(c, 4),
                "contribution": round(contrib, 4),
                "direction": "urgent" if contrib >= 0 else "non_urgent",
            }
        )

    prob = 1.0 / (1.0 + math.exp(-max(-40.0, min(40.0, logit))))
    terms.sort(key=lambda item: abs(item["contribution"]), reverse=True)

    return {
        "text": cleaned,
        "text_score": round(prob, 6),
        "predicted_urgent": prob >= 0.5,
        "matched_features": len(counts),
        "telugu_script_detected": has_telugu,
        "top_terms": terms[:top_k],
        "model_info": humaid.get("model_type", "TfidfVectorizer + LogisticRegression"),
        "disclaimer": (
            "English HumAID TF-IDF logistic regression inference only; "
            + ("Telugu script is not supported by this model. " if has_telugu else "")
            + "Human verification required."
        ),
    }


def _compute_confidence(
    scores: dict[str, float],
    enabled: dict[str, bool],
    disagreement: bool,
) -> tuple[float, dict[str, Any]]:
    active_vals = [scores[m] for m in MODALITIES if enabled.get(m, True)]
    n_active = len(active_vals)
    coverage = n_active / 3.0

    if n_active >= 2:
        diffs = [
            abs(active_vals[i] - active_vals[j])
            for i in range(n_active)
            for j in range(i + 1, n_active)
        ]
        mean_diff = sum(diffs) / len(diffs)
        agreement = max(0.0, 1.0 - mean_diff)
    else:
        mean_diff = 0.0
        agreement = 0.35

    penalty = 0.22 if disagreement else 0.0
    raw = 0.35 * coverage + 0.65 * agreement - penalty
    conf = round(max(0.05, min(0.95, raw)), 4)

    return conf, {
        "active_modalities": n_active,
        "coverage_factor": round(coverage, 4),
        "mean_pairwise_diff": round(mean_diff, 4),
        "agreement_factor": round(agreement, 4),
        "disagreement_penalty": penalty,
        "is_calibrated_probability": False,
        "note": "Evidence-agreement heuristic only; not a calibrated probability.",
    }


def rank_zones(
    weights: dict[str, float] | WeightsInput | None = None,
    enabled: dict[str, bool] | EnabledInput | None = None,
    min_confidence: float = 0.0,
    disagreements_only: bool = False,
    report_overrides: dict[str, str] | None = None,
) -> dict[str, Any]:
    default_w = get_default_weights()
    w_in = weights if weights is not None else default_w
    e_in = enabled if enabled is not None else {"imagery": True, "text": True, "context": True}

    e_dict = e_in.model_dump() if isinstance(e_in, EnabledInput) else dict(e_in)
    norm_w = normalize_weights(w_in, e_dict)
    overrides = report_overrides or {}

    zones = get_zones()
    evaluated: list[dict[str, Any]] = []

    for z in zones:
        zone_id = z["zone_id"]
        img_s = float(z["imagery_score"])
        ctx_s = float(z["context_score"])

        # Optional live text override for judge report testing
        if zone_id in overrides and overrides[zone_id].strip():
            rep_inf = score_report_text(overrides[zone_id])
            txt_s = float(rep_inf["text_score"])
            active_text_evidence = {
                **z["text_evidence"],
                "tweet_text": rep_inf["text"],
                "text_score": txt_s,
                "top_terms": rep_inf["top_terms"],
                "is_custom_override": True,
                "class_label": "judge_custom_report",
            }
        else:
            txt_s = float(z["text_score"])
            active_text_evidence = {
                **z["text_evidence"],
                "is_custom_override": False,
            }

        scores = {"imagery": img_s, "text": txt_s, "context": ctx_s}

        # Exact weighted contributions summing to priority
        raw_contribs = {m: norm_w[m] * scores[m] for m in MODALITIES}
        priority = round(sum(raw_contribs.values()), 6)
        contribs = {m: round(raw_contribs[m], 6) for m in MODALITIES}
        # Reconcile rounding drift onto the largest active contributor so sum(contribs) == priority
        active_mods = [m for m in MODALITIES if norm_w[m] > 0]
        if active_mods:
            lead_m = max(active_mods, key=lambda m: contribs[m])
            drift = round(priority - sum(contribs.values()), 6)
            contribs[lead_m] = round(contribs[lead_m] + drift, 6)

        both_img_txt = bool(e_dict.get("imagery", True) and e_dict.get("text", True))
        delta_img_txt = round(abs(img_s - txt_s), 6)
        disagreement = bool(both_img_txt and delta_img_txt > DISAGREEMENT_THRESHOLD)

        if disagreement:
            rank_score = round(priority * DISAGREEMENT_MULTIPLIER, 6)
            status = "VERIFY FIRST"
            explanation = (
                f"VERIFY FIRST: Imagery score ({img_s:.3f}) and Text urgency ({txt_s:.3f}) "
                f"diverge by {delta_img_txt:.3f} (> {DISAGREEMENT_THRESHOLD:.2f}). "
                f"Priority {priority:.3f} was discounted by {DISAGREEMENT_MULTIPLIER}x to "
                f"rankScore {rank_score:.3f}. Human verification required before action."
            )
        else:
            rank_score = priority
            status = "CORROBORATED" if len(active_mods) >= 2 else "SINGLE MODALITY"
            top_m = max(active_mods, key=lambda m: contribs[m]) if active_mods else "imagery"
            explanation = (
                f"Priority {priority:.3f} driven by {top_m} (+{contribs[top_m]:.3f}); "
                f"no Imagery-Text disagreement (delta={delta_img_txt:.3f} <= {DISAGREEMENT_THRESHOLD:.2f}). "
                f"Human verification required."
            )

        confidence, conf_breakdown = _compute_confidence(scores, e_dict, disagreement)

        evaluated.append(
            {
                "zone_id": zone_id,
                "mandal_name": z["mandal_name"],
                "subdt_lgd": z["subdt_lgd"],
                "dist_lgd": z["dist_lgd"],
                "district_name": z["district_name"],
                "lgd_status": z["lgd_status"],
                "lgd_date": z["lgd_date"],
                "centroid": z["centroid"],
                "geometry": z["geometry"],
                "population_2020": z["population_2020"],
                "area_km2": z["area_km2"],
                "density_per_km2": z["density_per_km2"],
                "worldpop_pixels": z["worldpop_pixels"],
                "scores": {
                    "imagery": round(img_s, 6),
                    "text": round(txt_s, 6),
                    "context": round(ctx_s, 6),
                },
                "contributions": contribs,
                "priority": priority,
                "rank_score": rank_score,
                "confidence": confidence,
                "confidence_breakdown": conf_breakdown,
                "is_calibrated_probability": False,
                "disagreement": {
                    "flagged": disagreement,
                    "status": status,
                    "delta_imagery_text": delta_img_txt,
                    "threshold": DISAGREEMENT_THRESHOLD,
                    "penalty_multiplier": DISAGREEMENT_MULTIPLIER if disagreement else 1.0,
                },
                "explanation": explanation,
                "imagery_evidence": z["imagery_evidence"],
                "text_evidence": active_text_evidence,
                "context_evidence": {
                    "population_2020": z["population_2020"],
                    "area_km2": z["area_km2"],
                    "density_per_km2": z["density_per_km2"],
                    "context_score": round(ctx_s, 6),
                    "formula": z.get("context_formula", ""),
                },
                "named_reference": z["named_reference"],
            }
        )

    evaluated.sort(key=lambda item: (-item["rank_score"], -item["priority"], item["mandal_name"]))
    for idx, item in enumerate(evaluated, start=1):
        item["unfiltered_rank"] = idx

    filtered = [
        item
        for item in evaluated
        if item["confidence"] >= min_confidence
        and (not disagreements_only or item["disagreement"]["flagged"])
    ]
    for idx, item in enumerate(filtered, start=1):
        item["rank"] = idx

    return {
        "ok": True,
        "formula": "Priority = w_imagery*Imagery + w_text*Text + w_context*Context; VERIFY FIRST if |Imagery-Text|>0.35 -> rankScore = Priority * 0.82",
        "normalized_weights": norm_w,
        "enabled_modalities": e_dict,
        "filters": {
            "min_confidence": min_confidence,
            "disagreements_only": disagreements_only,
        },
        "total_zones": len(evaluated),
        "filtered_zones": len(filtered),
        "disagreement_count": sum(1 for z in filtered if z["disagreement"]["flagged"]),
        "zones": filtered,
        "all_zones_count": len(evaluated),
        "disclaimers": get_disclaimers(),
    }


def _spearman_corr(x: list[float], y: list[float]) -> float:
    n = len(x)
    if n < 2:
        return 0.0

    def rank_array(vals: list[float]) -> list[float]:
        order = sorted(range(n), key=lambda i: vals[i])
        ranks = [0.0] * n
        i = 0
        while i < n:
            j = i
            while j + 1 < n and vals[order[j + 1]] == vals[order[i]]:
                j += 1
            avg_rank = (i + j) / 2.0 + 1.0
            for k in range(i, j + 1):
                ranks[order[k]] = avg_rank
            i = j + 1
        return ranks

    rx = rank_array(x)
    ry = rank_array(y)
    mx = sum(rx) / n
    my = sum(ry) / n
    num = sum((a - mx) * (b - my) for a, b in zip(rx, ry))
    den_x = math.sqrt(sum((a - mx) ** 2 for a in rx))
    den_y = math.sqrt(sum((b - my) ** 2 for b in ry))
    if den_x == 0.0 or den_y == 0.0:
        return 0.0
    return round(num / (den_x * den_y), 4)


def run_ablation(
    weights: dict[str, float] | WeightsInput | None = None,
    enabled: dict[str, bool] | EnabledInput | None = None,
    threshold: float = 0.34,
) -> dict[str, Any]:
    raw_zones = get_zones()
    ref_scores = [float(z["named_reference"]["proxy_severity_score"]) for z in raw_zones]
    ref_labels = [bool(z["named_reference"]["is_high_priority_reference"]) for z in raw_zones]
    zone_ids = [z["zone_id"] for z in raw_zones]

    variants_spec: list[tuple[str, str, dict[str, float], dict[str, bool]]] = [
        (
            "imagery",
            "Imagery Only (damage-spotter ONNX)",
            {"imagery": 1.0, "text": 0.0, "context": 0.0},
            {"imagery": True, "text": False, "context": False},
        ),
        (
            "text",
            "Text Only (HumAID TF-IDF + LogReg)",
            {"imagery": 0.0, "text": 1.0, "context": 0.0},
            {"imagery": False, "text": True, "context": False},
        ),
        (
            "context",
            "Context Only (LGD + WorldPop 2020)",
            {"imagery": 0.0, "text": 0.0, "context": 1.0},
            {"imagery": False, "text": False, "context": True},
        ),
        (
            "fused",
            "Fused Multimodal (Active Weights + Disagreement Rule)",
            (weights.model_dump() if isinstance(weights, WeightsInput) else dict(weights))
            if weights is not None
            else get_default_weights(),
            (enabled.model_dump() if isinstance(enabled, EnabledInput) else dict(enabled))
            if enabled is not None
            else {"imagery": True, "text": True, "context": True},
        ),
    ]

    variants_out = []
    for key, label, w_cfg, e_cfg in variants_spec:
        res = rank_zones(weights=w_cfg, enabled=e_cfg)
        by_id = {z["zone_id"]: z for z in res["zones"]}
        preds_score = [float(by_id[zid]["rank_score"]) for zid in zone_ids]
        preds_bin = [s >= threshold for s in preds_score]

        tp = sum(1 for p, y in zip(preds_bin, ref_labels) if p and y)
        fp = sum(1 for p, y in zip(preds_bin, ref_labels) if p and not y)
        fn = sum(1 for p, y in zip(preds_bin, ref_labels) if not p and y)

        precision = round(tp / (tp + fp), 4) if (tp + fp) > 0 else 0.0
        recall = round(tp / (tp + fn), 4) if (tp + fn) > 0 else 0.0
        f1 = (
            round(2 * precision * recall / (precision + recall), 4)
            if (precision + recall) > 0
            else 0.0
        )
        spearman = _spearman_corr(preds_score, ref_scores)

        variants_out.append(
            {
                "variant": key,
                "label": label,
                "weights": res["normalized_weights"],
                "precision": precision,
                "recall": recall,
                "f1": f1,
                "spearman": spearman,
                "top_zone": res["zones"][0]["mandal_name"] if res["zones"] else None,
            }
        )

    humaid = get_humaid_model()
    return {
        "ok": True,
        "reference_name": "visakhapatnam_proxy_reference_v1",
        "reference_note": (
            "Metrics compare each ablation variant against the named benchmark proxy reference "
            "(visakhapatnam_proxy_reference_v1), NOT field-validated ground truth."
        ),
        "threshold": threshold,
        "variants": variants_out,
        "humaid_held_out": humaid.get("held_out_metrics", {}),
        "humaid_model_type": humaid.get("model_type"),
        "humaid_test_rows": humaid.get("test_rows"),
    }


def export_csv_bytes(req: RankingRequest) -> str:
    ranked = rank_zones(
        weights=req.weights,
        enabled=req.enabled,
        min_confidence=req.min_confidence,
        disagreements_only=req.disagreements_only,
        report_overrides=req.report_overrides,
    )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "rank",
            "zone_id",
            "mandal_name",
            "subdt_lgd",
            "district_name",
            "lgd_status",
            "rank_score",
            "priority",
            "confidence_heuristic",
            "is_calibrated_probability",
            "disagreement_status",
            "delta_imagery_text",
            "imagery_score",
            "text_score",
            "context_score",
            "contrib_imagery",
            "contrib_text",
            "contrib_context",
            "population_2020",
            "area_km2",
            "density_per_km2",
            "imagery_cell_id",
            "humaid_test_row_index",
            "explanation",
        ]
    )
    for z in ranked["zones"]:
        writer.writerow(
            [
                z["rank"],
                z["zone_id"],
                z["mandal_name"],
                z["subdt_lgd"],
                z["district_name"],
                z["lgd_status"],
                z["rank_score"],
                z["priority"],
                z["confidence"],
                z["is_calibrated_probability"],
                z["disagreement"]["status"],
                z["disagreement"]["delta_imagery_text"],
                z["scores"]["imagery"],
                z["scores"]["text"],
                z["scores"]["context"],
                z["contributions"]["imagery"],
                z["contributions"]["text"],
                z["contributions"]["context"],
                z["population_2020"],
                z["area_km2"],
                z["density_per_km2"],
                z["imagery_evidence"]["cell_id"],
                z["text_evidence"]["humaid_test_row_index"],
                z["explanation"],
            ]
        )
    return buf.getvalue()


def export_geojson_dict(req: RankingRequest) -> dict[str, Any]:
    ranked = rank_zones(
        weights=req.weights,
        enabled=req.enabled,
        min_confidence=req.min_confidence,
        disagreements_only=req.disagreements_only,
        report_overrides=req.report_overrides,
    )
    features = []
    for z in ranked["zones"]:
        features.append(
            {
                "type": "Feature",
                "id": z["zone_id"],
                "geometry": z["geometry"],
                "properties": {
                    "rank": z["rank"],
                    "zone_id": z["zone_id"],
                    "mandal_name": z["mandal_name"],
                    "subdt_lgd": z["subdt_lgd"],
                    "district_name": z["district_name"],
                    "lgd_status": z["lgd_status"],
                    "rank_score": z["rank_score"],
                    "priority": z["priority"],
                    "confidence_heuristic": z["confidence"],
                    "is_calibrated_probability": False,
                    "disagreement_status": z["disagreement"]["status"],
                    "disagreement_flagged": z["disagreement"]["flagged"],
                    "delta_imagery_text": z["disagreement"]["delta_imagery_text"],
                    "imagery_score": z["scores"]["imagery"],
                    "text_score": z["scores"]["text"],
                    "context_score": z["scores"]["context"],
                    "contributions": z["contributions"],
                    "population_2020": z["population_2020"],
                    "area_km2": z["area_km2"],
                    "density_per_km2": z["density_per_km2"],
                    "imagery_cell_id": z["imagery_evidence"]["cell_id"],
                    "humaid_test_row_index": z["text_evidence"]["humaid_test_row_index"],
                    "explanation": z["explanation"],
                },
            }
        )
    return {
        "type": "FeatureCollection",
        "metadata": {
            "normalized_weights": ranked["normalized_weights"],
            "filters": ranked["filters"],
            "disclaimers": ranked["disclaimers"],
        },
        "features": features,
    }


def build_audit_payload() -> dict[str, Any]:
    data = load_assessment_data()
    onnx = get_onnx_summary()
    humaid = get_humaid_model()
    zones = get_zones()

    zone_mappings = [
        {
            "zone_id": z["zone_id"],
            "mandal_name": z["mandal_name"],
            "subdt_lgd": z["subdt_lgd"],
            "lgd_status": z["lgd_status"],
            "imagery_cell_id": z["imagery_evidence"]["cell_id"],
            "hero_pair_id": z["imagery_evidence"]["hero_pair_id"],
            "crop_box": z["imagery_evidence"]["crop_box"],
            "image_score": z["imagery_score"],
            "humaid_test_row_index": z["text_evidence"]["humaid_test_row_index"],
            "humaid_class_label": z["text_evidence"]["class_label"],
            "text_score": z["text_score"],
            "population_2020": z["population_2020"],
            "density_per_km2": z["density_per_km2"],
            "context_score": z["context_score"],
        }
        for z in zones
    ]

    hero_pairs = [
        {
            "id": h["id"],
            "title": h["title"],
            "width": h["width"],
            "height": h["height"],
            "inference_ms": h["inference_ms"],
            "building_pixels": h["building_pixels"],
            "pixel_counts": h["pixel_counts"],
            "image_score": h["image_score"],
            "pre_data_uri": h["pre_data_uri"],
            "post_data_uri": h["post_data_uri"],
            "overlay_data_uri": h["overlay_data_uri"],
        }
        for h in onnx.get("hero_pairs", [])
    ]

    return {
        "ok": True,
        "generated_at": data.get("generated_at"),
        "gpu_device": data.get("gpu_device"),
        "claims_boundary": {
            "team_trained": False,
            "live_feed": False,
            "field_validated": False,
            "human_verification_required": True,
            "confidence_is_calibrated": False,
            "statement": (
                "TRINETRA Fusion uses pretrained CC-BY-NC-SA damage-spotter ONNX weights, "
                "QCRI HumAID English tweets, LGD boundaries, and WorldPop 2020 estimates. "
                "No team-trained deep models, no live feeds, and no field validation are claimed. "
                "Human verification is mandatory for all outputs."
            ),
        },
        "ps4_limitations": PS4_LIMITATIONS,
        "onnx_runtime": {
            "providers": onnx.get("onnx_providers", []),
            "gpu_device": onnx.get("gpu_device"),
            "formula": onnx.get("formula"),
            "hero_pairs": hero_pairs,
        },
        "humaid_summary": {
            "model_type": humaid.get("model_type"),
            "gpu_device": humaid.get("gpu_device"),
            "train_rows": humaid.get("train_rows"),
            "test_rows": humaid.get("test_rows"),
            "urgent_labels": humaid.get("urgent_labels"),
            "held_out_metrics": humaid.get("held_out_metrics"),
            "top_positive_terms": humaid.get("top_positive_terms", [])[:10],
            "top_negative_terms": humaid.get("top_negative_terms", [])[:10],
        },
        "zone_mappings": zone_mappings,
    }


app = FastAPI(
    title="TRINETRA Multimodal Fusion Service",
    version="1.0.0",
    description="Real-model multimodal disaster prioritisation (damage-spotter ONNX GPU + HumAID TF-IDF LogReg + LGD/WorldPop)",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health():
    return {"ok": True, "service": "trinetra-fusion"}


app.include_router(operational_zones_router)
app.include_router(operational_zones_router, prefix="/api")


@app.post("/api/ranking")
def api_ranking(req: RankingRequest):
    return rank_zones(
        weights=req.weights,
        enabled=req.enabled,
        min_confidence=req.min_confidence,
        disagreements_only=req.disagreements_only,
        report_overrides=req.report_overrides,
    )


@app.post("/api/reports")
def api_reports(req: ReportInferenceRequest):
    inference = score_report_text(req.text, top_k=req.top_k)
    zone_preview = None
    if req.zone_id:
        ranked = rank_zones(report_overrides={req.zone_id: req.text})
        zone_preview = next((z for z in ranked["zones"] if z["zone_id"] == req.zone_id), None)
    return {"ok": True, "inference": inference, "zone_preview": zone_preview}


@app.post("/api/ablation")
def api_ablation(req: AblationRequest):
    return run_ablation(weights=req.weights, enabled=req.enabled, threshold=req.threshold)


@app.post("/api/export/csv")
def api_export_csv(req: RankingRequest):
    csv_text = export_csv_bytes(req)
    return Response(
        content=csv_text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="trinetra-fusion-ranking.csv"'},
    )


@app.post("/api/export/geojson")
def api_export_geojson(req: RankingRequest):
    gj = export_geojson_dict(req)
    return Response(
        content=json.dumps(gj, indent=2),
        media_type="application/geo+json; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="trinetra-fusion-ranking.geojson"'},
    )


@app.get("/api/sources")
def api_sources():
    return {"ok": True, **load_sources_data()}


@app.get("/api/audit")
def api_audit():
    return build_audit_payload()
