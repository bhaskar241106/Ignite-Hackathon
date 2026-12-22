import type { GisLayerDefinition } from '../gis/layerRegistry';

export interface LayerControlPanelProps {
  layers: GisLayerDefinition[];
  onToggleLayer: (layerId: string) => void;
}

export function LayerControlPanel({ layers, onToggleLayer }: LayerControlPanelProps) {
  const initialLayers = layers.filter((l) => l.category === 'initial');
  const plannedLayers = layers.filter((l) => l.category === 'planned_future');

  return (
    <section aria-label="Geographical Layers" className="space-y-4">
      <div>
        <h2 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
          Administrative Layers
        </h2>
        <ul className="mt-2 space-y-1.5">
          {initialLayers.map((layer) => (
            <li
              key={layer.id}
              className="flex items-center justify-between rounded border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-xs"
            >
              <label className="flex cursor-pointer items-center gap-2 text-slate-200">
                <input
                  type="checkbox"
                  checked={layer.visible}
                  onChange={() => onToggleLayer(layer.id)}
                  className="accent-sky-500"
                />
                <span>{layer.displayName}</span>
              </label>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                {layer.status === 'awaiting_data' ? 'Awaiting Data' : 'Ready'}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h2 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
          Planned Future Layers
        </h2>
        <ul className="mt-2 space-y-1">
          {plannedLayers.map((layer) => (
            <li
              key={layer.id}
              className="flex items-center justify-between rounded border border-slate-800/60 bg-slate-900/40 px-2.5 py-1 text-xs text-slate-400"
            >
              <span>{layer.displayName}</span>
              <span className="text-[10px] text-slate-500">Planned</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
