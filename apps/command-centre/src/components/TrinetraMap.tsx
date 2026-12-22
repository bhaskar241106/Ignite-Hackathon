import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import type { GeoJsonFeatureCollection } from '@trinetra/api-client';
import { AP_OVERVIEW_VIEWPORT, type GisLayerDefinition } from '../gis/layerRegistry';

export interface TrinetraMapProps {
  layers: GisLayerDefinition[];
  boundaryData: Record<string, GeoJsonFeatureCollection>;
  incidentMarkers?: GeoJsonFeatureCollection | undefined;
  evidenceMarkers?: GeoJsonFeatureCollection | undefined;
  resetSignal?: number;
  onCoordinateHover?: (coords: { lon: number; lat: number } | null) => void;
  onFeatureSelect?: (properties: Record<string, unknown>) => void;
  onIncidentMarkerSelect?: ((incidentId: string, coordinates?: [number, number]) => void) | undefined;
  onEvidenceMarkerSelect?: ((evidenceId: string, coordinates?: [number, number]) => void) | undefined;
  /** When true, clicking an incident/evidence marker will fly the map to that location */
  flyToOnMarkerClick?: boolean;
}

const DEFAULT_DEV_STYLE = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

export function TrinetraMap({
  layers,
  boundaryData,
  incidentMarkers,
  evidenceMarkers,
  resetSignal = 0,
  onCoordinateHover,
  onFeatureSelect,
  onIncidentMarkerSelect,
  onEvidenceMarkerSelect,
  flyToOnMarkerClick = false,
}: TrinetraMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const styleUrl = import.meta.env.VITE_MAPLIBRE_STYLE_URL || DEFAULT_DEV_STYLE;

  useEffect(() => {
    if (!containerRef.current) return;

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: styleUrl,
        center: AP_OVERVIEW_VIEWPORT.center,
        zoom: AP_OVERVIEW_VIEWPORT.zoom,
        minZoom: AP_OVERVIEW_VIEWPORT.minZoom,
        maxZoom: AP_OVERVIEW_VIEWPORT.maxZoom,
      });
    } catch (err) {
      setStatus('error');
      setErrorMessage(err instanceof Error ? err.message : 'Failed to initialize MapLibre');
      return;
    }

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');

    // Disable default double-click zoom to prevent unexpected zoom on feature clicks
    map.doubleClickZoom.disable();

    map.on('load', () => {
      setStatus('ready');
    });

    map.on('error', (e) => {
      setErrorMessage(e.error?.message ?? 'Map tile/style loading error');
      setStatus('error');
    });

    map.on('mousemove', (e) => {
      onCoordinateHover?.({
        lon: Number(e.lngLat.lng.toFixed(5)),
        lat: Number(e.lngLat.lat.toFixed(5)),
      });
    });

    map.on('mouseleave', () => {
      onCoordinateHover?.(null);
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [styleUrl]);

  // Reset to Andhra Pradesh state overview when triggered
  useEffect(() => {
    if (resetSignal > 0 && mapRef.current) {
      mapRef.current.flyTo({
        center: AP_OVERVIEW_VIEWPORT.center,
        zoom: AP_OVERVIEW_VIEWPORT.zoom,
        bearing: 0,
        pitch: 0,
      });
    }
  }, [resetSignal]);

  // Sync GeoJSON sources and layer visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status !== 'ready') return;

    for (const layer of layers) {
      if (layer.category !== 'initial') continue;
      const fc = boundaryData[layer.id];
      if (!fc) continue;

      const sourceId = `src-${layer.id}`;
      const existing = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
      const geoJsonPayload = fc as unknown as Parameters<maplibregl.GeoJSONSource['setData']>[0];
      if (existing) {
        existing.setData(geoJsonPayload);
      } else {
        map.addSource(sourceId, {
          type: 'geojson',
          data: geoJsonPayload,
        });

        const mapLayerId = `lyr-${layer.id}`;
        if (layer.layerType === 'fill') {
          map.addLayer({
            id: mapLayerId,
            type: 'fill',
            source: sourceId,
            paint: {
              'fill-color': layer.style.color,
              'fill-opacity': layer.style.opacity,
            },
          });
          map.on('click', mapLayerId, (e) => {
            // Prevent event from bubbling to map container (which could trigger unwanted zoom/pan)
            e.originalEvent?.stopPropagation();
            const props = e.features?.[0]?.properties;
            if (props) onFeatureSelect?.(props);
          });
        } else if (layer.layerType === 'line') {
          map.addLayer({
            id: mapLayerId,
            type: 'line',
            source: sourceId,
            paint: {
              'line-color': layer.style.color,
              'line-opacity': layer.style.opacity,
              'line-width': layer.style.lineWidth ?? 1.5,
            },
          });
        }
      }

      if (map.getLayer(`lyr-${layer.id}`)) {
        map.setLayoutProperty(
          `lyr-${layer.id}`,
          'visibility',
          layer.visible ? 'visible' : 'none',
        );
      }
    }
  }, [layers, boundaryData, status, onFeatureSelect]);

  // Sync live incident & evidence point markers on the existing MapLibre canvas
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status !== 'ready') return;

    const syncPointLayer = (
      sourceId: string,
      layerId: string,
      fc: GeoJsonFeatureCollection | undefined,
      color: string,
      onClickProp: string,
      onClickCb?: (id: string, coordinates?: [number, number]) => void,
    ) => {
      if (!fc) return;
      const payload = fc as unknown as Parameters<maplibregl.GeoJSONSource['setData']>[0];
      const existing = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(payload);
      } else {
        map.addSource(sourceId, { type: 'geojson', data: payload });
        map.addLayer({
          id: layerId,
          type: 'circle',
          source: sourceId,
          paint: {
            'circle-radius': 6,
            'circle-color': color,
            'circle-stroke-width': 1.5,
            'circle-stroke-color': '#0f172a',
          },
        });
        map.on('click', layerId, (e) => {
          // Prevent event from bubbling to map container (which could trigger unwanted zoom/pan)
          e.originalEvent?.stopPropagation();
          const val = e.features?.[0]?.properties?.[onClickProp];
          const coords = e.lngLat ? [e.lngLat.lng, e.lngLat.lat] as [number, number] : undefined;
          if (typeof val === 'string') onClickCb?.(val, coords);

          // Optionally fly to the clicked marker
          if (flyToOnMarkerClick && coords) {
            map.flyTo({
              center: coords,
              zoom: 14,
              essential: true,
            });
          }
        });
      }
    };

    syncPointLayer(
      'src-live-incidents',
      'lyr-live-incidents',
      incidentMarkers,
      '#f43f5e',
      'id',
      onIncidentMarkerSelect,
    );
    syncPointLayer(
      'src-live-evidence',
      'lyr-live-evidence',
      evidenceMarkers,
      '#38bdf8',
      'id',
      onEvidenceMarkerSelect,
    );
  }, [incidentMarkers, evidenceMarkers, status, onIncidentMarkerSelect, onEvidenceMarkerSelect]);

  return (
    <div className="relative h-full w-full bg-slate-900">
      <div ref={containerRef} className="h-full w-full" data-testid="trinetra-map-canvas" />

      {status === 'loading' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/60">
          <div className="rounded border border-slate-700 bg-slate-900 px-4 py-2 text-sm text-slate-200">
            Initializing Andhra Pradesh MapLibre canvas...
          </div>
        </div>
      )}

      {status === 'error' && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded border border-amber-500/50 bg-amber-950/90 px-4 py-2 text-xs text-amber-200">
          Map style warning: {errorMessage ?? 'Basemap unavailable in offline mode'}
        </div>
      )}
    </div>
  );
}
