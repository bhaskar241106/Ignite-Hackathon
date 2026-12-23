import { useState } from 'react';
import { MapPin } from 'lucide-react';
import type {
  GeoJsonFeatureCollection,
  IncidentSummaryRecord,
  OperationalZoneRecord,
} from '@trinetra/api-client';
import type { GisLayerDefinition } from '../gis/layerRegistry';
import type { GeoPolygonResult } from './geo/MapDrawingOverlay';
import { TrinetraMap } from './TrinetraMap';

export interface StatewideMapProps {
  layers: GisLayerDefinition[];
  boundaryData: Record<string, GeoJsonFeatureCollection>;
  incidents: IncidentSummaryRecord[];
  evidenceLocations?: Array<{ id: string; title: string; location: { type: string; coordinates: unknown } | null }>;
  resetSignal: number;
  cursorCoords: { lon: number; lat: number } | null;
  onCoordinateHover: (coords: { lon: number; lat: number } | null) => void;
  onToggleLayer: (layerId: string) => void;
  onResetOverview: () => void;
  onSelectIncident?: ((incidentId: string) => void) | undefined;
  onSelectEvidence?: ((evidenceId: string) => void) | undefined;
  /** When true, clicking an incident/evidence marker will fly the map to that location */
  flyToOnMarkerClick?: boolean;
  selectedDistrictName?: string | null | undefined;
  onSelectDistrictName?: ((districtName: string) => void) | undefined;
  operationalZones?: OperationalZoneRecord[] | undefined;
  onOperationalZoneSelect?: ((zoneId: string) => void) | undefined;
  focusBounds?: [number, number, number, number] | null | undefined;
  drawingActive?: boolean;
  drawingInitialVertices?: Array<[number, number]> | null | undefined;
  drawingInitialType?: 'rectangle' | 'polygon';
  onDrawingConfirm?: ((result: GeoPolygonResult) => void) | undefined;
  onDrawingCancel?: (() => void) | undefined;
  draftBoundary?: { type: 'Polygon'; coordinates: number[][][] } | null | undefined;
}

export function StatewideMap({
  layers,
  boundaryData,
  incidents,
  evidenceLocations = [],
  resetSignal,
  cursorCoords,
  onCoordinateHover,
  onToggleLayer,
  onResetOverview,
  onSelectIncident,
  onSelectEvidence,
  flyToOnMarkerClick = false,
  selectedDistrictName = null,
  onSelectDistrictName,
  operationalZones = [],
  onOperationalZoneSelect,
  focusBounds = null,
  drawingActive = false,
  drawingInitialVertices = null,
  drawingInitialType = 'rectangle',
  onDrawingConfirm,
  onDrawingCancel,
  draftBoundary = null,
}: StatewideMapProps) {
  const [statusFilter, setStatusFilter] = useState<'open' | 'closed' | 'all'>('open');
  const [showOperationalZones, setShowOperationalZones] = useState(true);
  const initialLayers = layers.filter((l) => l.category === 'initial');

  const isIncidentClosed = (status: string) => status === 'resolved' || status === 'closed';

  const visibleIncidents = incidents.filter((i) => {
    const closed = isIncidentClosed(i.current_status);
    if (statusFilter === 'open') return !closed;
    if (statusFilter === 'closed') return closed;
    return true;
  });

  const incidentMarkers: GeoJsonFeatureCollection = {
    type: 'FeatureCollection',
    features: visibleIncidents
      .filter((i) => i.location && Array.isArray(i.location.coordinates))
      .map((i) => ({
        type: 'Feature',
        id: i.id,
        geometry: i.location as unknown as Record<string, unknown>,
        properties: {
          id: i.id,
          title: i.title,
          severity: i.severity,
          status: i.current_status,
          isClosed: isIncidentClosed(i.current_status),
        },
      })),
  };

  const evidenceMarkers: GeoJsonFeatureCollection = {
    type: 'FeatureCollection',
    features: evidenceLocations
      .filter((e) => e.location && e.location.type === 'Point' && Array.isArray(e.location.coordinates))
      .map((e) => ({
        type: 'Feature',
        id: e.id,
        geometry: e.location as unknown as Record<string, unknown>,
        properties: { id: e.id, title: e.title },
      })),
  };

  return (
    <section
      aria-label="Andhra Pradesh Disaster Situation Map"
      className="flex h-[480px] flex-col overflow-hidden rounded-lg border border-black/15 bg-white shadow-[0_2px_6px_rgba(17,17,17,0.04)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/15 bg-[#FAF5EB] px-4 py-3 text-xs">
        <div className="flex items-center gap-2.5">
          <MapPin className="h-4 w-4 text-[#FA500F]" />
          <h2 className="font-display text-[15px] font-bold text-[#111111]">Andhra Pradesh Situation Map</h2>
          <span className="inline-flex items-center gap-1.5 rounded border border-black/15 bg-white px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#514F4B]">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                statusFilter === 'closed' ? 'bg-emerald-600' : 'bg-red-600'
              }`}
            />
            {visibleIncidents.length} incident markers
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filter map incidents by status"
            className="inline-flex items-center overflow-hidden rounded border border-black/15 bg-white text-[11px] font-medium"
          >
            <button
              type="button"
              onClick={() => setStatusFilter('open')}
              className={`flex items-center gap-1 px-2.5 py-1 transition ${
                statusFilter === 'open'
                  ? 'bg-red-600 text-white'
                  : 'text-[#111111] hover:bg-red-50'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  statusFilter === 'open' ? 'bg-white' : 'bg-red-600'
                }`}
              />
              Open
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('closed')}
              className={`flex items-center gap-1 border-l border-black/10 px-2.5 py-1 transition ${
                statusFilter === 'closed'
                  ? 'bg-emerald-600 text-white'
                  : 'text-[#111111] hover:bg-emerald-50'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  statusFilter === 'closed' ? 'bg-white' : 'bg-emerald-600'
                }`}
              />
              Closed
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`border-l border-black/10 px-2.5 py-1 transition ${
                statusFilter === 'all'
                  ? 'bg-[#111111] text-white'
                  : 'text-[#111111] hover:bg-slate-100'
              }`}
            >
              All
            </button>
          </div>
          {initialLayers.slice(0, 3).map((layer) => (
            <label
              key={layer.id}
              className="flex cursor-pointer items-center gap-1.5 rounded border border-black/15 bg-white px-2.5 py-1 text-[11px] font-medium text-[#111111] transition hover:bg-[#FFE47A]/40"
            >
              <input
                type="checkbox"
                checked={layer.visible}
                onChange={() => onToggleLayer(layer.id)}
                className="accent-[#FA500F]"
              />
              <span>{layer.displayName.replace(' Boundaries', '').replace('Andhra Pradesh ', '')}</span>
            </label>
          ))}
          <label className="flex cursor-pointer items-center gap-1.5 rounded border border-black/15 bg-white px-2.5 py-1 text-[11px] font-medium text-[#111111] transition hover:bg-[#FFE47A]/40">
            <input
              type="checkbox"
              checked={showOperationalZones}
              onChange={(e) => setShowOperationalZones(e.target.checked)}
              className="accent-red-600"
            />
            <span>Alert Zones ({operationalZones.filter((z) => z.status !== 'resolved' && z.status !== 'archived').length})</span>
          </label>
          <button
            type="button"
            onClick={onResetOverview}
            className="rounded border border-[#111111] bg-[#FFE47A] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#111111] transition hover:bg-[#FFD02F] hover:shadow-[2px_2px_0_#111111]"
          >
            AP Overview
          </button>
        </div>
      </div>

      <div className="relative flex-1">
        <TrinetraMap
          layers={layers}
          boundaryData={boundaryData}
          incidentMarkers={incidentMarkers}
          evidenceMarkers={evidenceMarkers}
          resetSignal={resetSignal}
          selectedDistrictName={selectedDistrictName}
          onCoordinateHover={onCoordinateHover}
          onFeatureSelect={(props) => {
            const name = String(props.district ?? props.name ?? '').trim();
            if (name) onSelectDistrictName?.(name);
          }}
          onIncidentMarkerSelect={onSelectIncident}
          onEvidenceMarkerSelect={onSelectEvidence}
          flyToOnMarkerClick={false}
          operationalZones={operationalZones}
          showOperationalZones={showOperationalZones}
          onOperationalZoneSelect={onOperationalZoneSelect}
          focusBounds={focusBounds}
          drawingActive={drawingActive}
          drawingInitialVertices={drawingInitialVertices}
          drawingInitialType={drawingInitialType}
          onDrawingConfirm={onDrawingConfirm}
          onDrawingCancel={onDrawingCancel}
          draftBoundary={draftBoundary}
        />

        <div className="pointer-events-none absolute bottom-2 left-2 rounded border border-[#111111] bg-[#FAF5EB]/95 px-2.5 py-1.5 font-mono text-[10px] text-[#111111] shadow-[2px_2px_0_#111111]">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 bg-[#FF8205]" /> Boundaries
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 bg-[#E10500]" /> Incidents
            </span>
            <span className="font-mono text-[#514F4B]">
              {cursorCoords ? `${cursorCoords.lat}, ${cursorCoords.lon}` : 'EPSG:4326'}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
