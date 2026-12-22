import type { NavItemConfig } from '../navigation/routes';

export function ModulePlaceholder({ item }: { item: NavItemConfig }) {
  return (
    <div className="mx-auto mt-8 max-w-xl rounded-lg border border-slate-800 bg-slate-900 p-6 text-xs">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-100">{item.label}</h2>
        {item.plannedPrompt && (
          <span className="rounded border border-sky-500/40 bg-sky-950/60 px-2 py-0.5 text-[11px] font-medium text-sky-300">
            Scheduled: {item.plannedPrompt}
          </span>
        )}
      </div>
      <p className="mt-2 text-slate-300">{item.description}</p>
      <p className="mt-3 rounded border border-slate-800 bg-slate-950/70 px-3 py-2 text-[11px] text-slate-400">
        This module is intentionally stubbed in P04. Its full workflows and backend integrations
        will be implemented in {item.plannedPrompt ?? 'a subsequent phase'}.
      </p>
    </div>
  );
}
