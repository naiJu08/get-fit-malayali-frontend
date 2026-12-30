import React, { FC, useEffect, useMemo, useState } from 'react'
import moment from 'moment'
import CustomDrawer from '../../../components/common/drawer'
import Icons from '../../../components/common/icons'
import { useSnackbarManager } from '../../../components/common/snackbar'
import { useMeals } from '../../Meals/api'
import { useMealTimingList } from '../../MealTiming/api'
import { dietOverridesBulk } from '../api'
import {
  generateCombinationGroupId,
  getComboDisplayLabel,
  groupDietPlanItems,
} from '../../../utilities/dietPlanGrouping'

const STANDARD_MEAL_TIMES = [
  'Morning Drink',
  'Breakfast',
  'Midday Meal',
  'Lunch',
  'Evening snack',
  'Dinner',
  'Bed time',
  'Midnight snack',
]

interface EditMealItem {
  id?: string | number
  meal_id: number | string
  meal_name: string
  quantity: number
  requirement: 'mandatory' | 'optional'
  combination_group?: string | null
  combination_name?: string | null
  serving_unit?: string
  serving_quantity?: number
  per_serving?: {
    calories?: number
    protein?: number
    carbs?: number
    fat?: number
    fiber?: number
  }
}

interface EditDietEntry {
  entry_type: 'single' | 'combination'
  key: string
  combination_group?: string | null
  combination_name?: string
  requirement: 'mandatory' | 'optional'
  items: EditMealItem[]
}

interface EditDietPlan {
  id?: string | number
  meal_time: string
  meal_time_time?: string
  meal_name?: string
  notes?: string
  entries: EditDietEntry[]
}

type ActivePickerTarget =
  | { mode: 'single'; planIndex: number }
  | { mode: 'combo'; planIndex: number; entryIndex: number }
  | null

interface DayDietEditorDrawerProps {
  open: boolean
  handleClose: () => void
  dayDetail: any
  subscriptionId?: string | number | null
  onSuccess?: () => void | Promise<void>
}

const formatTitle = (str?: string | null) => {
  if (!str) return ''
  if (str === str.toUpperCase() && str.toLowerCase() !== str.toUpperCase()) {
    const s = str
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
    if (s === 'middaymeal') return 'Midday Meal'
    if (s === 'morningdrink') return 'Morning Drink'
    if (s === 'eveningsnack') return 'Evening snack'
    if (s === 'bedtime') return 'Bed time'
    if (s === 'midnightsnack') return 'Midnight snack'
    return str
      .toLowerCase()
      .split(' ')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ')
  }
  return str
}

const normalizeMealTimeStr = (str?: string | null) => {
  if (!str) return ''
  return str
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

const toEditMealItem = (
  meal: any,
  requirement: 'mandatory' | 'optional',
  combinationGroup?: string | null,
  combinationName?: string | null
): EditMealItem => ({
  meal_id: meal.id,
  meal_name: meal.name,
  quantity: 1,
  requirement,
  combination_group: combinationGroup || null,
  combination_name: combinationName || null,
  serving_unit: meal.serving_unit || '',
  serving_quantity: meal.default_serving_quantity,
  per_serving: {
    calories: Number(meal.per_serving_calories || meal.total_calories) || 0,
    protein: Number(meal.per_serving_protein) || 0,
    carbs: Number(meal.per_serving_carbs) || 0,
    fat: Number(meal.per_serving_fat) || 0,
    fiber: Number(meal.per_serving_fiber) || 0,
  },
})

export const DayDietEditorDrawer: FC<DayDietEditorDrawerProps> = ({
  open,
  handleClose,
  dayDetail,
  subscriptionId,
  onSuccess,
}) => {
  const { enqueueSnackbar } = useSnackbarManager()
  const [plans, setPlans] = useState<EditDietPlan[]>([])
  const [activePicker, setActivePicker] = useState<ActivePickerTarget>(null)
  const [mealSearchQuery, setMealSearchQuery] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showMealTimePicker, setShowMealTimePicker] = useState(false)

  const { data: mealTimingListData } = useMealTimingList({
    page: 1,
    page_size: 1000,
    status: 'active',
  } as any)

  const activeMealTime =
    activePicker !== null ? plans[activePicker.planIndex]?.meal_time : undefined

  const { data: mealsData, isLoading: mealsLoading } = useMeals({
    page: 1,
    per_page: 999,
    search: mealSearchQuery || undefined,
    meal_time: activeMealTime
      ? normalizeMealTimeStr(activeMealTime)
      : undefined,
    status: 'active',
  } as any)

  const allMeals: any[] = useMemo(() => {
    return Array.isArray((mealsData as any)?.meals)
      ? (mealsData as any).meals
      : []
  }, [mealsData])

  // Initialize plans from dayDetail
  useEffect(() => {
    if (!open) {
      setActivePicker(null)
      setMealSearchQuery('')
      setShowMealTimePicker(false)
      return
    }

    if (
      Array.isArray(dayDetail?.diet_plans) &&
      dayDetail.diet_plans.length > 0
    ) {
      const sortedDietPlans = [...dayDetail.diet_plans].sort(
        (a: any, b: any) => {
          const seqA =
            a?.sequence_number !== undefined &&
            a?.sequence_number !== null &&
            a?.sequence_number !== ''
              ? Number(a.sequence_number)
              : null
          const seqB =
            b?.sequence_number !== undefined &&
            b?.sequence_number !== null &&
            b?.sequence_number !== ''
              ? Number(b.sequence_number)
              : null

          if (seqA !== null && seqB !== null && !isNaN(seqA) && !isNaN(seqB)) {
            if (seqA !== seqB) return seqA - seqB
          } else if (seqA !== null && !isNaN(seqA)) {
            return -1
          } else if (seqB !== null && !isNaN(seqB)) {
            return 1
          }

          const timeA = a?.meal_time_time
            ? moment(a.meal_time_time, [
                'hh:mm A',
                'h:mm A',
                'HH:mm:ss',
                'HH:mm',
              ]).valueOf()
            : 0
          const timeB = b?.meal_time_time
            ? moment(b.meal_time_time, [
                'hh:mm A',
                'h:mm A',
                'HH:mm:ss',
                'HH:mm',
              ]).valueOf()
            : 0
          if (timeA && timeB && timeA !== timeB) return timeA - timeB

          return 0
        }
      )

      const initialPlans: EditDietPlan[] = sortedDietPlans.map((dp: any) => {
        const rawItems: EditMealItem[] = Array.isArray(dp.items)
          ? dp.items.map((it: any) => ({
              id: it.id,
              meal_id: it.meal_id,
              meal_name: it.meal_name || '',
              quantity: Number(it.quantity) || 1,
              requirement:
                it.requirement === 'optional' ? 'optional' : 'mandatory',
              combination_group: it.combination_group || null,
              combination_name: it.combination_name || null,
              serving_unit: it.serving_unit || '',
              serving_quantity: it.serving_quantity,
              per_serving: it.per_serving
                ? {
                    calories: Number(it.per_serving.calories) || 0,
                    protein: Number(it.per_serving.protein) || 0,
                    carbs: Number(it.per_serving.carbs) || 0,
                    fat: Number(it.per_serving.fat) || 0,
                    fiber: Number(it.per_serving.fiber) || 0,
                  }
                : undefined,
            }))
          : []

        const grouped = groupDietPlanItems(rawItems)
        const entries: EditDietEntry[] = grouped.map((g) => {
          if (g.type === 'combination') {
            return {
              entry_type: 'combination',
              key: g.key,
              combination_group: g.groupKey,
              combination_name: g.name || '',
              requirement: g.requirement,
              items: g.items,
            }
          }
          return {
            entry_type: 'single',
            key: g.key,
            combination_group: null,
            combination_name: '',
            requirement: g.requirement,
            items: [g.item],
          }
        })

        return {
          id: dp.id,
          meal_time: dp.meal_time || 'Meal',
          meal_time_time: dp.meal_time_time || '',
          meal_name: dp.meal_name || '',
          notes: dp.notes || '',
          entries,
        }
      })
      setPlans(initialPlans)
    } else {
      setPlans([])
    }
  }, [open, dayDetail])

  // Compute live nutrition totals
  const totals = useMemo(() => {
    let calories = 0
    let protein = 0
    let carbs = 0
    let fat = 0
    let fiber = 0

    plans.forEach((p) => {
      p.entries.forEach((entry) => {
        entry.items.forEach((it) => {
          const qty = it.quantity || 1
          const ps = it.per_serving
          if (ps) {
            calories += (ps.calories || 0) * qty
            protein += (ps.protein || 0) * qty
            carbs += (ps.carbs || 0) * qty
            fat += (ps.fat || 0) * qty
            fiber += (ps.fiber || 0) * qty
          }
        })
      })
    })

    return {
      calories: Math.round(calories),
      protein: Math.round(protein * 10) / 10,
      carbs: Math.round(carbs * 10) / 10,
      fat: Math.round(fat * 10) / 10,
      fiber: Math.round(fiber * 10) / 10,
    }
  }, [plans])

  // Add a standalone single meal
  const handleAddSingleMeal = (planIndex: number, meal: any) => {
    setPlans((prev) => {
      const next = [...prev]
      const plan = { ...next[planIndex] }
      const newEntry: EditDietEntry = {
        entry_type: 'single',
        key: `single-${meal.id}-${Date.now()}`,
        combination_group: null,
        combination_name: '',
        requirement: 'optional',
        items: [toEditMealItem(meal, 'optional')],
      }
      plan.entries = [...plan.entries, newEntry]
      next[planIndex] = plan
      return next
    })
    setActivePicker(null)
    setMealSearchQuery('')
  }

  // Create a new empty combination container and immediately open its picker
  const handleCreateCombination = (planIndex: number) => {
    const groupId = generateCombinationGroupId()
    let newEntryIdx = 0
    setPlans((prev) => {
      const next = [...prev]
      const plan = { ...next[planIndex] }
      newEntryIdx = plan.entries.length
      const newCombo: EditDietEntry = {
        entry_type: 'combination',
        key: `combo-${groupId}`,
        combination_group: groupId,
        combination_name: '',
        requirement: 'optional',
        items: [],
      }
      plan.entries = [...plan.entries, newCombo]
      next[planIndex] = plan
      return next
    })
    setActivePicker({ mode: 'combo', planIndex, entryIndex: newEntryIdx })
    setMealSearchQuery('')
  }

  // Add a meal into an existing combination entry
  const handleAddMealToCombo = (
    planIndex: number,
    entryIndex: number,
    meal: any
  ) => {
    setPlans((prev) => {
      const next = [...prev]
      const plan = { ...next[planIndex] }
      const entries = [...plan.entries]
      const target = { ...entries[entryIndex] }
      const newItem = toEditMealItem(
        meal,
        target.requirement,
        target.combination_group,
        target.combination_name
      )
      target.items = [...target.items, newItem]
      entries[entryIndex] = target
      plan.entries = entries
      next[planIndex] = plan
      return next
    })
    setMealSearchQuery('')
  }

  // Convert a single entry into a combination entry and open picker for item 2
  const handleConvertSingleToCombo = (
    planIndex: number,
    entryIndex: number
  ) => {
    const groupId = generateCombinationGroupId()
    setPlans((prev) => {
      const next = [...prev]
      const plan = { ...next[planIndex] }
      const entries = [...plan.entries]
      const cur = entries[entryIndex]
      entries[entryIndex] = {
        ...cur,
        entry_type: 'combination',
        key: `combo-${groupId}`,
        combination_group: groupId,
        combination_name: '',
        items: cur.items.map((it) => ({
          ...it,
          combination_group: groupId,
        })),
      }
      plan.entries = entries
      next[planIndex] = plan
      return next
    })
    setActivePicker({ mode: 'combo', planIndex, entryIndex })
    setMealSearchQuery('')
  }

  // Remove an entire entry (single or combination)
  const handleRemoveEntry = (planIndex: number, entryIndex: number) => {
    setPlans((prev) => {
      const next = [...prev]
      const plan = { ...next[planIndex] }
      plan.entries = plan.entries.filter((_, idx) => idx !== entryIndex)
      next[planIndex] = plan
      return next
    })
    if (
      activePicker?.mode === 'combo' &&
      activePicker.planIndex === planIndex &&
      activePicker.entryIndex === entryIndex
    ) {
      setActivePicker(null)
    }
  }

  // Remove a sub-item inside a combination
  const handleRemoveComboSubItem = (
    planIndex: number,
    entryIndex: number,
    itemIndex: number
  ) => {
    setPlans((prev) => {
      const next = [...prev]
      const plan = { ...next[planIndex] }
      const entries = [...plan.entries]
      const entry = { ...entries[entryIndex] }
      const remaining = entry.items.filter((_, idx) => idx !== itemIndex)
      if (remaining.length === 0) {
        plan.entries = entries.filter((_, idx) => idx !== entryIndex)
      } else {
        entry.items = remaining
        entries[entryIndex] = entry
        plan.entries = entries
      }
      next[planIndex] = plan
      return next
    })
  }

  // Update item quantity
  const handleUpdateQuantity = (
    planIndex: number,
    entryIndex: number,
    itemIndex: number,
    newQty: number
  ) => {
    if (newQty < 1) return
    setPlans((prev) => {
      const next = [...prev]
      const plan = { ...next[planIndex] }
      const entries = [...plan.entries]
      const entry = { ...entries[entryIndex] }
      const items = [...entry.items]
      items[itemIndex] = { ...items[itemIndex], quantity: newQty }
      entry.items = items
      entries[entryIndex] = entry
      plan.entries = entries
      next[planIndex] = plan
      return next
    })
  }

  // Toggle entry requirement (mandatory / optional)
  const handleToggleEntryRequirement = (
    planIndex: number,
    entryIndex: number
  ) => {
    setPlans((prev) => {
      const next = [...prev]
      const plan = { ...next[planIndex] }
      const entries = [...plan.entries]
      const entry = { ...entries[entryIndex] }
      const nextReq: 'mandatory' | 'optional' =
        entry.requirement === 'mandatory' ? 'optional' : 'mandatory'
      entry.requirement = nextReq
      entry.items = entry.items.map((it) => ({ ...it, requirement: nextReq }))
      entries[entryIndex] = entry
      plan.entries = entries
      next[planIndex] = plan
      return next
    })
  }

  const handleUpdateComboName = (
    planIndex: number,
    entryIndex: number,
    name: string
  ) => {
    setPlans((prev) => {
      const next = [...prev]
      const plan = { ...next[planIndex] }
      const entries = [...plan.entries]
      entries[entryIndex] = {
        ...entries[entryIndex],
        combination_name: name.slice(0, 80),
      }
      plan.entries = entries
      next[planIndex] = plan
      return next
    })
  }

  const handleUpdateNotes = (planIndex: number, notes: string) => {
    setPlans((prev) => {
      const next = [...prev]
      next[planIndex] = { ...next[planIndex], notes: notes.slice(0, 200) }
      return next
    })
  }

  const handleRemoveMealSection = (planIndex: number) => {
    setPlans((prev) => prev.filter((_, idx) => idx !== planIndex))
    if (activePicker?.planIndex === planIndex) {
      setActivePicker(null)
    }
  }

  const handleAddMealSection = (mealTime: string) => {
    if (
      plans.some(
        (p) =>
          normalizeMealTimeStr(p.meal_time) === normalizeMealTimeStr(mealTime)
      )
    ) {
      enqueueSnackbar(`${formatTitle(mealTime)} already exists for this day`, {
        variant: 'info',
      })
      setShowMealTimePicker(false)
      return
    }

    setPlans((prev) => [
      ...prev,
      {
        meal_time: mealTime,
        notes: '',
        entries: [],
      },
    ])
    setShowMealTimePicker(false)
  }

  // Validate before saving: every combination must have at least 2 foods
  const hasInvalidCombo = useMemo(
    () =>
      plans.some((p) =>
        p.entries.some(
          (e) => e.entry_type === 'combination' && e.items.length < 2
        )
      ),
    [plans]
  )

  const handleSave = async () => {
    const subId =
      subscriptionId ||
      dayDetail?.subscription_id ||
      dayDetail?.subscription?.id
    if (!subId) {
      enqueueSnackbar('Subscription ID not found', { variant: 'error' })
      return
    }

    if (hasInvalidCombo) {
      enqueueSnackbar(
        'Each combination must contain at least 2 foods before saving',
        { variant: 'error' }
      )
      return
    }

    setIsSubmitting(true)
    try {
      const payload = {
        day_number: dayDetail?.day_number,
        date: dayDetail?.date || dayDetail?.day_date,
        diet_plans: plans.map((p) => {
          let pos = 0
          const flattenedItems: Array<{
            meal_id: number | string
            quantity: number
            requirement: 'mandatory' | 'optional'
            combination_group: string | null
            combination_name: string | null
            position: number
          }> = []

          p.entries.forEach((entry) => {
            const isCombo =
              entry.entry_type === 'combination' && entry.items.length >= 2
            const groupKey = isCombo
              ? entry.combination_group || generateCombinationGroupId()
              : null
            const comboName = isCombo
              ? entry.combination_name?.trim() || null
              : null

            entry.items.forEach((it) => {
              flattenedItems.push({
                meal_id: it.meal_id,
                quantity: it.quantity,
                requirement: entry.requirement,
                combination_group: groupKey,
                combination_name: comboName,
                position: pos++,
              })
            })
          })

          return {
            meal_time: p.meal_time,
            meal_name:
              p.meal_name ||
              (flattenedItems[0]
                ? p.entries[0]?.items[0]?.meal_name
                : undefined),
            notes: p.notes || undefined,
            items: flattenedItems,
          }
        }),
      }

      await dietOverridesBulk(subId, payload)
      enqueueSnackbar('Single day diet updated successfully', {
        variant: 'success',
      })
      handleClose()
      if (onSuccess) {
        await onSuccess()
      }
    } catch (err: any) {
      const resp = err?.response?.data
      const message =
        resp?.message ||
        resp?.error ||
        (Array.isArray(resp?.errors) ? resp.errors.join(', ') : null) ||
        err?.message ||
        'Failed to update day diet'
      enqueueSnackbar(message, { variant: 'error' })
    } finally {
      setIsSubmitting(false)
    }
  }

  const availableMealTimesToAdd = useMemo(() => {
    const currentMealTimes = new Set(
      plans.map((p) => normalizeMealTimeStr(p.meal_time))
    )
    const items = (mealTimingListData as any)?.meal_timings
    const dynamicNames: string[] = Array.isArray(items)
      ? items.map((mt: any) => mt?.name).filter(Boolean)
      : []
    const allTimingNames =
      dynamicNames.length > 0 ? dynamicNames : STANDARD_MEAL_TIMES
    return allTimingNames.filter(
      (mt) => !currentMealTimes.has(normalizeMealTimeStr(mt))
    )
  }, [plans, mealTimingListData])

  const filteredSearchMeals = useMemo(() => {
    let list = allMeals
    if (activeMealTime) {
      const target = normalizeMealTimeStr(activeMealTime)
      list = list.filter((m) => {
        if (!m.meal_time) return true
        return normalizeMealTimeStr(m.meal_time) === target
      })
    }
    if (activePicker !== null && plans[activePicker.planIndex]) {
      const plan = plans[activePicker.planIndex]
      // Scope duplicate exclusion:
      // - For combo mode: exclude only meals already in THAT combo (allows Dosa in 2 different combos)
      // - For single mode: exclude meals already present as standalone single meals
      const relevantItems: EditMealItem[] =
        activePicker.mode === 'combo'
          ? plan.entries[activePicker.entryIndex]?.items || []
          : plan.entries
              .filter((e) => e.entry_type === 'single')
              .flatMap((e) => e.items)

      const selectedMealIds = new Set(
        relevantItems
          .map((it) => String(it.meal_id ?? it.id ?? ''))
          .filter((v) => v !== '' && v !== 'undefined')
      )
      const selectedMealNames = new Set(
        relevantItems
          .map((it) => it.meal_name?.trim().toLowerCase())
          .filter(Boolean)
      )

      list = list.filter((m) => {
        const mealId = String(m.id ?? '')
        const mealName = m.name?.trim().toLowerCase()
        if (mealId && selectedMealIds.has(mealId)) return false
        if (mealName && selectedMealNames.has(mealName)) return false
        return true
      })
    }
    if (mealSearchQuery) {
      const q = mealSearchQuery.toLowerCase().trim()
      list = list.filter((m) => m.name?.toLowerCase().includes(q))
    }
    return list.slice(0, 50)
  }, [allMeals, activeMealTime, activePicker, plans, mealSearchQuery])

  const dayDateDisplay = useMemo(() => {
    const d = dayDetail?.date || dayDetail?.day_date
    if (!d) return `Day ${dayDetail?.day_number ?? ''}`
    const formattedDate = moment(d).isValid()
      ? moment(d).format('DD-MM-YYYY')
      : d
    return `${formattedDate} (Day ${dayDetail?.day_number ?? ''})`
  }, [dayDetail])

  const renderInlineMealSearch = (
    title: string,
    onSelect: (meal: any) => void,
    mealTimeLabel: string
  ) => (
    <div className="bg-emerald-50/50 border border-emerald-200 rounded-xl p-3 mt-2">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold text-emerald-800">{title}</span>
        <button
          type="button"
          onClick={() => {
            setActivePicker(null)
            setMealSearchQuery('')
          }}
          className="text-xs text-gray-500 hover:text-gray-800 font-medium"
        >
          Done
        </button>
      </div>

      <div className="relative mb-2">
        <input
          type="text"
          placeholder="Search meals by name..."
          value={mealSearchQuery}
          onChange={(e) => setMealSearchQuery(e.target.value)}
          className="w-full text-xs px-3 py-2 bg-white border border-gray-300 rounded-lg focus:outline-none focus:border-emerald-500 pr-8"
          autoFocus
        />
        {mealSearchQuery && (
          <button
            type="button"
            onClick={() => setMealSearchQuery('')}
            className="absolute right-2.5 top-2.5 text-gray-400 hover:text-gray-600 text-xs"
          >
            ✕
          </button>
        )}
      </div>

      <div className="max-h-48 overflow-y-auto bg-white border border-gray-200 rounded-lg divide-y divide-gray-100 shadow-inner">
        {mealsLoading ? (
          <div className="p-3 text-center text-xs text-gray-400">
            Loading meals...
          </div>
        ) : filteredSearchMeals.length === 0 ? (
          <div className="p-3 text-center text-xs text-gray-400">
            {mealSearchQuery
              ? `No foods found matching "${mealSearchQuery}" in ${formatTitle(mealTimeLabel)}.`
              : `No foods defined for ${formatTitle(mealTimeLabel)}.`}
          </div>
        ) : (
          filteredSearchMeals.map((meal) => {
            const cal = meal.per_serving_calories || meal.total_calories || 0
            return (
              <button
                key={meal.id}
                type="button"
                onClick={() => onSelect(meal)}
                className="w-full text-left px-3 py-2 hover:bg-emerald-50/60 flex items-center justify-between text-xs transition-colors"
              >
                <div>
                  <div className="font-medium text-gray-800">{meal.name}</div>
                  <div className="text-[10px] text-gray-400">
                    {meal.serving_unit || 'serving'}
                    {meal.meal_time ? ` • ${meal.meal_time}` : ''}
                  </div>
                </div>
                <div className="text-right font-semibold text-emerald-600 text-xs">
                  {cal} kcal
                </div>
              </button>
            )
          })
        )}
      </div>
    </div>
  )

  return (
    <CustomDrawer
      open={open}
      handleClose={handleClose}
      className="w-screen max-w-[100vw] md:max-w-[720px]"
      unmountOnClose
      title={`Edit Day Diet - ${dayDateDisplay}`}
      handleSubmit={handleSave}
      disableSubmit={
        isSubmitting ||
        plans.length === 0 ||
        plans.some((p) => p.entries.length === 0) ||
        hasInvalidCombo
      }
      actionLoader={isSubmitting}
      actionLabel="Save Changes"
    >
      <div className="flex flex-col gap-4 pb-12">
        {/* Real-time Macros and Calories Banner */}
        <div className="bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 rounded-xl p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                Total Proposed Calories
              </div>
              <div className="text-2xl font-bold text-emerald-700">
                {totals.calories}{' '}
                <span className="text-xs font-medium text-emerald-600">
                  kcal
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="bg-white/80 px-2.5 py-1 rounded-lg border border-emerald-100">
                <span className="text-gray-500">Protein:</span>{' '}
                <span className="font-semibold text-gray-800">
                  {totals.protein}g
                </span>
              </div>
              <div className="bg-white/80 px-2.5 py-1 rounded-lg border border-emerald-100">
                <span className="text-gray-500">Carbs:</span>{' '}
                <span className="font-semibold text-gray-800">
                  {totals.carbs}g
                </span>
              </div>
              <div className="bg-white/80 px-2.5 py-1 rounded-lg border border-emerald-100">
                <span className="text-gray-500">Fat:</span>{' '}
                <span className="font-semibold text-gray-800">
                  {totals.fat}g
                </span>
              </div>
              <div className="bg-white/80 px-2.5 py-1 rounded-lg border border-emerald-100">
                <span className="text-gray-500">Fiber:</span>{' '}
                <span className="font-semibold text-gray-800">
                  {totals.fiber}g
                </span>
              </div>
            </div>
          </div>
          <p className="text-[11px] text-gray-500 mt-2">
            * Changes made here are user-specific for this day only and will not
            modify the base Diet Template.
          </p>
        </div>

        {/* Meal Time Sections List */}
        {plans.length === 0 ? (
          <div className="text-center py-10 bg-gray-50 border border-dashed rounded-xl p-6">
            <div className="text-sm font-medium text-gray-600 mb-1">
              No meal times configured for this day.
            </div>
            <p className="text-xs text-gray-400 mb-4">
              Add meal time blocks to customize the user&apos;s diet for this
              day.
            </p>
            <button
              type="button"
              onClick={() => setShowMealTimePicker(true)}
              className="inline-flex items-center px-4 py-2 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700 shadow-sm"
            >
              <Icons name="plus" className="w-3.5 h-3.5 mr-1" />
              Add Meal Time
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {plans.map((plan, planIdx) => {
              const totalItemCount = plan.entries.reduce(
                (acc, e) => acc + e.items.length,
                0
              )
              return (
                <div
                  key={`${plan.meal_time}-${planIdx}`}
                  className="bg-white border border-gray-200 rounded-xl shadow-sm p-4 transition-all hover:border-gray-300"
                >
                  {/* Meal Header */}
                  <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                    <div className="flex items-center gap-2">
                      <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500" />
                      <span className="text-sm font-bold text-gray-800 tracking-wide">
                        {formatTitle(plan.meal_time)}
                      </span>
                      {plan.meal_time_time && (
                        <span className="text-xs text-gray-400">
                          ({plan.meal_time_time})
                        </span>
                      )}
                      <span className="text-[11px] bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                        {totalItemCount}{' '}
                        {totalItemCount === 1 ? 'item' : 'items'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleRemoveMealSection(planIdx)}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                        title="Remove meal section"
                        aria-label="Remove meal section"
                      >
                        <Icons name="trash" className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Entries (Single Meals + Combinations) */}
                  <div className="mt-3 flex flex-col gap-3">
                    {plan.entries.length === 0 ? (
                      <div className="text-xs text-gray-400 italic py-2">
                        No foods added yet for {formatTitle(plan.meal_time)}.
                      </div>
                    ) : (
                      (() => {
                        const indexedEntries = plan.entries.map(
                          (entry, entryIdx) => ({ entry, entryIdx })
                        )
                        const singleEntries = indexedEntries.filter(
                          ({ entry }) => entry.entry_type !== 'combination'
                        )
                        const combinationEntries = indexedEntries.filter(
                          ({ entry }) => entry.entry_type === 'combination'
                        )

                        return (
                          <>
                            {/* Single Meals Section */}
                            {singleEntries.length > 0 && (
                              <div className="rounded-xl border border-sky-200 bg-sky-50/75 p-2.5 space-y-2">
                                <div className="flex items-center gap-1.5">
                                  <span className="h-2 w-2 rounded-full bg-sky-500" />
                                  <span className="text-[10px] font-bold uppercase tracking-wide text-sky-900">
                                    Single Meals
                                  </span>
                                  <span className="rounded-full bg-sky-200/80 px-1.5 py-0.5 text-[9px] font-semibold text-sky-900">
                                    {singleEntries.length}
                                  </span>
                                </div>

                                <div className="flex flex-col gap-2">
                                  {singleEntries.map(({ entry, entryIdx }) => {
                                    const item = entry.items[0]
                                    if (!item) return null
                                    const itemCalories =
                                      (item.per_serving?.calories || 0) *
                                      (item.quantity || 1)

                                    return (
                                      <div
                                        key={entry.key}
                                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 bg-white rounded-lg border border-sky-200 border-l-4 border-l-sky-500 shadow-sm transition-colors"
                                      >
                                        <div className="flex-1 min-w-0">
                                          <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-xs font-semibold text-gray-800 truncate">
                                              {formatTitle(item.meal_name)}
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleToggleEntryRequirement(
                                                  planIdx,
                                                  entryIdx
                                                )
                                              }
                                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border transition-colors ${
                                                entry.requirement ===
                                                'mandatory'
                                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                                  : 'bg-amber-100 text-amber-800 border-amber-200'
                                              }`}
                                            >
                                              {entry.requirement === 'mandatory'
                                                ? 'Mandatory'
                                                : 'Optional'}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleConvertSingleToCombo(
                                                  planIdx,
                                                  entryIdx
                                                )
                                              }
                                              className="text-[10px] font-medium px-2 py-0.5 rounded-full border border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100"
                                            >
                                              + Combine
                                            </button>
                                          </div>
                                          <div className="text-[11px] text-gray-500 mt-0.5">
                                            {itemCalories > 0 && (
                                              <span className="font-medium text-emerald-600 mr-2">
                                                {Math.round(itemCalories)} kcal
                                              </span>
                                            )}
                                            {item.serving_unit && (
                                              <span className="text-gray-400">
                                                ({item.serving_unit})
                                              </span>
                                            )}
                                          </div>
                                        </div>

                                        <div className="flex items-center gap-3">
                                          <div className="flex items-center border border-sky-200 rounded-lg bg-white overflow-hidden shadow-2xs">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleUpdateQuantity(
                                                  planIdx,
                                                  entryIdx,
                                                  0,
                                                  item.quantity - 1
                                                )
                                              }
                                              disabled={item.quantity <= 1}
                                              className="px-2 py-1 text-gray-600 hover:bg-sky-50 disabled:opacity-30 disabled:cursor-not-allowed text-xs font-bold"
                                            >
                                              -
                                            </button>
                                            <input
                                              type="number"
                                              min={1}
                                              value={item.quantity}
                                              onChange={(e) =>
                                                handleUpdateQuantity(
                                                  planIdx,
                                                  entryIdx,
                                                  0,
                                                  parseInt(
                                                    e.target.value,
                                                    10
                                                  ) || 1
                                                )
                                              }
                                              className="w-10 text-center text-xs font-semibold text-gray-800 border-x border-sky-200 py-1 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                            />
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleUpdateQuantity(
                                                  planIdx,
                                                  entryIdx,
                                                  0,
                                                  item.quantity + 1
                                                )
                                              }
                                              className="px-2 py-1 text-gray-600 hover:bg-sky-50 text-xs font-bold"
                                            >
                                              +
                                            </button>
                                          </div>

                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleRemoveEntry(
                                                planIdx,
                                                entryIdx
                                              )
                                            }
                                            className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                                            title="Delete food item"
                                            aria-label="Delete food item"
                                          >
                                            <Icons
                                              name="trash"
                                              className="w-3.5 h-3.5"
                                            />
                                          </button>
                                        </div>
                                      </div>
                                    )
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Combination Meals Section */}
                            {combinationEntries.length > 0 && (
                              <div className="rounded-xl border border-purple-200 bg-purple-50/75 p-2.5 space-y-2.5">
                                <div className="flex items-center gap-1.5">
                                  <span className="h-2 w-2 rounded-full bg-purple-600" />
                                  <span className="text-[10px] font-bold uppercase tracking-wide text-purple-900">
                                    Combination Meals
                                  </span>
                                  <span className="rounded-full bg-purple-200/80 px-1.5 py-0.5 text-[9px] font-semibold text-purple-900">
                                    {combinationEntries.length}
                                  </span>
                                </div>

                                <div className="flex flex-col gap-2.5">
                                  {combinationEntries.map(
                                    ({ entry, entryIdx }, comboIdx) => {
                                      const comboCal = entry.items.reduce(
                                        (sum, it) =>
                                          sum +
                                          (it.per_serving?.calories || 0) *
                                            (it.quantity || 1),
                                        0
                                      )
                                      const isPickerOpen =
                                        activePicker?.mode === 'combo' &&
                                        activePicker.planIndex === planIdx &&
                                        activePicker.entryIndex === entryIdx

                                      return (
                                        <div
                                          key={entry.key}
                                          className="rounded-lg border border-purple-300 border-l-4 border-l-purple-600 bg-white p-3 shadow-sm"
                                        >
                                          {/* Combo Header */}
                                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-purple-100">
                                            <div className="flex items-center gap-2 flex-1 min-w-[160px]">
                                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-300 shrink-0">
                                                Combo #{comboIdx + 1}
                                              </span>
                                              <input
                                                type="text"
                                                value={
                                                  entry.combination_name || ''
                                                }
                                                onChange={(e) =>
                                                  handleUpdateComboName(
                                                    planIdx,
                                                    entryIdx,
                                                    e.target.value
                                                  )
                                                }
                                                placeholder={
                                                  entry.items.length > 0
                                                    ? getComboDisplayLabel(
                                                        entry.items
                                                      )
                                                    : 'Combo label (optional)'
                                                }
                                                className="flex-1 min-w-[120px] text-xs px-2 py-1 bg-white border border-purple-200 rounded focus:outline-none focus:border-purple-500"
                                              />
                                            </div>

                                            <div className="flex items-center gap-2">
                                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 whitespace-nowrap">
                                                {Math.round(comboCal)} kcal
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleToggleEntryRequirement(
                                                    planIdx,
                                                    entryIdx
                                                  )
                                                }
                                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border transition-colors ${
                                                  entry.requirement ===
                                                  'mandatory'
                                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                                    : 'bg-amber-100 text-amber-800 border-amber-200'
                                                }`}
                                              >
                                                {entry.requirement ===
                                                'mandatory'
                                                  ? 'Mandatory'
                                                  : 'Optional'}
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleRemoveEntry(
                                                    planIdx,
                                                    entryIdx
                                                  )
                                                }
                                                className="p-1 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                                                title="Remove combination"
                                              >
                                                <Icons
                                                  name="trash"
                                                  className="w-3.5 h-3.5"
                                                />
                                              </button>
                                            </div>
                                          </div>

                                          {/* Combo Sub-items */}
                                          <div className="flex flex-col gap-1.5">
                                            {entry.items.map(
                                              (item, itemIdx) => {
                                                const itemCal =
                                                  (item.per_serving?.calories ||
                                                    0) * (item.quantity || 1)
                                                return (
                                                  <div
                                                    key={`${item.meal_id}-${itemIdx}`}
                                                  >
                                                    {itemIdx > 0 && (
                                                      <div className="flex justify-center my-0.5">
                                                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-purple-200 text-purple-800 border border-purple-300 font-bold text-[10px]">
                                                          +
                                                        </span>
                                                      </div>
                                                    )}
                                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 bg-purple-50/40 rounded-lg border border-purple-200/80 border-l-4 border-l-purple-400">
                                                      <div className="flex-1 min-w-0">
                                                        <div className="text-xs font-semibold text-gray-800 truncate">
                                                          {formatTitle(
                                                            item.meal_name
                                                          )}
                                                        </div>
                                                        <div className="text-[11px] text-gray-500">
                                                          {itemCal > 0 && (
                                                            <span className="font-medium text-emerald-600 mr-2">
                                                              {Math.round(
                                                                itemCal
                                                              )}{' '}
                                                              kcal
                                                            </span>
                                                          )}
                                                          {item.serving_unit && (
                                                            <span className="text-gray-400">
                                                              (
                                                              {
                                                                item.serving_unit
                                                              }
                                                              )
                                                            </span>
                                                          )}
                                                        </div>
                                                      </div>

                                                      <div className="flex items-center gap-2">
                                                        <div className="flex items-center border border-purple-200 rounded-lg bg-white overflow-hidden">
                                                          <button
                                                            type="button"
                                                            onClick={() =>
                                                              handleUpdateQuantity(
                                                                planIdx,
                                                                entryIdx,
                                                                itemIdx,
                                                                item.quantity -
                                                                  1
                                                              )
                                                            }
                                                            disabled={
                                                              item.quantity <= 1
                                                            }
                                                            className="px-2 py-0.5 text-gray-600 hover:bg-purple-50 disabled:opacity-30 text-xs font-bold"
                                                          >
                                                            -
                                                          </button>
                                                          <input
                                                            type="number"
                                                            min={1}
                                                            value={
                                                              item.quantity
                                                            }
                                                            onChange={(e) =>
                                                              handleUpdateQuantity(
                                                                planIdx,
                                                                entryIdx,
                                                                itemIdx,
                                                                parseInt(
                                                                  e.target
                                                                    .value,
                                                                  10
                                                                ) || 1
                                                              )
                                                            }
                                                            className="w-9 text-center text-xs font-semibold text-gray-800 border-x border-purple-200 py-0.5 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                                          />
                                                          <button
                                                            type="button"
                                                            onClick={() =>
                                                              handleUpdateQuantity(
                                                                planIdx,
                                                                entryIdx,
                                                                itemIdx,
                                                                item.quantity +
                                                                  1
                                                              )
                                                            }
                                                            className="px-2 py-0.5 text-gray-600 hover:bg-purple-50 text-xs font-bold"
                                                          >
                                                            +
                                                          </button>
                                                        </div>

                                                        <button
                                                          type="button"
                                                          onClick={() =>
                                                            handleRemoveComboSubItem(
                                                              planIdx,
                                                              entryIdx,
                                                              itemIdx
                                                            )
                                                          }
                                                          className="p-1 rounded text-gray-400 hover:text-red-600 hover:bg-red-50"
                                                          title="Remove item from combination"
                                                        >
                                                          <Icons
                                                            name="trash"
                                                            className="w-3.5 h-3.5"
                                                          />
                                                        </button>
                                                      </div>
                                                    </div>
                                                  </div>
                                                )
                                              }
                                            )}
                                          </div>

                                          {entry.items.length < 2 && (
                                            <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1 mt-2">
                                              Add at least{' '}
                                              {2 - entry.items.length} more{' '}
                                              {2 - entry.items.length === 1
                                                ? 'food'
                                                : 'foods'}{' '}
                                              to complete this combination.
                                            </div>
                                          )}

                                          {isPickerOpen ? (
                                            renderInlineMealSearch(
                                              `Add Food to Combination (${formatTitle(plan.meal_time)})`,
                                              (meal) =>
                                                handleAddMealToCombo(
                                                  planIdx,
                                                  entryIdx,
                                                  meal
                                                ),
                                              plan.meal_time
                                            )
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setActivePicker({
                                                  mode: 'combo',
                                                  planIndex: planIdx,
                                                  entryIndex: entryIdx,
                                                })
                                                setMealSearchQuery('')
                                              }}
                                              className="mt-2 inline-flex items-center text-[11px] font-semibold text-purple-700 hover:text-purple-900"
                                            >
                                              <Icons
                                                name="plus"
                                                className="w-3 h-3 mr-1"
                                              />
                                              Add Food to Combo
                                            </button>
                                          )}
                                        </div>
                                      )
                                    }
                                  )}
                                </div>
                              </div>
                            )}
                          </>
                        )
                      })()
                    )}
                  </div>

                  {/* Notes Input for Meal Time */}
                  <div className="mt-3">
                    <input
                      type="text"
                      placeholder="Add special instructions or notes for this meal..."
                      value={plan.notes || ''}
                      onChange={(e) =>
                        handleUpdateNotes(planIdx, e.target.value)
                      }
                      className="w-full text-xs px-3 py-1.5 bg-gray-50/70 border border-gray-200 rounded-lg text-gray-700 placeholder-gray-400 focus:outline-none focus:bg-white focus:border-emerald-400"
                    />
                    <div className="text-[10px] text-gray-400 mt-0.5 text-right font-medium">
                      {(plan.notes || '').length}/200 characters
                    </div>
                  </div>

                  {/* Add Food / Add Combination Footer */}
                  <div className="mt-3 pt-2 border-t border-gray-100">
                    {activePicker?.mode === 'single' &&
                    activePicker.planIndex === planIdx ? (
                      renderInlineMealSearch(
                        `Select Food for ${formatTitle(plan.meal_time)}`,
                        (meal) => handleAddSingleMeal(planIdx, meal),
                        plan.meal_time
                      )
                    ) : (
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setActivePicker({
                              mode: 'single',
                              planIndex: planIdx,
                            })
                            setMealSearchQuery('')
                          }}
                          className="inline-flex items-center text-xs font-semibold text-sky-700 hover:text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-md px-2.5 py-1 transition-colors"
                        >
                          <Icons name="plus" className="w-3.5 h-3.5 mr-1" />
                          Add Single Food
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCreateCombination(planIdx)}
                          className="inline-flex items-center text-xs font-semibold text-purple-700 hover:text-purple-900 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-md px-2.5 py-1 transition-colors"
                        >
                          <Icons name="plus" className="w-3.5 h-3.5 mr-1" />
                          Add Combination
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Add Meal Time Section Picker */}
        {showMealTimePicker ? (
          <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                Select Meal Time to Add
              </span>
              <button
                type="button"
                onClick={() => setShowMealTimePicker(false)}
                className="text-xs text-gray-400 hover:text-gray-700 font-medium"
              >
                Cancel
              </button>
            </div>
            {availableMealTimesToAdd.length === 0 ? (
              <div className="text-xs text-gray-400">
                All standard meal times are already added.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {availableMealTimesToAdd.map((mt) => (
                  <button
                    key={mt}
                    type="button"
                    onClick={() => handleAddMealSection(mt)}
                    className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs font-medium text-gray-700 hover:bg-emerald-50 hover:border-emerald-300 hover:text-emerald-700 text-left transition-all"
                  >
                    + {formatTitle(mt)}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          availableMealTimesToAdd.length > 0 && (
            <button
              type="button"
              onClick={() => setShowMealTimePicker(true)}
              className="inline-flex items-center justify-center px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold rounded-xl border border-gray-200 transition-colors"
            >
              <Icons name="plus" className="w-4 h-4 mr-1.5" />
              Add Another Meal Time Block
            </button>
          )
        )}
      </div>
    </CustomDrawer>
  )
}

export default DayDietEditorDrawer
