export function LoadingState({ message = 'Loading data...' }: { message?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-2 rounded border border-slate-200 bg-white px-3 py-4 text-xs text-slate-700 shadow-xs"
    >
      <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-sky-600" />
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
    <div className="rounded border border-slate-200 bg-slate-50 px-3 py-4 text-xs">
      <p className="font-medium text-slate-800">{title}</p>
      <p className="mt-1 text-slate-600">{description}</p>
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
      className="rounded border border-rose-200 bg-rose-50 px-3 py-3 text-xs text-rose-800"
    >
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-rose-700">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 rounded border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
        >
          Retry
        </button>
      )}
    </div>
  );
}

const SEVERITY_STYLES: Record<string, { label: string; cls: string }> = {
  critical: { label: 'CRITICAL', cls: 'border-rose-300 bg-rose-50 text-rose-700' },
  high: { label: 'HIGH', cls: 'border-orange-300 bg-orange-50 text-orange-700' },
  moderate: { label: 'MODERATE', cls: 'border-amber-300 bg-amber-50 text-amber-700' },
  low: { label: 'LOW', cls: 'border-slate-300 bg-slate-100 text-slate-700' },
};

export function SeverityBadge({ severity }: { severity: string }) {
  const cfg = SEVERITY_STYLES[severity] ?? {
    label: severity.toUpperCase(),
    cls: 'border-slate-300 bg-slate-100 text-slate-700',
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
    <span className="inline-flex items-center rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
      {status.replace(/_/g, ' ')}
    </span>
  );
}
