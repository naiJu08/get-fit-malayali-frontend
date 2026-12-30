import { z } from 'zod'

const requiredNumberFromText = (fieldLabel: string) =>
  z.preprocess(
    (val) => {
      if (typeof val === 'number') return val
      if (typeof val === 'string') {
        const trimmed = val.trim()
        if (!trimmed) return undefined
        const n = Number(trimmed)
        return Number.isNaN(n) ? undefined : n
      }
      return val
    },
    z
      .number({
        required_error: `${fieldLabel} is required`,
        invalid_type_error: `${fieldLabel} must be a number`,
      })
      .nonnegative({ message: `${fieldLabel} cannot be negative` })
  )

const mealTimeCategoryItemSchema = z.object({
  existing_meal_id: z.number().optional(),
  meal_time: z
    .string({ required_error: 'Meal time is required' })
    .min(1, { message: 'Meal time is required' }),
  meal_category_id: z.preprocess(
    (val) => {
      if (val === '' || val === null || val === undefined) return undefined
      if (val && typeof val === 'object' && 'id' in (val as any)) {
        return Number((val as any).id)
      }
      const n = Number(val)
      return Number.isNaN(n) ? undefined : n
    },
    z
      .number({
        required_error: 'Meal category is required',
        invalid_type_error: 'Meal category is required',
      })
      .positive({ message: 'Meal category is required' })
  ),
})

export const mealFormSchema = z.object({
  name: z
    .string({ required_error: 'Name is required' })
    .min(1, { message: 'Name is required' }),

  meal_time_categories: z
    .array(mealTimeCategoryItemSchema)
    .min(1, { message: 'At least one meal time and category is required' }),

  notes: z.string().optional(),

  serving_unit: z.string().min(1, { message: 'Serving unit is required' }),
  default_serving_quantity: z.preprocess(
    (val) => {
      if (val === '' || val === null || val === undefined) return undefined
      const n = Number(val)
      return Number.isNaN(n) ? undefined : n
    },
    z
      .number({
        required_error: 'Default Serving Quantity is required',
        invalid_type_error: 'Default Serving Quantity must be a number',
      })
      .int({ message: 'Default Serving Quantity must be a whole number' })
      .positive({ message: 'Default Serving Quantity must be greater than 0' })
  ),
  per_serving_calories: requiredNumberFromText('Total Calories'),
  per_serving_protein: requiredNumberFromText('Protein'),
  per_serving_carbs: requiredNumberFromText('Carbs'),
  per_serving_fat: requiredNumberFromText('Fat'),
  per_serving_fiber: requiredNumberFromText('Fiber'),
})

export type MealSchema = z.infer<typeof mealFormSchema>
