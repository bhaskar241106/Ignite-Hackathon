export function LoadingState({ message = 'Loading data...' }: { message?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-2 rounded border border-slate-800 bg-slate-900/60 px-3 py-4 text-xs text-slate-300"
    >
      <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-sky-400" />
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
    <div className="rounded border border-slate-800/80 bg-slate-900/40 px-3 py-4 text-xs">
      <p className="font-medium text-slate-200">{title}</p>
      <p className="mt-1 text-slate-400">{description}</p>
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
      className="rounded border border-rose-500/40 bg-rose-950/40 px-3 py-3 text-xs text-rose-200"
    >
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-rose-300/90">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 rounded border border-rose-400/50 bg-rose-900/50 px-2.5 py-1 text-[11px] font-medium text-rose-100 hover:bg-rose-800/60"
        >
          Retry
        </button>
      )}
    </div>
  );
}

const SEVERITY_STYLES: Record<string, { label: string; cls: string }> = {
  critical: { label: 'CRITICAL', cls: 'border-rose-500/60 bg-rose-950/80 text-rose-200' },
  high: { label: 'HIGH', cls: 'border-orange-500/60 bg-orange-950/80 text-orange-200' },
  moderate: { label: 'MODERATE', cls: 'border-amber-500/60 bg-amber-950/80 text-amber-200' },
  low: { label: 'LOW', cls: 'border-slate-600 bg-slate-800 text-slate-200' },
};

export function SeverityBadge({ severity }: { severity: string }) {
  const cfg = SEVERITY_STYLES[severity] ?? {
    label: severity.toUpperCase(),
    cls: 'border-slate-700 bg-slate-800 text-slate-300',
  };
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold tracking-wide ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className="inline-flex items-center rounded border border-slate-700 bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-slate-200 uppercase">
      {status.replace(/_/g, ' ')}
    </span>
  );
}
