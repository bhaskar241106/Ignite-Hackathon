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
  selectedDistrictName?: string | null | undefined;
}

type HeroBasemapKind = 'osm' | 'street' | 'satellite' | 'topo';

const HERO_BASEMAPS: Record<HeroBasemapKind, { label: string; url: string; attribution: string }> = {
  osm: {
    label: 'OSM',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '© OpenStreetMap contributors',
  },
  street: {
    label: 'Streets',
    url: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: '© Esri World Street Map',
  },
  satellite: {
    label: 'Satellite',
    url: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '© Esri World Imagery',
  },
  topo: {
    label: 'Terrain',
    url: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: '© Esri World Topo Map',
  },
};

const DISTRICT_FILL_EXPRESSION: maplibregl.ExpressionSpecification = [
  'match',
  ['coalesce', ['get', 'district'], ['get', 'name'], ''],
  'Alluri Sitharama Raju', '#10b981',
  'Ananthapuramu', '#f59e0b',
  'Polavaram', '#06b6d4',
  'Prakasam', '#ef4444',
  'Dr.B.R.Ambedkar Konaseema', '#14b8a6',
  'Visakhapatnam', '#3b82f6',
  'Anakapalli', '#6366f1',
  'Annamayya', '#f97316',
  'Bapatla', '#ec4899',
  'Chittoor', '#eab308',
  'Eluru', '#8b5cf6',
  'Guntur', '#e11d48',
  'Kakinada', '#0ea5e9',
  'Krishna', '#22c55e',
  'Kurnool', '#d97706',
  'Markapuram', '#fb7185',
  'Nandyal', '#84cc16',
  'NTR', '#2563eb',
  'Palnadu', '#dc2626',
  'Parvathipuram Manyam', '#059669',
  'Sri Potti Sriramulu Nellore', '#9333ea',
  'Sri Sathya Sai', '#f59e0b',
  'Srikakulam', '#0284c7',
  'Tirupati', '#c026d3',
  'Vizianagaram', '#4f46e5',
  'West Godavari', '#0d9488',
  'East Godavari', '#7c3aed',
  'Y.S.R.Kadapa', '#ea580c',
  '#0ea5e9',
];

function buildHeroRasterStyle(kind: HeroBasemapKind): maplibregl.StyleSpecification {
  const cfg = HERO_BASEMAPS[kind];
  return {
    version: 8,
    sources: {
      'hero-basemap': {
        type: 'raster',
        tiles: [cfg.url],
        tileSize: 256,
        attribution: cfg.attribution,
      },
    },
    layers: [
      {
        id: 'hero-basemap-layer',
        type: 'raster',
        source: 'hero-basemap',
        minzoom: 0,
        maxzoom: 19,
      },
    ],
  };
}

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
  selectedDistrictName = null,
}: TrinetraMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [basemap, setBasemap] = useState<HeroBasemapKind>('osm');

  useEffect(() => {
    if (!containerRef.current) return;
    setStatus('loading');
    setErrorMessage(null);

    const styleOrSpec: string | maplibregl.StyleSpecification =
      import.meta.env.VITE_MAPLIBRE_STYLE_URL || buildHeroRasterStyle(basemap);

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: styleOrSpec,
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
  }, [basemap]);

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

  // Focus & highlight selected district on the map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status !== 'ready' || !map.isStyleLoaded()) return;

    const fillLayerId = 'lyr-ap-district-boundaries';
    const outlineLayerId = 'lyr-ap-district-boundaries-outline';
    const targetName = selectedDistrictName?.trim() || '';

    if (map.getLayer(fillLayerId)) {
      map.setPaintProperty(
        fillLayerId,
        'fill-opacity',
        targetName
          ? ['case', ['==', ['downcase', ['coalesce', ['get', 'district'], ['get', 'name'], '']], targetName.toLowerCase()], 0.72, 0.25]
          : 0.48,
      );
    }
    if (map.getLayer(outlineLayerId)) {
      map.setPaintProperty(
        outlineLayerId,
        'line-color',
        targetName
          ? ['case', ['==', ['downcase', ['coalesce', ['get', 'district'], ['get', 'name'], '']], targetName.toLowerCase()], '#0f172a', '#ffffff']
          : '#ffffff',
      );
      map.setPaintProperty(
        outlineLayerId,
        'line-width',
        targetName
          ? ['case', ['==', ['downcase', ['coalesce', ['get', 'district'], ['get', 'name'], '']], targetName.toLowerCase()], 2.8, 1.2]
          : 1.5,
      );
    }

    if (!targetName) return;
    const fc = boundaryData['ap-district-boundaries'];
    if (!fc?.features?.length) return;

    const match = fc.features.find((f) => {
      const props = f.properties as Record<string, unknown> | undefined;
      const dName = String(props?.district ?? props?.name ?? '').trim().toLowerCase();
      return dName === targetName.toLowerCase();
    });
    if (!match?.geometry) return;

    let minLng = Infinity;
    let minLat = Infinity;
    let maxLng = -Infinity;
    let maxLat = -Infinity;

    const visitCoords = (coords: unknown): void => {
      if (!Array.isArray(coords) || coords.length === 0) return;
      if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
        const lng = coords[0];
        const lat = coords[1];
        if (lng < minLng) minLng = lng;
        if (lat < minLat) minLat = lat;
        if (lng > maxLng) maxLng = lng;
        if (lat > maxLat) maxLat = lat;
        return;
      }
      for (const child of coords) {
        visitCoords(child);
      }
    };

    visitCoords((match.geometry as { coordinates?: unknown }).coordinates);
    if (Number.isFinite(minLng) && Number.isFinite(minLat) && Number.isFinite(maxLng) && Number.isFinite(maxLat)) {
      map.fitBounds(
        [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        { padding: 40, duration: 800, maxZoom: 10 },
      );
    }
  }, [selectedDistrictName, boundaryData, status]);

  // Sync GeoJSON sources and layer visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status !== 'ready' || !map.isStyleLoaded()) return;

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
          const isDistrictLayer = layer.id === 'ap-district-boundaries';
          map.addLayer({
            id: mapLayerId,
            type: 'fill',
            source: sourceId,
            paint: {
              'fill-color': isDistrictLayer ? DISTRICT_FILL_EXPRESSION : layer.style.color,
              'fill-opacity': isDistrictLayer ? 0.48 : layer.style.opacity,
            },
          });
          if (isDistrictLayer) {
            map.addLayer({
              id: `${mapLayerId}-outline`,
              type: 'line',
              source: sourceId,
              paint: {
                'line-color': '#ffffff',
                'line-opacity': 0.9,
                'line-width': 1.5,
              },
            });
          }
          map.on('click', mapLayerId, (e) => {
            // Prevent event from bubbling to map container (which could trigger unwanted zoom/pan)
            e.originalEvent?.stopPropagation();
            const props = e.features?.[0]?.properties;
            if (props) onFeatureSelect?.(props);
          });
          if (isDistrictLayer) {
            map.on('mouseenter', mapLayerId, () => {
              map.getCanvas().style.cursor = 'pointer';
            });
            map.on('mouseleave', mapLayerId, () => {
              map.getCanvas().style.cursor = '';
            });
          }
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
      if (map.getLayer(`lyr-${layer.id}-outline`)) {
        map.setLayoutProperty(
          `lyr-${layer.id}-outline`,
          'visibility',
          layer.visible ? 'visible' : 'none',
        );
      }
    }
  }, [layers, boundaryData, status, onFeatureSelect]);

  // Sync live incident & evidence point markers on the existing MapLibre canvas
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status !== 'ready' || !map.isStyleLoaded()) return;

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
    <div className="relative h-full w-full bg-white">
      <div ref={containerRef} className="h-full w-full" data-testid="trinetra-map-canvas" />

      <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1 rounded border border-slate-300 bg-slate-50 p-1 shadow">
        {(Object.keys(HERO_BASEMAPS) as HeroBasemapKind[]).map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={() => setBasemap(kind)}
            className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase transition ${
              basemap === kind
                ? 'bg-sky-600 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {HERO_BASEMAPS[kind].label}
          </button>
        ))}
      </div>

      {status === 'loading' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-50">
          <div className="rounded border border-slate-300 bg-white px-4 py-2 text-sm text-slate-800">
            Initializing Andhra Pradesh MapLibre canvas...
          </div>
        </div>
      )}

      {status === 'error' && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded border border-amber-500/50 bg-amber-50 px-4 py-2 text-xs text-amber-800">
          Map style warning: {errorMessage ?? 'Basemap unavailable in offline mode'}
        </div>
      )}
    </div>
  );
}
