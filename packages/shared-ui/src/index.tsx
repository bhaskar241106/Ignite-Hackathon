export function LoadingState({ message = 'Loading data...' }: { message?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-2.5 rounded-lg border border-black/15 bg-[#FAF5EB] px-3.5 py-4 text-xs font-medium text-[#111111] shadow-[2px_2px_0_rgba(17,17,17,0.12)]"
    >
      <span className="inline-block h-2.5 w-2.5 animate-pulse bg-[#FA500F]" />
      <span>{message}</span>
    </div>
  );
}

export function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-lg border border-black/15 bg-[#F2EBD9] px-3.5 py-4 text-xs">
      <p className="font-semibold text-[#111111]">{title}</p>
      <p className="mt-1 text-[#514F4B]">{description}</p>
    </div>
  );
}

export function ErrorState({
  title = 'Unable to load records',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-[#E10500]/35 bg-[#FFF2EE] px-3.5 py-3 text-xs text-[#7A180E]"
    >
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-[#992214]">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2.5 rounded border border-[#111111] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111111] transition hover:bg-[#FFE47A] hover:shadow-[2px_2px_0_#111111]"
        >
          Retry
        </button>
      )}
    </div>
  );
}

const SEVERITY_STYLES: Record<string, { label: string; cls: string }> = {
  critical: { label: 'CRITICAL', cls: 'border-[#E10500]/40 bg-[#FFE9E6] text-[#8F150B]' },
  high: { label: 'HIGH', cls: 'border-[#FA500F]/45 bg-[#FFF0E6] text-[#8F2B00]' },
  moderate: { label: 'MODERATE', cls: 'border-[#FFAF00]/60 bg-[#FFE47A]/55 text-[#3B2B00]' },
  low: { label: 'LOW', cls: 'border-black/20 bg-[#F2EBD9] text-[#514F4B]' },
};

export function SeverityBadge({ severity }: { severity: string }) {
  const cfg = SEVERITY_STYLES[severity] ?? {
    label: severity.toUpperCase(),
    cls: 'border-black/20 bg-[#F2EBD9] text-[#514F4B]',
  };
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wide ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className="inline-flex items-center rounded border border-black/20 bg-[#F2EBD9] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#111111]">
      {status.replace(/_/g, ' ')}
    </span>
  );
}
