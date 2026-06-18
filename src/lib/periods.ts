// Períodos de extracción de métricas (date_preset de la Insights API de Meta).
// El que elige el usuario define la ventana de TODAS las métricas de la app.

export const PERIODS = [
  { value: "today", label: "Hoy" },
  { value: "yesterday", label: "Ayer" },
  { value: "last_7d", label: "Últimos 7 días" },
  { value: "last_14d", label: "Últimos 14 días" },
  { value: "last_30d", label: "Últimos 30 días" },
  { value: "last_90d", label: "Últimos 90 días" },
  { value: "this_month", label: "Este mes" },
  { value: "last_month", label: "Mes pasado" },
  { value: "maximum", label: "Máximo histórico" },
] as const;

export type PeriodValue = (typeof PERIODS)[number]["value"];

export const DEFAULT_PERIOD: PeriodValue = "last_30d";

export function isPeriod(v: string): v is PeriodValue {
  return PERIODS.some((p) => p.value === v);
}

export function periodLabel(v: string): string {
  return PERIODS.find((p) => p.value === v)?.label ?? v;
}
