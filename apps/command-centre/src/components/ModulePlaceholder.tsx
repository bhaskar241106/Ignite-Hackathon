import type { NavItemConfig } from '../navigation/routes';

export function ModulePlaceholder({ item }: { item: NavItemConfig }) {
  return (
    <div className="mx-auto mt-8 max-w-xl rounded-lg border border-[#111111] bg-white p-6 text-xs shadow-[4px_4px_0_#111111]">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-sm font-bold text-[#111111]">{item.label}</h2>
        {item.plannedPrompt && (
          <span className="rounded border border-[#111111] bg-[#FFE47A] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#3B2B00]">
            Scheduled: {item.plannedPrompt}
          </span>
        )}
      </div>
      <p className="mt-2 text-[#514F4B]">{item.description}</p>
      <p className="mt-3 rounded border border-black/15 bg-[#F2EBD9] px-3 py-2 text-[11px] text-[#514F4B]">
        This module is intentionally stubbed in P04. Its full workflows and backend integrations
        will be implemented in {item.plannedPrompt ?? 'a subsequent phase'}.
      </p>
    </div>
  );
}
