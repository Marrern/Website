import { AlertCircle, Inbox, RefreshCw, WifiOff } from 'lucide-react';

export function EmptyState({
  icon: Icon = Inbox,
  title = 'Nothing here yet',
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondaryAction,
  className = '',
}) {
  return (
    <section className={`empty-state ${className}`} aria-live="polite">
      <span className="empty-state-icon"><Icon size={24} aria-hidden="true" /></span>
      <h2 className="text-base font-semibold text-gray-900">{title}</h2>
      {description && <p className="mt-2 max-w-md text-sm leading-6 text-gray-500">{description}</p>}
      {(actionLabel || secondaryLabel) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {actionLabel && (onAction ? (
            <button type="button" onClick={onAction} className="btn-primary">{actionLabel}</button>
          ) : null)}
          {secondaryLabel && onSecondaryAction && (
            <button type="button" onClick={onSecondaryAction} className="btn-secondary">{secondaryLabel}</button>
          )}
        </div>
      )}
    </section>
  );
}

export function ErrorState({
  title = 'We couldn’t load this right now',
  description = 'Please check your connection and try again. Your information is safe.',
  onRetry,
  retryLabel = 'Try again',
  className = '',
  offline = false,
}) {
  const Icon = offline ? WifiOff : AlertCircle;
  return (
    <section className={`empty-state border-red-100 bg-red-50/40 ${className}`} role="alert">
      <span className="empty-state-icon bg-red-50 text-red-600"><Icon size={24} aria-hidden="true" /></span>
      <h2 className="text-base font-semibold text-gray-900">{title}</h2>
      <p className="mt-2 max-w-md text-sm leading-6 text-gray-600">{description}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn-primary mt-5">
          <RefreshCw size={16} className="mr-2" />{retryLabel}
        </button>
      )}
    </section>
  );
}

export function InlineLoadError({ message = 'Something went wrong.', onRetry }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-800">
      <span className="flex items-center gap-2"><AlertCircle size={17} />{message}</span>
      {onRetry && <button type="button" onClick={onRetry} className="font-semibold underline underline-offset-2">Try again</button>}
    </div>
  );
}

export function NotificationsSkeleton({ count = 5 }) { return <div role="status" aria-label="Loading notifications" className="space-y-3">{Array.from({ length: count }, (_, i) => <div key={i} className="flex gap-3 rounded-2xl border border-gray-100 p-4"><div className="h-10 w-10 animate-pulse rounded-full bg-gray-100"/><div className="flex-1 space-y-2"><div className="h-4 w-3/5 animate-pulse rounded bg-gray-100"/><div className="h-3 w-full animate-pulse rounded bg-gray-100"/><div className="h-3 w-1/4 animate-pulse rounded bg-gray-100"/></div></div>)}</div>; }
