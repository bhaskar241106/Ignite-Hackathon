from __future__ import annotations

import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

from shapely.geometry import MultiPolygon, Polygon, mapping, shape
from shapely.validation import make_valid

AP_DISTRICTS = [
    "Alluri Sitharama Raju",
    "Anakapalli",
    "Anantapur",
    "Annamayya",
    "Bapatla",
    "Chittoor",
    "Dr. B. R. Ambedkar Konaseema",
    "East Godavari",
    "Eluru",
    "Guntur",
    "Kakinada",
    "Krishna",
    "Kurnool",
    "Nandyal",
    "NTR",
    "Palnadu",
    "Parvathipuram Manyam",
    "Prakasam",
    "Sri Potti Sriramulu Nellore",
    "Sri Sathya Sai",
    "Srikakulam",
    "Tirupati",
    "Visakhapatnam",
    "Vizianagaram",
    "West Godavari",
    "YSR",
]


def _load_env_local(repo_root: Path) -> dict[str, str]:
    env_path = repo_root / ".env.local"
    out: dict[str, str] = {}
    if env_path.exists():
        for line in env_path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip()
    return out


def _nominatim_geojson(query_params: dict[str, str]) -> dict | None:
    qs = urllib.parse.urlencode(
        {
            **query_params,
            "format": "geojson",
            "polygon_geojson": "1",
            "polygon_threshold": "0.004",
            "limit": "1",
        }
    )
    url = f"https://nominatim.openstreetmap.org/search?{qs}"
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "TRINETRA-CommandCentre/1.0"})
            with urllib.request.urlopen(req, timeout=25) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            feats = data.get("features") or []
            return feats[0] if feats else None
        except Exception:
            if attempt == 2:
                return None
            time.sleep(2.0)
    return None


def _to_multipolygon(geojson_geom: dict) -> MultiPolygon | None:
    geom = shape(geojson_geom)
    if not geom.is_valid:
        geom = make_valid(geom)
    if isinstance(geom, Polygon):
        return MultiPolygon([geom])
    if isinstance(geom, MultiPolygon):
        return geom
    polys = [g for g in getattr(geom, "geoms", []) if isinstance(g, (Polygon, MultiPolygon))]
    flat: list[Polygon] = []
    for p in polys:
        if isinstance(p, Polygon):
            flat.append(p)
        else:
            flat.extend(p.geoms)
    return MultiPolygon(flat) if flat else None


def _supabase_request(url: str, service_key: str, method: str, payload: dict | list | None = None):
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Prefer": "return=representation,resolution=merge-duplicates",
    }
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, data=data, headers=headers, method=method)
            with urllib.request.urlopen(req, timeout=30) as resp:
                body = resp.read().decode("utf-8")
                return json.loads(body) if body else None
        except Exception:
            if attempt == 2:
                raise
            time.sleep(2.0)
    return None


def main() -> None:
    repo_root = Path(__file__).resolve().parents[3]
    env = _load_env_local(repo_root)
    sb_url = env.get("SUPABASE_URL", "").rstrip("/")
    sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not sb_url or not sb_key:
        raise RuntimeError("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local")

    print("1. Loading Andhra Pradesh state boundary from Nominatim (OSM ODbL 1.0)...")
    state_cache = Path("/tmp/ap_state.geojson")
    if state_cache.exists():
        state_fc = json.loads(state_cache.read_text(encoding="utf-8"))
        state_feat = (state_fc.get("features") or [None])[0]
    else:
        state_feat = _nominatim_geojson({"state": "Andhra Pradesh", "country": "India"})
    if not state_feat:
        raise RuntimeError("Andhra Pradesh boundary not found.")

    ap_geom = _to_multipolygon(state_feat["geometry"])
    assert ap_geom is not None

    states = _supabase_request(f"{sb_url}/rest/v1/states?select=id,name&name=eq.Andhra%20Pradesh", sb_key, "GET")
    ap_state_id = states[0]["id"]

    _supabase_request(
        f"{sb_url}/rest/v1/states?id=eq.{ap_state_id}",
        sb_key,
        "PATCH",
        {
            "boundary_geom": mapping(ap_geom),
            "centroid": mapping(ap_geom.representative_point()),
            "source_name": "OpenStreetMap / Nominatim (ODbL 1.0 - Public Reference, Not APSAC Official)",
            "metadata": {"licence": "ODbL 1.0", "osm_id": state_feat.get("properties", {}).get("osm_id")},
            "is_active": True,
        },
    )
    print(f"   Updated Andhra Pradesh state boundary ({ap_state_id}).")

    print("2. Fetching & importing 26 Andhra Pradesh districts...")
    existing_rows = _supabase_request(
        f"{sb_url}/rest/v1/districts?select=name&state_id=eq.{ap_state_id}",
        sb_key,
        "GET",
    ) or []
    existing_names = {r["name"] for r in existing_rows}
    imported = 0
    for name in AP_DISTRICTS:
        if name in existing_names:
            imported += 1
            print(f"   -> Already present ({imported}): {name}")
            continue
        time.sleep(1.1)
        feat = _nominatim_geojson({"county": f"{name} district", "state": "Andhra Pradesh", "country": "India"})
        if not feat:
            feat = _nominatim_geojson({"q": f"{name}, Andhra Pradesh, India"})
        if not feat or feat["geometry"]["type"] not in ("Polygon", "MultiPolygon"):
            print(f"   ! Skipped {name} (no polygon)")
            continue

        d_geom = _to_multipolygon(feat["geometry"])
        if d_geom is None or d_geom.is_empty:
            continue

        payload = {
            "state_id": ap_state_id,
            "name": name,
            "boundary_geom": mapping(d_geom),
            "centroid": mapping(d_geom.representative_point()),
            "source_name": "OpenStreetMap / Nominatim (ODbL 1.0 - Public Reference, Not APSAC Official)",
            "metadata": {"licence": "ODbL 1.0", "osm_id": feat.get("properties", {}).get("osm_id")},
            "is_active": True,
        }
        _supabase_request(f"{sb_url}/rest/v1/districts?on_conflict=state_id,name", sb_key, "POST", payload)
        imported += 1
        print(f"   -> Imported district ({imported}): {name}")

    print(f"3. Done! Imported/updated {imported} Andhra Pradesh districts.")


if __name__ == "__main__":
    main()
