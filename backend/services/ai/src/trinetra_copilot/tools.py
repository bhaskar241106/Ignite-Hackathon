from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import Any, Protocol

import httpx


@dataclass
class SourceCitation:
    source_type: str  # 'incident' | 'evidence' | 'assessment' | 'satellite_product' | 'external_dataset' | 'geospatial'
    source_id: str
    source_label: str
    observed_at: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass
class ToolExecutionRecord:
    tool_name: str
    input_params: dict[str, Any]
    execution_status: str  # 'success' | 'empty' | 'error' | 'denied'
    record_count: int
    error_message: str | None = None


class PlatformDataReader(Protocol):
    def search_incidents(self, limit: int = 10, keyword: str | None = None) -> list[dict[str, Any]]: ...
    def get_incident_details(self, incident_id: str) -> dict[str, Any] | None: ...
    def get_incident_evidence(self, incident_id: str | None = None, limit: int = 10) -> list[dict[str, Any]]: ...
    def get_satellite_observations(self, limit: int = 10) -> list[dict[str, Any]]: ...
    def get_assessments(self, incident_id: str | None = None, limit: int = 10) -> list[dict[str, Any]]: ...
    def get_conflicts(self, limit: int = 10) -> list[dict[str, Any]]: ...
    def get_location_exposure(self, lon: float, lat: float, radius_m: int = 2000) -> dict[str, Any] | None: ...
    def get_communication_messages(self, incident_id: str | None = None, limit: int = 10) -> list[dict[str, Any]]: ...


class SupabaseRlsReader:
    """
    Executes predefined REST/RPC queries against Supabase using the caller's
    authenticated JWT so Supabase RLS is strictly enforced. Never uses service-role.
    """

    def __init__(self, user_jwt: str) -> None:
        self.base_url = os.getenv("SUPABASE_URL", "").rstrip("/")
        self.anon_key = os.getenv("VITE_SUPABASE_ANON_KEY", os.getenv("SUPABASE_ANON_KEY", ""))
        self.user_jwt = user_jwt

    def _headers(self) -> dict[str, str]:
        return {
            "apikey": self.anon_key,
            "Authorization": f"Bearer {self.user_jwt}",
            "Content-Type": "application/json",
        }

    def _get(self, path: str, params: dict[str, str]) -> list[dict[str, Any]]:
        if not self.base_url or not self.anon_key or not self.user_jwt:
            return []
        with httpx.Client(timeout=10.0) as client:
            resp = client.get(f"{self.base_url}/rest/v1/{path}", headers=self._headers(), params=params)
            resp.raise_for_status()
            data = resp.json()
            return data if isinstance(data, list) else []

    def search_incidents(self, limit: int = 10, keyword: str | None = None) -> list[dict[str, Any]]:
        safe_limit = max(1, min(25, limit))
        params: dict[str, str] = {
            "select": "id,title,description,severity,current_status,verification_status,reported_at,updated_at",
            "order": "reported_at.desc",
            "limit": str(safe_limit),
        }
        if keyword:
            params["or"] = f"(title.ilike.*{keyword}*,description.ilike.*{keyword}*)"
        return self._get("incidents", params)

    def get_incident_details(self, incident_id: str) -> dict[str, Any] | None:
        rows = self._get(
            "incidents",
            {
                "select": "id,title,description,severity,current_status,verification_status,estimated_affected_population,reported_at,updated_at",
                "id": f"eq.{incident_id}",
                "limit": "1",
            },
        )
        return rows[0] if rows else None

    def get_incident_evidence(self, incident_id: str | None = None, limit: int = 10) -> list[dict[str, Any]]:
        params: dict[str, str] = {
            "select": "id,incident_id,evidence_type,source_type,verification_status,collected_at,created_at",
            "order": "created_at.desc",
            "limit": str(max(1, min(25, limit))),
        }
        if incident_id:
            params["incident_id"] = f"eq.{incident_id}"
        return self._get("evidence_records", params)

    def get_satellite_observations(self, limit: int = 10) -> list[dict[str, Any]]:
        return self._get(
            "satellite_products",
            {
                "select": "id,mission,product_identifier,product_type,acquisition_time,cloud_cover_pct,status",
                "order": "acquisition_time.desc",
                "limit": str(max(1, min(25, limit))),
            },
        )

    def get_assessments(self, incident_id: str | None = None, limit: int = 10) -> list[dict[str, Any]]:
        params: dict[str, str] = {
            "select": "id,incident_id,disaster_type,hazard_severity,confidence_score,confidence_category,review_status,assessed_at,scoring_methodology,response_priorities(human_exposure_norm,infrastructure_impact_norm,hazard_severity_norm,access_difficulty_norm,composite_priority_score)",
            "order": "assessed_at.desc",
            "limit": str(max(1, min(25, limit))),
        }
        if incident_id:
            params["incident_id"] = f"eq.{incident_id}"
        return self._get("assessment_results", params)

    def get_conflicts(self, limit: int = 10) -> list[dict[str, Any]]:
        return self._get(
            "assessment_conflicts",
            {
                "select": "id,assessment_result_id,conflict_type,description,resolution_status,created_at",
                "order": "created_at.desc",
                "limit": str(max(1, min(25, limit))),
            },
        )

    def get_location_exposure(self, lon: float, lat: float, radius_m: int = 2000) -> dict[str, Any] | None:
        if not self.base_url or not self.anon_key or not self.user_jwt:
            return None
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(
                f"{self.base_url}/rest/v1/rpc/get_location_exposure_summary",
                headers=self._headers(),
                json={"p_lon": lon, "p_lat": lat, "p_radius_m": radius_m},
            )
            resp.raise_for_status()
            return resp.json()

    def get_communication_messages(self, incident_id: str | None = None, limit: int = 10) -> list[dict[str, Any]]:
        params: dict[str, str] = {
            "select": "id,incident_id,message_type,priority,transport_channel,delivery_status,hop_count,created_at",
            "order": "created_at.desc",
            "limit": str(max(1, min(25, limit))),
        }
        if incident_id:
            params["incident_id"] = f"eq.{incident_id}"
        return self._get("communication_messages", params)
