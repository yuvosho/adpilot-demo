import * as React from "react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { AdStatus } from "@/lib/types";

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = "neutral",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "neutral" | "success" | "danger" | "primary";
}) {
  const accents: Record<string, string> = {
    neutral: "text-foreground",
    success: "text-success",
    danger: "text-danger",
    primary: "text-primary",
  };
  return (
    <div className="rounded-[var(--radius)] border bg-surface p-5 shadow-soft">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className={cn("mt-2 text-2xl font-bold tabular-nums", accents[tone])}>{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function AdStatusBadge({ status }: { status: AdStatus }) {
  const map = {
    active: { tone: "success" as const, label: "Activo" },
    paused: { tone: "warning" as const, label: "Pausado" },
    error: { tone: "danger" as const, label: "Error" },
    pending: { tone: "info" as const, label: "Pendiente" },
    archived: { tone: "neutral" as const, label: "Archivado" },
  };
  const { tone, label } = map[status];
  return <Badge tone={tone}>{label}</Badge>;
}
