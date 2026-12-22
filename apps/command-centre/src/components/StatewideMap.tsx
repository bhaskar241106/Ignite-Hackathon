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
      className="flex h-[460px] flex-col overflow-hidden rounded border border-slate-800 bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2 text-xs">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold text-slate-200">Andhra Pradesh Situation Map</h2>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
            {incidents.length} incident markers
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {initialLayers.slice(0, 3).map((layer) => (
            <label
              key={layer.id}
              className="flex cursor-pointer items-center gap-1 rounded border border-slate-800 bg-slate-950 px-2 py-0.5 text-[11px] text-slate-300"
            >
              <input
                type="checkbox"
                checked={layer.visible}
                onChange={() => onToggleLayer(layer.id)}
                className="accent-sky-500"
              />
              <span>{layer.displayName.replace(' Boundaries', '').replace('Andhra Pradesh ', '')}</span>
            </label>
          ))}
          <button
            type="button"
            onClick={onResetOverview}
            className="rounded border border-sky-500/40 bg-sky-950/60 px-2 py-0.5 text-[11px] text-sky-300 hover:bg-sky-900/60"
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
          onCoordinateHover={onCoordinateHover}
          onIncidentMarkerSelect={onSelectIncident}
          onEvidenceMarkerSelect={onSelectEvidence}
          flyToOnMarkerClick={false}
        />

        <div className="pointer-events-none absolute bottom-2 left-2 rounded border border-slate-700/80 bg-slate-950/85 px-2.5 py-1.5 text-[10px] text-slate-300">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-full bg-sky-400" /> Boundaries
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-full bg-rose-500" /> Incidents
            </span>
            <span className="font-mono text-slate-400">
              {cursorCoords ? `${cursorCoords.lat}, ${cursorCoords.lon}` : 'EPSG:4326'}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
