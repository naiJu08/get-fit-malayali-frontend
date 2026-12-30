import {
  calculateItemNutrition,
  getComboDisplayLabel,
  groupDietPlanItems,
  sumNutrition,
} from './dietPlanGrouping'

describe('dietPlanGrouping utilities', () => {
  it('groups standalone meals and multi-item combinations preserving order and allowing duplicate meals across combos', () => {
    const items = [
      {
        id: 1,
        meal_id: 10,
        meal_name: 'Warm Water',
        quantity: 1,
        requirement: 'mandatory',
        combination_group: null,
        position: 0,
        per_serving: { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 },
      },
      {
        id: 2,
        meal_id: 20,
        meal_name: 'Dosa',
        quantity: 2,
        requirement: 'optional',
        combination_group: 'combo_1',
        combination_name: null,
        position: 1,
        per_serving: { calories: 120, protein: 3, carbs: 22, fat: 2, fiber: 1 },
      },
      {
        id: 3,
        meal_id: 21,
        meal_name: 'Chutney',
        quantity: 1,
        requirement: 'optional',
        combination_group: 'combo_1',
        combination_name: null,
        position: 2,
        per_serving: { calories: 55, protein: 1, carbs: 6, fat: 3, fiber: 1 },
      },
      {
        id: 4,
        meal_id: 20,
        meal_name: 'Dosa',
        quantity: 2,
        requirement: 'optional',
        combination_group: 'combo_2',
        combination_name: 'Dosa with Sambar',
        position: 3,
        per_serving: { calories: 120, protein: 3, carbs: 22, fat: 2, fiber: 1 },
      },
      {
        id: 5,
        meal_id: 22,
        meal_name: 'Sambar',
        quantity: 1,
        requirement: 'optional',
        combination_group: 'combo_2',
        combination_name: 'Dosa with Sambar',
        position: 4,
        per_serving: { calories: 80, protein: 4, carbs: 12, fat: 2, fiber: 3 },
      },
      {
        id: 6,
        meal_id: 30,
        meal_name: 'Chapathi',
        quantity: 2,
        requirement: 'optional',
        combination_group: 'combo_3',
        position: 5,
        per_serving: { calories: 100, protein: 3, carbs: 18, fat: 1, fiber: 2 },
      },
      {
        id: 7,
        meal_id: 31,
        meal_name: 'Kurma',
        quantity: 1,
        requirement: 'optional',
        combination_group: 'combo_3',
        position: 6,
        per_serving: { calories: 140, protein: 4, carbs: 10, fat: 8, fiber: 2 },
      },
      {
        id: 8,
        meal_id: 32,
        meal_name: 'Tea',
        quantity: 1,
        requirement: 'optional',
        combination_group: 'combo_3',
        position: 7,
        per_serving: { calories: 45, protein: 1, carbs: 6, fat: 1, fiber: 0 },
      },
    ]

    const grouped = groupDietPlanItems(items)
    expect(grouped).toHaveLength(4)

    expect(grouped[0].type).toBe('single')
    expect(grouped[0].requirement).toBe('mandatory')

    expect(grouped[1].type).toBe('combination')
    if (grouped[1].type === 'combination') {
      expect(grouped[1].items).toHaveLength(2)
      expect(getComboDisplayLabel(grouped[1].items, grouped[1].name)).toBe(
        'Dosa + Chutney'
      )
      expect(grouped[1].totals.calories).toBe(295)
    }

    expect(grouped[2].type).toBe('combination')
    if (grouped[2].type === 'combination') {
      expect(grouped[2].items).toHaveLength(2)
      expect(getComboDisplayLabel(grouped[2].items, grouped[2].name)).toBe(
        'Dosa with Sambar'
      )
      expect(grouped[2].totals.calories).toBe(320)
    }

    expect(grouped[3].type).toBe('combination')
    if (grouped[3].type === 'combination') {
      expect(grouped[3].items).toHaveLength(3)
      expect(getComboDisplayLabel(grouped[3].items, grouped[3].name)).toBe(
        'Chapathi + Kurma + Tea'
      )
      expect(grouped[3].totals.calories).toBe(385)
    }
  })

  it('normalizes a degenerate 1-item combination group into a single entry', () => {
    const grouped = groupDietPlanItems([
      {
        id: 1,
        meal_id: 10,
        meal_name: 'Idli',
        quantity: 2,
        requirement: 'optional',
        combination_group: 'orphan_combo',
        per_serving: { calories: 60 },
      },
    ])
    expect(grouped).toHaveLength(1)
    expect(grouped[0].type).toBe('single')
  })

  it('calculates and sums nutrition accurately', () => {
    const a = calculateItemNutrition(
      {
        per_serving: {
          calories: 120,
          protein: 3.5,
          carbs: 20,
          fat: 2,
          fiber: 1.5,
        },
      },
      2
    )
    const b = calculateItemNutrition(
      {
        per_serving: {
          calories: 55,
          protein: 1.5,
          carbs: 6,
          fat: 3,
          fiber: 0.5,
        },
      },
      1
    )
    expect(sumNutrition([a, b])).toEqual({
      calories: 295,
      protein: 8.5,
      carbs: 46,
      fat: 7,
      fiber: 3.5,
    })
  })
})
