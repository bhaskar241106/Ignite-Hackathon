import React, { Suspense, lazy } from 'react';
import { RefreshCw } from 'lucide-react';
import type {
  IntelligenceLeafletMapProps,
  MapMarkerSpec,
  MapPolygonSpec,
  MapPolylineSpec,
} from './IntelligenceLeafletInner';
export type {
  IntelligenceLeafletMapProps,
  MapMarkerSpec,
  MapPolygonSpec,
  MapPolylineSpec,
};

const LazyLeafletMap = lazy(() => import('./IntelligenceLeafletInner'));

export const IntelligenceLeafletMap: React.FC<IntelligenceLeafletMapProps> = (props) => {
  return (
    <Suspense
      fallback={
        <div className="flex h-full min-h-[380px] w-full flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 text-xs text-slate-400">
          <RefreshCw className="h-5 w-5 animate-spin text-sky-600" />
          <span>Loading Geospatial Risk Canvas...</span>
        </div>
      }
    >
      <LazyLeafletMap {...props} />
    </Suspense>
  );
};
