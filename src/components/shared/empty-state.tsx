import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-8 text-center">
      <div
        className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-gold)] text-[var(--accent-gold)]"
        aria-hidden="true"
      >
        ۞
      </div>
      <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
        {title}
      </h3>
      <p className="mt-1.5 text-sm text-[var(--text-muted)]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
