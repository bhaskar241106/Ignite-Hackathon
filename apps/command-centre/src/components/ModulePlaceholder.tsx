import type { NavItemConfig } from '../navigation/routes';

export function ModulePlaceholder({ item }: { item: NavItemConfig }) {
  return (
    <div className="mx-auto mt-8 max-w-xl rounded-lg border border-slate-200 bg-white p-6 text-xs">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900">{item.label}</h2>
        {item.plannedPrompt && (
          <span className="rounded border border-sky-300 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">
            Scheduled: {item.plannedPrompt}
          </span>
        )}
      </div>
      <p className="mt-2 text-slate-700">{item.description}</p>
      <p className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
        This module is intentionally stubbed in P04. Its full workflows and backend integrations
        will be implemented in {item.plannedPrompt ?? 'a subsequent phase'}.
      </p>
    </div>
  );
}
