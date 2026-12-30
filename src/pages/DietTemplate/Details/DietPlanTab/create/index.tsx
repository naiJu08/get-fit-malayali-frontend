import { zodResolver } from '@hookform/resolvers/zod'
import {
  FormProvider,
  useForm,
  useFieldArray,
  useWatch,
  Controller,
} from 'react-hook-form'
import { useEffect, useMemo, useState } from 'react'
import { AutoComplete } from 'qbs-core'

import { dietPlanFormSchema, DietPlanSchema } from './schema'
import CombinationEntryCard from './CombinationEntryCard'
import { DialogModal, TextField } from '../../../../../components/common'
import FormBuilder from '../../../../../components/app/formBuilder'
import ToggleSwitch from '../../../../../components/common/inputs/ToggleSwitch'
import { useCreateDietPlan, useDietPlanDetail, useUpdateDietPlan } from '../api'
import { fetchMeals, getMealDetails } from '../../../../Meals/api'
import MealAsyncSelect from '../../../../Meals/components/MealAsyncSelect'
import SearchableSelect from '../../../../../components/common/inputs/SearchableSelect'
import {
  getMealTimingDetails,
  useMealTimingList,
} from '../../../../MealTiming/api'
import Button from '../../../../../components/common/buttons/Button'
import { useSnackbarManager } from '../../../../../components/common/snackbar'
import {
  generateCombinationGroupId,
  groupDietPlanItems,
  round2,
} from '../../../../../utilities/dietPlanGrouping'

const MEAL_TIME_OPTIONS = [
  { id: 'Morning Drink', name: 'Morning Drink', value: 'Morning Drink' },
  { id: 'Breakfast', name: 'Breakfast', value: 'Breakfast' },
  { id: 'Midday Meal', name: 'Midday Meal', value: 'Midday Meal' },
  { id: 'Lunch', name: 'Lunch', value: 'Lunch' },
  { id: 'Evening snack', name: 'Evening snack', value: 'Evening snack' },
  { id: 'Dinner', name: 'Dinner', value: 'Dinner' },
  { id: 'Bed time', name: 'Bed time', value: 'Bed time' },
  { id: 'Midnight snack', name: 'Midnight snack', value: 'Midnight snack' },
]

const getMealCalories = (meal: any) =>
  Number(
    meal?.per_serving?.calories ??
      meal?.total_calories ??
      meal?.calories_breakdown?.calories ??
      0
  )

const getDayKeys = (
  dayName?: string | null,
  dayNumber?: number | string | null
) => {
  const keys: string[] = []
  const num = Number(dayNumber)
  if (Number.isFinite(num) && num > 0) {
    keys.push(`number:${num}`)
    return keys
  }
  return keys
}

const normalizeMealTime = (value?: string | null) => {
  if (!value) return ''
  return value
    .toString()
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

const createEmptySingleEntry = () => ({
  entry_type: 'single' as const,
  combination_group: '',
  combination_name: '',
  requirement: 'Optional' as const,
  meal_id: 0,
  count: 1,
  items: [] as Array<{ meal_id: number; count: number }>,
})

const createEmptyCombinationEntry = (
  firstMealId = 0,
  firstCount = 1,
  requirement: 'Optional' | 'Mandatory' = 'Optional'
) => ({
  entry_type: 'combination' as const,
  combination_group: generateCombinationGroupId(),
  combination_name: '',
  requirement,
  meal_id: 0,
  count: 1,
  items: [
    { meal_id: firstMealId, count: firstCount },
    { meal_id: 0, count: 1 },
  ],
})

type Props = {
  isOpen: boolean
  handleClose: () => void
  edit?: boolean
  rowData?: any
  planId?: string | number
  planDurationDays?: number
  existingPlans?: any[]
}

const DietPlanForm = ({
  isOpen,
  handleClose,
  edit,
  rowData,
  planId,
  planDurationDays,
  existingPlans = [],
}: Props) => {
  const { enqueueSnackbar } = useSnackbarManager()
  const [initialDayName, setInitialDayName] = useState('')
  const { data: detailData, refetch: refetchDetail } = useDietPlanDetail(
    edit ? rowData?.id : undefined
  )

  const isCreatingForSpecificDay = !edit && Boolean(rowData?.day_number)

  const durationDays =
    Number(planDurationDays ?? 0) ||
    Number((detailData as any)?.diet_plan_template?.duration_days ?? 0)
  const dayNumbers = useMemo(() => {
    if (Number(durationDays) > 0) {
      return Array.from({ length: Number(durationDays) }, (_, i) => i + 1)
    }
    return []
  }, [durationDays])

  const methods = useForm<DietPlanSchema>({
    resolver: zodResolver(dietPlanFormSchema),
    mode: 'onChange',
    reValidateMode: 'onChange',
    defaultValues: {
      diet_plan_template_id: Number(
        planId ?? rowData?.diet_plan_template_id ?? 0
      ),
      day_number: Number(rowData?.day_number ?? 0),
      sequence_number: Number(rowData?.sequence_number ?? 1),
      meal_time: rowData?.meal_time ?? '',
      meal_time_time: rowData?.meal_time_time ?? '',
      day_name:
        rowData?.day_name ??
        (rowData?.day_number ? `Day ${rowData.day_number}` : ''),
      notes: rowData?.notes ?? '',
      protein: (rowData as any)?.protein ?? '',
      carbs: (rowData as any)?.carbs ?? '',
      fat: (rowData as any)?.fat ?? '',
      fiber: (rowData as any)?.fiber ?? '',
      total_calories: (rowData as any)?.total_calories ?? '',
      calories: rowData?.calories ?? '',
      entries: [createEmptySingleEntry()],
    },
  })

  const {
    handleSubmit,
    reset,
    watch,
    setValue,
    trigger,
    control,
    formState: { errors },
  } = methods
  const { mutate: createMutate, isLoading: creating } = useCreateDietPlan()
  const { mutate: updateMutate, isLoading: updating } = useUpdateDietPlan()

  const {
    fields: entryFields,
    append: appendEntry,
    insert: insertEntry,
    remove: removeEntry,
    replace: replaceEntries,
    update: updateEntry,
  } = useFieldArray({
    control,
    name: 'entries',
  })

  const selectedMealTime = watch('meal_time')
  const selectedDayNumber = watch('day_number')

  const mealTimingParams = useMemo(
    () => ({
      page: 1,
      page_size: 1000,
      search: '',
      ordering: '',
      status: 'active',
    }),
    []
  )
  const { data: mealTimingListData } = useMealTimingList(
    mealTimingParams as any
  )

  const mealTimeOptions = useMemo(() => {
    const items = (mealTimingListData as any)?.meal_timings ?? []
    const fromApi = Array.isArray(items)
      ? items
          .map((mt: any) => {
            const rawName = mt?.name
            if (!rawName || typeof rawName !== 'string') return null
            const trimmed = rawName.trim()
            if (!trimmed) return null
            return {
              id: trimmed,
              name: trimmed,
              value: trimmed,
              time: mt?.time,
            }
          })
          .filter(Boolean)
      : []

    return fromApi.length > 0 ? (fromApi as any[]) : MEAL_TIME_OPTIONS
  }, [mealTimingListData])

  const [selectedMealsMap, setSelectedMealsMap] = useState<Record<string, any>>(
    {}
  )
  const [mealVariantsByName, setMealVariantsByName] = useState<
    Record<string, any[]>
  >({})

  const loadMealVariants = async (
    mealName?: string | null,
    preferredMealTime?: string | null,
    preferredMealId?: number | string | null
  ) => {
    const trimmed = String(mealName ?? '').trim()
    if (!trimmed) return
    const key = trimmed.toLowerCase()
    try {
      const res: any = await fetchMeals({
        page: 1,
        per_page: 50,
        search: trimmed,
        status: 'active',
      } as any)
      const list = Array.isArray(res?.meals) ? res.meals : []
      const exactMatches = list.filter(
        (m: any) =>
          String(m?.name ?? '')
            .trim()
            .toLowerCase() === key && Boolean(m?.serving_unit)
      )
      if (exactMatches.length === 0) return

      const prefNorm = normalizeMealTime(preferredMealTime)
      const prefIdStr = preferredMealId ? String(preferredMealId) : ''
      const sorted = [...exactMatches].sort((a, b) => {
        const aExact = prefIdStr && String(a?.id) === prefIdStr ? 0 : 1
        const bExact = prefIdStr && String(b?.id) === prefIdStr ? 0 : 1
        if (aExact !== bExact) return aExact - bExact
        const aMatch =
          prefNorm && normalizeMealTime(a?.meal_time) === prefNorm ? 0 : 1
        const bMatch =
          prefNorm && normalizeMealTime(b?.meal_time) === prefNorm ? 0 : 1
        return aMatch - bMatch
      })

      const seenUnits = new Set<string>()
      const uniqueByUnit: any[] = []
      sorted.forEach((m) => {
        const unitKey = String(m.serving_unit).trim().toLowerCase()
        if (!seenUnits.has(unitKey)) {
          seenUnits.add(unitKey)
          uniqueByUnit.push(m)
        }
      })

      setMealVariantsByName((prev) => ({
        ...prev,
        [key]: uniqueByUnit,
      }))
      setSelectedMealsMap((prev) => {
        const next = { ...prev }
        uniqueByUnit.forEach((m) => {
          if (m?.id) next[String(m.id)] = m
        })
        return next
      })
    } catch {
      // ignore lookup failures
    }
  }

  const dayOptions = useMemo(() => {
    return dayNumbers.map((value) => ({
      id: String(value),
      name: `Day ${value}`,
      value: String(value),
    }))
  }, [dayNumbers])

  const normalizedExistingPlans = useMemo(() => {
    if (!Array.isArray(existingPlans)) return []
    if (edit && rowData?.id) {
      return existingPlans.filter((plan: any) => plan?.id !== rowData.id)
    }
    return existingPlans
  }, [existingPlans, edit, rowData?.id])

  const dayMealTimeMap = useMemo(() => {
    const map = new Map<string, Set<string>>()
    normalizedExistingPlans.forEach((plan: any) => {
      const normalizedMealTime = normalizeMealTime(plan?.meal_time)
      if (!normalizedMealTime) return
      const keys = getDayKeys(plan?.day_name, plan?.day_number)
      if (!keys.length) return
      keys.forEach((key) => {
        const existing = map.get(key)
        if (existing) {
          existing.add(normalizedMealTime)
          return
        }
        map.set(key, new Set([normalizedMealTime]))
      })
    })
    return map
  }, [normalizedExistingPlans])

  const usedMealTimeValues = useMemo(() => {
    const num = Number(selectedDayNumber)
    if (!Number.isFinite(num) || num <= 0) return new Set<string>()
    return dayMealTimeMap.get(`number:${num}`) || new Set<string>()
  }, [selectedDayNumber, dayMealTimeMap])

  const normalizedSelectedMealTime = normalizeMealTime(selectedMealTime)

  const availableMealTimeOptions = useMemo(() => {
    const formatSentenceCase = (str: any) => {
      if (!str || typeof str !== 'string') return ''
      const trimmed = str.trim()
      if (!trimmed) return ''
      return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase()
    }

    const filtered = !selectedDayNumber
      ? mealTimeOptions
      : mealTimeOptions.filter((option: any) => {
          const normalized = normalizeMealTime(option.value)
          if (
            normalizedSelectedMealTime &&
            normalized === normalizedSelectedMealTime
          )
            return true
          return !usedMealTimeValues.has(normalized)
        })

    return filtered.map((option: any) => ({
      ...option,
      name: formatSentenceCase(option.name),
    }))
  }, [
    selectedDayNumber,
    normalizedSelectedMealTime,
    usedMealTimeValues,
    mealTimeOptions,
  ])

  const selectedMealTimeTime = useMemo(() => {
    if (!selectedMealTime) return ''
    const match = mealTimeOptions.find(
      (mt: any) =>
        String(mt?.id) === String(selectedMealTime) ||
        normalizeMealTime(mt?.value) === normalizedSelectedMealTime ||
        normalizeMealTime(mt?.name) === normalizedSelectedMealTime
    )
    return match?.time ? String(match.time) : ''
  }, [mealTimeOptions, selectedMealTime, normalizedSelectedMealTime])

  const isMealTimeRestricted =
    !!normalizedSelectedMealTime &&
    usedMealTimeValues.has(normalizedSelectedMealTime)

  useEffect(() => {
    if (edit) return
    if (!isMealTimeRestricted) return
    setValue('meal_time', '', { shouldValidate: true })
  }, [edit, isMealTimeRestricted, setValue])

  useEffect(() => {
    if (!isOpen) return

    if (!edit) {
      setValue('meal_time_time', selectedMealTime ? selectedMealTimeTime : '', {
        shouldValidate: false,
      })
      return
    }

    const currentMealTimeTime = watch('meal_time_time')
    if (currentMealTimeTime) return

    const nextValue =
      rowData?.meal_time_time ||
      (selectedMealTime ? selectedMealTimeTime : '') ||
      ''

    if (!nextValue) return

    setValue('meal_time_time', nextValue, { shouldValidate: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isOpen,
    edit,
    rowData?.meal_time_time,
    selectedMealTime,
    selectedMealTimeTime,
    setValue,
  ])

  useEffect(() => {
    if (!isOpen) return
    if (!selectedMealTime) return
    const currentMealTimeTime = watch('meal_time_time')
    if (currentMealTimeTime) return
    if (selectedMealTimeTime) return

    const selectedId = Number(selectedMealTime)
    if (!Number.isFinite(selectedId) || selectedId <= 0) return

    let cancelled = false
    ;(async () => {
      try {
        const res: any = await getMealTimingDetails(String(selectedId))
        if (cancelled) return
        const time = res?.meal_timing?.time
        if (time) {
          setValue('meal_time_time', String(time), { shouldValidate: false })
        }
      } catch {
        // ignore
      }
    })()

    return () => {
      cancelled = true
    }
  }, [isOpen, selectedMealTime, selectedMealTimeTime, setValue, watch])

  const entriesFormValues =
    (useWatch({ control, name: 'entries' }) as any[]) ?? []

  const totalCaloriesFromEntries = round2(
    entriesFormValues.reduce((acc, entry) => {
      if (entry?.entry_type === 'combination') {
        const subItems = Array.isArray(entry?.items) ? entry.items : []
        const comboCal = subItems.reduce((s: number, sub: any) => {
          const meal = sub?.meal_id
            ? selectedMealsMap[String(sub.meal_id)]
            : undefined
          const count = Number(sub?.count ?? 0)
          if (!meal || count <= 0) return s
          return s + getMealCalories(meal) * count
        }, 0)
        return acc + comboCal
      }
      const meal = entry?.meal_id
        ? selectedMealsMap[String(entry.meal_id)]
        : undefined
      const count = Number(entry?.count ?? 0)
      if (!meal || count <= 0) return acc
      return acc + getMealCalories(meal) * count
    }, 0)
  )

  // Build live slot preview (Mandatory AND ... / Optional ... OR ...)
  const slotPreview = (() => {
    const mandatoryLabels: string[] = []
    const optionalLabels: string[] = []

    entriesFormValues.forEach((entry) => {
      const isMandatory = entry?.requirement === 'Mandatory'
      let label = ''

      if (entry?.entry_type === 'combination') {
        const parts = (Array.isArray(entry?.items) ? entry.items : [])
          .map((sub: any) => {
            const meal = sub?.meal_id
              ? selectedMealsMap[String(sub.meal_id)]
              : undefined
            if (!meal?.name) return ''
            const qty = Number(sub?.count) || 1
            return qty > 1 ? `${meal.name} × ${qty}` : meal.name
          })
          .filter(Boolean)
        if (parts.length > 0) {
          label = `(${parts.join(' + ')})`
        }
      } else {
        const meal = entry?.meal_id
          ? selectedMealsMap[String(entry.meal_id)]
          : undefined
        if (meal?.name) {
          const qty = Number(entry?.count) || 1
          label = qty > 1 ? `${meal.name} × ${qty}` : meal.name
        }
      }

      if (!label) return
      if (isMandatory) mandatoryLabels.push(label)
      else optionalLabels.push(label)
    })

    return { mandatoryLabels, optionalLabels }
  })()

  useEffect(() => {
    if (!selectedMealTime || edit) return

    const mapping: Record<string, number> = {
      'Morning drink': 1,
      'Morning Drink': 1,
      Breakfast: 2,
      'Mid day meal': 3,
      'Midday Meal': 3,
      Lunch: 4,
      'Evening snack': 5,
      Dinner: 6,
      'Bed time': 7,
      'Midnight snack': 8,
    }

    const seq = mapping[selectedMealTime as keyof typeof mapping]
    if (seq != null) {
      setValue('sequence_number', seq, { shouldValidate: true })
    }
  }, [selectedMealTime, edit, setValue])

  useEffect(() => {
    if (!isOpen) return

    if (edit && rowData?.id) {
      refetchDetail()
    }

    const source: any =
      edit && detailData
        ? ((detailData as any).diet_plan ?? detailData)
        : rowData || {}

    const dayName =
      source?.day_name || (source?.day_number ? `Day ${source.day_number}` : '')
    setInitialDayName(dayName)

    const itemsSource =
      edit && Array.isArray((detailData as any)?.meals)
        ? (detailData as any).meals
        : Array.isArray(source?.items)
          ? source.items
          : []

    if (itemsSource.length > 0) {
      const seeded: Record<string, any> = {}
      const idsToHydrate: number[] = []
      itemsSource.forEach((it: any) => {
        const mealId = Number(it.meal_id ?? it.id ?? 0)
        if (!Number.isFinite(mealId) || mealId <= 0) return
        const mealObj = it.meal ?? it
        seeded[String(mealId)] = {
          ...mealObj,
          id: mealId,
          name: mealObj?.name ?? it.meal_name ?? it.name ?? '',
          serving_unit: mealObj?.serving_unit ?? it.serving_unit ?? '',
          per_serving: mealObj?.per_serving ?? it.per_serving,
          total_calories: mealObj?.total_calories ?? it.total_calories,
          calories_breakdown:
            mealObj?.calories_breakdown ?? it.calories_breakdown,
        }
        if (
          !seeded[String(mealId)].name ||
          !seeded[String(mealId)].serving_unit ||
          !seeded[String(mealId)].per_serving
        ) {
          idsToHydrate.push(mealId)
        }
      })
      setSelectedMealsMap((prev) => ({ ...prev, ...seeded }))
      Object.values(seeded).forEach((m: any) => {
        if (m?.name) {
          loadMealVariants(m.name, source?.meal_time, m?.id)
        }
      })

      if (idsToHydrate.length > 0) {
        Promise.all(
          idsToHydrate.map((id) =>
            getMealDetails(id)
              .then((res: any) => res?.meal ?? res)
              .catch(() => null)
          )
        ).then((fetched) => {
          const hydrated: Record<string, any> = {}
          fetched.forEach((m) => {
            if (m?.id) hydrated[String(m.id)] = m
          })
          if (Object.keys(hydrated).length > 0) {
            setSelectedMealsMap((prev) => ({ ...prev, ...hydrated }))
          }
        })
      }
    }

    const grouped = groupDietPlanItems(itemsSource)
    const mappedEntries = grouped.map((entry) => {
      const reqLabel: 'Mandatory' | 'Optional' =
        entry.requirement === 'mandatory' ? 'Mandatory' : 'Optional'
      if (entry.type === 'combination') {
        return {
          entry_type: 'combination' as const,
          combination_group: entry.groupKey,
          combination_name: entry.name || '',
          requirement: reqLabel,
          meal_id: 0,
          count: 1,
          items: entry.items.map((it: any) => ({
            meal_id: Number(it.meal_id ?? it.id ?? 0),
            count: Number(it.quantity ?? it.default_serving_quantity ?? 1),
          })),
        }
      }
      return {
        entry_type: 'single' as const,
        combination_group: '',
        combination_name: '',
        requirement: reqLabel,
        meal_id: Number(entry.item.meal_id ?? entry.item.id ?? 0),
        count: Number(
          entry.item.quantity ?? entry.item.default_serving_quantity ?? 1
        ),
        items: [] as Array<{ meal_id: number; count: number }>,
      }
    })

    const initialEntries =
      mappedEntries.length > 0 ? mappedEntries : [createEmptySingleEntry()]

    reset({
      diet_plan_template_id: Number(
        planId ?? source?.diet_plan_template_id ?? 0
      ),
      day_number: Number(source?.day_number ?? rowData?.day_number ?? 0),
      sequence_number: edit ? Number(source?.sequence_number ?? 1) : 0,
      meal_time: source?.meal_time ?? '',
      meal_time_time: source?.meal_time_time ?? rowData?.meal_time_time ?? '',
      meal_name: source?.meal_name ?? '',
      day_name:
        source?.day_name ||
        (source?.day_number ? `Day ${source.day_number}` : ''),
      notes: source?.notes ?? '',
      protein: (source as any)?.protein ?? '',
      carbs: (source as any)?.carbs ?? '',
      fat: (source as any)?.fat ?? '',
      fiber: (source as any)?.fiber ?? '',
      total_calories: (source as any)?.total_calories ?? '',
      calories: source?.calories ?? '',
      entries: initialEntries,
    } as any)

    replaceEntries(initialEntries as any)
  }, [
    isOpen,
    planId,
    edit,
    rowData,
    detailData,
    reset,
    replaceEntries,
    refetchDetail,
  ])

  const onSubmit = (values: DietPlanSchema, keepOpen = false) => {
    const entries = values.entries || []

    // Check for completely empty single entries
    const hasEmptySingle = entries.some(
      (e) =>
        e.entry_type === 'single' &&
        (!Number.isFinite(e.meal_id) || e.meal_id === 0)
    )
    if (hasEmptySingle) {
      enqueueSnackbar(
        'Please fill all required fields for each meal or remove empty meals',
        { variant: 'error' }
      )
      return
    }

    // Flatten entries into API items payload with sequential position
    const itemsPayload: Array<{
      meal_id: number
      quantity: number
      requirement: 'mandatory' | 'optional'
      combination_group: string | null
      combination_name: string | null
      position: number
    }> = []

    let pos = 0
    entries.forEach((entry) => {
      const req: 'mandatory' | 'optional' =
        entry.requirement === 'Mandatory' ? 'mandatory' : 'optional'

      if (entry.entry_type === 'combination') {
        const groupKey =
          (entry.combination_group || '').trim() || generateCombinationGroupId()
        const comboName = (entry.combination_name || '').trim() || null
        const validSubs = (entry.items || []).filter(
          (sub) =>
            Number.isFinite(sub.meal_id) &&
            sub.meal_id > 0 &&
            Number.isFinite(sub.count) &&
            sub.count > 0
        )
        validSubs.forEach((sub) => {
          itemsPayload.push({
            meal_id: Number(sub.meal_id),
            quantity: Number(sub.count),
            requirement: req,
            combination_group: groupKey,
            combination_name: comboName,
            position: pos++,
          })
        })
      } else if (
        Number.isFinite(entry.meal_id) &&
        entry.meal_id > 0 &&
        Number.isFinite(entry.count) &&
        entry.count > 0
      ) {
        itemsPayload.push({
          meal_id: Number(entry.meal_id),
          quantity: Number(entry.count),
          requirement: req,
          combination_group: null,
          combination_name: null,
          position: pos++,
        })
      }
    })

    if (itemsPayload.length === 0) {
      enqueueSnackbar(
        'Please add at least one meal or combination before saving',
        { variant: 'error' }
      )
      return
    }

    const payload: any = {
      diet_plan: {
        diet_plan_template_id: Number(values.diet_plan_template_id ?? planId),
        day_number: Number(values.day_number),
        day_name: values.day_name || '',
        sequence_number: Number(values.sequence_number),
        meal_time: values.meal_time,
        calories: values.calories === '' ? null : Number(values.calories),
        notes: values.notes || '',
      },
      items: itemsPayload,
    }

    if (edit && rowData?.id) {
      updateMutate(
        { id: rowData.id, payload },
        {
          onSuccess: async () => {
            enqueueSnackbar('Diet plan updated successfully', {
              variant: 'success',
            })
            await refetchDetail()
            handleClose()
          },
        }
      )
    } else {
      createMutate(payload, {
        onSuccess: () => {
          enqueueSnackbar('Diet plan created successfully', {
            variant: 'success',
          })
          if (keepOpen) {
            const currentDayNumber = values.day_number
            const currentDayName = values.day_name || initialDayName
            const freshEntry = [createEmptySingleEntry()]
            reset({
              diet_plan_template_id: Number(
                planId ?? values.diet_plan_template_id ?? 0
              ),
              day_number: currentDayNumber,
              day_name: currentDayName,
              sequence_number: 0,
              meal_time: '',
              meal_name: '',
              notes: '',
              protein: '',
              carbs: '',
              fat: '',
              fiber: '',
              total_calories: '',
              calories: '',
              entries: freshEntry,
            } as any)
            replaceEntries(freshEntry as any)
          } else {
            handleClose()
          }
        },
      })
    }
  }

  const getFirstFormErrorMessage = (errs: any): string | null => {
    if (!errs) return null
    if (typeof errs === 'string') return errs

    if (Array.isArray(errs)) {
      for (const item of errs) {
        const msg = getFirstFormErrorMessage(item)
        if (msg) return msg
      }
      return null
    }

    if (typeof errs === 'object') {
      if (errs?.message) return String(errs.message)

      for (const key of Object.keys(errs)) {
        const msg = getFirstFormErrorMessage(errs[key])
        if (msg) return msg
      }
    }

    return null
  }

  const onInvalidSubmit = (formErrors: any) => {
    const msg =
      getFirstFormErrorMessage(formErrors) ||
      'Please fix the highlighted errors and try again'
    enqueueSnackbar(msg, { variant: 'error' })
  }

  const submitAndClose = handleSubmit(
    (values) => onSubmit(values, false),
    onInvalidSubmit
  )
  const submitAndAddNew = handleSubmit(
    (values) => onSubmit(values, true),
    onInvalidSubmit
  )

  const handleMealTimeChange = (option: any) => {
    const mealTime = option?.value ?? option?.name ?? option?.id ?? ''
    setValue('meal_time', mealTime, { shouldValidate: true })
    if (!mealTime) {
      setValue('meal_time_time', '', { shouldValidate: false })
      return
    }

    const timeFromOption = option?.time
    if (typeof timeFromOption === 'string' && timeFromOption.trim()) {
      setValue('meal_time_time', timeFromOption, { shouldValidate: false })
    } else {
      const normalized = normalizeMealTime(mealTime)
      const match = mealTimeOptions.find(
        (mt: any) =>
          String(mt?.id) === String(mealTime) ||
          normalizeMealTime(mt?.value) === normalized ||
          normalizeMealTime(mt?.name) === normalized
      )
      setValue('meal_time_time', match?.time ? String(match.time) : '', {
        shouldValidate: false,
      })
    }

    if (mealTime) {
      const mapping: Record<string, number> = {
        'Morning drink': 1,
        'Morning Drink': 1,
        Breakfast: 2,
        'Mid day meal': 3,
        'Midday Meal': 3,
        Lunch: 4,
        'Evening snack': 5,
        Dinner: 6,
        'Bed time': 7,
        'Midnight snack': 8,
      }

      const seq = mapping[mealTime as keyof typeof mapping]
      if (seq != null) {
        setValue('sequence_number', seq, { shouldValidate: true })
      }
    }
  }

  const formFields = [
    {
      name: 'meal_time',
      label: 'Meal ',
      type: 'custom_search_select',
      desc: 'name',
      descId: 'id',
      id: 'meal_time_id',
      placeholder: 'Select meal time',
      initialLoad: rowData?.meal_time ?? '',
      data: availableMealTimeOptions,
      required: true,
      disabled: !!edit,
      onChange: handleMealTimeChange,
    },
    {
      name: 'meal_time_time',
      label: 'Meal Time',
      type: 'text',
      placeholder: '',
      initialLoad: rowData?.meal_time_time ?? selectedMealTimeTime ?? '',
      required: false,
      disabled: true,
    },
    {
      name: 'notes',
      label: 'Notes',
      type: 'textarea',
      placeholder: 'Add notes (optional)',
      required: false,
    },
  ]

  const showMealsSection = edit || !!selectedMealTime

  // Exclude only other standalone single-meal IDs when picking a standalone single meal
  const singleEntryMealIds = entriesFormValues
    .filter((e) => e?.entry_type === 'single')
    .map((e) => Number(e?.meal_id || 0))
    .filter((v) => Number.isFinite(v) && v > 0)

  return (
    <DialogModal
      isOpen={isOpen}
      onClose={handleClose}
      title={edit ? 'Edit Diet Plan' : 'Create Diet Plan'}
      actionLabel={edit ? 'Update' : 'Create'}
      actionLoader={creating || updating}
      onSubmit={submitAndClose}
      secondaryAction={handleClose}
      secondaryActionLabel="Cancel"
      small={false}
      actionBody={
        <div className="flex flex-row gap-2 w-full justify-end">
          <Button
            disabled={creating || updating}
            label="Cancel"
            onClick={handleClose}
            outlined
          />
          {!edit && (
            <Button
              disabled={creating || updating}
              isLoading={creating}
              label="Submit and Add New"
              onClick={submitAndAddNew}
              className="bg-blue-500"
            />
          )}
          {edit && (
            <Button
              disabled={creating || updating}
              isLoading={creating || updating}
              label="Update"
              onClick={submitAndClose}
              primary
            />
          )}
        </div>
      }
      body={
        <div className="max-h-[70vh] min-h-[250px] pr-1">
          <FormProvider {...methods}>
            <>
              <div className="mb-3">
                <label className="block text-[12px] text-grey-medium mb-1">
                  Day <span className="text-error">*</span>
                </label>
                <Controller
                  name="day_number"
                  control={control}
                  render={({ field: { value, onChange } }) => (
                    <AutoComplete
                      name="day_number"
                      type="custom_search_select"
                      desc="name"
                      descId="id"
                      placeholder="Select day"
                      data={dayOptions}
                      value={
                        value
                          ? dayOptions.find((d) => d.value === String(value))
                              ?.name || `Day ${value}`
                          : ''
                      }
                      disabled={!!edit || isCreatingForSpecificDay}
                      className="w-full"
                      onChange={(option: any) => {
                        const raw = option?.value ?? option?.id ?? option?.name
                        const numeric = Number(raw)
                        const nextNum =
                          Number.isFinite(numeric) && numeric > 0 ? numeric : 0
                        onChange(nextNum)
                        setValue('day_name', nextNum ? `Day ${nextNum}` : '', {
                          shouldValidate: false,
                        })
                      }}
                    />
                  )}
                />
              </div>

              <FormBuilder data={formFields} edit={true} spacing />

              {showMealsSection &&
                (() => {
                  const indexedEntries = entryFields.map((field, index) => ({
                    field,
                    index,
                    entryType:
                      (entriesFormValues?.[index]?.entry_type as
                        | 'single'
                        | 'combination') ||
                      (field as any)?.entry_type ||
                      'single',
                  }))
                  const singleEntries = indexedEntries.filter(
                    (item) => item.entryType !== 'combination'
                  )
                  const combinationEntries = indexedEntries.filter(
                    (item) => item.entryType === 'combination'
                  )

                  return (
                    <div className="mt-4">
                      <div className="mb-3">
                        <h3 className="text-sm font-semibold text-gray-800">
                          Meals &amp; Combinations
                        </h3>
                      </div>

                      {/* Single Meals Section */}
                      {singleEntries.length > 0 && (
                        <div className="mb-4 rounded-xl border-2 border-sky-200 bg-sky-50/80 p-3">
                          <div className="flex items-center justify-between gap-2 mb-2.5">
                            <div className="flex items-center gap-2">
                              <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
                              <h4 className="text-xs font-bold uppercase tracking-wide text-sky-900">
                                Single Meals
                              </h4>
                              <span className="rounded-full bg-sky-200/80 px-2 py-0.5 text-[10px] font-semibold text-sky-900">
                                {singleEntries.length}
                              </span>
                            </div>
                          </div>

                          {singleEntries.map(({ field, index }, singleIdx) => {
                            const selectedId = watch(
                              `entries.${index}.meal_id` as const
                            )
                            const selectedMeal = selectedId
                              ? selectedMealsMap[String(selectedId)]
                              : undefined
                            const rawQty = watch(
                              `entries.${index}.count` as const
                            )
                            const intakeQty =
                              rawQty === undefined ||
                              rawQty === null ||
                              rawQty === ('' as any)
                                ? 0
                                : Number(rawQty) || 0
                            const selectedNameKey = String(
                              selectedMeal?.name ?? ''
                            )
                              .trim()
                              .toLowerCase()
                            const servingUnitVariants = selectedNameKey
                              ? mealVariantsByName[selectedNameKey] || []
                              : []
                            const hasMultipleServingUnits =
                              servingUnitVariants.length > 1
                            const entryError = (errors?.entries as any)?.[index]
                            const countError = entryError?.count
                            const mealIdError = entryError?.meal_id
                            const selectedIdsExceptCurrent =
                              singleEntryMealIds.filter(
                                (id) => String(id) !== String(selectedId ?? '')
                              )

                            return (
                              <div
                                key={field.id}
                                className="mb-2.5 last:mb-0 rounded-lg border border-sky-300 border-l-4 border-l-sky-500 bg-white p-2.5 text-[11px] shadow-sm"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-sky-100">
                                  <div className="flex items-center gap-2">
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-100 text-sky-800 border border-sky-300">
                                      Single Meal #{singleIdx + 1}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const currentReq =
                                          watch(
                                            `entries.${index}.requirement` as const
                                          ) || 'Optional'
                                        updateEntry(
                                          index,
                                          createEmptyCombinationEntry(
                                            Number(selectedId || 0),
                                            intakeQty > 0 ? intakeQty : 1,
                                            currentReq
                                          )
                                        )
                                      }}
                                      className="text-[10px] font-medium text-purple-700 hover:text-purple-900 bg-purple-50 px-2 py-0.5 rounded border border-purple-200"
                                      title="Turn this single meal into a combination with another food"
                                    >
                                      + Combine with another food
                                    </button>
                                  </div>

                                  <div className="flex items-center gap-3">
                                    <Controller
                                      name={
                                        `entries.${index}.requirement` as const
                                      }
                                      control={control}
                                      render={({
                                        field: { value, onChange },
                                      }) => (
                                        <div className="flex items-center gap-1.5">
                                          <ToggleSwitch
                                            id={`entries-${index}-requirement`}
                                            checked={value === 'Mandatory'}
                                            onChange={(checked: boolean) =>
                                              onChange(
                                                checked
                                                  ? 'Mandatory'
                                                  : 'Optional'
                                              )
                                            }
                                          />
                                          <span className="text-[10px] font-medium text-gray-700">
                                            {value === 'Mandatory'
                                              ? 'Mandatory'
                                              : 'Optional'}
                                          </span>
                                        </div>
                                      )}
                                    />
                                    {entryFields.length > 1 && (
                                      <button
                                        type="button"
                                        className="text-[10px] font-medium text-red-500 hover:text-red-700"
                                        onClick={() => removeEntry(index)}
                                      >
                                        Remove
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-2">
                                  <div className="col-span-2 md:col-span-1">
                                    <label className="block text-[10px] font-medium mb-1">
                                      Meal Name{' '}
                                      <span className="text-error">*</span>
                                    </label>
                                    <MealAsyncSelect
                                      mealTime={selectedMealTime || undefined}
                                      value={selectedId || ''}
                                      selectedMeal={selectedMeal}
                                      excludeIds={selectedIdsExceptCurrent}
                                      placeholder="Select meal"
                                      error={
                                        mealIdError?.message as
                                          | string
                                          | undefined
                                      }
                                      onChange={(meal: any | null) => {
                                        if (meal?.id) {
                                          setSelectedMealsMap((prev) => ({
                                            ...prev,
                                            [String(meal.id)]: meal,
                                          }))
                                          if (meal?.name) {
                                            loadMealVariants(
                                              meal.name,
                                              selectedMealTime,
                                              meal.id
                                            )
                                          }
                                        }
                                        setValue(
                                          `entries.${index}.meal_id` as const,
                                          meal?.id ? Number(meal.id) : 0,
                                          { shouldValidate: true }
                                        )
                                        trigger(`entries.${index}.meal_id`)
                                      }}
                                    />
                                    {mealIdError && (
                                      <div className="text-xs text-red-500 mt-1">
                                        {mealIdError?.message as string}
                                      </div>
                                    )}
                                  </div>

                                  <div>
                                    <label className="block text-[10px] font-medium mb-1">
                                      Intake quantity{' '}
                                      <span className="text-error">*</span>
                                    </label>
                                    <Controller
                                      name={`entries.${index}.count` as const}
                                      control={control}
                                      render={({
                                        field: { onChange, value },
                                      }) => (
                                        <TextField
                                          id={`entries.${index}.count`}
                                          name={`entries.${index}.count`}
                                          maxLength={3}
                                          type="text"
                                          placeholder=""
                                          value={
                                            value === undefined ||
                                            value === null ||
                                            value === 0
                                              ? ''
                                              : String(value)
                                          }
                                          onChange={(e: any) => {
                                            const v = e.target.value
                                            onChange(v === '' ? 0 : Number(v))
                                            trigger(`entries.${index}.count`)
                                            trigger(`entries.${index}.meal_id`)
                                          }}
                                          allowPositiveOnly
                                          errors={
                                            countError
                                              ? {
                                                  [`entries.${index}.count`]:
                                                    countError,
                                                }
                                              : undefined
                                          }
                                        />
                                      )}
                                    />
                                  </div>

                                  <div>
                                    <label className="block text-[10px] font-medium mb-1">
                                      Serving unit
                                      <span className="text-error">*</span>
                                    </label>
                                    {hasMultipleServingUnits ? (
                                      <SearchableSelect
                                        options={servingUnitVariants.map(
                                          (v: any) => ({
                                            id: v.id,
                                            name: v.serving_unit,
                                          })
                                        )}
                                        value={selectedMeal?.serving_unit ?? ''}
                                        placeholder="Select unit"
                                        searchable={false}
                                        onChange={(opt) => {
                                          if (!opt) return
                                          const variant =
                                            servingUnitVariants.find(
                                              (v: any) =>
                                                String(v.id) === String(opt.id)
                                            )
                                          if (variant?.id) {
                                            setSelectedMealsMap((prev) => ({
                                              ...prev,
                                              [String(variant.id)]: variant,
                                            }))
                                            setValue(
                                              `entries.${index}.meal_id` as const,
                                              Number(variant.id),
                                              { shouldValidate: true }
                                            )
                                            trigger(`entries.${index}.meal_id`)
                                          }
                                        }}
                                      />
                                    ) : (
                                      <TextField
                                        id={`entries.${index}.serving_unit`}
                                        name={`entries.${index}.serving_unit`}
                                        type="text"
                                        placeholder=""
                                        value={selectedMeal?.serving_unit ?? ''}
                                        disabled
                                      />
                                    )}
                                  </div>

                                  <div>
                                    <label className="block text-[10px] font-medium mb-1">
                                      Total Calorie
                                      <span className="text-error">*</span>
                                    </label>
                                    <TextField
                                      id={`entries.${index}.total_calories`}
                                      name={`entries.${index}.total_calories`}
                                      type="text"
                                      placeholder=""
                                      value={
                                        !selectedMeal
                                          ? ''
                                          : String(
                                              round2(
                                                getMealCalories(selectedMeal) *
                                                  intakeQty
                                              )
                                            )
                                      }
                                      disabled
                                    />
                                  </div>
                                </div>

                                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                                  <div>
                                    <label className="block text-[10px] font-medium mb-1">
                                      Protein
                                      <span className="text-error">*</span>
                                    </label>
                                    <TextField
                                      id={`entries.${index}.protein`}
                                      name={`entries.${index}.protein`}
                                      type="text"
                                      placeholder=""
                                      value={
                                        selectedMeal
                                          ? String(
                                              round2(
                                                Number(
                                                  selectedMeal?.per_serving
                                                    ?.protein ??
                                                    selectedMeal
                                                      ?.calories_breakdown
                                                      ?.protein ??
                                                    0
                                                ) * intakeQty
                                              )
                                            )
                                          : ''
                                      }
                                      disabled
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-medium mb-1">
                                      Carbs<span className="text-error">*</span>
                                    </label>
                                    <TextField
                                      id={`entries.${index}.carbs`}
                                      name={`entries.${index}.carbs`}
                                      type="text"
                                      placeholder=""
                                      value={
                                        selectedMeal
                                          ? String(
                                              round2(
                                                Number(
                                                  selectedMeal?.per_serving
                                                    ?.carbs ??
                                                    selectedMeal
                                                      ?.calories_breakdown
                                                      ?.carbs ??
                                                    0
                                                ) * intakeQty
                                              )
                                            )
                                          : ''
                                      }
                                      disabled
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-medium mb-1">
                                      Fat<span className="text-error">*</span>
                                    </label>
                                    <TextField
                                      id={`entries.${index}.fat`}
                                      name={`entries.${index}.fat`}
                                      type="text"
                                      placeholder=""
                                      value={
                                        selectedMeal
                                          ? String(
                                              round2(
                                                Number(
                                                  selectedMeal?.per_serving
                                                    ?.fat ??
                                                    selectedMeal
                                                      ?.calories_breakdown
                                                      ?.fat ??
                                                    0
                                                ) * intakeQty
                                              )
                                            )
                                          : ''
                                      }
                                      disabled
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-medium mb-1">
                                      Fiber<span className="text-error">*</span>
                                    </label>
                                    <TextField
                                      id={`entries.${index}.fiber`}
                                      name={`entries.${index}.fiber`}
                                      type="text"
                                      placeholder=""
                                      value={
                                        selectedMeal
                                          ? String(
                                              round2(
                                                Number(
                                                  selectedMeal?.per_serving
                                                    ?.fiber ??
                                                    selectedMeal
                                                      ?.calories_breakdown
                                                      ?.fiber ??
                                                    0
                                                ) * intakeQty
                                              )
                                            )
                                          : ''
                                      }
                                      disabled
                                    />
                                  </div>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}

                      {/* Combination Meals Section */}
                      {combinationEntries.length > 0 && (
                        <div className="mb-4 rounded-xl border-2 border-purple-200 bg-purple-50/80 p-3">
                          <div className="flex items-center justify-between gap-2 mb-2.5">
                            <div className="flex items-center gap-2">
                              <span className="h-2.5 w-2.5 rounded-full bg-purple-600" />
                              <h4 className="text-xs font-bold uppercase tracking-wide text-purple-900">
                                Combination Meals
                              </h4>
                              <span className="rounded-full bg-purple-200/80 px-2 py-0.5 text-[10px] font-semibold text-purple-900">
                                {combinationEntries.length}
                              </span>
                            </div>
                          </div>

                          {combinationEntries.map(
                            ({ field, index }, comboIdx) => (
                              <CombinationEntryCard
                                key={field.id}
                                entryIndex={index}
                                displayIndex={comboIdx}
                                control={control}
                                watch={watch}
                                setValue={setValue}
                                trigger={trigger}
                                errors={errors}
                                selectedMealTime={selectedMealTime}
                                selectedMealsMap={selectedMealsMap}
                                setSelectedMealsMap={setSelectedMealsMap}
                                mealVariantsByName={mealVariantsByName}
                                loadMealVariants={loadMealVariants}
                                canRemoveEntry={entryFields.length > 1}
                                onRemoveEntry={() => removeEntry(index)}
                                onConvertToSingle={(
                                  remainingMealId,
                                  remainingCount
                                ) => {
                                  const currentReq =
                                    watch(
                                      `entries.${index}.requirement` as const
                                    ) || 'Optional'
                                  updateEntry(index, {
                                    entry_type: 'single',
                                    combination_group: '',
                                    combination_name: '',
                                    requirement: currentReq,
                                    meal_id: remainingMealId,
                                    count: remainingCount,
                                    items: [],
                                  })
                                }}
                                onMoveItemToSingle={(
                                  clickedItem,
                                  remainingItem,
                                  clickedIndex
                                ) => {
                                  const currentReq =
                                    watch(
                                      `entries.${index}.requirement` as const
                                    ) || 'Optional'

                                  // 3+ items in combination: combo keeps remaining items, clicked item is inserted as a Single Meal below
                                  if (!remainingItem) {
                                    insertEntry(index + 1, {
                                      entry_type: 'single',
                                      combination_group: '',
                                      combination_name: '',
                                      requirement: currentReq,
                                      meal_id: clickedItem.meal_id,
                                      count: clickedItem.count,
                                      items: [],
                                    })
                                    return
                                  }

                                  // 2 items in combination: if the other item is empty, convert combo to just the clicked item as Single Meal
                                  if (!remainingItem.meal_id) {
                                    updateEntry(index, {
                                      entry_type: 'single',
                                      combination_group: '',
                                      combination_name: '',
                                      requirement: currentReq,
                                      meal_id: clickedItem.meal_id,
                                      count: clickedItem.count,
                                      items: [],
                                    })
                                    return
                                  }

                                  // 2 items in combination (both selected or remaining selected): split into two Single Meals preserving original order
                                  const firstItem =
                                    clickedIndex === 0
                                      ? clickedItem
                                      : remainingItem
                                  const secondItem =
                                    clickedIndex === 0
                                      ? remainingItem
                                      : clickedItem

                                  updateEntry(index, {
                                    entry_type: 'single',
                                    combination_group: '',
                                    combination_name: '',
                                    requirement: currentReq,
                                    meal_id: firstItem.meal_id,
                                    count: firstItem.count,
                                    items: [],
                                  })
                                  insertEntry(index + 1, {
                                    entry_type: 'single',
                                    combination_group: '',
                                    combination_name: '',
                                    requirement: currentReq,
                                    meal_id: secondItem.meal_id,
                                    count: secondItem.count,
                                    items: [],
                                  })
                                }}
                              />
                            )
                          )}
                        </div>
                      )}

                      {/* Live Slot Preview */}
                      {(slotPreview.mandatoryLabels.length > 0 ||
                        slotPreview.optionalLabels.length > 0) && (
                        <div className="mb-3 rounded-lg border border-gray-200 bg-gray-50 p-2.5 text-[11px]">
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 mb-1">
                            Slot Preview
                          </div>
                          {slotPreview.mandatoryLabels.length > 0 && (
                            <div className="text-gray-800">
                              <span className="font-semibold text-green-700">
                                Mandatory:{' '}
                              </span>
                              {slotPreview.mandatoryLabels.map((lbl, idx) => (
                                <span key={`prev-m-${idx}`}>
                                  {idx > 0 && (
                                    <span className="font-semibold text-green-600">
                                      {' '}
                                      AND{' '}
                                    </span>
                                  )}
                                  {lbl}
                                </span>
                              ))}
                            </div>
                          )}
                          {slotPreview.optionalLabels.length > 0 && (
                            <div className="text-orange-800 mt-0.5">
                              <span className="font-semibold">Optional: </span>
                              {slotPreview.optionalLabels.map((lbl, idx) => (
                                <span key={`prev-o-${idx}`}>
                                  {idx > 0 && (
                                    <span className="font-semibold text-orange-600">
                                      {' '}
                                      OR{' '}
                                    </span>
                                  )}
                                  {lbl}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Footer Totals + Quick Add Actions */}
                      <div className="mt-2 flex flex-wrap justify-between items-center gap-2 pb-2">
                        <span className="text-[11px] font-semibold text-gray-800">
                          Total Calories: {totalCaloriesFromEntries || 0}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            className="inline-flex items-center justify-center rounded-md bg-sky-600 px-3 py-1 text-xs font-semibold text-white shadow-sm hover:bg-sky-700"
                            onClick={() =>
                              appendEntry(createEmptySingleEntry())
                            }
                          >
                            + Single Meal
                          </button>
                          <button
                            type="button"
                            className="inline-flex items-center justify-center rounded-md bg-purple-600 px-3 py-1 text-xs font-semibold text-white shadow-sm hover:bg-purple-700"
                            onClick={() =>
                              appendEntry(createEmptyCombinationEntry())
                            }
                          >
                            + Combination
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })()}
            </>
          </FormProvider>
        </div>
      }
    />
  )
}

export default DietPlanForm
