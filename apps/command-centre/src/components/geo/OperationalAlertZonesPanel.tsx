import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Crosshair,
  Edit3,
  FileText,
  History,
  ListChecks,
  MapPin,
  Plus,
  RotateCcw,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  AuthenticatedUserContext,
  GeoJsonFeatureCollection,
  OperationalZoneDetailResponse,
  OperationalZoneNotificationRecord,
  OperationalZoneRecord,
  OperationalZoneSeverity,
  OperationalZoneStatus,
  TrinetraApiClient,
} from '@trinetra/api-client';
import type { GeoPolygonResult } from './MapDrawingOverlay';

export const SEVERITY_META: Record<
  OperationalZoneSeverity,
  { label: string; badge: string; dot: string; border: string }
> = {
  critical: {
    label: 'RED — CRITICAL',
    badge: 'bg-red-100 text-red-800 border-red-300',
    dot: 'bg-red-600',
    border: 'border-red-300',
  },
  high: {
    label: 'ORANGE — HIGH',
    badge: 'bg-orange-100 text-orange-800 border-orange-300',
    dot: 'bg-orange-500',
    border: 'border-orange-300',
  },
  moderate: {
    label: 'YELLOW — MODERATE',
    badge: 'bg-yellow-100 text-yellow-800 border-yellow-300',
    dot: 'bg-yellow-500',
    border: 'border-yellow-300',
  },
  low: {
    label: 'GREEN — LOW / CLEARED',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    dot: 'bg-emerald-600',
    border: 'border-emerald-300',
  },
};

const DEFAULT_CATEGORIES = [
  { id: 'natural_disaster', label: 'Natural Disaster' },
  { id: 'flooding', label: 'Flooding' },
  { id: 'structural_failure', label: 'Structural Failure' },
  { id: 'infrastructure_emergency', label: 'Infrastructure Emergency' },
  { id: 'fire', label: 'Fire' },
  { id: 'security_incident', label: 'Security Incident' },
  { id: 'other_operational_emergency', label: 'Other Operational Emergency' },
];

const RECIPIENT_GROUP_OPTIONS = [
  'District Police Control Room',
  'NDRF / SDRF Response Unit',
  'Fire & Rescue Services',
  'Medical & Ambulance Dispatch',
  'Revenue & Mandal Tahsildar',
  'Backup Reserve Command',
];

export function computeGeoJsonBounds(
  geojson: { type: 'Polygon'; coordinates: number[][][] } | null | undefined,
): [number, number, number, number] | null {
  const ring = geojson?.coordinates?.[0];
  if (!ring || ring.length === 0) return null;
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  for (const pt of ring) {
    const lon = Number(pt[0]);
    const lat = Number(pt[1]);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    minLon = Math.min(minLon, lon);
    minLat = Math.min(minLat, lat);
    maxLon = Math.max(maxLon, lon);
    maxLat = Math.max(maxLat, lat);
  }
  if (!Number.isFinite(minLon)) return null;
  return [minLon, minLat, maxLon, maxLat];
}

function pointInRing(lon: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = Number(ring[i]?.[0]);
    const yi = Number(ring[i]?.[1]);
    const xj = Number(ring[j]?.[0]);
    const yj = Number(ring[j]?.[1]);
    if (!Number.isFinite(xi) || !Number.isFinite(yi) || !Number.isFinite(xj) || !Number.isFinite(yj)) {
      continue;
    }
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInGeometry(lon: number, lat: number, geom: Record<string, unknown>): boolean {
  const gType = geom.type;
  const coords = geom.coordinates;
  if (gType === 'Polygon' && Array.isArray(coords)) {
    const outer = coords[0] as number[][] | undefined;
    return outer ? pointInRing(lon, lat, outer) : false;
  }
  if (gType === 'MultiPolygon' && Array.isArray(coords)) {
    for (const poly of coords as number[][][][]) {
      const outer = poly[0];
      if (outer && pointInRing(lon, lat, outer)) return true;
    }
  }
  return false;
}

export function detectDistrictsForPolygon(
  geojson: { type: 'Polygon'; coordinates: number[][][] } | null | undefined,
  districtBoundaryFc?: GeoJsonFeatureCollection | null,
): { primaryDistrict: string | null; crossedDistricts: string[]; multipleCrossed: boolean } {
  const ring = geojson?.coordinates?.[0];
  if (!ring || ring.length < 3 || !districtBoundaryFc?.features?.length) {
    return { primaryDistrict: null, crossedDistricts: [], multipleCrossed: false };
  }
  const uniquePts = ring.slice(0, -1);
  const cLon = uniquePts.reduce((s, p) => s + Number(p[0]), 0) / uniquePts.length;
  const cLat = uniquePts.reduce((s, p) => s + Number(p[1]), 0) / uniquePts.length;
  const testPts: Array<[number, number]> = [
    [cLon, cLat],
    ...uniquePts.map((p) => [Number(p[0]), Number(p[1])] as [number, number]),
  ];

  const found = new Set<string>();
  let centroidDistrict: string | null = null;
  for (const feat of districtBoundaryFc.features) {
    const props = (feat.properties ?? {}) as Record<string, unknown>;
    const name = String(props.district ?? props.name ?? '').trim();
    if (!name || !feat.geometry) continue;
    const geom = feat.geometry as Record<string, unknown>;
    if (pointInGeometry(cLon, cLat, geom)) {
      centroidDistrict = name;
      found.add(name);
    } else if (testPts.some(([x, y]) => pointInGeometry(x, y, geom))) {
      found.add(name);
    }
  }
  const crossed = Array.from(found);
  return {
    primaryDistrict: centroidDistrict ?? crossed[0] ?? null,
    crossedDistricts: crossed,
    multipleCrossed: crossed.length > 1,
  };
}

export function GeoBoundaryCoordinatesTable({
  geojson,
}: {
  geojson: { type: 'Polygon'; coordinates: number[][][] } | null | undefined;
}) {
  const [copiedIdx, setCopiedIdx] = useState<number | 'all' | null>(null);
  const ring = geojson?.coordinates?.[0] ?? [];
  const uniquePoints =
    ring.length >= 2 &&
    ring[0]?.[0] === ring[ring.length - 1]?.[0] &&
    ring[0]?.[1] === ring[ring.length - 1]?.[1]
      ? ring.slice(0, -1)
      : ring;

  if (uniquePoints.length === 0) return null;

  const copyText = (text: string, tag: number | 'all') => {
    void navigator.clipboard?.writeText(text);
    setCopiedIdx(tag);
    setTimeout(() => setCopiedIdx(null), 1500);
  };

  const allText = uniquePoints
    .map((p, i) => `Point ${i + 1}: ${Number(p[1]).toFixed(6)}, ${Number(p[0]).toFixed(6)}`)
    .join('\n');

  return (
    <div className="rounded-lg border border-[#DFE7F0] bg-white p-2.5 text-xs">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wide text-[#17243A]">
          Geographical Boundary Details (WGS84 • {uniquePoints.length} Points)
        </span>
        <button
          type="button"
          onClick={() => copyText(allText, 'all')}
          className="inline-flex items-center gap-1 rounded border border-[#DFE7F0] bg-[#F5F8FC] px-2 py-0.5 text-[10px] font-semibold text-[#1769E0] hover:bg-[#EBF3FE]"
        >
          {copiedIdx === 'all' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          {copiedIdx === 'all' ? 'Copied All' : 'Copy All'}
        </button>
      </div>
      <div className="max-h-40 overflow-y-auto rounded border border-[#EEF2F7]">
        <table className="w-full text-left text-[11px]">
          <thead className="bg-[#F5F8FC] text-[#64748B]">
            <tr>
              <th className="px-2 py-1">Point</th>
              <th className="px-2 py-1">Latitude</th>
              <th className="px-2 py-1">Longitude</th>
              <th className="px-2 py-1 text-right">Copy</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2F7]">
            {uniquePoints.map((pt, idx) => {
              const lat = Number(pt[1]).toFixed(6);
              const lon = Number(pt[0]).toFixed(6);
              return (
                <tr key={idx}>
                  <td className="px-2 py-1 font-medium text-[#17243A]">Point {idx + 1}</td>
                  <td className="px-2 py-1 font-mono text-[#17243A]">{lat}</td>
                  <td className="px-2 py-1 font-mono text-[#17243A]">{lon}</td>
                  <td className="px-2 py-1 text-right">
                    <button
                      type="button"
                      onClick={() => copyText(`${lat}, ${lon}`, idx)}
                      className="rounded px-1.5 py-0.5 text-[10px] text-[#1769E0] hover:bg-[#EBF3FE]"
                    >
                      {copiedIdx === idx ? 'Copied' : 'Copy'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export interface OperationalZoneDetailModalProps {
  apiClient: TrinetraApiClient | null;
  user: AuthenticatedUserContext;
  zoneId: string | null;
  onClose: () => void;
  onUpdated: () => void;
  onZoomToZone?: (bounds: [number, number, number, number]) => void;
  onEditGeometry?: (zone: OperationalZoneRecord) => void;
}

export function OperationalZoneDetailModal({
  apiClient,
  user,
  zoneId,
  onClose,
  onUpdated,
  onZoomToZone,
  onEditGeometry,
}: OperationalZoneDetailModalProps) {
  const [detail, setDetail] = useState<OperationalZoneDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'overview' | 'notifications' | 'audit'>('overview');
  const [newSeverity, setNewSeverity] = useState<OperationalZoneSeverity>('high');
  const [newStatus, setNewStatus] = useState<OperationalZoneStatus>('active');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const canModify = ['state_admin', 'command_operator', 'field_officer', 'analyst'].includes(
    user.primaryRole,
  );
  const canAdmin = ['state_admin', 'command_operator'].includes(user.primaryRole);

  const load = useCallback(async () => {
    if (!apiClient || !zoneId) return;
    setLoading(true);
    setError(null);
    const res = await apiClient.getOperationalZoneDetail(zoneId);
    if (res.ok) {
      setDetail(res.data);
      setNewSeverity(res.data.zone.severity);
      setNewStatus(res.data.zone.status);
    } else {
      setError(res.error.message);
    }
    setLoading(false);
  }, [apiClient, zoneId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!zoneId) return null;

  const zone = detail?.zone;

  return (
    <div className="fixed inset-0 z-[700] flex items-center justify-center bg-slate-900/45 p-4">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#DFE7F0] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#DFE7F0] bg-[#F5F8FC] px-4 py-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#1769E0]" />
            <h3 className="text-[15px] font-bold text-[#17243A]">
              {zone ? `${zone.zone_code} — ${zone.title}` : 'Operational Alert Zone'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#64748B] hover:bg-white hover:text-[#17243A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 text-xs">
          {loading && <p className="text-[#64748B]">Loading operational zone details...</p>}
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700">{error}</div>
          )}
          {notice && (
            <div className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-800">
              {notice}
            </div>
          )}

          {zone && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${SEVERITY_META[zone.severity].badge}`}
                  >
                    <span className={`h-2 w-2 rounded-full ${SEVERITY_META[zone.severity].dot}`} />
                    {SEVERITY_META[zone.severity].label}
                  </span>
                  <span className="rounded-full border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-0.5 font-semibold uppercase text-[#17243A]">
                    {zone.status.replace(/_/g, ' ')}
                  </span>
                  {zone.geometry && (
                    <span className="font-mono text-[11px] text-[#64748B]">
                      {zone.geometry.area_sq_km.toFixed(3)} km² • v{zone.geometry.version} (
                      {zone.geometry.geometry_type})
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {zone.geometry && onZoomToZone && (
                    <button
                      type="button"
                      onClick={() => {
                        const b = computeGeoJsonBounds(zone.geometry?.geometry_geojson);
                        if (b) onZoomToZone(b);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1 font-medium text-[#17243A] hover:bg-[#EBF3FE]"
                    >
                      <Crosshair className="h-3.5 w-3.5 text-[#1769E0]" />
                      Zoom to Zone
                    </button>
                  )}
                  {canModify && onEditGeometry && zone.status !== 'archived' && (
                    <button
                      type="button"
                      onClick={() => {
                        onEditGeometry(zone);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1 font-medium text-[#17243A] hover:bg-[#EBF3FE]"
                    >
                      <Edit3 className="h-3.5 w-3.5 text-[#1769E0]" />
                      Edit Boundary
                    </button>
                  )}
                </div>
              </div>

              {/* Tabs */}
              <div className="flex gap-1 border-b border-[#DFE7F0]">
                {(
                  [
                    { id: 'overview', label: 'Overview & Controls', icon: FileText },
                    {
                      id: 'notifications',
                      label: `Notifications (${detail.notifications.length})`,
                      icon: Bell,
                    },
                    { id: 'audit', label: `Audit (${detail.audit_logs.length})`, icon: History },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTab(t.id)}
                      className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 font-medium ${
                        tab === t.id
                          ? 'border-[#1769E0] text-[#1769E0]'
                          : 'border-transparent text-[#64748B] hover:text-[#17243A]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {tab === 'overview' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
                      <p className="text-[10px] font-semibold uppercase text-[#64748B]">
                        Incident Description
                      </p>
                      <p className="mt-1 text-[#17243A]">
                        {zone.description || 'No description provided.'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
                      <p className="text-[10px] font-semibold uppercase text-[#64748B]">
                        Operational Instructions
                      </p>
                      <p className="mt-1 text-[#17243A]">
                        {zone.operational_instructions || 'No instructions specified.'}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#DFE7F0] bg-white p-3 sm:grid-cols-4">
                    <div>
                      <span className="text-[10px] text-[#64748B]">Responsible Police Station</span>
                      <p className="font-semibold text-[#17243A]">
                        {zone.responsible_ps || zone.assigned_unit || 'Not specified'}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#64748B]">District Police</span>
                      <p className="font-semibold text-[#17243A]">
                        {zone.district_police
                          ? `${zone.district_police} District Police`
                          : 'Andhra Pradesh'}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#64748B]">Specific Officer (Optional)</span>
                      <p className="font-semibold text-[#17243A]">
                        {zone.specific_officer || zone.assigned_officer || 'Optional / Unassigned'}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#64748B]">Last Updated</span>
                      <p className="font-mono text-[11px] text-[#17243A]">
                        {new Date(zone.updated_at).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {zone.geometry?.geometry_geojson && (
                    <GeoBoundaryCoordinatesTable geojson={zone.geometry.geometry_geojson} />
                  )}

                  {canModify ? (
                    <div className="space-y-2 rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
                      <p className="font-semibold text-[#17243A]">
                        Lifecycle &amp; Severity Controls
                      </p>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <select
                          aria-label="Zone severity"
                          value={newSeverity}
                          onChange={(e) => setNewSeverity(e.target.value as OperationalZoneSeverity)}
                          className="rounded border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[#17243A]"
                        >
                          <option value="critical">RED — Critical</option>
                          <option value="high">ORANGE — High</option>
                          <option value="moderate">YELLOW — Moderate</option>
                          <option value="low">GREEN — Low / Cleared</option>
                        </select>
                        <select
                          aria-label="Zone status"
                          value={newStatus}
                          onChange={(e) => setNewStatus(e.target.value as OperationalZoneStatus)}
                          className="rounded border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[#17243A]"
                        >
                          <option value="draft">Draft</option>
                          <option value="active">Active</option>
                          <option value="under_review">Under Review</option>
                          <option value="resolved">Resolved</option>
                          {canAdmin && <option value="archived">Archived</option>}
                        </select>
                      </div>
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Audit rationale / update notes..."
                        className="w-full rounded border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[#17243A]"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={async () => {
                            if (!apiClient) return;
                            setSaving(true);
                            const res = await apiClient.updateOperationalZone(zone.id, {
                              severity: newSeverity,
                              status: newStatus,
                              notes,
                            });
                            if (res.ok) {
                              setNotice('Operational zone updated and synchronized across maps.');
                              setNotes('');
                              await load();
                              onUpdated();
                            } else {
                              setError(res.error.message);
                            }
                            setSaving(false);
                          }}
                          className="rounded-lg bg-[#1769E0] px-3 py-1.5 font-semibold text-white hover:bg-[#1256BC] disabled:opacity-50"
                        >
                          Save Changes
                        </button>

                        {zone.status === 'draft' && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={async () => {
                              if (!apiClient) return;
                              setSaving(true);
                              const res = await apiClient.publishOperationalZone(zone.id);
                              if (res.ok) {
                                setNotice(
                                  `Published to HERO (ACTIVE)! ${res.data.notifications.length} simulated notification(s) recorded.`,
                                );
                                await load();
                                onUpdated();
                              } else {
                                setError(res.error.message);
                              }
                              setSaving(false);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#159B68] px-3 py-1.5 font-semibold text-white hover:bg-[#118056] disabled:opacity-50"
                          >
                            <Send className="h-3.5 w-3.5" />
                            {saving ? 'Publishing to HERO...' : 'Confirm and Publish to HERO'}
                          </button>
                        )}
                        {zone.status === 'active' && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Published to HERO
                          </span>
                        )}

                        {zone.status !== 'resolved' && zone.status !== 'archived' && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={async () => {
                              if (!apiClient) return;
                              setSaving(true);
                              const res = await apiClient.resolveOperationalZone(
                                zone.id,
                                notes || 'Resolved by authorized officer',
                              );
                              if (res.ok) {
                                setNotice('Zone resolved and removed from active map overlays.');
                                await load();
                                onUpdated();
                              } else {
                                setError(res.error.message);
                              }
                              setSaving(false);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-600 bg-white px-3 py-1.5 font-semibold text-emerald-700 hover:bg-emerald-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Resolve Zone
                          </button>
                        )}

                        {zone.status === 'resolved' && canAdmin && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={async () => {
                              if (!apiClient) return;
                              setSaving(true);
                              const res = await apiClient.reopenOperationalZone(
                                zone.id,
                                notes || 'Reopened by command operator/admin',
                              );
                              if (res.ok) {
                                setNotice('Zone reopened and restored to active map overlays.');
                                await load();
                                onUpdated();
                              } else {
                                setError(res.error.message);
                              }
                              setSaving(false);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-500 bg-white px-3 py-1.5 font-semibold text-amber-700 hover:bg-amber-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reopen Zone
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-2.5 text-[#64748B]">
                      Viewer role ({user.primaryRole}): read-only access to published operational zones.
                    </p>
                  )}
                </div>
              )}

              {tab === 'notifications' && (
                <div className="space-y-2">
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                    <strong>Simulated Notifications (HERO-Ready):</strong> Persisted in backend
                    database. No live SMS, WhatsApp, or police push notifications were sent.
                  </div>
                  {detail.notifications.length === 0 ? (
                    <p className="text-[#64748B]">No notification records generated yet (Draft).</p>
                  ) : (
                    detail.notifications.map((n) => (
                      <div
                        key={n.id}
                        className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#17243A]">{n.recipient_group}</span>
                          <span className="rounded bg-white px-2 py-0.5 font-mono text-[10px] uppercase text-[#1769E0] border border-[#DFE7F0]">
                            {n.simulation_status}
                          </span>
                        </div>
                        <p className="mt-1 text-[#17243A]">{n.message}</p>
                        <p className="mt-1 font-mono text-[10px] text-[#64748B]">
                          {n.recipient_identifier} • {new Date(n.created_at).toLocaleString()}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'audit' && (
                <div className="space-y-2">
                  {detail.audit_logs.length === 0 ? (
                    <p className="text-[#64748B]">No audit records visible.</p>
                  ) : (
                    detail.audit_logs.map((a) => (
                      <div
                        key={a.id}
                        className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold uppercase text-[#17243A]">
                            {a.action_type.replace(/_/g, ' ')}
                          </span>
                          <span className="font-mono text-[10px] text-[#64748B]">
                            {new Date(a.created_at).toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#64748B]">
                          By: {a.performed_by_email || a.performed_by}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export interface OperationalAlertZonesPanelProps {
  apiClient: TrinetraApiClient | null;
  user: AuthenticatedUserContext;
  zones: OperationalZoneRecord[];
  loading: boolean;
  error: string | null;
  pendingDrawing: GeoPolygonResult | null;
  editingZone: OperationalZoneRecord | null;
  selectedGeographyLabel: string;
  districtBoundaryFc?: GeoJsonFeatureCollection | null;
  onStartCreateDrawing: () => void;
  onClearPendingDrawing: () => void;
  onRefreshZones: () => void;
  onZoneUpserted?: (zone: OperationalZoneRecord) => void;
  onSelectZoneId: (zoneId: string) => void;
  onZoomToZone: (bounds: [number, number, number, number]) => void;
}

export function OperationalAlertZonesPanel({
  apiClient,
  user,
  zones,
  loading,
  error,
  pendingDrawing,
  editingZone,
  selectedGeographyLabel,
  districtBoundaryFc = null,
  onStartCreateDrawing,
  onClearPendingDrawing,
  onRefreshZones,
  onZoneUpserted,
  onSelectZoneId,
  onZoomToZone,
}: OperationalAlertZonesPanelProps) {
  const [viewMode, setViewMode] = useState<'overview' | 'registry'>('overview');
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState<'updated_at' | 'created_at'>('updated_at');

  // Incident Configuration Form state (when pendingDrawing is confirmed)
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('flooding');
  const [severity, setSeverity] = useState<OperationalZoneSeverity>('high');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [intelRefs, setIntelRefs] = useState('');
  const [responsiblePs, setResponsiblePs] = useState('');
  const [districtPolice, setDistrictPolice] = useState('');
  const [specificOfficer, setSpecificOfficer] = useState('');
  const [recipientGroups, setRecipientGroups] = useState<string[]>([
    'District Police Control Room',
    'NDRF / SDRF Response Unit',
  ]);
  const [showConfirmPublish, setShowConfirmPublish] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const publishLockRef = useRef(false);
  const [draftIdempotencyKey, setDraftIdempotencyKey] = useState<string>('');
  const [publishedResult, setPublishedResult] = useState<{
    zone: OperationalZoneRecord;
    notifications: OperationalZoneNotificationRecord[];
  } | null>(null);
  const [formFeedback, setFormFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const detectedJurisdiction = useMemo(
    () => detectDistrictsForPolygon(pendingDrawing?.geojson, districtBoundaryFc),
    [pendingDrawing, districtBoundaryFc],
  );

  useEffect(() => {
    if (pendingDrawing) {
      setPublishedResult(null);
      setDraftIdempotencyKey(
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `oaz-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      );
      if (detectedJurisdiction.primaryDistrict) {
        setDistrictPolice(detectedJurisdiction.primaryDistrict);
      } else if (selectedGeographyLabel && selectedGeographyLabel !== 'Andhra Pradesh') {
        setDistrictPolice(selectedGeographyLabel);
      }
    }
  }, [pendingDrawing, detectedJurisdiction.primaryDistrict, selectedGeographyLabel]);

  const canCreate = ['state_admin', 'command_operator', 'field_officer', 'analyst'].includes(
    user.primaryRole,
  );
  const canPublish = ['state_admin', 'command_operator', 'field_officer'].includes(user.primaryRole);

  const activeZones = useMemo(
    () => zones.filter((z) => z.status === 'active' || z.status === 'under_review'),
    [zones],
  );

  const severityCounts = useMemo(() => {
    const counts = { critical: 0, high: 0, moderate: 0, low: 0 };
    for (const z of activeZones) {
      counts[z.severity] = (counts[z.severity] ?? 0) + 1;
    }
    return counts;
  }, [activeZones]);

  const filteredRegistry = useMemo(() => {
    const q = search.trim().toLowerCase();
    return zones
      .filter((z) => {
        if (severityFilter && z.severity !== severityFilter) return false;
        if (statusFilter && z.status !== statusFilter) return false;
        if (
          q &&
          !z.title.toLowerCase().includes(q) &&
          !z.zone_code.toLowerCase().includes(q) &&
          !z.location_summary.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => Date.parse(b[sortBy]) - Date.parse(a[sortBy]));
  }, [zones, search, severityFilter, statusFilter, sortBy]);

  const handleSaveDraftOrPublish = async (publishImmediately: boolean) => {
    if (!apiClient || !pendingDrawing) return;
    if (publishLockRef.current) return;
    if (!editingZone && title.trim().length < 2) {
      setFormFeedback({ ok: false, msg: 'Please enter an incident title (at least 2 characters).' });
      return;
    }
    publishLockRef.current = true;
    setSubmitting(true);
    setFormFeedback(null);

    try {
      if (editingZone) {
        const geomRes = await apiClient.updateOperationalZoneGeometry(editingZone.id, {
          geometry_type: pendingDrawing.geometryType,
          geometry_geojson: pendingDrawing.geojson,
        });
        if (!geomRes.ok) {
          setFormFeedback({ ok: false, msg: geomRes.error.message });
          return;
        }
        setFormFeedback({ ok: true, msg: `Updated geometry for ${editingZone.zone_code}.` });
        onZoneUpserted?.(geomRes.data);
        onClearPendingDrawing();
        onRefreshZones();
        return;
      }

      const createRes = await apiClient.createOperationalZoneDraft({
        title: title.trim(),
        category,
        severity,
        description: description.trim(),
        operational_instructions: instructions.trim(),
        intelligence_references: intelRefs
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        responsible_ps: responsiblePs.trim(),
        district_police: districtPolice.trim(),
        specific_officer: specificOfficer.trim(),
        recipient_groups: recipientGroups,
        location_summary: districtPolice.trim() || selectedGeographyLabel || 'Andhra Pradesh',
        geometry_type: pendingDrawing.geometryType,
        geometry_geojson: pendingDrawing.geojson,
        publish_immediately: publishImmediately,
        idempotency_key: draftIdempotencyKey || undefined,
      });

      if (!createRes.ok) {
        setFormFeedback({ ok: false, msg: createRes.error.message });
        return;
      }

      const createdZone = createRes.data.zone;
      onZoneUpserted?.(createdZone);

      if (publishImmediately) {
        setPublishedResult({
          zone: createdZone,
          notifications: createRes.data.notifications ?? [],
        });
        setFormFeedback({
          ok: true,
          msg: `Published to HERO (${createdZone.zone_code} • ACTIVE) — ${(createRes.data.notifications ?? []).length} simulated responder notification(s) recorded.`,
        });
      } else {
        setFormFeedback({
          ok: true,
          msg: `Saved draft ${createdZone.zone_code} (${pendingDrawing.areaSqKm.toFixed(2)} km²).`,
        });
      }

      setShowConfirmPublish(false);
      setTitle('');
      setDescription('');
      setInstructions('');
      setIntelRefs('');
      setResponsiblePs('');
      setSpecificOfficer('');
      onClearPendingDrawing();
    } finally {
      setSubmitting(false);
      publishLockRef.current = false;
    }
  };

  return (
    <section
      aria-label="Operational Alert Zones"
      className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)] xl:col-span-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-[#DC4545]" />
          <div>
            <h3 className="text-[14px] font-semibold text-[#17243A]">Operational Alert Zones</h3>
            <p className="text-[11px] text-[#64748B]">
              One incident → one PostGIS/GeoJSON truth → synchronized across all TRINETRA maps.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setViewMode('overview')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                viewMode === 'overview' ? 'bg-white text-[#1769E0] shadow-xs' : 'text-[#64748B]'
              }`}
            >
              <MapPin className="h-3 w-3" />
              Active Overview
            </button>
            <button
              type="button"
              onClick={() => setViewMode('registry')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                viewMode === 'registry' ? 'bg-white text-[#1769E0] shadow-xs' : 'text-[#64748B]'
              }`}
            >
              <ListChecks className="h-3 w-3" />
              Registry ({zones.length})
            </button>
          </div>

          {canCreate ? (
            <button
              type="button"
              onClick={onStartCreateDrawing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1769E0] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1256BC]"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Alert Zone
            </button>
          ) : (
            <span className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1 text-[11px] text-[#64748B]">
              Observer ({user.primaryRole}) — Read-Only
            </span>
          )}
        </div>
      </div>

      {publishedResult && (
        <div className="mt-3 space-y-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-900">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              Published to HERO — {publishedResult.zone.zone_code} (ACTIVE)
            </span>
            <button
              type="button"
              onClick={() => setPublishedResult(null)}
              className="text-[11px] text-emerald-800 hover:underline"
            >
              Dismiss
            </button>
          </div>
          <p>
            <strong>{publishedResult.zone.title}</strong> •{' '}
            {publishedResult.notifications.length} simulated responder notification(s) persisted.
          </p>
        </div>
      )}

      {formFeedback && (
        <div
          className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
            formFeedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {formFeedback.msg}
        </div>
      )}

      {/* Incident Configuration Panel (after drawing is confirmed) */}
      {pendingDrawing && (
        <div className="mt-3 space-y-3 rounded-xl border border-[#BFDBFE] bg-[#F5F8FC] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-bold text-[#17243A]">
                {editingZone
                  ? `Update Boundary: ${editingZone.zone_code}`
                  : 'Configure Operational Alert Zone'}
              </h4>
              <p className="text-[11px] text-[#64748B]">
                Geometry: <strong>{pendingDrawing.geometryType}</strong> • Area:{' '}
                <strong>{pendingDrawing.areaSqKm.toFixed(3)} km²</strong> • Location:{' '}
                <strong>{selectedGeographyLabel || 'Andhra Pradesh'}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={onClearPendingDrawing}
              className="text-[11px] text-[#64748B] hover:text-[#17243A]"
            >
              Discard Geometry
            </button>
          </div>

          {editingZone ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSaveDraftOrPublish(false)}
                className="rounded-lg bg-[#1769E0] px-3 py-1.5 font-semibold text-white hover:bg-[#1256BC]"
              >
                {submitting ? 'Saving Geometry...' : 'Save Updated Boundary'}
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Incident title (e.g. Polavaram Left Bank Breach Alert)"
                  className="rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[#17243A]"
                />
                <select
                  aria-label="Incident category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[#17243A]"
                >
                  {DEFAULT_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 4 Severity Levels */}
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {(['critical', 'high', 'moderate', 'low'] as const).map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverity(sev)}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition ${
                      severity === sev
                        ? `${SEVERITY_META[sev].badge} ring-2 ring-[#1769E0]/30`
                        : 'border-[#DFE7F0] bg-white text-[#64748B]'
                    }`}
                  >
                    <span className={`h-2 w-2 rounded-full ${SEVERITY_META[sev].dot}`} />
                    {sev.toUpperCase()}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Incident description & observed intelligence..."
                  className="rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[#17243A]"
                />
                <textarea
                  rows={2}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Operational instructions for responders..."
                  className="rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[#17243A]"
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div>
                  <label className="mb-0.5 block text-[10px] font-semibold uppercase text-[#64748B]">
                    Responsible Police Station
                  </label>
                  <input
                    type="text"
                    value={responsiblePs}
                    onChange={(e) => setResponsiblePs(e.target.value)}
                    placeholder="e.g. Kakinada I Town PS"
                    className="w-full rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[#17243A]"
                  />
                </div>
                <div>
                  <label className="mb-0.5 block text-[10px] font-semibold uppercase text-[#64748B]">
                    District Police (Auto-Detected)
                  </label>
                  {detectedJurisdiction.multipleCrossed ? (
                    <select
                      aria-label="Confirm crossed district police jurisdiction"
                      value={districtPolice}
                      onChange={(e) => setDistrictPolice(e.target.value)}
                      className="w-full rounded-lg border border-amber-400 bg-amber-50 px-2.5 py-1.5 text-[#17243A]"
                    >
                      {detectedJurisdiction.crossedDistricts.map((d) => (
                        <option key={d} value={d}>
                          {d} District Police
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={districtPolice ? `${districtPolice} District Police` : 'Detecting / Andhra Pradesh'}
                      readOnly={Boolean(detectedJurisdiction.primaryDistrict)}
                      onChange={(e) => setDistrictPolice(e.target.value.replace(/\s*District Police$/i, ''))}
                      className="w-full rounded-lg border border-[#DFE7F0] bg-slate-50 px-2.5 py-1.5 font-medium text-[#17243A]"
                    />
                  )}
                  {detectedJurisdiction.multipleCrossed && (
                    <p className="mt-0.5 text-[10px] font-medium text-amber-700">
                      Crosses {detectedJurisdiction.crossedDistricts.join(', ')} — confirm primary jurisdiction.
                    </p>
                  )}
                </div>
                <div>
                  <label className="mb-0.5 block text-[10px] font-semibold uppercase text-[#64748B]">
                    Specific Officer (Optional)
                  </label>
                  <input
                    type="text"
                    value={specificOfficer}
                    onChange={(e) => setSpecificOfficer(e.target.value)}
                    placeholder="Optional officer name"
                    className="w-full rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[#17243A]"
                  />
                </div>
              </div>

              <GeoBoundaryCoordinatesTable geojson={pendingDrawing.geojson} />

              <input
                type="text"
                value={intelRefs}
                onChange={(e) => setIntelRefs(e.target.value)}
                placeholder="Supporting intelligence references (comma-separated, optional)"
                className="w-full rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[#17243A]"
              />

              <div>
                <p className="mb-1 text-[10px] font-semibold uppercase text-[#64748B]">
                  Intended Notification Recipients (Simulated HERO Dispatch)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {RECIPIENT_GROUP_OPTIONS.map((grp) => {
                    const checked = recipientGroups.includes(grp);
                    return (
                      <label
                        key={grp}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[10px] ${
                          checked
                            ? 'border-[#1769E0] bg-[#EBF3FE] font-semibold text-[#17243A]'
                            : 'border-[#DFE7F0] bg-white text-[#64748B]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setRecipientGroups((prev) =>
                              e.target.checked ? [...prev, grp] : prev.filter((x) => x !== grp),
                            )
                          }
                          className="accent-[#1769E0]"
                        />
                        {grp}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {canPublish && (
                  <button
                    type="button"
                    disabled={submitting || Boolean(publishedResult)}
                    onClick={() => setShowConfirmPublish(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#159B68] px-3 py-1.5 font-semibold text-white hover:bg-[#118056] disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {submitting
                      ? 'Publishing to HERO...'
                      : publishedResult
                        ? 'Published'
                        : 'Confirm and Publish to HERO'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSaveDraftOrPublish(false)}
                  className="rounded-lg border border-[#DFE7F0] bg-white px-3 py-1.5 font-semibold text-[#17243A] hover:bg-slate-50"
                >
                  Save as Draft
                </button>
                <button
                  type="button"
                  onClick={onClearPendingDrawing}
                  className="rounded-lg px-2.5 py-1.5 text-[#64748B] hover:text-[#17243A]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Publication Confirmation Dialog */}
      {showConfirmPublish && pendingDrawing && (
        <div className="fixed inset-0 z-[720] flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-lg space-y-3 rounded-xl border border-[#DFE7F0] bg-white p-4 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h4 className="text-[15px] font-bold text-[#17243A]">
                Confirm Operational Alert Publication
              </h4>
              <button
                type="button"
                onClick={() => setShowConfirmPublish(false)}
                className="text-[#64748B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
              <p>
                <strong>Title:</strong> {title || 'Untitled'}
              </p>
              <p>
                <strong>Severity:</strong> {SEVERITY_META[severity].label}
              </p>
              <p>
                <strong>Boundary:</strong> {pendingDrawing.geometryType} (
                {pendingDrawing.areaSqKm.toFixed(3)} km²)
              </p>
              <p>
                <strong>Responsible PS:</strong> {responsiblePs || 'Not specified'}
              </p>
              <p>
                <strong>District Police:</strong>{' '}
                {districtPolice ? `${districtPolice} District Police` : 'Andhra Pradesh'}
              </p>
              {specificOfficer && (
                <p>
                  <strong>Specific Officer:</strong> {specificOfficer}
                </p>
              )}
              <p>
                <strong>Recipients:</strong> {recipientGroups.join(', ') || 'District Command Desk'}
              </p>
              <p>
                <strong>Instructions:</strong> {instructions || 'Standard monitoring'}
              </p>
            </div>
            <GeoBoundaryCoordinatesTable geojson={pendingDrawing.geojson} />
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
              Publishing activates this zone across all TRINETRA maps and generates{' '}
              <strong>simulated</strong> responder notification records (HERO-ready; no real SMS/push
              is dispatched).
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowConfirmPublish(false)}
                className="rounded-lg border border-[#DFE7F0] px-3 py-1.5 font-medium text-[#64748B]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting || Boolean(publishedResult)}
                onClick={() => void handleSaveDraftOrPublish(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#159B68] px-3 py-1.5 font-semibold text-white hover:bg-[#118056] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? 'Publishing to HERO...' : 'Confirm and Publish to HERO'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Severity Distribution */}
      <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
        {(['critical', 'high', 'moderate', 'low'] as const).map((sev) => (
          <div
            key={sev}
            className={`rounded-lg border p-2 ${SEVERITY_META[sev].badge}`}
          >
            <p className="text-[10px] font-bold uppercase">{sev}</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums">{severityCounts[sev]}</p>
          </div>
        ))}
      </div>

      {loading && <p className="mt-3 text-xs text-[#64748B]">Loading operational alert zones...</p>}
      {error && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Overview Quick List vs Tabular Registry */}
      {viewMode === 'overview' ? (
        <div className="mt-3 space-y-2">
          {zones.filter((z) => z.status !== 'archived').length === 0 ? (
            <p className="rounded-lg border border-dashed border-[#DFE7F0] p-4 text-center text-xs text-[#64748B]">
              No operational alert zones created yet. Click <strong>Create Alert Zone</strong> to
              draw a rectangle or polygon directly on the Situation Map.
            </p>
          ) : (
            zones
              .filter((z) => z.status !== 'archived')
              .slice(0, 6)
              .map((z) => (
                <div
                  key={z.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DFE7F0] bg-[#F5F8FC]/60 px-3 py-2 text-xs hover:bg-[#EBF3FE]/50"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full ${SEVERITY_META[z.severity].dot}`} />
                      <span className="font-mono text-[10px] font-semibold text-[#1769E0]">
                        {z.zone_code}
                      </span>
                      <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#64748B] border border-[#DFE7F0]">
                        {z.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate font-semibold text-[#17243A]">{z.title}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {z.geometry && (
                      <button
                        type="button"
                        onClick={() => {
                          const b = computeGeoJsonBounds(z.geometry?.geometry_geojson);
                          if (b) onZoomToZone(b);
                        }}
                        className="rounded border border-[#DFE7F0] bg-white px-2 py-1 text-[11px] font-medium text-[#17243A] hover:bg-[#EBF3FE]"
                      >
                        Zoom
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectZoneId(z.id)}
                      className="rounded bg-[#1769E0] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1256BC]"
                    >
                      Inspect
                    </button>
                  </div>
                </div>
              ))
          )}
        </div>
      ) : (
        <div className="mt-3 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, title, location..."
              className="w-48 rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1 text-[#17243A]"
            />
            <select
              aria-label="Filter registry by severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2 py-1 text-[#17243A]"
            >
              <option value="">All Severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="moderate">Moderate</option>
              <option value="low">Low</option>
            </select>
            <select
              aria-label="Filter registry by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2 py-1 text-[#17243A]"
            >
              <option value="">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="active">Active</option>
              <option value="under_review">Under Review</option>
              <option value="resolved">Resolved</option>
              <option value="archived">Archived</option>
            </select>
            <select
              aria-label="Sort registry"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'updated_at' | 'created_at')}
              className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2 py-1 text-[#17243A]"
            >
              <option value="updated_at">Last Updated</option>
              <option value="created_at">Created Date</option>
            </select>
          </div>

          <div className="max-h-64 overflow-auto rounded-lg border border-[#DFE7F0]">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-[#F5F8FC] text-[#64748B]">
                <tr>
                  <th className="px-2.5 py-2">ID / Title</th>
                  <th className="px-2.5 py-2">Severity</th>
                  <th className="px-2.5 py-2">Status</th>
                  <th className="px-2.5 py-2">Location / Unit</th>
                  <th className="px-2.5 py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F7]">
                {filteredRegistry.map((z) => (
                  <tr key={z.id} className="hover:bg-[#F5F8FC]">
                    <td className="px-2.5 py-2">
                      <p className="font-mono text-[10px] text-[#1769E0]">{z.zone_code}</p>
                      <p className="font-semibold text-[#17243A]">{z.title}</p>
                    </td>
                    <td className="px-2.5 py-2">
                      <span
                        className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${SEVERITY_META[z.severity].badge}`}
                      >
                        {z.severity}
                      </span>
                    </td>
                    <td className="px-2.5 py-2 uppercase text-[#17243A]">
                      {z.status.replace(/_/g, ' ')}
                    </td>
                    <td className="px-2.5 py-2 text-[#64748B]">
                      {z.location_summary || 'AP'} • {z.assigned_unit || 'Unassigned'}
                    </td>
                    <td className="px-2.5 py-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onSelectZoneId(z.id)}
                          className="rounded bg-[#1769E0] px-2 py-0.5 text-[10px] font-semibold text-white"
                        >
                          Details
                        </button>
                        {z.geometry && (
                          <button
                            type="button"
                            onClick={() => {
                              const b = computeGeoJsonBounds(z.geometry?.geometry_geojson);
                              if (b) onZoomToZone(b);
                            }}
                            className="rounded border border-[#DFE7F0] bg-white px-2 py-0.5 text-[10px] text-[#17243A]"
                          >
                            Zoom
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
