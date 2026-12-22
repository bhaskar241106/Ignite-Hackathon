import { MapPin } from 'lucide-react';
import type { GeoJsonFeatureCollection, IncidentSummaryRecord } from '@trinetra/api-client';
import type { GisLayerDefinition } from '../gis/layerRegistry';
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
}: StatewideMapProps) {
  const initialLayers = layers.filter((l) => l.category === 'initial');

  const incidentMarkers: GeoJsonFeatureCollection = {
    type: 'FeatureCollection',
    features: incidents
      .filter((i) => i.location && Array.isArray(i.location.coordinates))
      .map((i) => ({
        type: 'Feature',
        id: i.id,
        geometry: i.location as unknown as Record<string, unknown>,
        properties: { id: i.id, title: i.title, severity: i.severity },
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
            <span className="h-1.5 w-1.5 bg-[#FA500F]" />
            {incidents.length} incident markers
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
