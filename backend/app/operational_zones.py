from __future__ import annotations

import hashlib
import json
import math
import os
import re
import sqlite3
import time
import urllib.error
import urllib.request
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Protocol

from fastapi import APIRouter, Header, HTTPException, Query
from pydantic import BaseModel, Field

router = APIRouter(prefix="/operational-zones", tags=["operational-zones"])

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "operational_zones.db"

VALID_SEVERITIES = {"critical", "high", "moderate", "low"}
VALID_STATUSES = {"draft", "active", "under_review", "resolved", "archived"}
OFFICER_WRITE_ROLES = {"state_admin", "command_operator", "field_officer", "analyst"}
PUBLISH_ROLES = {"state_admin", "command_operator", "field_officer"}
ADMIN_OR_OPERATOR_ROLES = {"state_admin", "command_operator"}


def _utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _load_env_local() -> dict[str, str]:
    env_path = Path(__file__).resolve().parent.parent.parent / ".env.local"
    out: dict[str, str] = {}
    if not env_path.exists():
        return out
    for line in env_path.read_text(encoding="utf-8").splitlines():
        s = line.strip()
        if not s or s.startswith("#") or "=" not in s:
            continue
        k, v = s.split("=", 1)
        out[k.strip()] = v.strip().strip("'\"")
    return out


def _get_conn() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS operational_zones (
            id TEXT PRIMARY KEY,
            zone_code TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL,
            category TEXT NOT NULL,
            severity TEXT NOT NULL,
            status TEXT NOT NULL,
            description TEXT NOT NULL,
            operational_instructions TEXT NOT NULL,
            intelligence_references_json TEXT NOT NULL DEFAULT '[]',
            assigned_officer TEXT NOT NULL DEFAULT '',
            assigned_unit TEXT NOT NULL DEFAULT '',
            recipient_groups_json TEXT NOT NULL DEFAULT '[]',
            location_summary TEXT NOT NULL DEFAULT '',
            created_by TEXT NOT NULL,
            created_by_email TEXT NOT NULL DEFAULT '',
            published_at TEXT,
            resolved_at TEXT,
            archived_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        """
    )
    existing_cols = {
        r[1] for r in conn.execute("PRAGMA table_info(operational_zones)").fetchall()
    }
    for col_name, col_def in [
        ("responsible_ps", "TEXT NOT NULL DEFAULT ''"),
        ("district_police", "TEXT NOT NULL DEFAULT ''"),
        ("specific_officer", "TEXT NOT NULL DEFAULT ''"),
        ("idempotency_key", "TEXT"),
    ]:
        if col_name not in existing_cols:
            conn.execute(f"ALTER TABLE operational_zones ADD COLUMN {col_name} {col_def}")
    conn.executescript(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS idx_op_zones_idempotency
            ON operational_zones(idempotency_key) WHERE idempotency_key IS NOT NULL;

        CREATE TABLE IF NOT EXISTS operational_zone_geometries (
            id TEXT PRIMARY KEY,
            zone_id TEXT NOT NULL REFERENCES operational_zones(id) ON DELETE CASCADE,
            geometry_type TEXT NOT NULL,
            geometry_geojson TEXT NOT NULL,
            coordinate_reference_system TEXT NOT NULL DEFAULT 'EPSG:4326',
            area_sq_km REAL NOT NULL,
            version INTEGER NOT NULL,
            is_current INTEGER NOT NULL DEFAULT 1,
            updated_by TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS operational_zone_notifications (
            id TEXT PRIMARY KEY,
            zone_id TEXT NOT NULL REFERENCES operational_zones(id) ON DELETE CASCADE,
            recipient_group TEXT NOT NULL,
            recipient_identifier TEXT NOT NULL,
            notification_type TEXT NOT NULL,
            message TEXT NOT NULL,
            simulation_status TEXT NOT NULL,
            payload_snapshot_json TEXT NOT NULL,
            created_by TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS operational_zone_assignments (
            id TEXT PRIMARY KEY,
            zone_id TEXT NOT NULL REFERENCES operational_zones(id) ON DELETE CASCADE,
            assigned_officer TEXT NOT NULL,
            assigned_unit TEXT NOT NULL,
            jurisdiction TEXT NOT NULL DEFAULT 'Andhra Pradesh',
            assignment_status TEXT NOT NULL DEFAULT 'assigned',
            assigned_by TEXT NOT NULL,
            assigned_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS operational_zone_audit_logs (
            id TEXT PRIMARY KEY,
            zone_id TEXT NOT NULL REFERENCES operational_zones(id) ON DELETE CASCADE,
            performed_by TEXT NOT NULL,
            performed_by_email TEXT NOT NULL DEFAULT '',
            action_type TEXT NOT NULL,
            previous_value_json TEXT,
            new_value_json TEXT,
            created_at TEXT NOT NULL
        );
        """
    )
    return conn


# ---------------------------------------------------------------------------
# GeoJSON Polygon Validation & Geodesic Area (WGS84 / EPSG:4326)
# ---------------------------------------------------------------------------
def _segments_intersect(
    p1: tuple[float, float],
    p2: tuple[float, float],
    p3: tuple[float, float],
    p4: tuple[float, float],
) -> bool:
    def ccw(a: tuple[float, float], b: tuple[float, float], c: tuple[float, float]) -> float:
        return (c[1] - a[1]) * (b[0] - a[0]) - (b[1] - a[1]) * (c[0] - a[0])

    d1 = ccw(p3, p4, p1)
    d2 = ccw(p3, p4, p2)
    d3 = ccw(p1, p2, p3)
    d4 = ccw(p1, p2, p4)
    return ((d1 > 0 and d2 < 0) or (d1 < 0 and d2 > 0)) and (
        (d3 > 0 and d4 < 0) or (d3 < 0 and d4 > 0)
    )


def validate_and_measure_polygon(geojson: dict[str, Any]) -> tuple[dict[str, Any], float]:
    if not isinstance(geojson, dict) or geojson.get("type") != "Polygon":
        raise HTTPException(status_code=400, detail="Geometry must be a GeoJSON Polygon.")
    coords = geojson.get("coordinates")
    if not isinstance(coords, list) or len(coords) == 0 or not isinstance(coords[0], list):
        raise HTTPException(status_code=400, detail="Polygon coordinates must contain an outer ring.")

    ring = coords[0]
    if len(ring) < 4:
        raise HTTPException(status_code=400, detail="Polygon outer ring must have at least 4 coordinates.")

    parsed: list[list[float]] = []
    for pt in ring:
        if not isinstance(pt, list) or len(pt) < 2:
            raise HTTPException(status_code=400, detail="Invalid coordinate pair in polygon.")
        lon = float(pt[0])
        lat = float(pt[1])
        if not (-180.0 <= lon <= 180.0 and -90.0 <= lat <= 90.0):
            raise HTTPException(status_code=400, detail="Coordinates out of WGS84 bounds.")
        parsed.append([round(lon, 6), round(lat, 6)])

    if parsed[0][0] != parsed[-1][0] or parsed[0][1] != parsed[-1][1]:
        parsed.append([parsed[0][0], parsed[0][1]])

    # Check non-adjacent edge self-intersection
    n_edges = len(parsed) - 1
    if n_edges < 3:
        raise HTTPException(status_code=400, detail="Polygon must have at least 3 distinct vertices.")
    for i in range(n_edges):
        a1 = (parsed[i][0], parsed[i][1])
        a2 = (parsed[i + 1][0], parsed[i + 1][1])
        for j in range(i + 2, n_edges):
            if i == 0 and j == n_edges - 1:
                continue
            b1 = (parsed[j][0], parsed[j][1])
            b2 = (parsed[j + 1][0], parsed[j + 1][1])
            if _segments_intersect(a1, a2, b1, b2):
                raise HTTPException(
                    status_code=400,
                    detail="Invalid self-intersecting polygon geometry. Please adjust vertices.",
                )

    # Geodesic area on WGS84 sphere (km^2)
    earth_r = 6371.0088
    area_rad = 0.0
    for i in range(n_edges):
        lon1, lat1 = math.radians(parsed[i][0]), math.radians(parsed[i][1])
        lon2, lat2 = math.radians(parsed[i + 1][0]), math.radians(parsed[i + 1][1])
        area_rad += (lon2 - lon1) * (2.0 + math.sin(lat1) + math.sin(lat2))
    area_sq_km = round(abs(area_rad * earth_r * earth_r / 2.0), 4)

    if area_sq_km <= 0.0001:
        raise HTTPException(
            status_code=400,
            detail="Selected polygon area is too small or degenerate. Draw a larger area.",
        )

    normalized = {"type": "Polygon", "coordinates": [parsed]}
    return normalized, area_sq_km


# ---------------------------------------------------------------------------
# Auth & RBAC Verification (Supabase Auth + user_roles)
# ---------------------------------------------------------------------------
class AuthContext(BaseModel):
    user_id: str
    email: str
    roles: list[str]


_AUTH_CACHE: dict[str, tuple[float, AuthContext]] = {}
_AUTH_CACHE_TTL_SEC = 60.0


def _verify_auth(authorization: str | None) -> AuthContext:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Missing Supabase Bearer token.")
    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(status_code=401, detail="Empty Bearer token.")

    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    cached = _AUTH_CACHE.get(token_hash)
    if cached and (time.monotonic() - cached[0]) < _AUTH_CACHE_TTL_SEC:
        return cached[1]

    env = _load_env_local()
    supabase_url = (os.getenv("SUPABASE_URL") or env.get("SUPABASE_URL") or env.get("VITE_SUPABASE_URL") or "").rstrip("/")
    service_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY") or env.get("SUPABASE_SERVICE_ROLE_KEY") or ""
    anon_key = os.getenv("VITE_SUPABASE_ANON_KEY") or env.get("VITE_SUPABASE_ANON_KEY") or service_key

    if not supabase_url or not service_key:
        raise HTTPException(status_code=503, detail="Supabase Auth configuration missing on backend.")

    # Verify JWT with Supabase Auth
    req = urllib.request.Request(
        f"{supabase_url}/auth/v1/user",
        headers={
            "apikey": anon_key,
            "Authorization": f"Bearer {token}",
            "User-Agent": "trinetra-backend/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            user_obj = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raise HTTPException(status_code=401, detail=f"Invalid or expired session (HTTP {exc.code}).") from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Auth verification failed: {exc}") from exc

    uid = str(user_obj.get("id") or "")
    email = str(user_obj.get("email") or "")
    if not uid:
        raise HTTPException(status_code=401, detail="Token missing user ID.")

    # Fetch RBAC roles from user_roles
    roles: list[str] = []
    r_req = urllib.request.Request(
        f"{supabase_url}/rest/v1/user_roles?select=roles(code)&user_id=eq.{uid}",
        headers={
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "User-Agent": "trinetra-backend/1.0",
        },
    )
    try:
        with urllib.request.urlopen(r_req, timeout=8) as r_resp:
            rows = json.loads(r_resp.read().decode("utf-8"))
            if isinstance(rows, list):
                for row in rows:
                    code = (row.get("roles") or {}).get("code")
                    if code:
                        roles.append(str(code))
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Role lookup failed: {exc}") from exc

    if not roles:
        roles = ["observer"]

    ctx = AuthContext(user_id=uid, email=email, roles=roles)
    _AUTH_CACHE[token_hash] = (time.monotonic(), ctx)
    return ctx


def _require_any_role(auth: AuthContext, allowed: set[str], action_label: str) -> None:
    if not any(r in allowed for r in auth.roles):
        raise HTTPException(
            status_code=403,
            detail=f"Permission denied: role {auth.roles} cannot {action_label}.",
        )


# ---------------------------------------------------------------------------
# HERO-Ready Notification Adapter Interface & Simulation
# ---------------------------------------------------------------------------
class NotificationAdapter(Protocol):
    def dispatch(
        self,
        conn: sqlite3.Connection,
        zone_row: sqlite3.Row,
        geometry_geojson: dict[str, Any],
        area_sq_km: float,
        auth: AuthContext,
    ) -> list[dict[str, Any]]: ...


class SimulatedHeroNotificationAdapter:
    """Backend-persisted simulation adapter; replaceable with live HERO endpoint later."""

    def dispatch(
        self,
        conn: sqlite3.Connection,
        zone_row: sqlite3.Row,
        geometry_geojson: dict[str, Any],
        area_sq_km: float,
        auth: AuthContext,
    ) -> list[dict[str, Any]]:
        groups = json.loads(zone_row["recipient_groups_json"] or "[]")
        if not groups:
            groups = ["District Command Desk"]

        now = _utc_now()
        hero_payload = {
            "incident_id": zone_row["id"],
            "zone_code": zone_row["zone_code"],
            "incident_title": zone_row["title"],
            "severity": zone_row["severity"],
            "status": "active",
            "geojson": geometry_geojson,
            "area_sq_km": area_sq_km,
            "description": zone_row["description"],
            "operational_instructions": zone_row["operational_instructions"],
            "recipient_groups": groups,
            "published_at": now,
        }

        created_records: list[dict[str, Any]] = []
        for idx, grp in enumerate(groups):
            nid = str(uuid.uuid4())
            slug = re.sub(r"[^a-z0-9]+", "_", grp.lower()).strip("_") or "responders"
            ident = f"{slug}@sim-hero.trinetra.internal"
            sim_status = "pending" if "backup" in grp.lower() else "simulated_delivered"
            msg = (
                f"[SIMULATED ALERT] {zone_row['severity'].upper()} ({zone_row['zone_code']}): "
                f"{zone_row['title']}. Instructions: {zone_row['operational_instructions'] or 'Monitor and stand by.'}"
            )
            conn.execute(
                """
                INSERT INTO operational_zone_notifications (
                    id, zone_id, recipient_group, recipient_identifier, notification_type,
                    message, simulation_status, payload_snapshot_json, created_by, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    nid,
                    zone_row["id"],
                    grp,
                    ident,
                    "simulated_hero_dispatch",
                    msg,
                    sim_status,
                    json.dumps(hero_payload),
                    auth.user_id,
                    now,
                ),
            )
            created_records.append(
                {
                    "id": nid,
                    "zone_id": zone_row["id"],
                    "recipient_group": grp,
                    "recipient_identifier": ident,
                    "notification_type": "simulated_hero_dispatch",
                    "message": msg,
                    "simulation_status": sim_status,
                    "payload_snapshot": hero_payload,
                    "created_at": now,
                }
            )
        return created_records


notification_adapter: NotificationAdapter = SimulatedHeroNotificationAdapter()


# ---------------------------------------------------------------------------
# Request Schemas
# ---------------------------------------------------------------------------
class CreateOperationalZoneRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    category: str = Field(default="other_operational_emergency", min_length=1, max_length=80)
    severity: str = Field(..., pattern="^(critical|high|moderate|low)$")
    description: str = Field(default="")
    operational_instructions: str = Field(default="")
    intelligence_references: list[str] = Field(default_factory=list)
    responsible_ps: str = Field(default="")
    district_police: str = Field(default="")
    specific_officer: str = Field(default="")
    assigned_officer: str = Field(default="")
    assigned_unit: str = Field(default="")
    recipient_groups: list[str] = Field(default_factory=list)
    location_summary: str = Field(default="")
    geometry_type: str = Field(..., pattern="^(rectangle|polygon)$")
    geometry_geojson: dict[str, Any]
    publish_immediately: bool = False
    idempotency_key: str | None = None


class UpdateOperationalZoneRequest(BaseModel):
    title: str | None = None
    category: str | None = None
    severity: str | None = None
    status: str | None = None
    description: str | None = None
    operational_instructions: str | None = None
    intelligence_references: list[str] | None = None
    responsible_ps: str | None = None
    district_police: str | None = None
    specific_officer: str | None = None
    assigned_officer: str | None = None
    assigned_unit: str | None = None
    recipient_groups: list[str] | None = None
    location_summary: str | None = None
    notes: str = ""


class UpdateGeometryRequest(BaseModel):
    geometry_type: str = Field(..., pattern="^(rectangle|polygon)$")
    geometry_geojson: dict[str, Any]


class LifecycleActionRequest(BaseModel):
    notes: str = ""


def _serialize_zone(conn: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
    geom_row = conn.execute(
        """
        SELECT * FROM operational_zone_geometries
        WHERE zone_id = ? AND is_current = 1
        ORDER BY version DESC LIMIT 1
        """,
        (row["id"],),
    ).fetchone()
    notif_count = conn.execute(
        "SELECT COUNT(*) FROM operational_zone_notifications WHERE zone_id = ?",
        (row["id"],),
    ).fetchone()[0]
    return {
        "id": row["id"],
        "zone_code": row["zone_code"],
        "title": row["title"],
        "category": row["category"],
        "severity": row["severity"],
        "status": row["status"],
        "description": row["description"],
        "operational_instructions": row["operational_instructions"],
        "intelligence_references": json.loads(row["intelligence_references_json"] or "[]"),
        "assigned_officer": row["specific_officer"] or row["assigned_officer"],
        "assigned_unit": row["responsible_ps"] or row["assigned_unit"],
        "responsible_ps": row["responsible_ps"] or row["assigned_unit"],
        "district_police": row["district_police"],
        "specific_officer": row["specific_officer"] or row["assigned_officer"],
        "recipient_groups": json.loads(row["recipient_groups_json"] or "[]"),
        "location_summary": row["location_summary"],
        "created_by": row["created_by"],
        "created_by_email": row["created_by_email"],
        "published_at": row["published_at"],
        "resolved_at": row["resolved_at"],
        "archived_at": row["archived_at"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "notification_count": notif_count,
        "geometry": (
            {
                "id": geom_row["id"],
                "geometry_type": geom_row["geometry_type"],
                "geometry_geojson": json.loads(geom_row["geometry_geojson"]),
                "coordinate_reference_system": geom_row["coordinate_reference_system"],
                "area_sq_km": geom_row["area_sq_km"],
                "version": geom_row["version"],
                "updated_at": geom_row["updated_at"],
            }
            if geom_row
            else None
        ),
    }


def _record_audit(
    conn: sqlite3.Connection,
    zone_id: str,
    auth: AuthContext,
    action_type: str,
    previous_value: dict[str, Any] | None,
    new_value: dict[str, Any] | None,
) -> None:
    conn.execute(
        """
        INSERT INTO operational_zone_audit_logs (
            id, zone_id, performed_by, performed_by_email, action_type,
            previous_value_json, new_value_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            str(uuid.uuid4()),
            zone_id,
            auth.user_id,
            auth.email,
            action_type,
            json.dumps(previous_value) if previous_value is not None else None,
            json.dumps(new_value) if new_value is not None else None,
            _utc_now(),
        ),
    )


# ---------------------------------------------------------------------------
# API Endpoints
# ---------------------------------------------------------------------------
@router.post("")
def create_operational_zone(
    req: CreateOperationalZoneRequest,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    auth = _verify_auth(authorization)
    _require_any_role(auth, OFFICER_WRITE_ROLES, "create operational alert zones")
    if req.publish_immediately:
        _require_any_role(auth, PUBLISH_ROLES, "publish operational alert zones")

    with _get_conn() as conn:
        if req.idempotency_key:
            existing = conn.execute(
                "SELECT * FROM operational_zones WHERE idempotency_key = ?",
                (req.idempotency_key,),
            ).fetchone()
            if existing:
                notifs = [
                    {
                        "id": n["id"],
                        "recipient_group": n["recipient_group"],
                        "recipient_identifier": n["recipient_identifier"],
                        "notification_type": n["notification_type"],
                        "message": n["message"],
                        "simulation_status": n["simulation_status"],
                        "payload_snapshot": json.loads(n["payload_snapshot_json"]),
                        "created_at": n["created_at"],
                    }
                    for n in conn.execute(
                        "SELECT * FROM operational_zone_notifications WHERE zone_id = ? ORDER BY created_at DESC",
                        (existing["id"],),
                    ).fetchall()
                ]
                return {
                    "zone": _serialize_zone(conn, existing),
                    "notifications": notifs,
                    "already_published": existing["status"] == "active",
                }

    normalized_geojson, area_sq_km = validate_and_measure_polygon(req.geometry_geojson)
    now = _utc_now()
    zone_id = str(uuid.uuid4())
    zone_code = f"OAZ-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{zone_id[:5].upper()}"
    eff_ps = (req.responsible_ps or req.assigned_unit).strip()
    eff_officer = (req.specific_officer or req.assigned_officer).strip()
    eff_district = req.district_police.strip()
    initial_status = "active" if req.publish_immediately else "draft"
    published_at = now if req.publish_immediately else None

    with _get_conn() as conn:
        conn.execute(
            """
            INSERT INTO operational_zones (
                id, zone_code, title, category, severity, status, description,
                operational_instructions, intelligence_references_json, assigned_officer,
                assigned_unit, responsible_ps, district_police, specific_officer,
                idempotency_key, recipient_groups_json, location_summary, created_by,
                created_by_email, published_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                zone_id,
                zone_code,
                req.title.strip(),
                req.category.strip(),
                req.severity,
                initial_status,
                req.description.strip(),
                req.operational_instructions.strip(),
                json.dumps(req.intelligence_references),
                eff_officer,
                eff_ps,
                eff_ps,
                eff_district,
                eff_officer,
                req.idempotency_key,
                json.dumps(req.recipient_groups),
                req.location_summary.strip() or eff_district,
                auth.user_id,
                auth.email,
                published_at,
                now,
                now,
            ),
        )
        conn.execute(
            """
            INSERT INTO operational_zone_geometries (
                id, zone_id, geometry_type, geometry_geojson, coordinate_reference_system,
                area_sq_km, version, is_current, updated_by, updated_at
            ) VALUES (?, ?, ?, ?, 'EPSG:4326', ?, 1, 1, ?, ?)
            """,
            (
                str(uuid.uuid4()),
                zone_id,
                req.geometry_type,
                json.dumps(normalized_geojson),
                area_sq_km,
                auth.user_id,
                now,
            ),
        )
        if eff_officer or eff_ps:
            conn.execute(
                """
                INSERT INTO operational_zone_assignments (
                    id, zone_id, assigned_officer, assigned_unit, jurisdiction, assigned_by, assigned_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid.uuid4()),
                    zone_id,
                    eff_officer,
                    eff_ps,
                    eff_district or "Andhra Pradesh",
                    auth.user_id,
                    now,
                ),
            )
        _record_audit(
            conn,
            zone_id,
            auth,
            "created_and_published" if req.publish_immediately else "created_draft",
            None,
            {
                "title": req.title.strip(),
                "severity": req.severity,
                "status": initial_status,
                "area_sq_km": area_sq_km,
                "responsible_ps": eff_ps,
                "district_police": eff_district,
            },
        )
        row = conn.execute("SELECT * FROM operational_zones WHERE id = ?", (zone_id,)).fetchone()
        notifications: list[dict[str, Any]] = []
        if req.publish_immediately:
            notifications = notification_adapter.dispatch(
                conn, row, normalized_geojson, area_sq_km, auth
            )
        conn.commit()
        return {
            "zone": _serialize_zone(conn, row),
            "notifications": notifications,
            "already_published": False,
        }


@router.get("")
def list_operational_zones(
    status: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    category: str | None = Query(default=None),
    search: str | None = Query(default=None),
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    auth = _verify_auth(authorization)
    is_officer = any(r in OFFICER_WRITE_ROLES for r in auth.roles)

    clauses: list[str] = []
    params: list[Any] = []
    if not is_officer:
        clauses.append("status <> 'draft'")
    if status:
        clauses.append("status = ?")
        params.append(status)
    if severity:
        clauses.append("severity = ?")
        params.append(severity)
    if category:
        clauses.append("category = ?")
        params.append(category)
    if search and search.strip():
        q = f"%{search.strip().lower()}%"
        clauses.append("(lower(title) LIKE ? OR lower(zone_code) LIKE ? OR lower(location_summary) LIKE ?)")
        params.extend([q, q, q])

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with _get_conn() as conn:
        rows = conn.execute(
            f"SELECT * FROM operational_zones {where_sql} ORDER BY updated_at DESC",
            params,
        ).fetchall()
        return {"zones": [_serialize_zone(conn, r) for r in rows]}


@router.get("/{zone_id}")
def get_operational_zone_detail(
    zone_id: str,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    auth = _verify_auth(authorization)
    is_officer = any(r in OFFICER_WRITE_ROLES for r in auth.roles)
    with _get_conn() as conn:
        row = conn.execute("SELECT * FROM operational_zones WHERE id = ?", (zone_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Operational zone not found.")
        if row["status"] == "draft" and not is_officer:
            raise HTTPException(status_code=403, detail="Unauthorized to view draft operational zone.")

        geom_versions = [
            {
                "id": g["id"],
                "version": g["version"],
                "geometry_type": g["geometry_type"],
                "area_sq_km": g["area_sq_km"],
                "is_current": bool(g["is_current"]),
                "updated_at": g["updated_at"],
            }
            for g in conn.execute(
                "SELECT * FROM operational_zone_geometries WHERE zone_id = ? ORDER BY version DESC",
                (zone_id,),
            ).fetchall()
        ]
        notifs = [
            {
                "id": n["id"],
                "recipient_group": n["recipient_group"],
                "recipient_identifier": n["recipient_identifier"],
                "notification_type": n["notification_type"],
                "message": n["message"],
                "simulation_status": n["simulation_status"],
                "payload_snapshot": json.loads(n["payload_snapshot_json"]),
                "created_at": n["created_at"],
            }
            for n in conn.execute(
                "SELECT * FROM operational_zone_notifications WHERE zone_id = ? ORDER BY created_at DESC",
                (zone_id,),
            ).fetchall()
        ]
        audits = (
            [
                {
                    "id": a["id"],
                    "performed_by": a["performed_by"],
                    "performed_by_email": a["performed_by_email"],
                    "action_type": a["action_type"],
                    "previous_value": json.loads(a["previous_value_json"]) if a["previous_value_json"] else None,
                    "new_value": json.loads(a["new_value_json"]) if a["new_value_json"] else None,
                    "created_at": a["created_at"],
                }
                for a in conn.execute(
                    "SELECT * FROM operational_zone_audit_logs WHERE zone_id = ? ORDER BY created_at DESC",
                    (zone_id,),
                ).fetchall()
            ]
            if is_officer
            else []
        )
        return {
            "zone": _serialize_zone(conn, row),
            "geometry_versions": geom_versions,
            "notifications": notifs,
            "audit_logs": audits,
        }


@router.put("/{zone_id}")
def update_operational_zone(
    zone_id: str,
    req: UpdateOperationalZoneRequest,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    auth = _verify_auth(authorization)
    _require_any_role(auth, OFFICER_WRITE_ROLES, "modify operational alert zones")

    with _get_conn() as conn:
        row = conn.execute("SELECT * FROM operational_zones WHERE id = ?", (zone_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Operational zone not found.")

        new_sev = req.severity if req.severity in VALID_SEVERITIES else row["severity"]
        new_status = req.status if req.status in VALID_STATUSES else row["status"]

        if new_status == "archived":
            _require_any_role(auth, ADMIN_OR_OPERATOR_ROLES, "archive operational zones")
        if row["status"] == "resolved" and new_status == "active":
            _require_any_role(auth, ADMIN_OR_OPERATOR_ROLES, "reopen resolved operational zones")

        now = _utc_now()
        resolved_at = now if new_status == "resolved" else (None if new_status == "active" else row["resolved_at"])
        archived_at = now if new_status == "archived" else row["archived_at"]

        conn.execute(
            """
            UPDATE operational_zones
               SET title = ?, category = ?, severity = ?, status = ?, description = ?,
                   operational_instructions = ?, intelligence_references_json = ?,
                   assigned_officer = ?, assigned_unit = ?, recipient_groups_json = ?,
                   location_summary = ?, resolved_at = ?, archived_at = ?, updated_at = ?
             WHERE id = ?
            """,
            (
                (req.title.strip() if req.title is not None else row["title"]),
                (req.category.strip() if req.category is not None else row["category"]),
                new_sev,
                new_status,
                (req.description.strip() if req.description is not None else row["description"]),
                (
                    req.operational_instructions.strip()
                    if req.operational_instructions is not None
                    else row["operational_instructions"]
                ),
                (
                    json.dumps(req.intelligence_references)
                    if req.intelligence_references is not None
                    else row["intelligence_references_json"]
                ),
                (
                    req.assigned_officer.strip()
                    if req.assigned_officer is not None
                    else row["assigned_officer"]
                ),
                (
                    req.assigned_unit.strip()
                    if req.assigned_unit is not None
                    else row["assigned_unit"]
                ),
                (
                    json.dumps(req.recipient_groups)
                    if req.recipient_groups is not None
                    else row["recipient_groups_json"]
                ),
                (
                    req.location_summary.strip()
                    if req.location_summary is not None
                    else row["location_summary"]
                ),
                resolved_at,
                archived_at,
                now,
                zone_id,
            ),
        )
        _record_audit(
            conn,
            zone_id,
            auth,
            "updated_zone",
            {"severity": row["severity"], "status": row["status"], "title": row["title"]},
            {"severity": new_sev, "status": new_status, "notes": req.notes},
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM operational_zones WHERE id = ?", (zone_id,)).fetchone()
        return {"zone": _serialize_zone(conn, updated)}


@router.put("/{zone_id}/geometry")
def update_operational_zone_geometry(
    zone_id: str,
    req: UpdateGeometryRequest,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    auth = _verify_auth(authorization)
    _require_any_role(auth, OFFICER_WRITE_ROLES, "edit operational zone geometry")

    normalized_geojson, area_sq_km = validate_and_measure_polygon(req.geometry_geojson)
    now = _utc_now()
    with _get_conn() as conn:
        row = conn.execute("SELECT * FROM operational_zones WHERE id = ?", (zone_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Operational zone not found.")

        prev = conn.execute(
            "SELECT version, area_sq_km FROM operational_zone_geometries WHERE zone_id = ? AND is_current = 1",
            (zone_id,),
        ).fetchone()
        prev_ver = prev["version"] if prev else 0
        prev_area = prev["area_sq_km"] if prev else 0.0

        conn.execute(
            "UPDATE operational_zone_geometries SET is_current = 0 WHERE zone_id = ? AND is_current = 1",
            (zone_id,),
        )
        conn.execute(
            """
            INSERT INTO operational_zone_geometries (
                id, zone_id, geometry_type, geometry_geojson, coordinate_reference_system,
                area_sq_km, version, is_current, updated_by, updated_at
            ) VALUES (?, ?, ?, ?, 'EPSG:4326', ?, ?, 1, ?, ?)
            """,
            (
                str(uuid.uuid4()),
                zone_id,
                req.geometry_type,
                json.dumps(normalized_geojson),
                area_sq_km,
                prev_ver + 1,
                auth.user_id,
                now,
            ),
        )
        conn.execute("UPDATE operational_zones SET updated_at = ? WHERE id = ?", (now, zone_id))
        _record_audit(
            conn,
            zone_id,
            auth,
            "geometry_updated",
            {"version": prev_ver, "area_sq_km": prev_area},
            {"version": prev_ver + 1, "area_sq_km": area_sq_km, "geometry_type": req.geometry_type},
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM operational_zones WHERE id = ?", (zone_id,)).fetchone()
        return {"zone": _serialize_zone(conn, updated)}


@router.post("/{zone_id}/publish")
def publish_operational_zone(
    zone_id: str,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    auth = _verify_auth(authorization)
    _require_any_role(auth, PUBLISH_ROLES, "publish operational alert zones")

    now = _utc_now()
    with _get_conn() as conn:
        row = conn.execute("SELECT * FROM operational_zones WHERE id = ?", (zone_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Operational zone not found.")
        if row["status"] == "active":
            existing_notifs = [
                {
                    "id": n["id"],
                    "recipient_group": n["recipient_group"],
                    "recipient_identifier": n["recipient_identifier"],
                    "notification_type": n["notification_type"],
                    "message": n["message"],
                    "simulation_status": n["simulation_status"],
                    "payload_snapshot": json.loads(n["payload_snapshot_json"]),
                    "created_at": n["created_at"],
                }
                for n in conn.execute(
                    "SELECT * FROM operational_zone_notifications WHERE zone_id = ? ORDER BY created_at DESC",
                    (zone_id,),
                ).fetchall()
            ]
            return {
                "zone": _serialize_zone(conn, row),
                "notifications": existing_notifs,
                "already_published": True,
                "simulation_notice": "Already published (ACTIVE); duplicate notification generation prevented.",
            }
        geom_row = conn.execute(
            "SELECT * FROM operational_zone_geometries WHERE zone_id = ? AND is_current = 1 ORDER BY version DESC LIMIT 1",
            (zone_id,),
        ).fetchone()
        if not geom_row:
            raise HTTPException(status_code=400, detail="Cannot publish zone without valid geometry.")

        conn.execute(
            "UPDATE operational_zones SET status = 'active', published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?",
            (now, now, zone_id),
        )
        notifications = notification_adapter.dispatch(
            conn,
            row,
            json.loads(geom_row["geometry_geojson"]),
            geom_row["area_sq_km"],
            auth,
        )
        _record_audit(
            conn,
            zone_id,
            auth,
            "published",
            {"status": row["status"]},
            {"status": "active", "notifications_generated": len(notifications)},
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM operational_zones WHERE id = ?", (zone_id,)).fetchone()
        return {
            "zone": _serialize_zone(conn, updated),
            "notifications": notifications,
            "simulation_notice": "Simulated notifications persisted in backend (HERO-ready contract; no live SMS/push sent).",
        }


@router.post("/{zone_id}/resolve")
def resolve_operational_zone(
    zone_id: str,
    req: LifecycleActionRequest,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    auth = _verify_auth(authorization)
    _require_any_role(auth, OFFICER_WRITE_ROLES, "resolve operational alert zones")

    now = _utc_now()
    with _get_conn() as conn:
        row = conn.execute("SELECT * FROM operational_zones WHERE id = ?", (zone_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Operational zone not found.")
        conn.execute(
            "UPDATE operational_zones SET status = 'resolved', resolved_at = ?, updated_at = ? WHERE id = ?",
            (now, now, zone_id),
        )
        _record_audit(
            conn,
            zone_id,
            auth,
            "resolved",
            {"status": row["status"]},
            {"status": "resolved", "notes": req.notes},
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM operational_zones WHERE id = ?", (zone_id,)).fetchone()
        return {"zone": _serialize_zone(conn, updated)}


@router.post("/{zone_id}/reopen")
def reopen_operational_zone(
    zone_id: str,
    req: LifecycleActionRequest,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    auth = _verify_auth(authorization)
    _require_any_role(auth, ADMIN_OR_OPERATOR_ROLES, "reopen resolved operational alert zones")

    now = _utc_now()
    with _get_conn() as conn:
        row = conn.execute("SELECT * FROM operational_zones WHERE id = ?", (zone_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Operational zone not found.")
        conn.execute(
            "UPDATE operational_zones SET status = 'active', resolved_at = NULL, updated_at = ? WHERE id = ?",
            (now, zone_id),
        )
        _record_audit(
            conn,
            zone_id,
            auth,
            "reopened",
            {"status": row["status"]},
            {"status": "active", "notes": req.notes},
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM operational_zones WHERE id = ?", (zone_id,)).fetchone()
        return {"zone": _serialize_zone(conn, updated)}


@router.get("/{zone_id}/notifications")
def get_operational_zone_notifications(
    zone_id: str,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    _verify_auth(authorization)
    with _get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM operational_zone_notifications WHERE zone_id = ? ORDER BY created_at DESC",
            (zone_id,),
        ).fetchall()
        return {
            "notifications": [
                {
                    "id": n["id"],
                    "recipient_group": n["recipient_group"],
                    "recipient_identifier": n["recipient_identifier"],
                    "notification_type": n["notification_type"],
                    "message": n["message"],
                    "simulation_status": n["simulation_status"],
                    "payload_snapshot": json.loads(n["payload_snapshot_json"]),
                    "created_at": n["created_at"],
                }
                for n in rows
            ]
        }


@router.get("/{zone_id}/audit")
def get_operational_zone_audit(
    zone_id: str,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    auth = _verify_auth(authorization)
    _require_any_role(auth, OFFICER_WRITE_ROLES, "view operational zone audit history")
    with _get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM operational_zone_audit_logs WHERE zone_id = ? ORDER BY created_at DESC",
            (zone_id,),
        ).fetchall()
        return {
            "audit_logs": [
                {
                    "id": a["id"],
                    "performed_by": a["performed_by"],
                    "performed_by_email": a["performed_by_email"],
                    "action_type": a["action_type"],
                    "previous_value": json.loads(a["previous_value_json"]) if a["previous_value_json"] else None,
                    "new_value": json.loads(a["new_value_json"]) if a["new_value_json"] else None,
                    "created_at": a["created_at"],
                }
                for a in rows
            ]
        }
