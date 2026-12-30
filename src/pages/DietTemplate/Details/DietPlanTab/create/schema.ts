import { z } from 'zod'

const toNumberOrZero = (value: unknown) => {
  if (value === '' || value === null || value === undefined) {
    return 0
  }
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

const subMealSchema = z
  .object({
    meal_id: z
      .union([z.number(), z.string()])
      .transform((v) => toNumberOrZero(v)),
    count: z
      .union([z.number(), z.string()])
      .transform((v) => toNumberOrZero(v)),
  })
  .superRefine((val, ctx) => {
    const hasMeal = Number.isFinite(val.meal_id) && val.meal_id > 0
    const hasCount = Number.isFinite(val.count) && val.count > 0

    if (hasMeal && !hasCount) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Intake quantity must be at least 1',
        path: ['count'],
      })
    }

    if (!hasMeal && hasCount) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Meal name is required',
        path: ['meal_id'],
      })
    }
  })

const mealEntrySchema = z
  .object({
    entry_type: z.enum(['single', 'combination']).default('single'),
    combination_group: z.string().optional().default(''),
    combination_name: z.string().optional().default(''),
    requirement: z.enum(['Optional', 'Mandatory']).default('Optional'),
    // Single-meal fields
    meal_id: z
      .union([z.number(), z.string()])
      .transform((v) => toNumberOrZero(v))
      .optional()
      .default(0),
    count: z
      .union([z.number(), z.string()])
      .transform((v) => toNumberOrZero(v))
      .optional()
      .default(1),
    // Combination sub-items
    items: z.array(subMealSchema).optional().default([]),
  })
  .superRefine((val, ctx) => {
    if (val.entry_type === 'single') {
      const hasMeal = Number.isFinite(val.meal_id) && val.meal_id > 0
      const hasCount = Number.isFinite(val.count) && val.count > 0

      if (hasMeal && !hasCount) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Intake quantity must be at least 1',
          path: ['count'],
        })
      }

      if (!hasMeal && hasCount) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Meal name is required',
          path: ['meal_id'],
        })
      }
      return
    }

    // Combination entry validation
    const subItems = Array.isArray(val.items) ? val.items : []
    if (subItems.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A combination must include at least 2 meals',
        path: ['items'],
      })
    }

    subItems.forEach((sub, subIdx) => {
      const hasMeal = Number.isFinite(sub.meal_id) && sub.meal_id > 0
      const hasCount = Number.isFinite(sub.count) && sub.count > 0
      if (!hasMeal) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Meal name is required',
          path: ['items', subIdx, 'meal_id'],
        })
      }
      if (!hasCount) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Intake quantity must be at least 1',
          path: ['items', subIdx, 'count'],
        })
      }
    })
  })

export const dietPlanFormSchema = z.object({
  diet_plan_template_id: z
    .union([z.number(), z.string()])
    .transform((v) => Number(v)),
  day_number: z
    .union([z.number(), z.string()])
    .transform((v) => Number(v))
    .refine((v) => Number.isFinite(v) && v >= 1, 'Day number must be >= 1'),
  day_name: z.string().optional().default(''),
  sequence_number: z
    .union([z.number(), z.string()])
    .transform((v) => Number(v)),
  meal_time: z.string().min(1, 'Meal time is required'),
  meal_time_time: z.string().optional().or(z.literal('')),
  notes: z.string().optional().or(z.literal('')),
  protein: z
    .union([z.number(), z.string()])
    .transform((v) =>
      v === '' || v === null || v === undefined ? '' : Number(v)
    )
    .optional()
    .or(z.literal('')),
  carbs: z
    .union([z.number(), z.string()])
    .transform((v) =>
      v === '' || v === null || v === undefined ? '' : Number(v)
    )
    .optional()
    .or(z.literal('')),
  fat: z
    .union([z.number(), z.string()])
    .transform((v) =>
      v === '' || v === null || v === undefined ? '' : Number(v)
    )
    .optional()
    .or(z.literal('')),
  fiber: z
    .union([z.number(), z.string()])
    .transform((v) =>
      v === '' || v === null || v === undefined ? '' : Number(v)
    )
    .optional()
    .or(z.literal('')),
  total_calories: z
    .union([z.number(), z.string()])
    .transform((v) =>
      v === '' || v === null || v === undefined ? '' : Number(v)
    )
    .optional()
    .or(z.literal('')),
  calories: z
    .union([z.number(), z.string()])
    .transform((v) =>
      v === '' || v === null || v === undefined ? '' : Number(v)
    )
    .optional()
    .or(z.literal('')),
  entries: z.array(mealEntrySchema).optional().default([]),
})

export type DietPlanSchema = z.infer<typeof dietPlanFormSchema>
