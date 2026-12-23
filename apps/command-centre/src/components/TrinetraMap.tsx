import { useCallback, useEffect, useRef, useState } from 'react';
import type maplibregl from 'maplibre-gl';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { GeoJsonFeatureCollection, OperationalZoneRecord } from '@trinetra/api-client';
import { AP_OVERVIEW_VIEWPORT, type GisLayerDefinition } from '../gis/layerRegistry';
import { MapDrawingOverlay, type GeoPolygonResult } from './geo/MapDrawingOverlay';

const OP_ZONE_SEVERITY_COLORS: Record<string, string> = {
  critical: '#DC2626',
  high: '#EA580C',
  moderate: '#EAB308',
  low: '#16A34A',
};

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
  /** Optional [west, south, east, north] bounds to fit and outline across synchronized maps */
  focusBounds?: [number, number, number, number] | null | undefined;
  /** Enable click-and-drag rectangular AOI crop selection on this map */
  cropMode?: boolean;
  onCropBoundsSelect?: ((bounds: [number, number, number, number]) => void) | undefined;
  /** Operational Alert Zones overlay */
  operationalZones?: OperationalZoneRecord[] | undefined;
  showOperationalZones?: boolean;
  onOperationalZoneSelect?: ((zoneId: string) => void) | undefined;
  /** Interactive Rectangle / Polygon Drawing Mode */
  drawingActive?: boolean;
  drawingInitialVertices?: Array<[number, number]> | null | undefined;
  drawingInitialType?: 'rectangle' | 'polygon';
  onDrawingConfirm?: ((result: GeoPolygonResult) => void) | undefined;
  onDrawingCancel?: (() => void) | undefined;
  /** Pending confirmed draft polygon rendered as a dotted/dashed preview until published */
  draftBoundary?: { type: 'Polygon'; coordinates: number[][][] } | null | undefined;
}

type HeroBasemapKind = 'carto' | 'osm' | 'street' | 'satellite' | 'topo';

const RASTER_BASEMAPS: Record<
  HeroBasemapKind,
  { label: string; url: string; attribution: string }
> = {
  carto: {
    label: 'CARTO',
    url: 'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png',
    attribution: '© OpenStreetMap contributors © CARTO',
  },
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

const CONFIGURED_STYLE_URL = (import.meta.env.VITE_MAPLIBRE_STYLE_URL || '').trim();

const BASEMAP_BUTTONS: Array<{ kind: HeroBasemapKind; label: string }> = [
  ...(CONFIGURED_STYLE_URL ? [{ kind: 'carto' as const, label: 'CARTO' }] : []),
  { kind: 'osm', label: 'OSM' },
  { kind: 'street', label: 'Streets' },
  { kind: 'satellite', label: 'Satellite' },
  { kind: 'topo', label: 'Terrain' },
];

const DISTRICT_COLOR_MAP: Record<string, string> = {
  'alluri sitharama raju': '#10b981',
  ananthapuramu: '#f59e0b',
  polavaram: '#06b6d4',
  prakasam: '#ef4444',
  'dr.b.r.ambedkar konaseema': '#14b8a6',
  visakhapatnam: '#3b82f6',
  anakapalli: '#6366f1',
  annamayya: '#f97316',
  bapatla: '#ec4899',
  chittoor: '#eab308',
  eluru: '#8b5cf6',
  guntur: '#e11d48',
  kakinada: '#0ea5e9',
  krishna: '#22c55e',
  kurnool: '#d97706',
  markapuram: '#fb7185',
  nandyal: '#84cc16',
  ntr: '#2563eb',
  palnadu: '#dc2626',
  'parvathipuram manyam': '#059669',
  'sri potti sriramulu nellore': '#9333ea',
  'sri sathya sai': '#f59e0b',
  srikakulam: '#0284c7',
  tirupati: '#c026d3',
  vizianagaram: '#4f46e5',
  'west godavari': '#0d9488',
  'east godavari': '#7c3aed',
  'y.s.r.kadapa': '#ea580c',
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

export function hasWebGLSupport(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      canvas.getContext('webgl2') ||
        canvas.getContext('webgl') ||
        canvas.getContext('experimental-webgl'),
    );
  } catch {
    return false;
  }
}

function getDistrictFillColor(props?: Record<string, unknown>): string {
  const key = String(props?.district ?? props?.name ?? '')
    .trim()
    .toLowerCase();
  return DISTRICT_COLOR_MAP[key] ?? '#0ea5e9';
}

function buildHeroRasterStyle(kind: HeroBasemapKind): string | maplibregl.StyleSpecification {
  if (kind === 'carto' && CONFIGURED_STYLE_URL) {
    return CONFIGURED_STYLE_URL;
  }
  const cfg = RASTER_BASEMAPS[kind];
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
  focusBounds = null,
  cropMode = false,
  onCropBoundsSelect,
  operationalZones = [],
  showOperationalZones = true,
  onOperationalZoneSelect,
  drawingActive = false,
  drawingInitialVertices = null,
  drawingInitialType = 'rectangle',
  onDrawingConfirm,
  onDrawingCancel,
  draftBoundary = null,
}: TrinetraMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const leafletContainerRef = useRef<HTMLDivElement | null>(null);

  const mapRef = useRef<maplibregl.Map | null>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const leafletBaseRef = useRef<L.TileLayer | null>(null);
  const leafletGeoRef = useRef<L.LayerGroup | null>(null);
  const leafletMarkerRef = useRef<L.LayerGroup | null>(null);
  const leafletZoneRef = useRef<L.LayerGroup | null>(null);
  const leafletDraftLayerRef = useRef<L.GeoJSON | null>(null);
  const leafletCropLayerRef = useRef<L.Rectangle | null>(null);
  const [mapTick, setMapTick] = useState(0);
  const [cropDragStart, setCropDragStart] = useState<{ x: number; y: number } | null>(null);
  const [cropDragCurrent, setCropDragCurrent] = useState<{ x: number; y: number } | null>(null);

  const [renderEngine, setRenderEngine] = useState<'maplibre' | 'leaflet'>(() =>
    hasWebGLSupport() ? 'maplibre' : 'leaflet',
  );
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [styleEpoch, setStyleEpoch] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [basemap, setBasemap] = useState<HeroBasemapKind>(
    CONFIGURED_STYLE_URL ? 'carto' : 'osm',
  );

  // Keep latest callbacks in refs so switching styles never requires stale closures
  const callbacksRef = useRef({
    onCoordinateHover,
    onFeatureSelect,
    onIncidentMarkerSelect,
    onEvidenceMarkerSelect,
    onOperationalZoneSelect,
    flyToOnMarkerClick,
  });
  callbacksRef.current = {
    onCoordinateHover,
    onFeatureSelect,
    onIncidentMarkerSelect,
    onEvidenceMarkerSelect,
    onOperationalZoneSelect,
    flyToOnMarkerClick,
  };

  // --------------------------------------------------------------------------
  // Engine 1: MapLibre GL JS (active whenever WebGL is supported)
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (renderEngine !== 'maplibre' || !containerRef.current) return;
    let cancelled = false;
    let createdMap: maplibregl.Map | null = null;
    setStatus('loading');
    setErrorMessage(null);

    const styleOrSpec = buildHeroRasterStyle(basemap);

    void import('maplibre-gl')
      .then((mod) => {
        if (cancelled || !containerRef.current) return;
        const ml = mod.default ?? (mod as unknown as typeof maplibregl);

        let map: maplibregl.Map;
        try {
          map = new ml.Map({
            container: containerRef.current,
            style: styleOrSpec,
            center: AP_OVERVIEW_VIEWPORT.center,
            zoom: AP_OVERVIEW_VIEWPORT.zoom,
            minZoom: AP_OVERVIEW_VIEWPORT.minZoom,
            maxZoom: AP_OVERVIEW_VIEWPORT.maxZoom,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Failed to initialize MapLibre';
          if (/webgl|context/i.test(msg)) {
            setRenderEngine('leaflet');
            return;
          }
          setStatus('error');
          setErrorMessage(msg);
          return;
        }

        createdMap = map;
        map.addControl(new ml.NavigationControl({ visualizePitch: true }), 'top-right');
        map.addControl(new ml.ScaleControl({ unit: 'metric' }), 'bottom-right');
        map.doubleClickZoom.disable();

        const markReady = () => {
          if (cancelled) return;
          setStatus('ready');
          setStyleEpoch((n) => n + 1);
        };

        map.on('load', markReady);
        map.on('move', () => setMapTick((t) => t + 1));
        map.on('zoom', () => setMapTick((t) => t + 1));
        map.on('styledata', () => {
          if (map.isStyleLoaded()) {
            markReady();
          }
        });
        map.on('idle', () => {
          if (cancelled) return;
          setStatus((prev) => (prev === 'loading' ? 'ready' : prev));
          setStyleEpoch((n) => (n === 0 ? 1 : n));
        });

        map.on('error', (e) => {
          const rawErr = e.error as { message?: string; type?: string } | undefined;
          const msg = rawErr?.message ?? '';
          if (
            rawErr?.type === 'webglcontextcreationerror' ||
            /webgl|Could not create a WebGL context/i.test(msg)
          ) {
            setRenderEngine('leaflet');
            return;
          }
          if (/AJAXError|Failed to fetch|style/i.test(msg)) {
            setErrorMessage(msg);
            setStatus('error');
          }
        });

        map.on('mousemove', (e) => {
          callbacksRef.current.onCoordinateHover?.({
            lon: Number(e.lngLat.lng.toFixed(5)),
            lat: Number(e.lngLat.lat.toFixed(5)),
          });
        });

        map.on('mouseleave', () => {
          callbacksRef.current.onCoordinateHover?.(null);
        });

        mapRef.current = map;
      })
      .catch(() => {
        if (!cancelled) {
          setRenderEngine('leaflet');
        }
      });

    return () => {
      cancelled = true;
      createdMap?.remove();
      mapRef.current = null;
    };
  }, [renderEngine, basemap]);

  // Reset to Andhra Pradesh state overview when triggered
  useEffect(() => {
    if (resetSignal <= 0) return;
    if (renderEngine === 'maplibre' && mapRef.current) {
      mapRef.current.flyTo({
        center: AP_OVERVIEW_VIEWPORT.center,
        zoom: AP_OVERVIEW_VIEWPORT.zoom,
        bearing: 0,
        pitch: 0,
      });
    } else if (renderEngine === 'leaflet' && leafletMapRef.current) {
      leafletMapRef.current.flyTo(
        [AP_OVERVIEW_VIEWPORT.center[1], AP_OVERVIEW_VIEWPORT.center[0]],
        AP_OVERVIEW_VIEWPORT.zoom,
        { duration: 0.6 },
      );
    }
  }, [resetSignal, renderEngine]);

  // Sync Operational Alert Zones overlay in MapLibre
  useEffect(() => {
    if (renderEngine !== 'maplibre' || !mapRef.current || status !== 'ready') return;
    const map = mapRef.current;
    const srcId = 'src-operational-zones';
    const fillId = 'lyr-operational-zones-fill';
    const lineId = 'lyr-operational-zones-line';

    const features = showOperationalZones
      ? operationalZones
          .filter((z) => z.geometry?.geometry_geojson && z.status !== 'resolved' && z.status !== 'archived')
          .map((z) => ({
            type: 'Feature' as const,
            id: z.id,
            geometry: z.geometry!.geometry_geojson as unknown as Record<string, unknown>,
            properties: {
              id: z.id,
              zone_code: z.zone_code,
              title: z.title,
              severity: z.severity,
              status: z.status,
              color: OP_ZONE_SEVERITY_COLORS[z.severity] ?? '#DC2626',
            },
          }))
      : [];

    const fc = { type: 'FeatureCollection' as const, features } as unknown as Parameters<
      maplibregl.GeoJSONSource['setData']
    >[0];
    const existing = map.getSource(srcId) as maplibregl.GeoJSONSource | undefined;
    if (existing) {
      existing.setData(fc);
    } else {
      map.addSource(srcId, { type: 'geojson', data: fc });
      map.addLayer({
        id: fillId,
        type: 'fill',
        source: srcId,
        paint: {
          'fill-color': ['coalesce', ['get', 'color'], '#DC2626'],
          'fill-opacity': 0.24,
        },
      });
      map.addLayer({
        id: lineId,
        type: 'line',
        source: srcId,
        paint: {
          'line-color': ['coalesce', ['get', 'color'], '#DC2626'],
          'line-width': 2.5,
        },
      });
      map.on('click', fillId, (e) => {
        e.originalEvent?.stopPropagation();
        const zid = e.features?.[0]?.properties?.id;
        if (typeof zid === 'string') {
          callbacksRef.current.onOperationalZoneSelect?.(zid);
        }
      });
    }
  }, [operationalZones, showOperationalZones, renderEngine, status, styleEpoch]);

  // Sync confirmed pending draft boundary as a dotted/dashed neutral preview
  useEffect(() => {
    if (renderEngine === 'maplibre' && mapRef.current && status === 'ready') {
      const map = mapRef.current;
      const srcId = 'src-op-draft-boundary';
      const fillId = 'lyr-op-draft-fill';
      const lineId = 'lyr-op-draft-line';
      if (!draftBoundary) {
        if (map.getLayer(lineId)) map.removeLayer(lineId);
        if (map.getLayer(fillId)) map.removeLayer(fillId);
        if (map.getSource(srcId)) map.removeSource(srcId);
        return;
      }
      const fc = {
        type: 'FeatureCollection' as const,
        features: [{ type: 'Feature' as const, geometry: draftBoundary, properties: {} }],
      } as unknown as Parameters<maplibregl.GeoJSONSource['setData']>[0];
      const existing = map.getSource(srcId) as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(fc);
      } else {
        map.addSource(srcId, { type: 'geojson', data: fc });
        map.addLayer({
          id: fillId,
          type: 'fill',
          source: srcId,
          paint: { 'fill-color': '#334155', 'fill-opacity': 0.14 },
        });
        map.addLayer({
          id: lineId,
          type: 'line',
          source: srcId,
          paint: {
            'line-color': '#1E293B',
            'line-width': 2.5,
            'line-dasharray': [2, 2],
          },
        });
      }
    } else if (renderEngine === 'leaflet' && leafletMapRef.current) {
      const map = leafletMapRef.current;
      if (leafletDraftLayerRef.current) {
        leafletDraftLayerRef.current.remove();
        leafletDraftLayerRef.current = null;
      }
      if (!draftBoundary) return;
      leafletDraftLayerRef.current = L.geoJSON(
        draftBoundary as unknown as Parameters<typeof L.geoJSON>[0],
        {
          style: {
            color: '#1E293B',
            weight: 2.5,
            dashArray: '6 5',
            fillColor: '#334155',
            fillOpacity: 0.14,
          },
        },
      ).addTo(map);
    }
  }, [draftBoundary, renderEngine, status, styleEpoch]);

  // Fit and outline synchronized crop bounds when provided
  useEffect(() => {
    if (renderEngine === 'maplibre' && mapRef.current && status === 'ready') {
      const map = mapRef.current;
      const srcId = 'src-sync-crop-aoi';
      const fillId = 'lyr-sync-crop-fill';
      const lineId = 'lyr-sync-crop-line';
      if (!focusBounds) {
        if (map.getLayer(lineId)) map.removeLayer(lineId);
        if (map.getLayer(fillId)) map.removeLayer(fillId);
        if (map.getSource(srcId)) map.removeSource(srcId);
        return;
      }
      const [w, s, e, n] = focusBounds;
      const poly = {
        type: 'FeatureCollection' as const,
        features: [
          {
            type: 'Feature' as const,
            geometry: {
              type: 'Polygon' as const,
              coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]],
            },
            properties: {},
          },
        ],
      };
      const existing = map.getSource(srcId) as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(poly);
      } else {
        map.addSource(srcId, { type: 'geojson', data: poly });
        map.addLayer({
          id: fillId,
          type: 'fill',
          source: srcId,
          paint: { 'fill-color': '#1769E0', 'fill-opacity': 0.12 },
        });
        map.addLayer({
          id: lineId,
          type: 'line',
          source: srcId,
          paint: { 'line-color': '#1769E0', 'line-width': 2.5, 'line-dasharray': [3, 2] },
        });
      }
      map.fitBounds(
        [
          [w, s],
          [e, n],
        ],
        { padding: 24, duration: 450 },
      );
    } else if (renderEngine === 'leaflet' && leafletMapRef.current) {
      const map = leafletMapRef.current;
      if (leafletCropLayerRef.current) {
        leafletCropLayerRef.current.remove();
        leafletCropLayerRef.current = null;
      }
      if (!focusBounds) return;
      const [w, s, e, n] = focusBounds;
      const bounds: L.LatLngBoundsExpression = [
        [s, w],
        [n, e],
      ];
      leafletCropLayerRef.current = L.rectangle(bounds, {
        color: '#1769E0',
        weight: 2.5,
        dashArray: '6 4',
        fillColor: '#1769E0',
        fillOpacity: 0.12,
      }).addTo(map);
      map.fitBounds(bounds, { padding: [24, 24] });
    }
  }, [focusBounds, renderEngine, status]);

  const syncBoundariesAndLayers = useCallback(() => {
    const map = mapRef.current;
    if (!map || !map.getStyle()) return;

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
            e.originalEvent?.stopPropagation();
            const props = e.features?.[0]?.properties;
            if (props) callbacksRef.current.onFeatureSelect?.(props);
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
  }, [layers, boundaryData]);

  const syncMarkers = useCallback(() => {
    const map = mapRef.current;
    if (!map || !map.getStyle()) return;

    const syncPointLayer = (
      sourceId: string,
      layerId: string,
      fc: GeoJsonFeatureCollection | undefined,
      color: string,
      onClickProp: string,
      kind: 'incident' | 'evidence',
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
            'circle-color':
              kind === 'incident'
                ? ['case', ['==', ['get', 'isClosed'], true], '#16A34A', '#DC2626']
                : color,
            'circle-stroke-width': 1.5,
            'circle-stroke-color': '#111111',
          },
        });
        map.on('click', layerId, (e) => {
          e.originalEvent?.stopPropagation();
          const val = e.features?.[0]?.properties?.[onClickProp];
          const coords = e.lngLat ? ([e.lngLat.lng, e.lngLat.lat] as [number, number]) : undefined;
          if (typeof val === 'string') {
            if (kind === 'incident') callbacksRef.current.onIncidentMarkerSelect?.(val, coords);
            else callbacksRef.current.onEvidenceMarkerSelect?.(val, coords);
          }

          if (callbacksRef.current.flyToOnMarkerClick && coords) {
            map.flyTo({
              center: coords,
              zoom: 14,
              essential: true,
            });
          }
        });
      }
    };

    syncPointLayer('src-live-incidents', 'lyr-live-incidents', incidentMarkers, '#FA500F', 'id', 'incident');
    syncPointLayer('src-live-evidence', 'lyr-live-evidence', evidenceMarkers, '#FFD02F', 'id', 'evidence');
  }, [incidentMarkers, evidenceMarkers]);

  useEffect(() => {
    if (renderEngine !== 'maplibre') return;
    const map = mapRef.current;
    if (!map || status !== 'ready') return;
    try {
      syncBoundariesAndLayers();
      syncMarkers();
    } catch {
      const retry = () => {
        try {
          syncBoundariesAndLayers();
          syncMarkers();
        } catch {
          // Ignore transient race during style disposal
        }
      };
      map.once('idle', retry);
    }
  }, [renderEngine, status, styleEpoch, syncBoundariesAndLayers, syncMarkers]);

  // Focus & highlight selected district on MapLibre
  useEffect(() => {
    if (renderEngine !== 'maplibre') return;
    const map = mapRef.current;
    if (!map || status !== 'ready' || !map.getStyle()) return;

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
          ? ['case', ['==', ['downcase', ['coalesce', ['get', 'district'], ['get', 'name'], '']], targetName.toLowerCase()], '#111111', '#ffffff']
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
  }, [renderEngine, selectedDistrictName, boundaryData, status, styleEpoch]);

  // --------------------------------------------------------------------------
  // Engine 2: Automatic WebGL-free Leaflet Fallback (when WebGL is disabled)
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (renderEngine !== 'leaflet' || !leafletContainerRef.current) return;
    if (leafletMapRef.current) return;

    let map: L.Map;
    try {
      map = L.map(leafletContainerRef.current, {
        zoomControl: true,
        attributionControl: false,
      }).setView(
        [AP_OVERVIEW_VIEWPORT.center[1], AP_OVERVIEW_VIEWPORT.center[0]],
        AP_OVERVIEW_VIEWPORT.zoom,
      );
    } catch {
      return;
    }

    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);
    const tileCfg = RASTER_BASEMAPS[basemap];
    leafletBaseRef.current = L.tileLayer(tileCfg.url, { maxZoom: 19 }).addTo(map);
    leafletGeoRef.current = L.layerGroup().addTo(map);
    leafletMarkerRef.current = L.layerGroup().addTo(map);
    leafletZoneRef.current = L.layerGroup().addTo(map);
    map.on('move', () => setMapTick((t) => t + 1));
    map.on('zoom', () => setMapTick((t) => t + 1));

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      callbacksRef.current.onCoordinateHover?.({
        lon: Number(e.latlng.lng.toFixed(5)),
        lat: Number(e.latlng.lat.toFixed(5)),
      });
    });
    map.on('mouseout', () => {
      callbacksRef.current.onCoordinateHover?.(null);
    });

    leafletMapRef.current = map;
    setStatus('ready');
    setErrorMessage(null);

    return () => {
      map.remove();
      leafletMapRef.current = null;
      leafletBaseRef.current = null;
      leafletGeoRef.current = null;
      leafletMarkerRef.current = null;
      leafletZoneRef.current = null;
    };
  }, [renderEngine]);

  // Sync Leaflet basemap tile layer
  useEffect(() => {
    if (renderEngine !== 'leaflet' || !leafletMapRef.current) return;
    const map = leafletMapRef.current;
    if (leafletBaseRef.current) {
      map.removeLayer(leafletBaseRef.current);
    }
    const tileCfg = RASTER_BASEMAPS[basemap];
    leafletBaseRef.current = L.tileLayer(tileCfg.url, { maxZoom: 19 }).addTo(map);
  }, [renderEngine, basemap]);

  // Sync Leaflet GeoJSON boundaries + district focus + incident/evidence markers
  useEffect(() => {
    if (renderEngine !== 'leaflet' || !leafletMapRef.current) return;
    const map = leafletMapRef.current;
    const geoGroup = leafletGeoRef.current;
    const markerGroup = leafletMarkerRef.current;
    if (!geoGroup || !markerGroup) return;

    geoGroup.clearLayers();
    const targetName = selectedDistrictName?.trim().toLowerCase() || '';
    let selectedLayerBounds: L.LatLngBounds | null = null;

    for (const layer of layers) {
      if (layer.category !== 'initial' || !layer.visible) continue;
      const fc = boundaryData[layer.id];
      if (!fc?.features?.length) continue;

      const isDistrict = layer.id === 'ap-district-boundaries';
      const geoLayer = L.geoJSON(fc as unknown as Parameters<typeof L.geoJSON>[0], {
        style: (feature) => {
          const props = (feature?.properties ?? {}) as Record<string, unknown>;
          const dName = String(props.district ?? props.name ?? '').trim().toLowerCase();
          const isSelected = targetName && dName === targetName;

          if (layer.layerType === 'line') {
            return {
              color: layer.style.color,
              opacity: layer.style.opacity,
              weight: layer.style.lineWidth ?? 1.5,
              fill: false,
            };
          }

          return {
            color: isSelected ? '#111111' : '#ffffff',
            weight: isSelected ? 2.8 : 1.4,
            opacity: 0.9,
            fillColor: isDistrict ? getDistrictFillColor(props) : layer.style.color,
            fillOpacity: isDistrict
              ? targetName
                ? isSelected
                  ? 0.72
                  : 0.25
                : 0.48
              : layer.style.opacity,
          };
        },
        onEachFeature: (feature, leafletFeatureLayer) => {
          const props = (feature?.properties ?? {}) as Record<string, unknown>;
          const dName = String(props.district ?? props.name ?? '').trim().toLowerCase();
          if (targetName && dName === targetName && 'getBounds' in leafletFeatureLayer) {
            selectedLayerBounds = (leafletFeatureLayer as L.Polygon).getBounds();
          }
          if (isDistrict) {
            leafletFeatureLayer.on('click', (ev) => {
              L.DomEvent.stopPropagation(ev);
              callbacksRef.current.onFeatureSelect?.(props);
            });
          }
        },
      });
      geoLayer.addTo(geoGroup);
    }

    if (selectedLayerBounds) {
      map.fitBounds(selectedLayerBounds, { padding: [40, 40], maxZoom: 10 });
    }

    markerGroup.clearLayers();
    const addPointMarkers = (
      fc: GeoJsonFeatureCollection | undefined,
      color: string,
      kind: 'incident' | 'evidence',
    ) => {
      if (!fc?.features?.length) return;
      for (const f of fc.features) {
        const geom = f.geometry as { type?: string; coordinates?: unknown } | undefined;
        if (geom?.type !== 'Point' || !Array.isArray(geom.coordinates)) continue;
        const lng = Number(geom.coordinates[0]);
        const lat = Number(geom.coordinates[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const id = String((f.properties as Record<string, unknown> | undefined)?.id ?? '');
        const title = String((f.properties as Record<string, unknown> | undefined)?.title ?? '');
        const isClosed = Boolean((f.properties as Record<string, unknown> | undefined)?.isClosed);
        const markerColor = kind === 'incident' ? (isClosed ? '#16A34A' : '#DC2626') : color;

        const cm = L.circleMarker([lat, lng], {
          radius: 6,
          fillColor: markerColor,
          color: '#111111',
          weight: 1.5,
          opacity: 1,
          fillOpacity: 0.92,
        });
        if (title) cm.bindTooltip(title, { direction: 'top' });
        cm.on('click', (ev) => {
          L.DomEvent.stopPropagation(ev);
          const coords: [number, number] = [lng, lat];
          if (kind === 'incident') callbacksRef.current.onIncidentMarkerSelect?.(id, coords);
          else callbacksRef.current.onEvidenceMarkerSelect?.(id, coords);
          if (callbacksRef.current.flyToOnMarkerClick) {
            map.flyTo([lat, lng], 14, { duration: 0.6 });
          }
        });
        cm.addTo(markerGroup);
      }
    };

    addPointMarkers(incidentMarkers, '#FA500F', 'incident');
    addPointMarkers(evidenceMarkers, '#FFD02F', 'evidence');

    // Sync Operational Alert Zones overlay in Leaflet
    const zoneGroup = leafletZoneRef.current;
    if (zoneGroup) {
      zoneGroup.clearLayers();
      if (showOperationalZones) {
        for (const z of operationalZones) {
          if (!z.geometry?.geometry_geojson || z.status === 'resolved' || z.status === 'archived') continue;
          const color = OP_ZONE_SEVERITY_COLORS[z.severity] ?? '#DC2626';
          const layer = L.geoJSON(
            z.geometry.geometry_geojson as unknown as Parameters<typeof L.geoJSON>[0],
            {
              style: {
                color,
                weight: 2.5,
                fillColor: color,
                fillOpacity: 0.24,
              },
            },
          );
          layer.bindTooltip(`${z.zone_code}: ${z.title} (${z.severity.toUpperCase()})`);
          layer.on('click', (ev) => {
            L.DomEvent.stopPropagation(ev);
            callbacksRef.current.onOperationalZoneSelect?.(z.id);
          });
          layer.addTo(zoneGroup);
        }
      }
    }
  }, [renderEngine, layers, boundaryData, incidentMarkers, evidenceMarkers, selectedDistrictName, operationalZones, showOperationalZones]);

  return (
    <div className="relative h-full w-full bg-white">
      {renderEngine === 'maplibre' ? (
        <div ref={containerRef} className="h-full w-full" data-testid="trinetra-map-canvas" />
      ) : (
        <div
          ref={leafletContainerRef}
          className="h-full w-full z-0"
          data-testid="trinetra-map-canvas"
        />
      )}

      <div className="absolute top-2.5 left-2.5 z-[450] flex items-center gap-1 rounded-md border border-[#111111] bg-[#FAF5EB]/95 p-1 shadow-[2px_2px_0_#111111]">
        {BASEMAP_BUTTONS.map(({ kind, label }) => (
          <button
            key={kind}
            type="button"
            onClick={() => setBasemap(kind)}
            className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase transition ${
              basemap === kind
                ? 'bg-[#111111] text-[#FFE47A]'
                : 'text-[#111111] hover:bg-[#FFE47A]/50'
            }`}
          >
            {label}
          </button>
        ))}
        <MapDrawingOverlay
        active={drawingActive}
        mapTick={mapTick}
        initialVertices={drawingInitialVertices}
        initialType={drawingInitialType}
        project={(lonLat) => {
          if (mapRef.current) {
            const pt = mapRef.current.project(lonLat);
            return { x: pt.x, y: pt.y };
          }
          if (leafletMapRef.current) {
            const pt = leafletMapRef.current.latLngToContainerPoint([lonLat[1], lonLat[0]]);
            return { x: pt.x, y: pt.y };
          }
          return null;
        }}
        unproject={(pt) => {
          if (mapRef.current) {
            const ll = mapRef.current.unproject([pt.x, pt.y]);
            return [ll.lng, ll.lat];
          }
          if (leafletMapRef.current) {
            const ll = leafletMapRef.current.containerPointToLatLng([pt.x, pt.y]);
            return [ll.lng, ll.lat];
          }
          return null;
        }}
        onConfirm={(res) => onDrawingConfirm?.(res)}
        onCancel={() => onDrawingCancel?.()}
      />
    </div>

      {renderEngine === 'leaflet' && (
        <div className="pointer-events-none absolute top-2.5 right-2.5 z-[450] rounded border border-[#111111]/40 bg-[#FFE47A]/95 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#111111]">
          2D Raster Mode (WebGL Disabled)
          <MapDrawingOverlay
        active={drawingActive}
        mapTick={mapTick}
        initialVertices={drawingInitialVertices}
        initialType={drawingInitialType}
        project={(lonLat) => {
          if (mapRef.current) {
            const pt = mapRef.current.project(lonLat);
            return { x: pt.x, y: pt.y };
          }
          if (leafletMapRef.current) {
            const pt = leafletMapRef.current.latLngToContainerPoint([lonLat[1], lonLat[0]]);
            return { x: pt.x, y: pt.y };
          }
          return null;
        }}
        unproject={(pt) => {
          if (mapRef.current) {
            const ll = mapRef.current.unproject([pt.x, pt.y]);
            return [ll.lng, ll.lat];
          }
          if (leafletMapRef.current) {
            const ll = leafletMapRef.current.containerPointToLatLng([pt.x, pt.y]);
            return [ll.lng, ll.lat];
          }
          return null;
        }}
        onConfirm={(res) => onDrawingConfirm?.(res)}
        onCancel={() => onDrawingCancel?.()}
      />
    </div>
      )}

      {renderEngine === 'maplibre' && status === 'loading' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#FAF5EB]">
          <div className="rounded-md border border-[#111111] bg-white px-4 py-2 font-mono text-xs text-[#111111] shadow-[2px_2px_0_#111111]">
            Initializing Andhra Pradesh MapLibre canvas...
            <MapDrawingOverlay
        active={drawingActive}
        mapTick={mapTick}
        initialVertices={drawingInitialVertices}
        initialType={drawingInitialType}
        project={(lonLat) => {
          if (mapRef.current) {
            const pt = mapRef.current.project(lonLat);
            return { x: pt.x, y: pt.y };
          }
          if (leafletMapRef.current) {
            const pt = leafletMapRef.current.latLngToContainerPoint([lonLat[1], lonLat[0]]);
            return { x: pt.x, y: pt.y };
          }
          return null;
        }}
        unproject={(pt) => {
          if (mapRef.current) {
            const ll = mapRef.current.unproject([pt.x, pt.y]);
            return [ll.lng, ll.lat];
          }
          if (leafletMapRef.current) {
            const ll = leafletMapRef.current.containerPointToLatLng([pt.x, pt.y]);
            return [ll.lng, ll.lat];
          }
          return null;
        }}
        onConfirm={(res) => onDrawingConfirm?.(res)}
        onCancel={() => onDrawingCancel?.()}
      />
    </div>
          <MapDrawingOverlay
        active={drawingActive}
        mapTick={mapTick}
        initialVertices={drawingInitialVertices}
        initialType={drawingInitialType}
        project={(lonLat) => {
          if (mapRef.current) {
            const pt = mapRef.current.project(lonLat);
            return { x: pt.x, y: pt.y };
          }
          if (leafletMapRef.current) {
            const pt = leafletMapRef.current.latLngToContainerPoint([lonLat[1], lonLat[0]]);
            return { x: pt.x, y: pt.y };
          }
          return null;
        }}
        unproject={(pt) => {
          if (mapRef.current) {
            const ll = mapRef.current.unproject([pt.x, pt.y]);
            return [ll.lng, ll.lat];
          }
          if (leafletMapRef.current) {
            const ll = leafletMapRef.current.containerPointToLatLng([pt.x, pt.y]);
            return [ll.lng, ll.lat];
          }
          return null;
        }}
        onConfirm={(res) => onDrawingConfirm?.(res)}
        onCancel={() => onDrawingCancel?.()}
      />
    </div>
      )}

      {renderEngine === 'maplibre' && status === 'error' && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded-md border border-[#FA500F] bg-[#FFF2EE] px-4 py-2 font-mono text-xs text-[#8F150B] shadow-[2px_2px_0_#111111]">
          Map style warning: {errorMessage ?? 'Basemap unavailable in offline mode'}
          <MapDrawingOverlay
        active={drawingActive}
        mapTick={mapTick}
        initialVertices={drawingInitialVertices}
        initialType={drawingInitialType}
        project={(lonLat) => {
          if (mapRef.current) {
            const pt = mapRef.current.project(lonLat);
            return { x: pt.x, y: pt.y };
          }
          if (leafletMapRef.current) {
            const pt = leafletMapRef.current.latLngToContainerPoint([lonLat[1], lonLat[0]]);
            return { x: pt.x, y: pt.y };
          }
          return null;
        }}
        unproject={(pt) => {
          if (mapRef.current) {
            const ll = mapRef.current.unproject([pt.x, pt.y]);
            return [ll.lng, ll.lat];
          }
          if (leafletMapRef.current) {
            const ll = leafletMapRef.current.containerPointToLatLng([pt.x, pt.y]);
            return [ll.lng, ll.lat];
          }
          return null;
        }}
        onConfirm={(res) => onDrawingConfirm?.(res)}
        onCancel={() => onDrawingCancel?.()}
      />
    </div>
      )}

      {cropMode && (
        <div
          role="presentation"
          className="absolute inset-0 z-[460] cursor-crosshair bg-[#1769E0]/5"
          onMouseDown={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
            setCropDragStart(pt);
            setCropDragCurrent(pt);
          }}
          onMouseMove={(e) => {
            if (!cropDragStart) return;
            const rect = e.currentTarget.getBoundingClientRect();
            setCropDragCurrent({ x: e.clientX - rect.left, y: e.clientY - rect.top });
          }}
          onMouseUp={(e) => {
            if (!cropDragStart) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const end = { x: e.clientX - rect.left, y: e.clientY - rect.top };
            const minX = Math.min(cropDragStart.x, end.x);
            const maxX = Math.max(cropDragStart.x, end.x);
            const minY = Math.min(cropDragStart.y, end.y);
            const maxY = Math.max(cropDragStart.y, end.y);
            setCropDragStart(null);
            setCropDragCurrent(null);

            if (maxX - minX < 12 || maxY - minY < 12) return;

            if (renderEngine === 'maplibre' && mapRef.current) {
              const sw = mapRef.current.unproject([minX, maxY]);
              const ne = mapRef.current.unproject([maxX, minY]);
              onCropBoundsSelect?.([sw.lng, sw.lat, ne.lng, ne.lat]);
            } else if (renderEngine === 'leaflet' && leafletMapRef.current) {
              const sw = leafletMapRef.current.containerPointToLatLng([minX, maxY]);
              const ne = leafletMapRef.current.containerPointToLatLng([maxX, minY]);
              onCropBoundsSelect?.([sw.lng, sw.lat, ne.lng, ne.lat]);
            }
          }}
        >
          {cropDragStart && cropDragCurrent && (
            <div
              className="pointer-events-none absolute border-2 border-dashed border-[#1769E0] bg-[#1769E0]/15"
              style={{
                left: Math.min(cropDragStart.x, cropDragCurrent.x),
                top: Math.min(cropDragStart.y, cropDragCurrent.y),
                width: Math.abs(cropDragCurrent.x - cropDragStart.x),
                height: Math.abs(cropDragCurrent.y - cropDragStart.y),
              }}
            />
          )}
          <MapDrawingOverlay
        active={drawingActive}
        mapTick={mapTick}
        initialVertices={drawingInitialVertices}
        initialType={drawingInitialType}
        project={(lonLat) => {
          if (mapRef.current) {
            const pt = mapRef.current.project(lonLat);
            return { x: pt.x, y: pt.y };
          }
          if (leafletMapRef.current) {
            const pt = leafletMapRef.current.latLngToContainerPoint([lonLat[1], lonLat[0]]);
            return { x: pt.x, y: pt.y };
          }
          return null;
        }}
        unproject={(pt) => {
          if (mapRef.current) {
            const ll = mapRef.current.unproject([pt.x, pt.y]);
            return [ll.lng, ll.lat];
          }
          if (leafletMapRef.current) {
            const ll = leafletMapRef.current.containerPointToLatLng([pt.x, pt.y]);
            return [ll.lng, ll.lat];
          }
          return null;
        }}
        onConfirm={(res) => onDrawingConfirm?.(res)}
        onCancel={() => onDrawingCancel?.()}
      />
    </div>
      )}
      <MapDrawingOverlay
        active={drawingActive}
        mapTick={mapTick}
        initialVertices={drawingInitialVertices}
        initialType={drawingInitialType}
        project={(lonLat) => {
          if (mapRef.current) {
            const pt = mapRef.current.project(lonLat);
            return { x: pt.x, y: pt.y };
          }
          if (leafletMapRef.current) {
            const pt = leafletMapRef.current.latLngToContainerPoint([lonLat[1], lonLat[0]]);
            return { x: pt.x, y: pt.y };
          }
          return null;
        }}
        unproject={(pt) => {
          if (mapRef.current) {
            const ll = mapRef.current.unproject([pt.x, pt.y]);
            return [ll.lng, ll.lat];
          }
          if (leafletMapRef.current) {
            const ll = leafletMapRef.current.containerPointToLatLng([pt.x, pt.y]);
            return [ll.lng, ll.lat];
          }
          return null;
        }}
        onConfirm={(res) => onDrawingConfirm?.(res)}
        onCancel={() => onDrawingCancel?.()}
      />
    </div>
  );
}
