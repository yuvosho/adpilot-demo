import { z } from "zod";

// Validación de entrada con Zod (SPEC sección 10). En las Server Actions reales
// se usarían estos esquemas para validar formularios y payloads antes de tocar
// la DB o las APIs externas.

export const ruleConditionSchema = z.object({
  metric: z.enum(["cpa", "roas", "ctr", "spend", "impressions", "frequency", "days_active"]),
  op: z.enum([">", ">=", "<", "<=", "=="]),
  value: z.number().finite().nonnegative(),
  // Ventana en días: 0 = período global; N>0 = últimos N días.
  windowDays: z.number().int().min(0).max(90).default(0),
});

export const ruleActionSchema = z.object({
  type: z.enum(["pause", "scale", "notify"]),
  budgetPct: z.number().int().min(1).max(500).optional(),
});

export const automationRuleSchema = z.object({
  name: z.string().min(3, "El nombre debe tener al menos 3 caracteres"),
  adAccountId: z.string().min(1),
  enabled: z.boolean(),
  logic: z.enum(["AND", "OR"]),
  conditions: z.array(ruleConditionSchema).min(1, "Agregá al menos una condición"),
  action: ruleActionSchema,
  schedule: z.enum(["hourly", "every_3h", "daily"]),
  campaignId: z.string().nullable().optional(),
  campaignName: z.string().nullable().optional(),
});

export const productSchema = z.object({
  name: z.string().min(2),
  description: z.string().default(""),
  copyTemplate: z.string().min(3, "El template no puede estar vacío"),
  defaultCta: z.string().min(2),
  variables: z.record(z.string(), z.string()).default({}),
  link: z
    .string()
    .trim()
    .refine((v) => v === "" || /^https?:\/\/.+\..+/.test(v), "Poné un link válido (https://…)")
    .optional()
    .default(""),
});

export const createAdsSchema = z.object({
  videoIds: z.array(z.string()).min(1, "Seleccioná al menos un video"),
  productId: z.string().min(1, "Elegí un producto"),
  adAccountId: z.string().min(1),
  campaignId: z.string().min(1),
  adsetId: z.string().min(1),
});

export const scheduledChangeSchema = z.object({
  targetType: z.enum(["ad", "adset"]),
  targetId: z.string().min(1),
  changeType: z.enum(["activate", "pause", "set_budget"]),
  budget: z.number().positive().optional(),
  runAt: z.string().min(1),
});

export type AutomationRuleInput = z.infer<typeof automationRuleSchema>;
export type ProductInput = z.infer<typeof productSchema>;
export type CreateAdsInput = z.infer<typeof createAdsSchema>;
