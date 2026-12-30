import { zodResolver } from '@hookform/resolvers/zod'
import { FormProvider, useFieldArray, useForm } from 'react-hook-form'
import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { DialogModal } from '../../../components/common'
import FormBuilder from '../../../components/app/formBuilder'
import SearchableSelect from '../../../components/common/inputs/SearchableSelect'
import { useSnackbarManager } from '../../../components/common/snackbar'
import { mealFormSchema, MealSchema } from './schema'
import {
  createMeal,
  deleteMeal,
  fetchMeals,
  updateMeal,
  useMealCategories,
  useServingUnitsForCategories,
} from '../api'
import { useMealTimingList } from '../../MealTiming/api'

type Props = {
  isDrawerOpen: boolean
  handleClose: () => void
  handleRefresh?: () => void
  edit?: boolean
  duplicate?: boolean
  rowData?: any
}

const normalizeKey = (value?: string | null) =>
  String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

export default function CreateMeal({
  isDrawerOpen,
  handleClose,
  handleRefresh,
  edit,
  duplicate,
  rowData,
}: Props) {
  const { enqueueSnackbar } = useSnackbarManager()
  const queryClient = useQueryClient()
  const [submitting, setSubmitting] = useState(false)
  const [loadingSiblings, setLoadingSiblings] = useState(false)
  const [removedExistingIds, setRemovedExistingIds] = useState<number[]>([])

  const methods = useForm<MealSchema>({
    resolver: zodResolver(mealFormSchema),
    mode: 'onChange',
    reValidateMode: 'onChange',
    defaultValues: {
      name: '',
      meal_time_categories: [
        { meal_time: '', meal_category_id: undefined as any },
      ],
      notes: '',
      serving_unit: '',
      default_serving_quantity: 1,
    },
  })

  const {
    handleSubmit,
    reset,
    setError,
    watch,
    setValue,
    control,
    formState: { errors },
  } = methods

  const { fields, append, remove, replace } = useFieldArray({
    control,
    name: 'meal_time_categories',
  })

  const { data: mealCategoriesData } = useMealCategories()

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

  const mealTimingOptions = useMemo(() => {
    const items = (mealTimingListData as any)?.meal_timings ?? []
    const fromApi = Array.isArray(items)
      ? items
          .map((mt: any) => {
            const name = mt?.name
            if (!name) return null
            return { id: name, name }
          })
          .filter(Boolean)
      : []

    return fromApi.length > 0
      ? (fromApi as { id: string; name: string }[])
      : [
          { id: 'Morning Drink', name: 'Morning Drink' },
          { id: 'Breakfast', name: 'Breakfast' },
          { id: 'Midday Meal', name: 'Midday Meal' },
          { id: 'Lunch', name: 'Lunch' },
          { id: 'Evening snack', name: 'Evening snack' },
          { id: 'Dinner', name: 'Dinner' },
          { id: 'Bed time', name: 'Bed time' },
          { id: 'Midnight snack', name: 'Midnight snack' },
        ]
  }, [mealTimingListData])

  const mealCategoryOptions = useMemo(() => {
    const rawMealCategories =
      (mealCategoriesData as any)?.meal_categories ??
      (mealCategoriesData as any)
    const mealCategoryList = Array.isArray(rawMealCategories)
      ? rawMealCategories
      : []
    return mealCategoryList.map((c: any) => ({
      id: Number(c.id),
      name: c.name,
    }))
  }, [mealCategoriesData])

  const watchedMealTimeCategoryRows = watch('meal_time_categories')
  const mealTimeCategoryRows = useMemo(
    () => watchedMealTimeCategoryRows || [],
    [watchedMealTimeCategoryRows]
  )

  const selectedCategoryIds = useMemo(
    () =>
      Array.from(
        new Set(
          mealTimeCategoryRows
            .map((r: any) => Number(r?.meal_category_id))
            .filter((id) => Number.isFinite(id) && id > 0)
        )
      ),
    [mealTimeCategoryRows]
  )

  const { data: mergedServingUnits, isFetching: loadingServingUnits } =
    useServingUnitsForCategories(selectedCategoryIds)

  const currentServingUnit = watch('serving_unit')

  const servingUnitOptions = useMemo(() => {
    const list = Array.isArray(mergedServingUnits) ? mergedServingUnits : []
    const options = list.map((u: string) => ({ id: u, name: u }))
    if (
      currentServingUnit &&
      !options.some(
        (o) => o.name.toLowerCase() === String(currentServingUnit).toLowerCase()
      )
    ) {
      return [
        { id: String(currentServingUnit), name: String(currentServingUnit) },
        ...options,
      ]
    }
    return options
  }, [mergedServingUnits, currentServingUnit])

  useEffect(() => {
    if (!isDrawerOpen) {
      setRemovedExistingIds([])
      return
    }

    setRemovedExistingIds([])

    if ((edit || duplicate) && rowData) {
      const initialRow = {
        ...(edit ? { existing_meal_id: Number(rowData.id) } : {}),
        meal_time: rowData?.meal_time ?? '',
        meal_category_id: rowData?.meal_category_id
          ? Number(rowData.meal_category_id)
          : (undefined as any),
      }

      reset({
        name: rowData?.name ?? '',
        meal_time_categories: [initialRow],
        serving_unit: rowData?.serving_unit ?? '',
        default_serving_quantity: rowData?.default_serving_quantity ?? 1,
        per_serving_calories:
          rowData?.per_serving?.calories ?? rowData?.per_serving_calories ?? 0,
        per_serving_protein:
          rowData?.per_serving?.protein ?? rowData?.per_serving_protein ?? 0,
        per_serving_carbs:
          rowData?.per_serving?.carbs ?? rowData?.per_serving_carbs ?? 0,
        per_serving_fat:
          rowData?.per_serving?.fat ?? rowData?.per_serving_fat ?? 0,
        per_serving_fiber:
          rowData?.per_serving?.fiber ?? rowData?.per_serving_fiber ?? 0,
        notes: rowData?.notes ?? '',
      })

      const exactName = String(rowData?.name ?? '').trim()
      if (exactName) {
        let cancelled = false
        setLoadingSiblings(true)
        fetchMeals({
          page: 1,
          per_page: 50,
          search: exactName,
          status: 'active',
        } as any)
          .then((res: any) => {
            if (cancelled) return
            const list = Array.isArray(res?.meals) ? res.meals : []
            const siblings = list.filter(
              (m: any) =>
                Number(m?.id) !== Number(rowData.id) &&
                String(m?.name ?? '')
                  .trim()
                  .toLowerCase() === exactName.toLowerCase()
            )
            if (siblings.length > 0) {
              const allRows = [
                initialRow,
                ...siblings.map((m: any) => ({
                  ...(edit ? { existing_meal_id: Number(m.id) } : {}),
                  meal_time: m?.meal_time ?? '',
                  meal_category_id: m?.meal_category_id
                    ? Number(m.meal_category_id)
                    : (undefined as any),
                })),
              ]
              replace(allRows)
            }
          })
          .catch(() => {
            // Keep the primary row if sibling lookup fails
          })
          .finally(() => {
            if (!cancelled) setLoadingSiblings(false)
          })

        return () => {
          cancelled = true
        }
      }
    } else if (!edit && !duplicate) {
      reset({
        name: '',
        meal_time_categories: [
          { meal_time: '', meal_category_id: undefined as any },
        ],
        serving_unit: '',
        default_serving_quantity: 1,
        per_serving_calories: '' as any,
        per_serving_protein: '' as any,
        per_serving_carbs: '' as any,
        per_serving_fat: '' as any,
        per_serving_fiber: '' as any,
        notes: '',
      })
    }
  }, [isDrawerOpen, edit, duplicate, rowData, reset, replace])

  const handleRemoveSlot = (index: number) => {
    const rowVal = mealTimeCategoryRows[index]
    if (rowVal?.existing_meal_id) {
      const idToRemove = Number(rowVal.existing_meal_id)
      setRemovedExistingIds((prev) =>
        prev.includes(idToRemove) ? prev : [...prev, idToRemove]
      )
    }
    remove(index)
  }

  const onSubmit = async (values: MealSchema) => {
    const pairs = values.meal_time_categories || []

    const seenTimes = new Set<string>()
    for (let i = 0; i < pairs.length; i++) {
      const norm = normalizeKey(pairs[i].meal_time)
      if (seenTimes.has(norm)) {
        setError(`meal_time_categories.${i}.meal_time`, {
          type: 'manual',
          message: 'Duplicate meal time selected',
        })
        enqueueSnackbar(
          `Duplicate meal time "${pairs[i].meal_time}" selected`,
          { variant: 'error' }
        )
        return
      }
      seenTimes.add(norm)
    }

    const baseMealFields = {
      name: values.name.trim(),
      serving_unit: values.serving_unit,
      default_serving_quantity: values.default_serving_quantity || 1,
      per_serving_calories: values.per_serving_calories,
      per_serving_protein: values.per_serving_protein,
      per_serving_carbs: values.per_serving_carbs,
      per_serving_fat: values.per_serving_fat,
      per_serving_fiber: values.per_serving_fiber,
      notes: values.notes ?? '',
    }

    setSubmitting(true)
    try {
      // Remove any existing meal-time slots the user deleted from the form
      const activeExistingIds = new Set(
        pairs
          .map((p) => p.existing_meal_id)
          .filter((id): id is number => Boolean(id))
      )
      const idsToDelete = removedExistingIds.filter(
        (id) => !activeExistingIds.has(id)
      )

      let deactivatedCount = 0
      if (edit && idsToDelete.length > 0) {
        await Promise.allSettled(
          idsToDelete.map(async (id) => {
            try {
              await deleteMeal(id)
            } catch {
              // If referenced in a diet plan (FK constraint), deactivate instead
              await updateMeal(id, { meal: { status: 'inactive' } })
              deactivatedCount += 1
            }
          })
        )
      }

      const tasks = pairs.map((pair) => {
        const payload = {
          meal: {
            ...baseMealFields,
            meal_time: pair.meal_time,
            meal_category_id: Number(pair.meal_category_id),
          },
        }
        if (edit && pair.existing_meal_id) {
          return updateMeal(pair.existing_meal_id, payload)
        }
        return createMeal(payload)
      })

      const results = await Promise.allSettled(tasks)
      const succeeded = results.filter((r) => r.status === 'fulfilled')
      const failed = results
        .map((r, idx) => ({ r, pair: pairs[idx] }))
        .filter((x) => x.r.status === 'rejected')

      if (succeeded.length > 0 || idsToDelete.length > 0) {
        queryClient.invalidateQueries({ queryKey: ['meals_list'] })
        handleRefresh?.()
      }

      if (failed.length === 0) {
        let msg = edit
          ? pairs.length > 1
            ? `Saved ${pairs.length} meal entries successfully`
            : 'Meal updated successfully'
          : pairs.length > 1
            ? `Created ${pairs.length} meal entries successfully`
            : 'Meal created successfully'
        if (deactivatedCount > 0) {
          msg += ` (${deactivatedCount} removed slot(s) in use were marked inactive)`
        }
        enqueueSnackbar(msg, { variant: 'success' })
        handleClose()
      } else {
        const firstErr: any = (failed[0].r as PromiseRejectedResult).reason
        const errorData = firstErr?.response?.data
        const errMsg = Array.isArray(errorData?.errors)
          ? errorData.errors[0]
          : errorData?.message || 'Failed to save some meal entries'

        if (
          typeof errMsg === 'string' &&
          errMsg.toLowerCase().includes('name')
        ) {
          setError('name', { type: 'server', message: errMsg })
        }

        enqueueSnackbar(
          failed.length === pairs.length
            ? `${failed[0].pair.meal_time}: ${errMsg}`
            : `Saved ${succeeded.length} of ${pairs.length}. Failed for ${failed.map((f) => f.pair.meal_time).join(', ')}: ${errMsg}`,
          { variant: 'error' }
        )
      }
    } finally {
      setSubmitting(false)
    }
  }

  const nameField = [
    {
      name: 'name',
      label: 'Name',
      type: 'text',
      placeholder: 'Enter meal name',
      required: true,
    },
  ]

  const bottomFields = [
    {
      name: 'default_serving_quantity',
      label: 'Default Serving Quantity',
      type: 'text',
      placeholder: 'Enter default serving quantity',
      required: true,
      allowPositiveOnly: true,
    },
    {
      name: 'per_serving_protein',
      label: 'Protein',
      type: 'text',
      required: true,
      allowPositiveOnly: true,
    },
    {
      name: 'per_serving_carbs',
      label: 'Carbs',
      type: 'text',
      required: true,
      allowPositiveOnly: true,
    },
    {
      name: 'per_serving_fat',
      label: 'Fat',
      type: 'text',
      required: true,
      allowPositiveOnly: true,
    },
    {
      name: 'per_serving_fiber',
      label: 'Fiber',
      type: 'text',
      required: true,
      allowPositiveOnly: true,
    },
    {
      name: 'per_serving_calories',
      label: 'Total Calories',
      type: 'text',
      required: true,
      allowPositiveOnly: true,
    },
  ]

  const selectedMealTimesNormalized = mealTimeCategoryRows.map((r: any) =>
    normalizeKey(r?.meal_time)
  )
  const canAddMore = fields.length < mealTimingOptions.length

  const handleAddPair = () => {
    const lastCategory =
      mealTimeCategoryRows[mealTimeCategoryRows.length - 1]?.meal_category_id
    append({
      meal_time: '',
      meal_category_id: lastCategory
        ? Number(lastCategory)
        : (undefined as any),
    })
  }

  return (
    <DialogModal
      isOpen={isDrawerOpen}
      onClose={handleClose}
      title={edit ? 'Edit Food' : duplicate ? 'Duplicate Food' : 'Create Food'}
      actionLabel={duplicate ? 'Create Duplicate' : 'Save'}
      actionLoader={submitting}
      onSubmit={handleSubmit(onSubmit)}
      secondaryAction={handleClose}
      secondaryActionLabel="Cancel"
      small={false}
      body={
        <div className="flex flex-col gap-4">
          <FormProvider {...methods}>
            <FormBuilder data={nameField} edit={true} spacing />

            <div className="rounded-lg border border-gray-200 bg-gray-50/50 p-3">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="block text-xs font-semibold text-gray-800">
                    Meal Time &amp; Meal Category{' '}
                    <span className="text-error">*</span>
                  </label>
                  <p className="text-[11px] text-gray-500">
                    Assign one or more meal times with their corresponding
                    categories.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!canAddMore}
                  onClick={handleAddPair}
                  className="inline-flex items-center gap-1 rounded-md bg-primaryGreen px-2.5 py-1.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-primaryGreen/90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>+</span>
                  <span>Add Meal Time</span>
                </button>
              </div>

              {loadingSiblings && (
                <div className="mb-2 text-[11px] text-gray-500">
                  Loading linked meal times...
                </div>
              )}

              {/* Column headers on desktop */}
              <div className="mb-1.5 hidden grid-cols-[24px_1fr_1fr_32px] items-center gap-2 px-1 text-[11px] font-medium text-gray-500 sm:grid">
                <span>#</span>
                <span>
                  Meal Time <span className="text-error">*</span>
                </span>
                <span>
                  Meal Category <span className="text-error">*</span>
                </span>
                <span />
              </div>

              <div className="flex flex-col gap-2">
                {fields.map((field, index) => {
                  const rowVal = mealTimeCategoryRows[index]
                  const rowErrors = (errors?.meal_time_categories as any)?.[
                    index
                  ]
                  const currentNorm = normalizeKey(rowVal?.meal_time)
                  const availableTimings = mealTimingOptions.filter((mt) => {
                    const mtNorm = normalizeKey(mt.name)
                    if (mtNorm === currentNorm) return true
                    return !selectedMealTimesNormalized.includes(mtNorm)
                  })

                  return (
                    <div
                      key={field.id}
                      className="rounded-md border border-gray-200/80 bg-white p-2 shadow-[0_1px_2px_rgba(0,0,0,0.02)] transition-colors hover:border-gray-300"
                    >
                      <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-[24px_1fr_1fr_32px]">
                        <div className="flex items-center justify-between sm:h-[36px] sm:justify-center">
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-gray-100 text-[10px] font-semibold text-gray-600">
                            {index + 1}
                          </span>
                          {fields.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveSlot(index)}
                              className="text-[11px] font-medium text-red-500 hover:text-red-700 sm:hidden"
                            >
                              Remove
                            </button>
                          )}
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-gray-600 sm:hidden">
                            Meal Time <span className="text-error">*</span>
                          </label>
                          <SearchableSelect
                            options={availableTimings}
                            value={rowVal?.meal_time ?? ''}
                            placeholder="Select meal time"
                            searchPlaceholder="Search meal time..."
                            searchable={true}
                            error={rowErrors?.meal_time?.message}
                            onChange={(opt) =>
                              setValue(
                                `meal_time_categories.${index}.meal_time`,
                                opt ? String(opt.name) : '',
                                { shouldValidate: true, shouldDirty: true }
                              )
                            }
                          />
                          {rowErrors?.meal_time?.message && (
                            <div className="mt-1 text-[11px] text-red-500">
                              {String(rowErrors.meal_time.message)}
                            </div>
                          )}
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-gray-600 sm:hidden">
                            Meal Category <span className="text-error">*</span>
                          </label>
                          <SearchableSelect
                            options={mealCategoryOptions}
                            value={rowVal?.meal_category_id ?? ''}
                            placeholder="Select meal category"
                            searchPlaceholder="Search meal category..."
                            searchable={true}
                            error={rowErrors?.meal_category_id?.message}
                            onChange={(opt) =>
                              setValue(
                                `meal_time_categories.${index}.meal_category_id`,
                                opt ? Number(opt.id) : (undefined as any),
                                { shouldValidate: true, shouldDirty: true }
                              )
                            }
                          />
                          {rowErrors?.meal_category_id?.message && (
                            <div className="mt-1 text-[11px] text-red-500">
                              {String(rowErrors.meal_category_id.message)}
                            </div>
                          )}
                        </div>

                        <div className="hidden h-[36px] items-center justify-center sm:flex">
                          {fields.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveSlot(index)}
                              title="Remove slot"
                              aria-label={`Remove slot ${index + 1}`}
                              className="flex h-7 w-7 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600"
                            >
                              <svg
                                className="h-4 w-4"
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                                />
                              </svg>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            <FormBuilder
              data={[
                {
                  name: 'notes',
                  label: 'Notes',
                  type: 'textarea',
                  placeholder: 'Add notes (optional)',
                  required: false,
                },
              ]}
              edit={true}
              spacing
            />

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="block text-xs font-medium text-gray-700">
                  Serving Unit <span className="text-error">*</span>
                </label>
                {loadingServingUnits && (
                  <span className="text-[11px] text-gray-400">
                    Updating units...
                  </span>
                )}
              </div>
              <SearchableSelect
                options={servingUnitOptions}
                value={currentServingUnit ?? ''}
                placeholder="Select serving unit"
                searchPlaceholder="Search serving unit..."
                searchable={true}
                clearable={true}
                error={errors?.serving_unit?.message as string | undefined}
                onChange={(opt) =>
                  setValue('serving_unit', opt ? String(opt.name) : '', {
                    shouldValidate: true,
                    shouldDirty: true,
                  })
                }
              />
              {errors?.serving_unit?.message && (
                <div className="mt-1 text-[11px] text-red-500">
                  {String(errors.serving_unit.message)}
                </div>
              )}
            </div>

            <FormBuilder data={bottomFields} edit={true} spacing />
          </FormProvider>
        </div>
      }
    />
  )
}
