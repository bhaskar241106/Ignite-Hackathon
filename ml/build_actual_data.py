"""
Build actual multimodal assessment data and source provenance for TRINETRA Fusion.

Uses GPU (CUDA) for:
1. damage-spotter SiamUNet INT8 ONNX inference (CUDAExecutionProvider) on Palu,
   Santa Rosa, and Hurricane Matthew hero pairs + 512x512 imagery cells.
2. HumAID TF-IDF + Logistic Regression binary urgency classifier trained on CUDA
   (PyTorch L-BFGS on GPU) and evaluated on the full held-out test split.
3. LGD Visakhapatnam subdistrict (dist_lgd=520, 8 mandals) + WorldPop 2020
   India 1km UN-adjusted population raster extraction.

Outputs:
- data/actual/assessment_data.json
- data/sources.json
"""
from __future__ import annotations

import base64
import hashlib
import io
import json
import math
import os
import pathlib
import time
import urllib.request
from datetime import datetime, timezone
from typing import Any

import numpy as np
import pandas as pd
import rasterio
import torch
from PIL import Image
from rasterio.mask import mask as rasterio_mask
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    precision_recall_fscore_support,
    roc_auc_score,
)

# Ensure CUDA 12 / cuDNN 9 DLLs bundled with PyTorch are discoverable by ONNX Runtime
_TORCH_LIB = os.path.join(os.path.dirname(torch.__file__), "lib")
if os.path.isdir(_TORCH_LIB):
    os.environ["PATH"] = _TORCH_LIB + os.pathsep + os.environ.get("PATH", "")
    if hasattr(os, "add_dll_directory"):
        os.add_dll_directory(_TORCH_LIB)

import onnxruntime as ort  # noqa: E402

if hasattr(ort, "preload_dlls"):
    try:
        ort.preload_dlls(directory=_TORCH_LIB)
    except Exception:
        pass

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE_DIR = pathlib.Path.home() / ".cache" / "trinetra-fusion"
OUT_DATA_PATH = REPO_ROOT / "data" / "actual" / "assessment_data.json"
OUT_SOURCES_PATH = REPO_ROOT / "data" / "sources.json"

BUILD_DATE = datetime.now(timezone.utc).strftime("%Y-%m-%d")
BUILD_ISO = datetime.now(timezone.utc).isoformat()

SOURCES_SPEC: list[dict[str, str]] = [
    {
        "id": "damage-spotter-onnx",
        "filename": "damage_int8.onnx",
        "name": "damage-spotter SiamUNet-ResNet34 INT8 ONNX",
        "url": "https://huggingface.co/Ghongha007/damage-spotter-siamunet/resolve/main/damage_int8.onnx",
        "licence": "CC-BY-NC-SA-4.0 (trained on xBD; non-commercial use only)",
        "role": "Pretrained building damage change-detection ONNX model",
        "limitations": "Trained on natural disaster xBD Maxar 0.5m imagery; minor/major classes have lower F1 than destroyed/no-damage; non-commercial licence.",
    },
    {
        "id": "damage-spotter-palu-pre",
        "filename": "palu-tsunami_00000181_pre.jpg",
        "name": "damage-spotter Hero Pair — Palu Tsunami (Pre)",
        "url": "https://raw.githubusercontent.com/Ghongha007/damage-spotter/main/examples/palu-tsunami_00000181_pre.jpg",
        "licence": "CC-BY-NC-SA-4.0 (xBD example imagery; repo code MIT)",
        "role": "Pre-disaster satellite tile (Palu tsunami)",
        "limitations": "Benchmark xBD tile from Indonesia; mapped as proxy imagery cell, not live Visakhapatnam imagery.",
    },
    {
        "id": "damage-spotter-palu-post",
        "filename": "palu-tsunami_00000181_post.jpg",
        "name": "damage-spotter Hero Pair — Palu Tsunami (Post)",
        "url": "https://raw.githubusercontent.com/Ghongha007/damage-spotter/main/examples/palu-tsunami_00000181_post.jpg",
        "licence": "CC-BY-NC-SA-4.0 (xBD example imagery; repo code MIT)",
        "role": "Post-disaster satellite tile (Palu tsunami)",
        "limitations": "Benchmark xBD tile from Indonesia; mapped as proxy imagery cell, not live Visakhapatnam imagery.",
    },
    {
        "id": "damage-spotter-santa-rosa-pre",
        "filename": "santa-rosa-wildfire_00000089_pre.jpg",
        "name": "damage-spotter Hero Pair — Santa Rosa Wildfire (Pre)",
        "url": "https://raw.githubusercontent.com/Ghongha007/damage-spotter/main/examples/santa-rosa-wildfire_00000089_pre.jpg",
        "licence": "CC-BY-NC-SA-4.0 (xBD example imagery; repo code MIT)",
        "role": "Pre-disaster satellite tile (Santa Rosa wildfire)",
        "limitations": "Benchmark xBD tile from California; mapped as proxy imagery cell, not live Visakhapatnam imagery.",
    },
    {
        "id": "damage-spotter-santa-rosa-post",
        "filename": "santa-rosa-wildfire_00000089_post.jpg",
        "name": "damage-spotter Hero Pair — Santa Rosa Wildfire (Post)",
        "url": "https://raw.githubusercontent.com/Ghongha007/damage-spotter/main/examples/santa-rosa-wildfire_00000089_post.jpg",
        "licence": "CC-BY-NC-SA-4.0 (xBD example imagery; repo code MIT)",
        "role": "Post-disaster satellite tile (Santa Rosa wildfire)",
        "limitations": "Benchmark xBD tile from California; mapped as proxy imagery cell, not live Visakhapatnam imagery.",
    },
    {
        "id": "damage-spotter-matthew-pre",
        "filename": "hurricane-matthew_00000345_pre.jpg",
        "name": "damage-spotter Hero Pair — Hurricane Matthew (Pre)",
        "url": "https://raw.githubusercontent.com/Ghongha007/damage-spotter/main/examples/hurricane-matthew_00000345_pre.jpg",
        "licence": "CC-BY-NC-SA-4.0 (xBD example imagery; repo code MIT)",
        "role": "Pre-disaster satellite tile (Hurricane Matthew)",
        "limitations": "Benchmark xBD tile from Hurricane Matthew; mapped as proxy imagery cell, not live Visakhapatnam imagery.",
    },
    {
        "id": "damage-spotter-matthew-post",
        "filename": "hurricane-matthew_00000345_post.jpg",
        "name": "damage-spotter Hero Pair — Hurricane Matthew (Post)",
        "url": "https://raw.githubusercontent.com/Ghongha007/damage-spotter/main/examples/hurricane-matthew_00000345_post.jpg",
        "licence": "CC-BY-NC-SA-4.0 (xBD example imagery; repo code MIT)",
        "role": "Post-disaster satellite tile (Hurricane Matthew)",
        "limitations": "Benchmark xBD tile from Hurricane Matthew; mapped as proxy imagery cell, not live Visakhapatnam imagery.",
    },
    {
        "id": "humaid-train",
        "filename": "humaid_train.parquet",
        "name": "QCRI HumAID-all Training Split",
        "url": "https://huggingface.co/datasets/QCRI/HumAID-all/resolve/main/data/train-00000-of-00001.parquet",
        "licence": "CC-BY-NC-SA-4.0",
        "role": "English crisis tweet training split for TF-IDF + Logistic Regression urgency classifier",
        "limitations": "English social-media crisis tweets; does not cover Telugu/regional languages or official field-officer verification.",
    },
    {
        "id": "humaid-test",
        "filename": "humaid_test.parquet",
        "name": "QCRI HumAID-all Held-Out Test Split",
        "url": "https://huggingface.co/datasets/QCRI/HumAID-all/resolve/main/data/test-00000-of-00001.parquet",
        "licence": "CC-BY-NC-SA-4.0",
        "role": "Held-out evaluation set and source of benchmark incident reports",
        "limitations": "Held-out global disaster tweets used as benchmark reports; mapped to Visakhapatnam zones for demonstration only.",
    },
    {
        "id": "lgd-visakhapatnam-subdistricts",
        "filename": "lgd_visakhapatnam_subdistricts.geojson",
        "name": "BharatLAS / LGD Subdistricts GeoJSON (Visakhapatnam dist_lgd=520)",
        "url": "https://bharatlas.com/api/v1/layers/lgd_subdistricts/export?where=dist_lgd%3D520&format=geojson",
        "licence": "Open Government / LGD Reference Data",
        "role": "Real polygon boundaries for the 8 Visakhapatnam mandals",
        "limitations": "Administrative boundary reference (lgd_date 2026-12-06); Visakhapatnam (Urban) carries lgd_status='not_in_lgd' in upstream layer.",
    },
    {
        "id": "worldpop-india-2020-1km",
        "filename": "ind_ppp_2020_1km_Aggregated_UNadj.tif",
        "name": "WorldPop India 2020 1km UN-Adjusted Population Count",
        "url": "https://data.worldpop.org/GIS/Population/Global_2000_2020_1km_UNadj/2020/IND/ind_ppp_2020_1km_Aggregated_UNadj.tif",
        "licence": "CC-BY-4.0",
        "role": "Population and population-density context extraction per Visakhapatnam mandal",
        "limitations": "2020 1km modelled residential population estimate; not a live headcount or daytime occupancy measurement.",
    },
]

HERO_PAIRS = [
    {
        "id": "palu",
        "title": "Palu Tsunami (Indonesia)",
        "pre_source_id": "damage-spotter-palu-pre",
        "post_source_id": "damage-spotter-palu-post",
        "pre_file": "palu-tsunami_00000181_pre.jpg",
        "post_file": "palu-tsunami_00000181_post.jpg",
    },
    {
        "id": "santa-rosa",
        "title": "Santa Rosa Wildfire (USA)",
        "pre_source_id": "damage-spotter-santa-rosa-pre",
        "post_source_id": "damage-spotter-santa-rosa-post",
        "pre_file": "santa-rosa-wildfire_00000089_pre.jpg",
        "post_file": "santa-rosa-wildfire_00000089_post.jpg",
    },
    {
        "id": "matthew",
        "title": "Hurricane Matthew (Haiti)",
        "pre_source_id": "damage-spotter-matthew-pre",
        "post_source_id": "damage-spotter-matthew-post",
        "pre_file": "hurricane-matthew_00000345_pre.jpg",
        "post_file": "hurricane-matthew_00000345_post.jpg",
    },
]

URGENT_HUMAID_LABELS = {
    "requests_or_urgent_needs",
    "rescue_volunteering_or_donation_effort",
    "infrastructure_and_utility_damage",
    "injured_or_dead_people",
    "displaced_people_and_evacuations",
    "missing_or_found_people",
}

DAMAGE_COLORS_RGB = {
    0: None,
    1: (0x22, 0xC5, 0x5E),  # No damage - green
    2: (0xFA, 0xCC, 0x15),  # Minor damage - yellow
    3: (0xF9, 0x73, 0x16),  # Major damage - orange
    4: (0xEF, 0x44, 0x44),  # Destroyed - red
}


def sha256_file(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def download_if_needed(url: str, dest: pathlib.Path) -> pathlib.Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    print(f"Downloading {url} -> {dest}")
    tmp = dest.with_suffix(dest.suffix + ".part")
    req = urllib.request.Request(url, headers={"User-Agent": "TRINETRA-Fusion/1.0"})
    with urllib.request.urlopen(req, timeout=180) as resp, open(tmp, "wb") as out:
        while True:
            buf = resp.read(1 << 20)
            if not buf:
                break
            out.write(buf)
    tmp.replace(dest)
    return dest


def fetch_all_sources() -> dict[str, dict[str, Any]]:
    records: dict[str, dict[str, Any]] = {}
    for spec in SOURCES_SPEC:
        dest = CACHE_DIR / spec["filename"]
        download_if_needed(spec["url"], dest)
        size_bytes = dest.stat().st_size
        digest = sha256_file(dest)
        records[spec["id"]] = {
            "id": spec["id"],
            "name": spec["name"],
            "url": spec["url"],
            "licence": spec["licence"],
            "size_bytes": size_bytes,
            "sha256": digest,
            "date": BUILD_DATE,
            "fetched_at": BUILD_ISO,
            "role": spec["role"],
            "limitations": spec["limitations"],
            "local_cache_filename": spec["filename"],
        }
    return records


def pad32(n: int) -> int:
    return max(32, math.ceil(n / 32) * 32)


def array_to_png_data_uri(arr_uint8: np.ndarray, max_dim: int = 288) -> str:
    img = Image.fromarray(arr_uint8, mode="RGB")
    if max(img.size) > max_dim:
        img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}"


def make_overlay_image(post_rgb: np.ndarray, cls_map: np.ndarray) -> np.ndarray:
    overlay = post_rgb.astype(np.float32).copy()
    alpha = 0.58
    for cls_idx, color in DAMAGE_COLORS_RGB.items():
        if color is None:
            continue
        mask = cls_map == cls_idx
        if np.any(mask):
            overlay[mask] = (1.0 - alpha) * overlay[mask] + alpha * np.array(color, dtype=np.float32)
    return np.clip(overlay, 0, 255).astype(np.uint8)


def run_onnx_pair(
    sess: ort.InferenceSession,
    pre_rgb: np.ndarray,
    post_rgb: np.ndarray,
) -> dict[str, Any]:
    h, w = pre_rgb.shape[:2]
    ph, pw = pad32(h), pad32(w)
    pre_pad = np.zeros((ph, pw, 3), dtype=np.float32)
    post_pad = np.zeros((ph, pw, 3), dtype=np.float32)
    pre_pad[:h, :w] = pre_rgb.astype(np.float32) / 255.0
    post_pad[:h, :w] = post_rgb.astype(np.float32) / 255.0

    pre_t = pre_pad.transpose(2, 0, 1)[None]
    post_t = post_pad.transpose(2, 0, 1)[None]

    t0 = time.perf_counter()
    logits = sess.run(None, {"pre": pre_t, "post": post_t})[0][0][:, :h, :w]
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    cls_map = logits.argmax(axis=0).astype(np.uint8)
    counts = np.bincount(cls_map.ravel(), minlength=5)
    bg = int(counts[0])
    no_dmg = int(counts[1])
    minor = int(counts[2])
    major = int(counts[3])
    destroyed = int(counts[4])
    building_px = no_dmg + minor + major + destroyed
    if building_px > 0:
        image_score = (0.25 * minor + 0.60 * major + 1.00 * destroyed) / float(building_px)
    else:
        image_score = 0.0

    overlay_rgb = make_overlay_image(post_rgb, cls_map)
    return {
        "width": int(w),
        "height": int(h),
        "inference_ms": elapsed_ms,
        "pixel_counts": {
            "background": bg,
            "no_damage": no_dmg,
            "minor_damage": minor,
            "major_damage": major,
            "destroyed": destroyed,
        },
        "building_pixels": int(building_px),
        "image_score": round(float(image_score), 6),
        "pre_data_uri": array_to_png_data_uri(pre_rgb),
        "post_data_uri": array_to_png_data_uri(post_rgb),
        "overlay_data_uri": array_to_png_data_uri(overlay_rgb),
    }


def evaluate_damage_spotter_gpu(model_path: pathlib.Path) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA GPU is required ('use my GPU not CPU !!') but torch.cuda.is_available() is False.")

    so = ort.SessionOptions()
    so.log_severity_level = 3
    sess = ort.InferenceSession(
        str(model_path),
        so,
        providers=["CUDAExecutionProvider", "CPUExecutionProvider"],
    )
    active_providers = sess.get_providers()
    if "CUDAExecutionProvider" not in active_providers:
        raise RuntimeError(f"ONNX CUDAExecutionProvider not active. Providers: {active_providers}")

    print(f"ONNX GPU active: {active_providers} on {torch.cuda.get_device_name(0)}")

    hero_results: list[dict[str, Any]] = []
    candidate_cells: list[dict[str, Any]] = []

    for pair in HERO_PAIRS:
        pre_img = Image.open(CACHE_DIR / pair["pre_file"]).convert("RGB")
        post_img = Image.open(CACHE_DIR / pair["post_file"]).convert("RGB")
        if post_img.size != pre_img.size:
            post_img = post_img.resize(pre_img.size, Image.Resampling.LANCZOS)
        pre_arr = np.asarray(pre_img, dtype=np.uint8)
        post_arr = np.asarray(post_img, dtype=np.uint8)

        full_res = run_onnx_pair(sess, pre_arr, post_arr)
        hero_results.append(
            {
                "id": pair["id"],
                "title": pair["title"],
                "pre_source_id": pair["pre_source_id"],
                "post_source_id": pair["post_source_id"],
                **full_res,
            }
        )
        print(
            f"  Hero {pair['id']}: imageScore={full_res['image_score']:.4f}, "
            f"building_px={full_res['building_pixels']}, time={full_res['inference_ms']}ms"
        )

        # Extract 4 quadrants (512x512) per hero pair -> 12 real ONNX-scored cells
        H, W = pre_arr.shape[:2]
        half_h, half_w = H // 2, W // 2
        quads = [
            ("NW", 0, 0, half_w, half_h),
            ("NE", half_w, 0, W, half_h),
            ("SW", 0, half_h, half_w, H),
            ("SE", half_w, half_h, W, H),
        ]
        for qname, x0, y0, x1, y1 in quads:
            cell_res = run_onnx_pair(sess, pre_arr[y0:y1, x0:x1], post_arr[y0:y1, x0:x1])
            candidate_cells.append(
                {
                    "cell_id": f"{pair['id']}-{qname.lower()}",
                    "hero_pair_id": pair["id"],
                    "hero_title": pair["title"],
                    "quadrant": qname,
                    "crop_box": [int(x0), int(y0), int(x1), int(y1)],
                    **cell_res,
                }
            )

    runtime_info = {
        "onnx_providers": active_providers,
        "gpu_device": torch.cuda.get_device_name(0),
        "formula": "imageScore = (0.25 * minor + 0.60 * major + 1.00 * destroyed) / building_pixels",
        "hero_pairs": hero_results,
    }
    return runtime_info, candidate_cells


def train_humaid_gpu(train_path: pathlib.Path, test_path: pathlib.Path) -> tuple[dict[str, Any], pd.DataFrame, np.ndarray]:
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA GPU is required for HumAID training.")

    train_df = pd.read_parquet(train_path)
    test_df = pd.read_parquet(test_path)

    y_train = train_df["class_label"].isin(URGENT_HUMAID_LABELS).astype(np.float32).to_numpy()
    y_test = test_df["class_label"].isin(URGENT_HUMAID_LABELS).astype(np.int64).to_numpy()

    vectorizer = TfidfVectorizer(
        max_features=8000,
        ngram_range=(1, 2),
        sublinear_tf=True,
        min_df=3,
        strip_accents="unicode",
        lowercase=True,
    )
    X_train = vectorizer.fit_transform(train_df["tweet_text"].astype(str).tolist())
    X_test = vectorizer.transform(test_df["tweet_text"].astype(str).tolist())

    device = torch.device("cuda")
    # Convert sparse TF-IDF to PyTorch sparse CSR tensor on CUDA GPU
    X_tr_coo = X_train.tocoo()
    indices_tr = torch.tensor(np.vstack((X_tr_coo.row, X_tr_coo.col)), dtype=torch.long, device=device)
    values_tr = torch.tensor(X_tr_coo.data, dtype=torch.float32, device=device)
    X_tr_gpu = torch.sparse_coo_tensor(indices_tr, values_tr, size=X_tr_coo.shape, device=device).coalesce()

    X_te_coo = X_test.tocoo()
    indices_te = torch.tensor(np.vstack((X_te_coo.row, X_te_coo.col)), dtype=torch.long, device=device)
    values_te = torch.tensor(X_te_coo.data, dtype=torch.float32, device=device)
    X_te_gpu = torch.sparse_coo_tensor(indices_te, values_te, size=X_te_coo.shape, device=device).coalesce()

    y_tr_gpu = torch.tensor(y_train, dtype=torch.float32, device=device)

    n_features = X_train.shape[1]
    weights = torch.zeros((n_features, 1), dtype=torch.float32, device=device, requires_grad=True)
    bias = torch.zeros(1, dtype=torch.float32, device=device, requires_grad=True)

    # Balanced sample weighting equivalent to sklearn class_weight='balanced'
    pos_count = float(y_train.sum())
    neg_count = float(len(y_train) - pos_count)
    w_pos = len(y_train) / (2.0 * pos_count)
    w_neg = len(y_train) / (2.0 * neg_count)
    sample_weights = torch.where(y_tr_gpu > 0.5, w_pos, w_neg)

    l2_reg = 1e-4
    optimizer = torch.optim.LBFGS([weights, bias], lr=1.0, max_iter=80, history_size=20, line_search_fn="strong_wolfe")
    bce = torch.nn.BCEWithLogitsLoss(reduction="none")

    t0 = time.perf_counter()

    def closure():
        optimizer.zero_grad()
        logits = torch.sparse.mm(X_tr_gpu, weights).squeeze(1) + bias
        loss_vec = bce(logits, y_tr_gpu) * sample_weights
        loss = loss_vec.mean() + 0.5 * l2_reg * torch.sum(weights * weights)
        loss.backward()
        return loss

    optimizer.step(closure)
    train_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    with torch.no_grad():
        test_logits = (torch.sparse.mm(X_te_gpu, weights).squeeze(1) + bias).cpu().numpy()
    test_probs = 1.0 / (1.0 + np.exp(-np.clip(test_logits, -40.0, 40.0)))
    test_preds = (test_probs >= 0.5).astype(np.int64)

    prec, rec, f1, _ = precision_recall_fscore_support(y_test, test_preds, average="binary", zero_division=0)
    acc = accuracy_score(y_test, test_preds)
    auc = roc_auc_score(y_test, test_probs)
    cm = confusion_matrix(y_test, test_preds).tolist()

    coef_np = weights.detach().cpu().numpy().ravel()
    intercept_val = float(bias.detach().cpu().item())

    feature_names = vectorizer.get_feature_names_out()
    top_pos_idx = np.argsort(coef_np)[-15:][::-1]
    top_neg_idx = np.argsort(coef_np)[:15]

    vocab_dict = {str(term): int(idx) for term, idx in vectorizer.vocabulary_.items()}
    idf_list = [round(float(x), 6) for x in vectorizer.idf_.tolist()]
    coef_list = [round(float(x), 6) for x in coef_np.tolist()]

    print(
        f"HumAID GPU LogisticRegression ({torch.cuda.get_device_name(0)}, {train_ms}ms): "
        f"train={len(train_df)}, test={len(test_df)}, P={prec:.4f}, R={rec:.4f}, F1={f1:.4f}, AUC={auc:.4f}"
    )

    humaid_bundle = {
        "model_type": "TfidfVectorizer + LogisticRegression (PyTorch CUDA L-BFGS)",
        "gpu_device": torch.cuda.get_device_name(0),
        "train_ms": train_ms,
        "train_rows": int(len(train_df)),
        "test_rows": int(len(test_df)),
        "urgent_labels": sorted(URGENT_HUMAID_LABELS),
        "non_urgent_labels": sorted(set(train_df["class_label"].unique()) - URGENT_HUMAID_LABELS),
        "held_out_metrics": {
            "precision": round(float(prec), 4),
            "recall": round(float(rec), 4),
            "f1": round(float(f1), 4),
            "accuracy": round(float(acc), 4),
            "roc_auc": round(float(auc), 4),
            "confusion_matrix": {
                "tn": int(cm[0][0]),
                "fp": int(cm[0][1]),
                "fn": int(cm[1][0]),
                "tp": int(cm[1][1]),
            },
            "positive_support": int(y_test.sum()),
            "negative_support": int(len(y_test) - y_test.sum()),
        },
        "top_positive_terms": [
            {"term": str(feature_names[i]), "coef": round(float(coef_np[i]), 4)}
            for i in top_pos_idx
        ],
        "top_negative_terms": [
            {"term": str(feature_names[i]), "coef": round(float(coef_np[i]), 4)}
            for i in top_neg_idx
        ],
        "vectorizer": {
            "vocabulary": vocab_dict,
            "idf": idf_list,
            "ngram_range": [1, 2],
            "sublinear_tf": True,
            "lowercase": True,
        },
        "classifier": {
            "coef": coef_list,
            "intercept": round(intercept_val, 6),
        },
    }
    return humaid_bundle, test_df, test_probs


def round_coords(obj: Any, decimals: int = 5) -> Any:
    if isinstance(obj, list):
        if obj and isinstance(obj[0], (int, float)):
            return [round(float(obj[0]), decimals), round(float(obj[1]), decimals)]
        return [round_coords(x, decimals) for x in obj]
    return obj


def centroid_of_geometry(geom: dict[str, Any]) -> tuple[float, float]:
    pts: list[tuple[float, float]] = []

    def collect(coords: Any) -> None:
        if not isinstance(coords, list) or not coords:
            return
        if isinstance(coords[0], (int, float)):
            pts.append((float(coords[0]), float(coords[1])))
        else:
            for c in coords:
                collect(c)

    collect(geom.get("coordinates", []))
    if not pts:
        return 83.2185, 17.6868
    lons = [p[0] for p in pts]
    lats = [p[1] for p in pts]
    return round(sum(lons) / len(lons), 5), round(sum(lats) / len(lats), 5)


def extract_visakhapatnam_context(lgd_path: pathlib.Path, worldpop_path: pathlib.Path) -> list[dict[str, Any]]:
    with open(lgd_path, "r", encoding="utf-8") as f:
        gj = json.load(f)

    features = gj.get("features", [])
    if len(features) != 8:
        raise RuntimeError(f"Expected 8 Visakhapatnam mandals from LGD, got {len(features)}")

    mandals: list[dict[str, Any]] = []
    with rasterio.open(worldpop_path) as src:
        nodata = src.nodata
        for feat in features:
            props = feat.get("properties", {})
            geom = feat.get("geometry", {})
            out_img, _ = rasterio_mask(src, [geom], crop=True, filled=False)
            band = out_img[0]
            if np.ma.isMaskedArray(band):
                valid = band.compressed()
            else:
                valid = band.ravel()
            if nodata is not None:
                valid = valid[valid != nodata]
            valid = valid[np.isfinite(valid) & (valid >= 0)]
            pop_sum = float(np.sum(valid)) if valid.size > 0 else 0.0
            pixel_count = int(valid.size)

            shape_area_m2 = float(props.get("shape_Area") or 0.0)
            area_km2 = shape_area_m2 / 1_000_000.0 if shape_area_m2 > 0 else 1.0
            density = pop_sum / area_km2
            cen_lon, cen_lat = centroid_of_geometry(geom)

            mandals.append(
                {
                    "zone_id": f"vzg-{props.get('subdt_lgd')}",
                    "mandal_name": str(props.get("sdtname")),
                    "subdt_lgd": int(props.get("subdt_lgd")),
                    "dist_lgd": int(props.get("dist_lgd")),
                    "district_name": str(props.get("dtname_now") or props.get("dtname") or "Visakhapatnam"),
                    "lgd_status": str(props.get("lgd_status") or "current"),
                    "lgd_date": str(props.get("lgd_date") or ""),
                    "population_2020": round(pop_sum, 1),
                    "worldpop_pixels": pixel_count,
                    "area_km2": round(area_km2, 2),
                    "density_per_km2": round(density, 1),
                    "centroid": {"lon": cen_lon, "lat": cen_lat},
                    "geometry": {
                        "type": geom.get("type"),
                        "coordinates": round_coords(geom.get("coordinates"), 5),
                    },
                }
            )

    # Transparent normalized context score combining log-density and population share
    max_pop = max(m["population_2020"] for m in mandals) or 1.0
    max_log_dens = max(math.log1p(m["density_per_km2"]) for m in mandals) or 1.0
    for m in mandals:
        pop_norm = m["population_2020"] / max_pop
        dens_norm = math.log1p(m["density_per_km2"]) / max_log_dens
        m["context_score"] = round(0.45 * pop_norm + 0.55 * dens_norm, 6)
        m["context_formula"] = "0.45*(pop/max_pop) + 0.55*(log1p(density)/max_log1p_density)"

    return mandals


def score_text_terms(humaid_bundle: dict[str, Any], text: str, top_k: int = 8) -> dict[str, Any]:
    vocab = humaid_bundle["vectorizer"]["vocabulary"]
    idf = humaid_bundle["vectorizer"]["idf"]
    coef = humaid_bundle["classifier"]["coef"]
    intercept = humaid_bundle["classifier"]["intercept"]

    import re
    tokens = re.findall(r"(?u)\b\w\w+\b", text.lower())
    unigrams = tokens
    bigrams = [f"{tokens[i]} {tokens[i+1]}" for i in range(len(tokens) - 1)]
    counts: dict[int, int] = {}
    for tok in unigrams + bigrams:
        idx = vocab.get(tok)
        if idx is not None:
            counts[idx] = counts.get(idx, 0) + 1

    if not counts:
        prob = 1.0 / (1.0 + math.exp(-intercept))
        return {"text_score": round(prob, 6), "top_terms": []}

    raw_vec: dict[int, float] = {}
    norm_sq = 0.0
    for idx, cnt in counts.items():
        tf = 1.0 + math.log(cnt)
        val = tf * idf[idx]
        raw_vec[idx] = val
        norm_sq += val * val
    norm = math.sqrt(norm_sq) or 1.0

    inv_vocab = {idx: term for term, idx in vocab.items()}
    logit = intercept
    contribs = []
    for idx, val in raw_vec.items():
        tfidf_val = val / norm
        c = coef[idx]
        contrib = tfidf_val * c
        logit += contrib
        contribs.append(
            {
                "term": inv_vocab[idx],
                "tfidf": round(tfidf_val, 4),
                "coef": round(c, 4),
                "contribution": round(contrib, 4),
            }
        )
    prob = 1.0 / (1.0 + math.exp(-max(-40.0, min(40.0, logit))))
    contribs.sort(key=lambda x: abs(x["contribution"]), reverse=True)
    return {"text_score": round(prob, 6), "top_terms": contribs[:top_k]}


def pick_humaid_examples(
    test_df: pd.DataFrame,
    test_probs: np.ndarray,
    humaid_bundle: dict[str, Any],
) -> dict[str, list[dict[str, Any]]]:
    df = test_df.copy()
    df["row_idx"] = np.arange(len(df))
    df["prob"] = test_probs

    # Clean English tweets without excessive RT/@ noise, 60-220 chars
    mask_clean = (
        df["tweet_text"].str.len().between(55, 220)
        & ~df["tweet_text"].str.contains("http", case=False, na=False)
    )
    clean_df = df[mask_clean]

    high_urgent = clean_df[
        (clean_df["prob"] >= 0.86)
        & (clean_df["class_label"].isin(["infrastructure_and_utility_damage", "requests_or_urgent_needs", "rescue_volunteering_or_donation_effort", "injured_or_dead_people"]))
    ].sort_values("prob", ascending=False)

    mid_mixed = clean_df[
        clean_df["prob"].between(0.45, 0.72)
    ].sort_values("prob", ascending=False)

    low_non_urgent = clean_df[
        (clean_df["prob"] <= 0.16)
        & (clean_df["class_label"].isin(["sympathy_and_support", "not_humanitarian", "caution_and_advice"]))
    ].sort_values("prob", ascending=True)

    def to_records(sub: pd.DataFrame, limit: int) -> list[dict[str, Any]]:
        out = []
        seen_prefixes = set()
        for _, row in sub.iterrows():
            txt = str(row["tweet_text"]).strip()
            pref = txt[:35].lower()
            if pref in seen_prefixes:
                continue
            seen_prefixes.add(pref)
            scored = score_text_terms(humaid_bundle, txt)
            out.append(
                {
                    "humaid_test_row_index": int(row["row_idx"]),
                    "class_label": str(row["class_label"]),
                    "tweet_text": txt,
                    "text_score": scored["text_score"],
                    "top_terms": scored["top_terms"],
                }
            )
            if len(out) >= limit:
                break
        return out

    return {
        "high": to_records(high_urgent, 6),
        "mid": to_records(mid_mixed, 4),
        "low": to_records(low_non_urgent, 6),
    }


def build_zone_mappings(
    mandals: list[dict[str, Any]],
    candidate_cells: list[dict[str, Any]],
    humaid_pools: dict[str, list[dict[str, Any]]],
) -> list[dict[str, Any]]:
    # Sort candidate imagery cells with non-trivial buildings by image_score descending
    valid_cells = [c for c in candidate_cells if c["building_pixels"] >= 500]
    valid_cells.sort(key=lambda c: c["image_score"], reverse=True)
    if len(valid_cells) < 8:
        valid_cells = sorted(candidate_cells, key=lambda c: c["image_score"], reverse=True)

    # Sort mandals deterministically by subdt_lgd so mapping is reproducible
    # Put high-population urban/industrial mandals paired across high, conflicting, and low cells
    by_name = {m["mandal_name"]: m for m in mandals}
    ordered_names = [
        "Visakhapatnam (Urban)",
        "Gajuwaka",
        "Pedagantyada",
        "Visakhapatnam (Rural)",
        "Bheemunipatnam",
        "Pendurthi",
        "Anandapuram",
        "Padmanabham",
    ]
    ordered_mandals = [by_name[n] for n in ordered_names if n in by_name]
    for m in mandals:
        if m not in ordered_mandals:
            ordered_mandals.append(m)

    # Assign 8 distinct cells (high, high, medium-high, low, mid, low, high-conflict, low)
    # Index 0: highest damage cell + high text (corroborated critical)
    # Index 1: 2nd highest cell + high text (corroborated high)
    # Index 2: low/zero cell + high urgent text -> |Imagery - Text| > 0.35 VERIFY FIRST!
    # Index 3: 3rd highest cell + low text -> |Imagery - Text| > 0.35 VERIFY FIRST!
    # Index 4..7: mix of medium/low cells & mid/low texts
    high_cells = valid_cells[:4]
    low_cells = list(reversed(valid_cells[-4:]))

    cell_plan = [
        high_cells[0],  # Visakhapatnam (Urban) - high dmg + high text
        high_cells[1],  # Gajuwaka - high dmg + high text
        low_cells[0],   # Pedagantyada - low img + high text (DISAGREEMENT -> VERIFY FIRST)
        high_cells[2],  # Visakhapatnam (Rural) - high img + low text (DISAGREEMENT -> VERIFY FIRST)
        high_cells[3],  # Bheemunipatnam - moderate img + mid text
        low_cells[1],   # Pendurthi - low img + mid text
        low_cells[2],   # Anandapuram - low img + low text
        low_cells[3],   # Padmanabham - lowest img + lowest text
    ]

    text_plan = [
        humaid_pools["high"][0],
        humaid_pools["high"][1],
        humaid_pools["high"][2],
        humaid_pools["low"][0],
        humaid_pools["mid"][0],
        humaid_pools["mid"][1],
        humaid_pools["low"][1],
        humaid_pools["low"][2],
    ]

    zones: list[dict[str, Any]] = []
    for idx, mandal in enumerate(ordered_mandals):
        cell = cell_plan[idx]
        rep = text_plan[idx]
        img_s = float(cell["image_score"])
        txt_s = float(rep["text_score"])
        ctx_s = float(mandal["context_score"])

        # Transparent named proxy reference label (NOT field-validated ground truth):
        # Combines structural imagery proxy & context exposure for ablation reference benchmarking.
        proxy_severity = round(0.55 * img_s + 0.25 * txt_s + 0.20 * ctx_s, 6)

        zones.append(
            {
                **mandal,
                "imagery_score": img_s,
                "text_score": txt_s,
                "imagery_evidence": {
                    "cell_id": cell["cell_id"],
                    "hero_pair_id": cell["hero_pair_id"],
                    "hero_title": cell["hero_title"],
                    "quadrant": cell["quadrant"],
                    "crop_box": cell["crop_box"],
                    "width": cell["width"],
                    "height": cell["height"],
                    "inference_ms": cell["inference_ms"],
                    "pixel_counts": cell["pixel_counts"],
                    "building_pixels": cell["building_pixels"],
                    "image_score": cell["image_score"],
                    "pre_data_uri": cell["pre_data_uri"],
                    "post_data_uri": cell["post_data_uri"],
                    "overlay_data_uri": cell["overlay_data_uri"],
                    "mapping_note": (
                        f"Proxy imagery cell {cell['cell_id']} ({cell['quadrant']} quadrant, "
                        f"crop {cell['crop_box']}) from xBD {cell['hero_title']} mapped to "
                        f"{mandal['mandal_name']} mandal for multimodal benchmark evaluation."
                    ),
                },
                "text_evidence": {
                    "humaid_test_row_index": rep["humaid_test_row_index"],
                    "class_label": rep["class_label"],
                    "tweet_text": rep["tweet_text"],
                    "text_score": rep["text_score"],
                    "top_terms": rep["top_terms"],
                    "mapping_note": (
                        f"Held-out QCRI HumAID test row #{rep['humaid_test_row_index']} "
                        f"(label='{rep['class_label']}') mapped as English crisis report proxy "
                        f"to {mandal['mandal_name']}."
                    ),
                },
                "named_reference": {
                    "reference_name": "visakhapatnam_proxy_reference_v1",
                    "proxy_severity_score": proxy_severity,
                    "is_high_priority_reference": bool(proxy_severity >= 0.34 or (img_s >= 0.30 and ctx_s >= 0.50)),
                    "note": (
                        "Named benchmark proxy reference computed from real xBD cell severity, "
                        "HumAID urgency, and WorldPop exposure. NOT field-validated ground truth."
                    ),
                },
            }
        )
    return zones


def main() -> None:
    print("=== TRINETRA Fusion Real Model & Data Builder (GPU) ===")
    sources = fetch_all_sources()

    onnx_runtime_info, candidate_cells = evaluate_damage_spotter_gpu(CACHE_DIR / "damage_int8.onnx")
    humaid_bundle, test_df, test_probs = train_humaid_gpu(
        CACHE_DIR / "humaid_train.parquet",
        CACHE_DIR / "humaid_test.parquet",
    )
    mandals = extract_visakhapatnam_context(
        CACHE_DIR / "lgd_visakhapatnam_subdistricts.geojson",
        CACHE_DIR / "ind_ppp_2020_1km_Aggregated_UNadj.tif",
    )
    humaid_pools = pick_humaid_examples(test_df, test_probs, humaid_bundle)
    zones = build_zone_mappings(mandals, candidate_cells, humaid_pools)

    assessment_payload = {
        "schema_version": "1.0.0",
        "generated_at": BUILD_ISO,
        "build_date": BUILD_DATE,
        "gpu_device": torch.cuda.get_device_name(0),
        "default_weights": {"imagery": 0.50, "text": 0.30, "context": 0.20},
        "disagreement_threshold": 0.35,
        "disagreement_penalty": 0.82,
        "disclaimers": {
            "human_verification_required": True,
            "confidence_is_calibrated": False,
            "team_trained_claim": False,
            "live_feed_claim": False,
            "field_validated_claim": False,
            "zone_mapping_summary": (
                "Each of the 8 real Visakhapatnam LGD mandals (dist_lgd=520) carries real WorldPop 2020 "
                "population/density context, paired deterministically with a real GPU-scored 512x512 cell "
                "from the 3 damage-spotter xBD hero pairs (Palu, Santa Rosa, Matthew) and a real held-out "
                "QCRI HumAID test tweet. Imagery and tweet pairings are documented benchmark proxies, not "
                "live Visakhapatnam satellite acquisitions or officer-verified field reports."
            ),
        },
        "onnx_damage_spotter": onnx_runtime_info,
        "humaid_model": humaid_bundle,
        "zones": zones,
    }

    OUT_DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_DATA_PATH, "w", encoding="utf-8") as f:
        json.dump(assessment_payload, f, indent=2)

    sources_payload = {
        "schema_version": "1.0.0",
        "generated_at": BUILD_ISO,
        "sources": list(sources.values()),
    }
    OUT_SOURCES_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_SOURCES_PATH, "w", encoding="utf-8") as f:
        json.dump(sources_payload, f, indent=2)

    print(f"\nWrote {OUT_DATA_PATH} ({OUT_DATA_PATH.stat().st_size:,} bytes)")
    print(f"Wrote {OUT_SOURCES_PATH} ({OUT_SOURCES_PATH.stat().st_size:,} bytes)")
    for z in zones:
        delta = abs(z["imagery_score"] - z["text_score"])
        flag = "VERIFY FIRST" if delta > 0.35 else "OK"
        print(
            f"  {z['mandal_name']:24s} | img={z['imagery_score']:.3f} ({z['imagery_evidence']['cell_id']}) "
            f"| txt={z['text_score']:.3f} | ctx={z['context_score']:.3f} (pop={z['population_2020']:,.0f}) | {flag}"
        )


if __name__ == "__main__":
    main()
