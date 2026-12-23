import { useEffect, useState } from 'react';
import {
  Check,
  Eraser,
  Move,
  Pencil,
  Pentagon,
  Square,
  Undo2,
  X,
} from 'lucide-react';

export type DrawingToolMode = 'rectangle' | 'polygon' | 'edit' | 'move';

export interface GeoPolygonResult {
  geometryType: 'rectangle' | 'polygon';
  geojson: { type: 'Polygon'; coordinates: number[][][] };
  areaSqKm: number;
}

export function computePolygonAreaSqKm(ringLonLat: Array<[number, number]>): number {
  if (ringLonLat.length < 3) return 0;
  const closed =
    ringLonLat[0]![0] === ringLonLat[ringLonLat.length - 1]![0] &&
    ringLonLat[0]![1] === ringLonLat[ringLonLat.length - 1]![1]
      ? ringLonLat
      : [...ringLonLat, ringLonLat[0]!];
  const r = 6371.0088;
  let sum = 0;
  for (let i = 0; i < closed.length - 1; i++) {
    const [lon1d, lat1d] = closed[i]!;
    const [lon2d, lat2d] = closed[i + 1]!;
    const lon1 = (lon1d * Math.PI) / 180;
    const lat1 = (lat1d * Math.PI) / 180;
    const lon2 = (lon2d * Math.PI) / 180;
    const lat2 = (lat2d * Math.PI) / 180;
    sum += (lon2 - lon1) * (2 + Math.sin(lat1) + Math.sin(lat2));
  }
  return Math.round(Math.abs((sum * r * r) / 2) * 10000) / 10000;
}

export interface MapDrawingOverlayProps {
  active: boolean;
  project: (lonLat: [number, number]) => { x: number; y: number } | null;
  unproject: (pt: { x: number; y: number }) => [number, number] | null;
  mapTick: number;
  initialVertices?: Array<[number, number]> | null;
  initialType?: 'rectangle' | 'polygon';
  onConfirm: (result: GeoPolygonResult) => void;
  onCancel: () => void;
}

export function MapDrawingOverlay({
  active,
  project,
  unproject,
  mapTick,
  initialVertices = null,
  initialType = 'rectangle',
  onConfirm,
  onCancel,
}: MapDrawingOverlayProps) {
  const [tool, setTool] = useState<DrawingToolMode>(initialVertices ? 'edit' : initialType);
  const [shapeKind, setShapeKind] = useState<'rectangle' | 'polygon'>(initialType);
  const [vertices, setVertices] = useState<Array<[number, number]>>(initialVertices ?? []);
  const [closed, setClosed] = useState<boolean>(Boolean(initialVertices && initialVertices.length >= 3));
  const [rectStart, setRectStart] = useState<[number, number] | null>(null);
  const [hoverLonLat, setHoverLonLat] = useState<[number, number] | null>(null);
  const [draggingVertexIdx, setDraggingVertexIdx] = useState<number | null>(null);
  const [moveStartLonLat, setMoveStartLonLat] = useState<[number, number] | null>(null);
  const [moveOriginVertices, setMoveOriginVertices] = useState<Array<[number, number]>>([]);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    if (initialVertices && initialVertices.length >= 3) {
      setVertices(initialVertices);
      setShapeKind(initialType);
      setClosed(true);
      setTool('edit');
    } else {
      setVertices([]);
      setClosed(false);
      setShapeKind(initialType);
      setTool(initialType);
    }
    setValidationError(null);
  }, [active, initialVertices, initialType]);

  if (!active) return null;

  // Reference mapTick so SVG re-projects on map pan/zoom
  void mapTick;
  const projected = vertices.map((v) => project(v));
  const hoverPt = hoverLonLat ? project(hoverLonLat) : null;
  const areaSqKm = closed && vertices.length >= 3 ? computePolygonAreaSqKm(vertices) : 0;

  const handleSvgMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (draggingVertexIdx !== null) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const lonLat = unproject(pt);
    if (!lonLat) return;
    setValidationError(null);

    if (tool === 'rectangle') {
      setShapeKind('rectangle');
      setRectStart(lonLat);
      setVertices([lonLat, lonLat, lonLat, lonLat]);
      setClosed(false);
    } else if (tool === 'polygon') {
      if (closed) {
        setVertices([lonLat]);
        setClosed(false);
        setShapeKind('polygon');
        return;
      }
      // Close if clicking near first vertex
      if (vertices.length >= 3 && projected[0]) {
        const dist = Math.hypot(pt.x - projected[0].x, pt.y - projected[0].y);
        if (dist <= 14) {
          setClosed(true);
          setTool('edit');
          return;
        }
      }
      setShapeKind('polygon');
      setVertices((prev) => [...prev, lonLat]);
    } else if (tool === 'move' && closed && vertices.length >= 3) {
      setMoveStartLonLat(lonLat);
      setMoveOriginVertices(vertices);
    }
  };

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const lonLat = unproject(pt);
    if (!lonLat) return;
    setHoverLonLat(lonLat);

    if (tool === 'rectangle' && rectStart) {
      const [lon1, lat1] = rectStart;
      const [lon2, lat2] = lonLat;
      const minLon = Math.min(lon1, lon2);
      const maxLon = Math.max(lon1, lon2);
      const minLat = Math.min(lat1, lat2);
      const maxLat = Math.max(lat1, lat2);
      setVertices([
        [minLon, maxLat],
        [maxLon, maxLat],
        [maxLon, minLat],
        [minLon, minLat],
      ]);
      return;
    }

    if (draggingVertexIdx !== null) {
      setVertices((prev) => {
        const next = [...prev];
        if (shapeKind === 'rectangle' && next.length === 4) {
          // Keep rectangle aligned when dragging any corner
          const oppIdx = (draggingVertexIdx + 2) % 4;
          const opp = next[oppIdx]!;
          const minLon = Math.min(lonLat[0], opp[0]);
          const maxLon = Math.max(lonLat[0], opp[0]);
          const minLat = Math.min(lonLat[1], opp[1]);
          const maxLat = Math.max(lonLat[1], opp[1]);
          return [
            [minLon, maxLat],
            [maxLon, maxLat],
            [maxLon, minLat],
            [minLon, minLat],
          ];
        }
        next[draggingVertexIdx] = lonLat;
        return next;
      });
      return;
    }

    if (tool === 'move' && moveStartLonLat && moveOriginVertices.length > 0) {
      const dLon = lonLat[0] - moveStartLonLat[0];
      const dLat = lonLat[1] - moveStartLonLat[1];
      setVertices(moveOriginVertices.map(([vx, vy]) => [vx + dLon, vy + dLat]));
    }
  };

  const handleSvgMouseUp = () => {
    if (tool === 'rectangle' && rectStart) {
      setRectStart(null);
      const area = computePolygonAreaSqKm(vertices);
      if (area > 0.0001) {
        setClosed(true);
        setTool('edit');
      } else {
        setVertices([]);
      }
    }
    setDraggingVertexIdx(null);
    setMoveStartLonLat(null);
  };

  const handleConfirm = () => {
    if (vertices.length < 3 || !closed) {
      setValidationError('Complete a closed rectangle or polygon (at least 3 vertices) first.');
      return;
    }
    const area = computePolygonAreaSqKm(vertices);
    if (area <= 0.0001) {
      setValidationError('Selected area is too small. Draw a larger zone.');
      return;
    }
    const ring = vertices.map(([lon, lat]) => [Number(lon.toFixed(6)), Number(lat.toFixed(6))]);
    ring.push([...ring[0]!]);
    onConfirm({
      geometryType: shapeKind,
      geojson: { type: 'Polygon', coordinates: [ring] },
      areaSqKm: area,
    });
  };

  const polyPointsAttr = projected
    .filter((p): p is { x: number; y: number } => p !== null)
    .map((p) => `${p.x},${p.y}`)
    .join(' ');

  return (
    <div className="pointer-events-none absolute inset-0 z-[480]">
      {/* Interactive SVG Canvas */}
      <svg
        className={`pointer-events-auto h-full w-full ${
          tool === 'move' ? 'cursor-move' : tool === 'edit' ? 'cursor-default' : 'cursor-crosshair'
        }`}
        onMouseDown={handleSvgMouseDown}
        onMouseMove={handleSvgMouseMove}
        onMouseUp={handleSvgMouseUp}
      >
        {vertices.length >= 2 && (
          <polygon
            points={polyPointsAttr}
            fill="rgba(71, 85, 105, 0.18)"
            stroke="#334155"
            strokeWidth={2.2}
            strokeDasharray={closed ? '6 4' : '4 4'}
          />
        )}
        {!closed && tool === 'polygon' && vertices.length >= 1 && projected[vertices.length - 1] && hoverPt && (
          <line
            x1={projected[vertices.length - 1]!.x}
            y1={projected[vertices.length - 1]!.y}
            x2={hoverPt.x}
            y2={hoverPt.y}
            stroke="#1769E0"
            strokeWidth={1.8}
            strokeDasharray="4 4"
          />
        )}
        {projected.map((pt, idx) =>
          pt ? (
            <circle
              key={idx}
              cx={pt.x}
              cy={pt.y}
              r={idx === 0 && !closed && vertices.length >= 3 ? 7 : 5.5}
              fill={idx === 0 && !closed && vertices.length >= 3 ? '#1769E0' : '#FFFFFF'}
              stroke="#17243A"
              strokeWidth={2}
              className={tool === 'edit' ? 'cursor-grab' : ''}
              onMouseDown={(e) => {
                if (tool === 'edit') {
                  e.stopPropagation();
                  setDraggingVertexIdx(idx);
                }
              }}
            />
          ) : null,
        )}
      </svg>

      {/* Drawing Toolbar */}
      <div className="pointer-events-auto absolute top-3 left-1/2 flex -translate-x-1/2 flex-wrap items-center gap-1 rounded-xl border border-[#17243A]/20 bg-white/95 px-2.5 py-1.5 text-[11px] shadow-lg">
        <button
          type="button"
          onClick={() => {
            setTool('rectangle');
            setShapeKind('rectangle');
          }}
          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium ${
            tool === 'rectangle' ? 'bg-[#1769E0] text-white' : 'text-[#17243A] hover:bg-slate-100'
          }`}
        >
          <Square className="h-3.5 w-3.5" />
          Rectangle
        </button>
        <button
          type="button"
          onClick={() => {
            setTool('polygon');
            setShapeKind('polygon');
          }}
          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium ${
            tool === 'polygon' ? 'bg-[#1769E0] text-white' : 'text-[#17243A] hover:bg-slate-100'
          }`}
        >
          <Pentagon className="h-3.5 w-3.5" />
          Polygon
        </button>
        <button
          type="button"
          disabled={vertices.length === 0}
          onClick={() => {
            setClosed(false);
            setVertices((prev) => prev.slice(0, -1));
          }}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-[#17243A] hover:bg-slate-100 disabled:opacity-40"
        >
          <Undo2 className="h-3.5 w-3.5" />
          Undo
        </button>
        <button
          type="button"
          disabled={!closed}
          onClick={() => setTool('edit')}
          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium disabled:opacity-40 ${
            tool === 'edit' ? 'bg-[#1769E0] text-white' : 'text-[#17243A] hover:bg-slate-100'
          }`}
        >
          <Pencil className="h-3.5 w-3.5" />
          Edit vertices
        </button>
        <button
          type="button"
          disabled={!closed}
          onClick={() => setTool('move')}
          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium disabled:opacity-40 ${
            tool === 'move' ? 'bg-[#1769E0] text-white' : 'text-[#17243A] hover:bg-slate-100'
          }`}
        >
          <Move className="h-3.5 w-3.5" />
          Move
        </button>
        <button
          type="button"
          onClick={() => {
            setVertices([]);
            setClosed(false);
            setValidationError(null);
            setTool(shapeKind);
          }}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-[#17243A] hover:bg-slate-100"
        >
          <Eraser className="h-3.5 w-3.5" />
          Clear
        </button>

        {!closed && tool === 'polygon' && vertices.length >= 3 && (
          <button
            type="button"
            onClick={() => {
              setClosed(true);
              setTool('edit');
            }}
            className="rounded-md bg-slate-800 px-2 py-1 font-semibold text-white hover:bg-slate-700"
          >
            Close Polygon
          </button>
        )}

        <div className="mx-1 h-4 w-px bg-slate-200" />

        <span className="font-mono text-[10px] text-[#64748B]">
          {closed ? `${areaSqKm.toFixed(2)} km²` : `${vertices.length} pts`}
        </span>

        <button
          type="button"
          onClick={handleConfirm}
          className="inline-flex items-center gap-1 rounded-md bg-[#159B68] px-2.5 py-1 font-semibold text-white hover:bg-[#118056]"
        >
          <Check className="h-3.5 w-3.5" />
          Confirm selection
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 font-medium text-[#64748B] hover:text-[#17243A]"
        >
          <X className="h-3.5 w-3.5" />
          Cancel
        </button>
      </div>

      {validationError && (
        <div className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-medium text-red-700 shadow">
          {validationError}
        </div>
      )}
    </div>
  );
}
