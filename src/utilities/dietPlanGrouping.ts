export type MealRequirement = 'mandatory' | 'optional'

export interface NutritionSummary {
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
}

export interface SingleDietEntry<T = any> {
  type: 'single'
  key: string
  requirement: MealRequirement
  item: T
  totals: NutritionSummary
}

export interface CombinationDietEntry<T = any> {
  type: 'combination'
  key: string
  groupKey: string
  name: string
  requirement: MealRequirement
  items: T[]
  totals: NutritionSummary
}

export type DietPlanEntry<T = any> =
  | SingleDietEntry<T>
  | CombinationDietEntry<T>

export const round2 = (n: number): number => Math.round(n * 100) / 100

export const normalizeRequirement = (value?: unknown): MealRequirement => {
  const raw = String(value ?? '')
    .trim()
    .toLowerCase()
  return raw === 'mandatory' ? 'mandatory' : 'optional'
}

export const getPerServingNutrition = (source: any): NutritionSummary => {
  if (!source) {
    return { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
  }
  const ps = source.per_serving ?? {}
  const cb = source.calories_breakdown ?? {}

  const protein = Number(
    ps.protein ?? source.per_serving_protein ?? cb.protein ?? 0
  )
  const carbs = Number(ps.carbs ?? source.per_serving_carbs ?? cb.carbs ?? 0)
  const fat = Number(ps.fat ?? source.per_serving_fat ?? cb.fat ?? 0)
  const fiber = Number(ps.fiber ?? source.per_serving_fiber ?? cb.fiber ?? 0)

  const rawCalories =
    ps.calories ??
    source.per_serving_calories ??
    source.total_calories ??
    cb.calories

  const calories =
    rawCalories !== undefined &&
    rawCalories !== null &&
    rawCalories !== '' &&
    !Number.isNaN(Number(rawCalories))
      ? Number(rawCalories)
      : protein * 4 + carbs * 4 + fat * 9 + fiber * 2

  return {
    calories: Number.isFinite(calories) ? calories : 0,
    protein: Number.isFinite(protein) ? protein : 0,
    carbs: Number.isFinite(carbs) ? carbs : 0,
    fat: Number.isFinite(fat) ? fat : 0,
    fiber: Number.isFinite(fiber) ? fiber : 0,
  }
}

export const calculateItemNutrition = (
  source: any,
  quantity: number
): NutritionSummary => {
  const qty = Number(quantity) || 0
  if (!source || qty <= 0) {
    return { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
  }
  const per = getPerServingNutrition(source)
  return {
    calories: round2(per.calories * qty),
    protein: round2(per.protein * qty),
    carbs: round2(per.carbs * qty),
    fat: round2(per.fat * qty),
    fiber: round2(per.fiber * qty),
  }
}

export const sumNutrition = (list: NutritionSummary[]): NutritionSummary => {
  const total = list.reduce(
    (acc, cur) => ({
      calories: acc.calories + (Number(cur.calories) || 0),
      protein: acc.protein + (Number(cur.protein) || 0),
      carbs: acc.carbs + (Number(cur.carbs) || 0),
      fat: acc.fat + (Number(cur.fat) || 0),
      fiber: acc.fiber + (Number(cur.fiber) || 0),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
  )
  return {
    calories: round2(total.calories),
    protein: round2(total.protein),
    carbs: round2(total.carbs),
    fat: round2(total.fat),
    fiber: round2(total.fiber),
  }
}

export const getComboDisplayLabel = (
  items: Array<{ meal_name?: string; name?: string }>,
  customName?: string | null
): string => {
  const trimmed = String(customName ?? '').trim()
  if (trimmed) return trimmed
  const names = items
    .map((it) => String(it?.meal_name ?? it?.name ?? '').trim())
    .filter(Boolean)
  return names.length > 0 ? names.join(' + ') : 'Combination'
}

export const generateCombinationGroupId = (): string => {
  return `combo_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 7)}`
}

/**
 * Groups flat API `items` (preserving position/order) into typed entries:
 * - standalone items (`combination_group` is blank/null) -> `SingleDietEntry`
 * - items sharing a non-empty `combination_group` -> `CombinationDietEntry`
 */
export const groupDietPlanItems = <T extends Record<string, any>>(
  rawItems?: T[] | null
): DietPlanEntry<T>[] => {
  if (!Array.isArray(rawItems) || rawItems.length === 0) return []

  const hasPosition = rawItems.some(
    (it) => it?.position !== undefined && it?.position !== null
  )
  const ordered = hasPosition
    ? [...rawItems]
        .map((it, idx) => ({ it, idx }))
        .sort((a, b) => {
          const posA =
            a.it?.position !== undefined && a.it?.position !== null
              ? Number(a.it.position)
              : a.idx
          const posB =
            b.it?.position !== undefined && b.it?.position !== null
              ? Number(b.it.position)
              : b.idx
          if (posA !== posB) return posA - posB
          return a.idx - b.idx
        })
        .map((x) => x.it)
    : [...rawItems]

  const entries: DietPlanEntry<T>[] = []
  const comboMap = new Map<string, CombinationDietEntry<T>>()

  ordered.forEach((item, idx) => {
    const groupKey = String(item?.combination_group ?? '').trim()
    const qty =
      Number(item?.quantity ?? item?.default_serving_quantity ?? 1) || 1
    const itemTotals = calculateItemNutrition(item, qty)
    const req = normalizeRequirement(item?.requirement ?? item?.key_requirement)

    if (!groupKey) {
      entries.push({
        type: 'single',
        key: `single-${item?.id ?? item?.meal_id ?? idx}-${idx}`,
        requirement: req,
        item,
        totals: itemTotals,
      })
      return
    }

    const existing = comboMap.get(groupKey)
    if (existing) {
      existing.items.push(item)
      existing.totals = sumNutrition([existing.totals, itemTotals])
      if (!existing.name && item?.combination_name) {
        existing.name = String(item.combination_name).trim()
      }
    } else {
      const entry: CombinationDietEntry<T> = {
        type: 'combination',
        key: `combo-${groupKey}`,
        groupKey,
        name: String(item?.combination_name ?? '').trim(),
        requirement: req,
        items: [item],
        totals: itemTotals,
      }
      comboMap.set(groupKey, entry)
      entries.push(entry)
    }
  })

  // Normalize any degenerate 1-item combination group into a single entry for clean rendering
  return entries.map((entry, idx) => {
    if (entry.type === 'combination' && entry.items.length === 1) {
      const only = entry.items[0]
      return {
        type: 'single',
        key: `single-${only?.id ?? only?.meal_id ?? idx}-${idx}`,
        requirement: entry.requirement,
        item: only,
        totals: entry.totals,
      }
    }
    return entry
  })
}
