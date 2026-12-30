import {
  Controller,
  Control,
  UseFormSetValue,
  UseFormTrigger,
  UseFormWatch,
} from 'react-hook-form'
import { TextField } from '../../../../../components/common'
import ToggleSwitch from '../../../../../components/common/inputs/ToggleSwitch'
import MealAsyncSelect from '../../../../Meals/components/MealAsyncSelect'
import SearchableSelect from '../../../../../components/common/inputs/SearchableSelect'
import {
  calculateItemNutrition,
  sumNutrition,
} from '../../../../../utilities/dietPlanGrouping'
import { DietPlanSchema } from './schema'

type CombinationEntryCardProps = {
  entryIndex: number
  displayIndex?: number
  control: Control<DietPlanSchema>
  watch: UseFormWatch<DietPlanSchema>
  setValue: UseFormSetValue<DietPlanSchema>
  trigger: UseFormTrigger<DietPlanSchema>
  errors: any
  selectedMealTime: string
  selectedMealsMap: Record<string, any>
  setSelectedMealsMap: React.Dispatch<React.SetStateAction<Record<string, any>>>
  mealVariantsByName: Record<string, any[]>
  loadMealVariants: (
    mealName?: string | null,
    preferredMealTime?: string | null,
    preferredMealId?: number | string | null
  ) => Promise<void>
  canRemoveEntry: boolean
  onRemoveEntry: () => void
  onConvertToSingle: (remainingMealId: number, remainingCount: number) => void
  onMoveItemToSingle: (
    clickedItem: { meal_id: number; count: number },
    remainingItem?: { meal_id: number; count: number },
    clickedIndex?: number
  ) => void
}

export default function CombinationEntryCard({
  entryIndex,
  displayIndex,
  control,
  watch,
  setValue,
  trigger,
  errors,
  selectedMealTime,
  selectedMealsMap,
  setSelectedMealsMap,
  mealVariantsByName,
  loadMealVariants,
  canRemoveEntry,
  onRemoveEntry,
  onConvertToSingle,
  onMoveItemToSingle,
}: CombinationEntryCardProps) {
  const subItems: Array<{ meal_id: number; count: number }> =
    (watch(`entries.${entryIndex}.items` as const) as any) || []
  const entryErrors = (errors?.entries as any)?.[entryIndex]
  const itemsArrayError = entryErrors?.items

  const subTotals = subItems.map((sub) => {
    const meal = sub?.meal_id
      ? selectedMealsMap[String(sub.meal_id)]
      : undefined
    const qty = Number(sub?.count) || 0
    return calculateItemNutrition(meal, qty)
  })
  const comboTotals = sumNutrition(subTotals)

  const autoComboPlaceholder = subItems
    .map((sub) => {
      const meal = sub?.meal_id
        ? selectedMealsMap[String(sub.meal_id)]
        : undefined
      return meal?.name || ''
    })
    .filter(Boolean)
    .join(' + ')

  const handleAddSubItem = () => {
    const next = [...subItems, { meal_id: 0, count: 1 }]
    setValue(`entries.${entryIndex}.items` as const, next as any, {
      shouldValidate: false,
    })
  }

  const handleRemoveSubItem = (subIdx: number) => {
    if (subItems.length <= 2) {
      const remaining = subItems.find((_, idx) => idx !== subIdx)
      onConvertToSingle(
        Number(remaining?.meal_id || 0),
        Number(remaining?.count || 1)
      )
      return
    }
    const next = subItems.filter((_, idx) => idx !== subIdx)
    setValue(`entries.${entryIndex}.items` as const, next as any, {
      shouldValidate: true,
    })
  }

  const handleConvertSubItemToSingle = (subIdx: number) => {
    const clicked = subItems[subIdx]
    const clickedItem = {
      meal_id: Number(clicked?.meal_id || 0),
      count: Number(clicked?.count || 1),
    }

    if (subItems.length <= 2) {
      const remaining = subItems.find((_, idx) => idx !== subIdx)
      const remainingItem = remaining
        ? {
            meal_id: Number(remaining.meal_id || 0),
            count: Number(remaining.count || 1),
          }
        : undefined
      onMoveItemToSingle(clickedItem, remainingItem, subIdx)
      return
    }

    const next = subItems.filter((_, idx) => idx !== subIdx)
    setValue(`entries.${entryIndex}.items` as const, next as any, {
      shouldValidate: true,
    })
    onMoveItemToSingle(clickedItem)
  }

  return (
    <div className="mb-2.5 last:mb-0 rounded-lg border border-purple-300 border-l-4 border-l-purple-600 bg-white p-3 text-[11px] shadow-sm">
      {/* Combination Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-purple-100">
        <div className="flex items-center gap-2 flex-1 min-w-[180px]">
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-100 text-purple-800 border border-purple-300">
            Combo #{(displayIndex ?? entryIndex) + 1}
          </span>
          <Controller
            name={`entries.${entryIndex}.combination_name` as const}
            control={control}
            render={({ field: { value, onChange } }) => (
              <input
                type="text"
                value={value || ''}
                onChange={(e) => onChange(e.target.value)}
                placeholder={
                  autoComboPlaceholder
                    ? `Label (default: ${autoComboPlaceholder})`
                    : 'Optional combo label (e.g., Dosa + Chutney)'
                }
                className="flex-1 min-w-[140px] max-w-[260px] text-[11px] px-2 py-1 bg-white border border-purple-200 rounded focus:outline-none focus:border-purple-500"
              />
            )}
          />
        </div>

        <div className="flex items-center gap-3">
          <Controller
            name={`entries.${entryIndex}.requirement` as const}
            control={control}
            render={({ field: { value, onChange } }) => (
              <div className="flex items-center gap-1.5">
                <ToggleSwitch
                  id={`entries-${entryIndex}-requirement`}
                  checked={value === 'Mandatory'}
                  onChange={(checked: boolean) =>
                    onChange(checked ? 'Mandatory' : 'Optional')
                  }
                />
                <span className="text-[10px] font-medium text-gray-700">
                  {value === 'Mandatory' ? 'Mandatory' : 'Optional'}
                </span>
              </div>
            )}
          />

          {canRemoveEntry && (
            <button
              type="button"
              className="text-[10px] font-medium text-red-500 hover:text-red-700"
              onClick={onRemoveEntry}
            >
              Remove
            </button>
          )}
        </div>
      </div>

      {/* Live Combo Totals Strip */}
      <div className="flex flex-wrap items-center gap-2 mb-2.5 px-2.5 py-1.5 rounded bg-purple-50 border border-purple-200 text-[10px] text-gray-700">
        <span className="font-semibold text-purple-800">Combo Total:</span>
        <span className="font-semibold text-gray-900">
          {comboTotals.calories} kcal
        </span>
        <span className="text-gray-300">|</span>
        <span>P: {comboTotals.protein}g</span>
        <span>C: {comboTotals.carbs}g</span>
        <span>F: {comboTotals.fat}g</span>
        <span>Fi: {comboTotals.fiber}g</span>
      </div>

      {/* Sub-items inside Combination */}
      <div className="flex flex-col">
        {subItems.map((sub, subIdx) => {
          const selectedId = sub?.meal_id || 0
          const selectedMeal = selectedId
            ? selectedMealsMap[String(selectedId)]
            : undefined
          const rawQty = sub?.count
          const intakeQty =
            rawQty === undefined || rawQty === null || rawQty === ('' as any)
              ? 0
              : Number(rawQty) || 0

          const selectedNameKey = String(selectedMeal?.name ?? '')
            .trim()
            .toLowerCase()
          const servingUnitVariants = selectedNameKey
            ? mealVariantsByName[selectedNameKey] || []
            : []
          const hasMultipleServingUnits = servingUnitVariants.length > 1

          const subError = Array.isArray(itemsArrayError)
            ? itemsArrayError[subIdx]
            : undefined
          const mealIdError = subError?.meal_id
          const countError = subError?.count

          // Exclude only meals already picked in THIS same combination
          const excludeIdsInThisCombo = subItems
            .map((s, idx) => (idx === subIdx ? 0 : Number(s?.meal_id || 0)))
            .filter((v) => Number.isFinite(v) && v > 0)

          const itemNutrition = subTotals[subIdx] || {
            calories: 0,
            protein: 0,
            carbs: 0,
            fat: 0,
            fiber: 0,
          }

          return (
            <div key={`combo-${entryIndex}-sub-${subIdx}`}>
              {subIdx > 0 && (
                <div className="flex items-center justify-center my-1">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-purple-200 text-purple-800 font-bold text-[11px] border border-purple-300">
                    +
                  </span>
                </div>
              )}

              <div className="rounded border border-purple-200 bg-purple-50/40 p-2">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-semibold text-gray-500">
                    Item {subIdx + 1}
                  </span>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      className="text-[10px] font-medium text-blue-600 hover:text-blue-800"
                      onClick={() => handleConvertSubItemToSingle(subIdx)}
                    >
                      Convert to Single
                    </button>
                    <button
                      type="button"
                      className="text-[10px] text-red-500 hover:text-red-700"
                      onClick={() => handleRemoveSubItem(subIdx)}
                    >
                      Remove
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  <div className="col-span-2 md:col-span-2">
                    <label className="block text-[10px] font-medium mb-1">
                      Meal Name <span className="text-error">*</span>
                    </label>
                    <MealAsyncSelect
                      mealTime={selectedMealTime || undefined}
                      value={selectedId || ''}
                      selectedMeal={selectedMeal}
                      excludeIds={excludeIdsInThisCombo}
                      placeholder="Select meal"
                      error={mealIdError?.message as string | undefined}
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
                          `entries.${entryIndex}.items.${subIdx}.meal_id` as const,
                          meal?.id ? Number(meal.id) : 0,
                          { shouldValidate: true }
                        )
                        trigger(
                          `entries.${entryIndex}.items.${subIdx}.meal_id` as const
                        )
                      }}
                    />
                    {mealIdError && (
                      <div className="text-[10px] text-red-500 mt-1">
                        {mealIdError?.message as string}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[10px] font-medium mb-1">
                      Intake quantity <span className="text-error">*</span>
                    </label>
                    <Controller
                      name={
                        `entries.${entryIndex}.items.${subIdx}.count` as const
                      }
                      control={control}
                      render={({ field: { onChange, value } }) => (
                        <TextField
                          id={`entries.${entryIndex}.items.${subIdx}.count`}
                          name={`entries.${entryIndex}.items.${subIdx}.count`}
                          maxLength={3}
                          type="text"
                          placeholder=""
                          value={
                            value === undefined || value === null || value === 0
                              ? ''
                              : String(value)
                          }
                          onChange={(e: any) => {
                            const v = e.target.value
                            onChange(v === '' ? 0 : Number(v))
                            trigger(
                              `entries.${entryIndex}.items.${subIdx}.count` as const
                            )
                            trigger(
                              `entries.${entryIndex}.items.${subIdx}.meal_id` as const
                            )
                          }}
                          allowPositiveOnly
                          errors={
                            countError
                              ? {
                                  [`entries.${entryIndex}.items.${subIdx}.count`]:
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
                    </label>
                    {hasMultipleServingUnits ? (
                      <SearchableSelect
                        options={servingUnitVariants.map((v: any) => ({
                          id: v.id,
                          name: v.serving_unit,
                        }))}
                        value={selectedMeal?.serving_unit ?? ''}
                        placeholder="Select unit"
                        searchable={false}
                        onChange={(opt) => {
                          if (!opt) return
                          const variant = servingUnitVariants.find(
                            (v: any) => String(v.id) === String(opt.id)
                          )
                          if (variant?.id) {
                            setSelectedMealsMap((prev) => ({
                              ...prev,
                              [String(variant.id)]: variant,
                            }))
                            setValue(
                              `entries.${entryIndex}.items.${subIdx}.meal_id` as const,
                              Number(variant.id),
                              { shouldValidate: true }
                            )
                            trigger(
                              `entries.${entryIndex}.items.${subIdx}.meal_id` as const
                            )
                          }
                        }}
                      />
                    ) : (
                      <TextField
                        id={`entries.${entryIndex}.items.${subIdx}.serving_unit`}
                        name={`entries.${entryIndex}.items.${subIdx}.serving_unit`}
                        type="text"
                        placeholder=""
                        value={selectedMeal?.serving_unit ?? ''}
                        disabled
                      />
                    )}
                  </div>
                </div>

                {/* Compact per-item nutrition strip */}
                {selectedMeal && intakeQty > 0 && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-gray-500 bg-gray-50 px-2 py-1 rounded">
                    <span className="font-semibold text-emerald-700">
                      {itemNutrition.calories} kcal
                    </span>
                    <span>P: {itemNutrition.protein}g</span>
                    <span>C: {itemNutrition.carbs}g</span>
                    <span>F: {itemNutrition.fat}g</span>
                    <span>Fi: {itemNutrition.fiber}g</span>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Add another meal to this combo */}
      <div className="mt-2 flex items-center justify-between">
        <button
          type="button"
          onClick={handleAddSubItem}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-purple-700 hover:text-purple-900"
        >
          <span>+ Add another food to this combo</span>
        </button>
        {!Array.isArray(itemsArrayError) && itemsArrayError?.message && (
          <span className="text-[10px] text-red-500">
            {String(itemsArrayError.message)}
          </span>
        )}
      </div>
    </div>
  )
}
