import { AlertTriangle, Lightbulb } from 'lucide-react';
import type { ApiErrorParts } from '@/lib/api-error';
import { cn } from '@/lib/utils';

/**
 * A refused action, laid out so the user can act on it: what failed, why
 * (one line per affected item, e.g. where a توب is now) and what to do.
 */
export function ApiErrorAlert({ error, className }: { error: ApiErrorParts; className?: string }) {
  return (
    <div
      role="alert"
      className={cn('rounded-md border border-danger/30 bg-danger-subtle px-4 py-3 text-sm space-y-2', className)}
    >
      <p className="flex items-start gap-2 font-medium text-danger-foreground">
        <AlertTriangle className="size-4 shrink-0 mt-0.5 text-danger" aria-hidden />
        {error.message}
      </p>
      {error.details.length > 0 && (
        <ul className="list-disc ps-8 space-y-1 text-danger-foreground/90">
          {error.details.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      )}
      {error.hint && (
        <p className="flex items-start gap-2 text-foreground">
          <Lightbulb className="size-4 shrink-0 mt-0.5 text-warning" aria-hidden />
          {error.hint}
        </p>
      )}
    </div>
  );
}
