import moment from 'moment'
import {
  Fragment,
  useEffect,
  useMemo,
  useState,
  // type ChangeEvent,
  type FC,
} from 'react'
import { Controller, FormProvider, useForm } from 'react-hook-form'
import Icons from '../../../components/common/icons'
import { DialogModal, TextField } from '../../../components/common'
import { Tab, TabContainer } from '../../../components/common/tab'
import TimeSplitPicker from '../../../components/common/inputs/TimeSplitPicker'
import { useSnackbarManager } from '../../../components/common/snackbar'
import { useUpdateUserMealTiming } from '../api'
import DietTemplateAssign from '../../DietTemplate/Assign'
import WorkoutTemplateAssign from '../../WorkoutTemplate/Assign'
import YogaTemplateAssign from '../../YogaTemplate/Assign'
import { useAuthStore } from '../../../store/authStore'
import DayDietEditorDrawer from './DayDietEditorDrawer'
import {
  getComboDisplayLabel,
  groupDietPlanItems,
} from '../../../utilities/dietPlanGrouping'
import {
  ExerciseThumbnail,
  WorkoutVideoModal,
  WorkoutExerciseItem,
  ExerciseProgress,
  loadLocalProgress,
  isCurrentDay,
  isExerciseCompleted,
  getExerciseLockState,
} from './WorkoutPlayer'

interface DayDetailTabsSectionProps {
  dayDetail: any
  dayDetailTab: string
  onChangeTab: (tabId: string) => void
  isNutritionist: boolean
  canAccessDiet?: boolean
  canAccessWorkout?: boolean
  canAccessYoga?: boolean
  canAccessMeditation?: boolean
  onEditWorkoutPlan: () => void
  onEditYogaPlan: () => void
  onEditMeditationPlan: () => void
  subscriptionId?: string | number | null
  userId?: string | number | null
  refreshDayDetail?: () => Promise<void> | void
  isActionablePackage?: boolean
  workoutsById?: Map<string, any>
  subcategoryParentMap?: Record<string, any>
  yogasById?: Map<string, any>
  yogaSubcategoryParentMap?: Record<string, any>
}

const formatMealName = (value?: string | null) => {
  if (!value) return '--'
  const trimmed = value.trim()
  if (!trimmed) return '--'
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase()
}

const formatCategoryGroupTitle = (
  catName?: string,
  subName?: string,
  fallback = 'General'
) => {
  const c = (catName || '').trim()
  let s = (subName || '').trim()

  if (!c && !s) return fallback
  if (!c) return s
  if (!s) return c

  if (c.toLowerCase() === s.toLowerCase()) {
    return c
  }

  if (s.toLowerCase().startsWith(c.toLowerCase())) {
    s = s
      .slice(c.length)
      .replace(/^[\s\-:]+/, '')
      .trim()
    return s ? `${c} - ${s}` : c
  }

  if (c.toLowerCase().startsWith(s.toLowerCase())) {
    const rest = c
      .slice(s.length)
      .replace(/^[\s\-:]+/, '')
      .trim()
    return rest ? `${s} - ${rest}` : s
  }

  return `${c} - ${s}`
}

const DayDetailTabsSection: FC<DayDetailTabsSectionProps> = ({
  dayDetail,
  dayDetailTab,
  onChangeTab,
  isNutritionist,
  canAccessDiet,
  canAccessWorkout,
  canAccessYoga,
  canAccessMeditation,
  onEditWorkoutPlan,
  onEditYogaPlan,
  onEditMeditationPlan,
  subscriptionId: parentSubscriptionId,
  userId: parentUserId,
  refreshDayDetail,
  isActionablePackage = true,
  workoutsById,
  subcategoryParentMap,
  yogasById,
  yogaSubcategoryParentMap,
}) => {
  const loginRole = useAuthStore((s: any) => s.roleData?.name?.toLowerCase?.())
  const isSuperOrAdmin = loginRole === 'superadmin' || loginRole === 'admin'
  const isNutritionistRole = loginRole === 'nutritionist' || isNutritionist
  const isPhysio = loginRole === 'physiotherapist' || loginRole === 'physio'
  const isYogist =
    loginRole === 'yogist' ||
    loginRole === 'yoga_trainer' ||
    loginRole === 'yoga'

  const effectiveCanAccessDiet =
    canAccessDiet ?? (isSuperOrAdmin || isNutritionistRole)
  const effectiveCanAccessWorkout =
    canAccessWorkout ?? (isSuperOrAdmin || isPhysio)
  const effectiveCanAccessYoga =
    canAccessYoga ?? (isSuperOrAdmin || isYogist || isNutritionistRole)
  const effectiveCanAccessMeditation =
    canAccessMeditation ?? (isSuperOrAdmin || isNutritionistRole || isYogist)
  const [dayDietEditorOpen, setDayDietEditorOpen] = useState(false)
  const [mealTimeEditOpen, setMealTimeEditOpen] = useState(false)
  const [selectedMealTiming, setSelectedMealTiming] = useState<any>(null)
  const [expandedDietItems, setExpandedDietItems] = useState<
    Record<string, boolean>
  >({})
  const toggleDietItemDetails = (id: string) => {
    setExpandedDietItems((prev) => ({
      ...prev,
      [id]: !prev[id],
    }))
  }

  const { enqueueSnackbar } = useSnackbarManager()

  const subscriptionId =
    parentSubscriptionId ??
    dayDetail?.subscription_id ??
    dayDetail?.subscription?.id ??
    dayDetail?.subscriptionId ??
    null

  const userId =
    parentUserId ??
    dayDetail?.user_id ??
    dayDetail?.user?.id ??
    dayDetail?.subscription?.user_id ??
    selectedMealTiming?.user_id ??
    null

  // ── Workout & Yoga Player State ──
  const [localProgressMap, setLocalProgressMap] = useState<
    Record<string, ExerciseProgress>
  >({})
  const [playerModalOpen, setPlayerModalOpen] = useState(false)
  const [activePlayerExercises, setActivePlayerExercises] = useState<
    WorkoutExerciseItem[]
  >([])
  const [activePlayerIndex, setActivePlayerIndex] = useState(0)
  const [isPlayerWorkoutMode, setIsPlayerWorkoutMode] = useState(false)

  const isToday = useMemo(() => {
    return isCurrentDay(dayDetail?.date)
  }, [dayDetail?.date])

  useEffect(() => {
    if (dayDetail?.date) {
      const loaded = loadLocalProgress(userId, dayDetail.date)
      setLocalProgressMap(loaded)
    }
  }, [userId, dayDetail?.date])

  const mealTimeForm = useForm<{ time: string; meal_time: string }>({
    mode: 'onChange',
    reValidateMode: 'onChange',
    defaultValues: { time: '', meal_time: '' },
  })

  const { mutate: updateUserMealTimingMutate, isLoading: isUpdatingMealTime } =
    useUpdateUserMealTiming(async () => {
      setMealTimeEditOpen(false)
      setSelectedMealTiming(null)
      try {
        await refreshDayDetail?.()
      } catch (err) {
        console.error(
          'Failed to refresh day detail after meal time update',
          err
        )
      }
    })

  const openMealTimeEdit = (meal: any) => {
    setSelectedMealTiming(meal)
    const time24 = meal?.meal_time_time
      ? moment(meal.meal_time_time, [
          'hh:mm A',
          'h:mm A',
          'HH:mm:ss',
          'HH:mm',
        ]).format('HH:mm:ss')
      : ''

    mealTimeForm.reset({
      time: time24,
      meal_time: meal?.meal_time || '',
    })
    setMealTimeEditOpen(true)
  }

  const closeMealTimeEdit = () => {
    setMealTimeEditOpen(false)
    setSelectedMealTiming(null)
  }

  const templateName = dayDetail?.subscription?.diet_plan_template_name?.trim()
  const templateId =
    dayDetail?.subscription?.diet_plan_template_id ??
    dayDetail?.diet_plan_template_id ??
    dayDetail?.subscription?.diet_plan_template?.id ??
    null

  const selectedDayDate =
    dayDetail?.date ?? dayDetail?.day_date ?? dayDetail?.dayDate ?? null

  const isCompleted = useMemo(() => {
    const status = String(dayDetail?.status || '').toLowerCase()
    return status === 'completed' || status === 'over'
  }, [dayDetail?.status])

  const isFrozen = useMemo(() => {
    return Boolean(
      dayDetail?.freeze ||
        dayDetail?.is_frozen ||
        dayDetail?.frozen ||
        dayDetail?.subscription?.freeze ||
        String(dayDetail?.status || '').toLowerCase() === 'freeze' ||
        String(dayDetail?.status || '').toLowerCase() === 'frozen'
    )
  }, [dayDetail])

  const isCurrentOrFutureDay = useMemo(() => {
    const dateSource =
      dayDetail?.date ?? dayDetail?.day_date ?? dayDetail?.dayDate ?? null
    if (!dateSource) return true
    const parsed = moment(dateSource)
    if (!parsed.isValid()) return true
    return parsed.startOf('day').isSameOrAfter(moment().startOf('day'))
  }, [dayDetail?.date, dayDetail?.day_date, dayDetail?.dayDate])

  const canEditDay = useMemo(() => {
    if (!isActionablePackage) return false
    if (isCompleted || isFrozen) return false
    return isCurrentOrFutureDay
  }, [isActionablePackage, isCompleted, isFrozen, isCurrentOrFutureDay])

  const canAssignTemplate = useMemo(() => {
    if (!isActionablePackage) return false
    if (isCompleted || isFrozen) return false
    return isCurrentOrFutureDay
  }, [isActionablePackage, isCompleted, isFrozen, isCurrentOrFutureDay])

  const tabsData = useMemo(() => {
    const list: { label: string; id: string }[] = []
    if (effectiveCanAccessDiet) {
      list.push({ label: 'Diet', id: 'diet' })
    }
    if (effectiveCanAccessWorkout) {
      list.push({ label: 'Workout', id: 'workout' })
    }
    if (effectiveCanAccessYoga) {
      list.push({ label: 'Yoga', id: 'yoga' })
    }
    if (effectiveCanAccessMeditation) {
      list.push({ label: 'Meditation', id: 'meditation' })
    }
    return list
  }, [
    effectiveCanAccessDiet,
    effectiveCanAccessWorkout,
    effectiveCanAccessYoga,
    effectiveCanAccessMeditation,
  ])

  useEffect(() => {
    const validTabIds = tabsData.map((t) => t.id)
    if (validTabIds.length > 0 && !validTabIds.includes(dayDetailTab)) {
      onChangeTab(validTabIds[0])
    }
  }, [tabsData, dayDetailTab, onChangeTab])

  const sortedDietPlans = useMemo(() => {
    if (!Array.isArray(dayDetail?.diet_plans)) return []
    return [...dayDetail.diet_plans].sort((a: any, b: any) => {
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
    })
  }, [dayDetail?.diet_plans])

  return (
    <>
      {!isActionablePackage && (
        <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900 flex items-center gap-2 shadow-2xs">
          <span className="shrink-0">⚠️</span>
          <span>
            Client is deactivated or package is inactive. Plan modifications and
            template updates are restricted.
          </span>
        </div>
      )}
      <div className="allow-tab-overflow">
        <TabContainer
          data={tabsData}
          activeTab={dayDetailTab}
          onClick={(item) => onChangeTab(String(item.id))}
        >
          {effectiveCanAccessDiet && (
            <Tab id="diet">
              <DietTemplateAssign
                subscriptionId={subscriptionId}
                currentName={
                  dayDetail?.diet_template?.name ||
                  dayDetail?.subscription?.diet_plan_template_name ||
                  dayDetail?.subscription?.diet_template_name ||
                  templateName
                }
                currentTemplateId={
                  dayDetail?.diet_template?.id ||
                  dayDetail?.subscription?.diet_plan_template_id ||
                  dayDetail?.diet_plan_template_id ||
                  templateId
                }
                selectedDayDate={selectedDayDate}
                readOnly={!canAssignTemplate}
                onAssigned={refreshDayDetail as any}
              />
              <div>
                {/* ================= DAY PLAN HEADER ================= */}
                <div className="border border-gray-200/80 rounded-xl p-3 bg-white mb-3 shadow-xs">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-gray-800">
                        Diet Plan
                      </div>
                      <div className="text-xs text-gray-600 mt-1 flex items-center gap-2 flex-wrap">
                        <span className="bg-blue-50 text-blue-700 border border-blue-200/80 px-2 py-0.5 rounded-md font-medium text-[11px]">
                          Proposed: {dayDetail?.total_proposed_calories ?? '--'}{' '}
                          kcal
                        </span>
                        <span className="bg-emerald-50 text-emerald-700 border border-emerald-200/80 px-2 py-0.5 rounded-md font-medium text-[11px]">
                          Consumed: {dayDetail?.total_consumed_calories ?? 0}{' '}
                          kcal
                        </span>
                      </div>
                    </div>
                    {canEditDay && effectiveCanAccessDiet && (
                      <button
                        type="button"
                        onClick={() => setDayDietEditorOpen(true)}
                        className="px-3 py-1.5 text-xs border rounded-lg btn-primary flex items-center gap-1 font-medium shadow-xs"
                      >
                        <Icons name="edit" className="w-3.5 h-3.5" />
                        <span>Update Day</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* ================= MEALS ================= */}
                {Array.isArray(sortedDietPlans) &&
                sortedDietPlans.length > 0 ? (
                  <div className=" mt-3">
                    {sortedDietPlans.map((d: any) => {
                      const isPastDate = moment(
                        dayDetail?.date || selectedDayDate
                      ).isBefore(moment(), 'day')
                      const totalItems = d?.items?.length || 0
                      const completedItems =
                        d?.item_statuses?.completed_item_ids?.length || 0
                      const explicitMissedCount = Array.isArray(d?.items)
                        ? d.items.filter(
                            (it: any) =>
                              String(
                                it?.actions?.status || ''
                              ).toLowerCase() === 'missed'
                          ).length
                        : 0
                      const rawMissed =
                        d?.item_statuses?.not_taken_mandatory_item_ids
                          ?.length || 0
                      const missedItems = isPastDate
                        ? rawMissed
                        : explicitMissedCount

                      const progress =
                        totalItems > 0 ? (completedItems / totalItems) * 100 : 0

                      return (
                        <div
                          key={`${d?.id}-${d?.sequence_number}`}
                          className="bg-white rounded-xl shadow-sm px-4 py-3"
                        >
                          {/* ---------- Meal Header ---------- */}
                          <div className="flex items-start justify-between">
                            <div className="flex-1">
                              <div className="flex items-center gap-2">
                                <div className="text-lg font-semibold text-gray-800">
                                  {d.meal_time} - {d.meal_time_time}
                                </div>
                                {isActionablePackage && (
                                  <button
                                    type="button"
                                    className="p-0"
                                    onClick={() => openMealTimeEdit(d)}
                                    aria-label="Edit meal time"
                                  >
                                    <Icons
                                      name="fab-edit"
                                      className="w-4 h-4 text-[#60A5FA]"
                                    />
                                  </button>
                                )}
                              </div>
                              {d?.notes && (
                                <div className="text-[10px] text-gray-500 mt-1">
                                  Notes: {d.notes}
                                </div>
                              )}
                            </div>

                            <div className="text-right">
                              <div className="text-sm font-semibold text-gray-700">
                                {(() => {
                                  const totalConsumedCalories =
                                    d?.items?.reduce(
                                      (sum: number, item: any) =>
                                        sum +
                                        (item?.actions?.consumed_calories || 0),
                                      0
                                    ) || 0
                                  const otherConsumedCalories =
                                    d?.other_consumed_items?.reduce(
                                      (sum: number, item: any) =>
                                        sum + (item?.consumed_calories || 0),
                                      0
                                    ) || 0
                                  const totalCalories =
                                    totalConsumedCalories +
                                    otherConsumedCalories
                                  return totalCalories > 0
                                    ? `${totalCalories} kcal`
                                    : `${d?.calories ?? '--'} kcal`
                                })()}
                              </div>
                              <div className="text-[10px] text-gray-500">
                                {completedItems}/{totalItems} completed
                                {missedItems > 0 && (
                                  <span className="text-red-500 ml-1">
                                    • {missedItems} missed
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* ---------- Progress Bar ---------- */}
                          {totalItems > 0 && (
                            <div className="relative w-full  bg-gray-200 rounded-full mt-2">
                              {/* Progress fill */}
                              <div
                                className="h-full bg-green-500 rounded-full transition-all duration-500"
                                style={{ width: `${progress}%` }}
                              />
                            </div>
                          )}

                          {/* ---------- Items ---------- */}
                          {Array.isArray(d?.items) && d.items.length > 0 ? (
                            (() => {
                              const groupedEntries = groupDietPlanItems(d.items)
                              const singleEntries = groupedEntries.filter(
                                (entry) => entry.type !== 'combination'
                              )
                              const combinationEntries = groupedEntries.filter(
                                (entry) => entry.type === 'combination'
                              )

                              const renderDietItemCard = (
                                it: any,
                                variant: 'single' | 'combo-item' = 'single'
                              ) => {
                                const itemStatus = String(
                                  it?.actions?.status || ''
                                ).toLowerCase()

                                const statusColor =
                                  itemStatus === 'completed'
                                    ? 'border-l-green-500'
                                    : itemStatus === 'missed' ||
                                        itemStatus === 'failed'
                                      ? 'border-l-red-500'
                                      : itemStatus === 'in_progress'
                                        ? 'border-l-amber-500'
                                        : variant === 'single'
                                          ? 'border-l-sky-500'
                                          : 'border-l-purple-400'

                                const cardTone =
                                  variant === 'single'
                                    ? 'border border-sky-200 bg-white shadow-sm'
                                    : 'border border-purple-200/80 bg-purple-50/40'

                                const reqRaw = String(
                                  it?.requirement || ''
                                ).toLowerCase()
                                const isMandatory = reqRaw === 'mandatory'

                                const dietItemKey = `${d?.id}-${it?.id}`
                                const isExpanded =
                                  !!expandedDietItems[dietItemKey]

                                return (
                                  <div
                                    key={it?.id}
                                    className={`${cardTone} border-l-4 ${statusColor} rounded-lg px-3 py-2 group relative`}
                                  >
                                    {/* Item Header */}
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="text-[11px] font-semibold text-gray-800">
                                        {formatMealName(it?.meal_name)}
                                      </div>

                                      <div className="flex items-center gap-1.5 shrink-0">
                                        {it?.requirement && (
                                          <span
                                            className={`px-1.5 py-0.5 rounded-full text-[9px] font-semibold border ${
                                              isMandatory
                                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                                : 'bg-amber-100 text-amber-800 border-amber-200'
                                            }`}
                                          >
                                            {formatMealName(it.requirement)}
                                          </span>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() =>
                                            toggleDietItemDetails(dietItemKey)
                                          }
                                          className="text-[10px] text-primary"
                                        >
                                          {/* {isExpanded ? 'Hide' : 'Details'} */}
                                        </button>
                                      </div>
                                    </div>

                                    {/* Planned Info - Only show when collapsed */}
                                    {!isExpanded && (
                                      <div className="mt-1.5 text-[10px] text-gray-600">
                                        <span className="font-medium text-gray-700">
                                          Planned:
                                        </span>{' '}
                                        {it?.quantity} x {it?.serving_unit}
                                        {it?.serving_quantity &&
                                          it?.serving_quantity !==
                                            it?.quantity &&
                                          ` (${it?.serving_quantity} per serving)`}
                                      </div>
                                    )}

                                    {/* Hover Content - Always Visible on Hover */}
                                    <div className="absolute left-0 right-0 top-full mt-1 z-50 opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none">
                                      <div className="bg-white border border-gray-200 rounded-lg shadow-lg p-3 text-[10px] text-gray-600 space-y-1">
                                        {it?.per_serving && (
                                          <div className="bg-blue-50 border border-blue-200 rounded p-2">
                                            <div className="font-medium text-blue-800 mb-1">
                                              Per Serving Nutrition:
                                            </div>
                                            <div className="grid grid-cols-2 gap-1">
                                              <div>
                                                Calories:{' '}
                                                {it.per_serving.calories ??
                                                  '--'}{' '}
                                                kcal
                                              </div>
                                              <div>
                                                Protein:{' '}
                                                {it.per_serving.protein ?? '--'}
                                                g
                                              </div>
                                              <div>
                                                Carbs:{' '}
                                                {it.per_serving.carbs ?? '--'}g
                                              </div>
                                              <div>
                                                Fat:{' '}
                                                {it.per_serving.fat ?? '--'}g
                                              </div>
                                              {it.per_serving.fiber && (
                                                <div className="col-span-2">
                                                  Fiber: {it.per_serving.fiber}g
                                                </div>
                                              )}
                                            </div>
                                          </div>
                                        )}

                                        {it?.actions?.consumed_quantity && (
                                          <div className="bg-emerald-50 border border-emerald-200 rounded p-2">
                                            <div className="font-medium text-emerald-800 mb-1">
                                              Consumed:
                                            </div>
                                            <div>
                                              Quantity:{' '}
                                              {it.actions.consumed_quantity}{' '}
                                              {it?.serving_unit}
                                            </div>
                                            {it.actions.consumed_calories !==
                                              undefined && (
                                              <div>
                                                Calories:{' '}
                                                {it.actions.consumed_calories}{' '}
                                                kcal
                                              </div>
                                            )}
                                            {it.actions.consumed_macros && (
                                              <div className="grid grid-cols-2 gap-1 mt-1">
                                                <div>
                                                  Protein:{' '}
                                                  {it.actions.consumed_macros
                                                    .protein ?? '--'}
                                                  g
                                                </div>
                                                <div>
                                                  Carbs:{' '}
                                                  {it.actions.consumed_macros
                                                    .carbs ?? '--'}
                                                  g
                                                </div>
                                                <div>
                                                  Fat:{' '}
                                                  {it.actions.consumed_macros
                                                    .fat ?? '--'}
                                                  g
                                                </div>
                                                {it.actions.consumed_macros
                                                  .fiber && (
                                                  <div className="col-span-2">
                                                    Fiber:{' '}
                                                    {
                                                      it.actions.consumed_macros
                                                        .fiber
                                                    }
                                                    g
                                                  </div>
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        )}

                                        {it?.actions?.status && (
                                          <div className="text-[9px] text-gray-500">
                                            <span className="font-medium">
                                              Status:
                                            </span>{' '}
                                            <span
                                              className={`capitalize ${
                                                it.actions.status ===
                                                'completed'
                                                  ? 'text-green-600'
                                                  : it.actions.status ===
                                                        'missed' ||
                                                      it.actions.status ===
                                                        'failed'
                                                    ? 'text-red-600'
                                                    : it.actions.status ===
                                                        'in_progress'
                                                      ? 'text-amber-600'
                                                      : 'text-gray-600'
                                              }`}
                                            >
                                              {it.actions.status.replace(
                                                /_/g,
                                                ' '
                                              )}
                                            </span>
                                            {it?.actions?.completed_at && (
                                              <span className="ml-2">
                                                at{' '}
                                                {new Date(
                                                  it.actions.completed_at
                                                ).toLocaleTimeString([], {
                                                  hour: '2-digit',
                                                  minute: '2-digit',
                                                })}
                                              </span>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    {/* Expanded Content - Only when Details button is clicked */}
                                    {isExpanded && (
                                      <div className="mt-2 text-[10px] text-gray-600 space-y-1">
                                        <div>
                                          <span className="font-medium">
                                            Requirement:
                                          </span>{' '}
                                          {it?.requirement
                                            ? formatMealName(it.requirement)
                                            : '--'}
                                        </div>

                                        <div>
                                          <span className="font-medium">
                                            Planned:
                                          </span>{' '}
                                          {it?.quantity} x {it?.serving_unit}
                                          {it?.serving_quantity &&
                                            it?.serving_quantity !==
                                              it?.quantity &&
                                            ` (${it?.serving_quantity} per serving)`}
                                        </div>

                                        {it?.actions?.status && (
                                          <div className="text-[9px] text-gray-500">
                                            <span className="font-medium">
                                              Status:
                                            </span>{' '}
                                            <span
                                              className={`capitalize ${
                                                it.actions.status ===
                                                'completed'
                                                  ? 'text-green-600'
                                                  : it.actions.status ===
                                                        'missed' ||
                                                      it.actions.status ===
                                                        'failed'
                                                    ? 'text-red-600'
                                                    : it.actions.status ===
                                                        'in_progress'
                                                      ? 'text-amber-600'
                                                      : 'text-gray-600'
                                              }`}
                                            >
                                              {it.actions.status.replace(
                                                /_/g,
                                                ' '
                                              )}
                                            </span>
                                            {it?.actions?.completed_at && (
                                              <span className="ml-2">
                                                at{' '}
                                                {new Date(
                                                  it.actions.completed_at
                                                ).toLocaleTimeString([], {
                                                  hour: '2-digit',
                                                  minute: '2-digit',
                                                })}
                                              </span>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                )
                              }

                              return (
                                <div className="mt-3 space-y-3">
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

                                      <div className="space-y-2">
                                        {singleEntries.map((entry: any) =>
                                          renderDietItemCard(
                                            entry.item,
                                            'single'
                                          )
                                        )}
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

                                      <div className="space-y-2.5">
                                        {combinationEntries.map(
                                          (entry: any, comboIdx: number) => (
                                            <div
                                              key={entry.key}
                                              className="rounded-lg border border-purple-300 border-l-4 border-l-purple-600 bg-white p-2.5 shadow-sm space-y-2"
                                            >
                                              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-purple-100 text-[10px]">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                  <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 font-semibold border border-purple-300 shrink-0">
                                                    Combo #{comboIdx + 1}
                                                  </span>
                                                  <span className="font-semibold text-purple-950 truncate">
                                                    {getComboDisplayLabel(
                                                      entry.items,
                                                      entry.name
                                                    )}
                                                  </span>
                                                </div>
                                                <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 font-semibold whitespace-nowrap shrink-0">
                                                  {Math.round(
                                                    entry.totals.calories
                                                  )}{' '}
                                                  kcal
                                                </span>
                                              </div>
                                              <div className="space-y-1">
                                                {entry.items.map(
                                                  (it: any, idx: number) => (
                                                    <Fragment
                                                      key={
                                                        it?.id ??
                                                        `${entry.key}-${idx}`
                                                      }
                                                    >
                                                      {idx > 0 && (
                                                        <div className="flex justify-center py-0.5">
                                                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-purple-200 text-purple-800 border border-purple-300 text-[10px] font-bold">
                                                            +
                                                          </span>
                                                        </div>
                                                      )}
                                                      {renderDietItemCard(
                                                        it,
                                                        'combo-item'
                                                      )}
                                                    </Fragment>
                                                  )
                                                )}
                                              </div>
                                            </div>
                                          )
                                        )}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )
                            })()
                          ) : (
                            <div className="mt-4 text-sm text-gray-400 italic">
                              No items defined for this meal.
                            </div>
                          )}

                          {/* ---------- Other Consumed ---------- */}
                          {Array.isArray(d?.other_consumed_items) &&
                            d.other_consumed_items.length > 0 && (
                              <div className="mt-3 border-t pt-2">
                                <div className="text-[10px] font-semibold text-orange-600 mb-2 uppercase">
                                  Other Items Consumed
                                </div>

                                <div className="space-y-2">
                                  {d.other_consumed_items.map((extra: any) => {
                                    const extraKey = `extra-${extra?.id}`
                                    const isExtraExpanded =
                                      !!expandedDietItems[extraKey]

                                    return (
                                      <div
                                        key={extra?.id}
                                        className="bg-orange-50 border border-orange-200 rounded-lg p-2 group relative"
                                      >
                                        <div className="flex items-start justify-between mb-1">
                                          <div className="font-medium text-orange-800">
                                            {formatMealName(extra?.meal_name)}
                                          </div>
                                          <div className="text-[9px] text-orange-600">
                                            {extra?.meal_time}
                                          </div>
                                        </div>

                                        {/* Consumed Info - Only show when collapsed */}
                                        {!isExtraExpanded && (
                                          <div className="text-[10px] text-gray-700 space-y-1">
                                            <div>
                                              <span className="font-medium">
                                                Consumed:
                                              </span>{' '}
                                              {extra?.consumed_quantity ??
                                                extra?.quantity ??
                                                '--'}{' '}
                                              {extra?.serving_unit}
                                            </div>

                                            {extra?.consumed_calories !==
                                              undefined && (
                                              <div>
                                                <span className="font-medium">
                                                  Calories:
                                                </span>{' '}
                                                {extra.consumed_calories} kcal
                                              </div>
                                            )}
                                          </div>
                                        )}

                                        {/* Hover Content - Always Visible on Hover */}
                                        <div className="absolute left-0 right-0 top-full mt-1 z-50 opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none">
                                          <div className="bg-white border border-gray-200 rounded-lg shadow-lg p-3 text-[10px] text-gray-600 space-y-1">
                                            {extra?.per_serving && (
                                              <div className="bg-orange-100 rounded p-1 mt-1">
                                                <div className="font-medium text-orange-800 mb-1">
                                                  Per Serving:
                                                </div>
                                                <div className="grid grid-cols-2 gap-1 text-[9px]">
                                                  <div>
                                                    Calories:{' '}
                                                    {extra.per_serving
                                                      .calories ?? '--'}{' '}
                                                    kcal
                                                  </div>
                                                  <div>
                                                    Protein:{' '}
                                                    {extra.per_serving
                                                      .protein ?? '--'}
                                                    g
                                                  </div>
                                                  <div>
                                                    Carbs:{' '}
                                                    {extra.per_serving.carbs ??
                                                      '--'}
                                                    g
                                                  </div>
                                                  <div>
                                                    Fat:{' '}
                                                    {extra.per_serving.fat ??
                                                      '--'}
                                                    g
                                                  </div>
                                                  {extra.per_serving.fiber && (
                                                    <div className="col-span-2">
                                                      Fiber:{' '}
                                                      {extra.per_serving.fiber}g
                                                    </div>
                                                  )}
                                                </div>
                                              </div>
                                            )}

                                            {extra?.consumed_macros && (
                                              <div className="bg-emerald-50 border border-emerald-200 rounded p-1 mt-1">
                                                <div className="font-medium text-emerald-800 mb-1">
                                                  Consumed Macros:
                                                </div>
                                                <div className="grid grid-cols-2 gap-1 text-[9px]">
                                                  <div>
                                                    Protein:{' '}
                                                    {extra.consumed_macros
                                                      .protein ?? '--'}
                                                    g
                                                  </div>
                                                  <div>
                                                    Carbs:{' '}
                                                    {extra.consumed_macros
                                                      .carbs ?? '--'}
                                                    g
                                                  </div>
                                                  <div>
                                                    Fat:{' '}
                                                    {extra.consumed_macros
                                                      .fat ?? '--'}
                                                    g
                                                  </div>
                                                  {extra.consumed_macros
                                                    .fiber && (
                                                    <div className="col-span-2">
                                                      Fiber:{' '}
                                                      {
                                                        extra.consumed_macros
                                                          .fiber
                                                      }
                                                      g
                                                    </div>
                                                  )}
                                                </div>
                                              </div>
                                            )}

                                            {extra?.actions?.status && (
                                              <div className="text-[9px] text-gray-500">
                                                <span className="font-medium">
                                                  Status:
                                                </span>{' '}
                                                <span
                                                  className={`capitalize ${
                                                    extra.actions.status ===
                                                    'completed'
                                                      ? 'text-green-600'
                                                      : extra.actions.status ===
                                                            'missed' ||
                                                          extra.actions
                                                            .status === 'failed'
                                                        ? 'text-red-600'
                                                        : extra.actions
                                                              .status ===
                                                            'in_progress'
                                                          ? 'text-amber-600'
                                                          : 'text-gray-600'
                                                  }`}
                                                >
                                                  {extra.actions.status.replace(
                                                    /_/g,
                                                    ' '
                                                  )}
                                                </span>
                                                {extra?.actions
                                                  ?.completed_at && (
                                                  <span className="ml-1">
                                                    at{' '}
                                                    {new Date(
                                                      extra.actions.completed_at
                                                    ).toLocaleTimeString([], {
                                                      hour: '2-digit',
                                                      minute: '2-digit',
                                                    })}
                                                  </span>
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    )
                                  })}
                                </div>
                              </div>
                            )}
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="mt-6 text-sm text-gray-400 text-center">
                    No diet plans available.
                  </div>
                )}
              </div>
            </Tab>
          )}

          {effectiveCanAccessWorkout && (
            <Tab id="workout">
              <WorkoutTemplateAssign
                subscriptionId={subscriptionId}
                currentName={
                  dayDetail?.workout_template?.name ||
                  dayDetail?.subscription?.workout_template_name
                }
                currentTemplateId={
                  dayDetail?.workout_template?.id ||
                  dayDetail?.subscription?.workout_template_id
                }
                selectedDayDate={selectedDayDate}
                readOnly={!canAssignTemplate}
                onAssigned={refreshDayDetail as any}
              />
              <div>
                {/* ── Workout Plan Header Card ── */}
                {(() => {
                  const exs: any[] = Array.isArray(
                    dayDetail?.workout_plan?.exercises
                  )
                    ? dayDetail.workout_plan.exercises
                    : []
                  const totalCount = exs.length
                  const doneCount = exs.filter((e: any) =>
                    isExerciseCompleted(
                      e?.actions,
                      localProgressMap[String(e?.id)]
                    )
                  ).length
                  const inProgressCount = exs.filter((e: any) => {
                    const isDone = isExerciseCompleted(e?.actions)
                    if (isDone) return false
                    return (
                      String(e?.actions?.status || '').toLowerCase() ===
                      'in_progress'
                    )
                  }).length
                  const progressPct =
                    totalCount > 0
                      ? Math.round((doneCount / totalCount) * 100)
                      : 0

                  const totalEstMinutes = exs.reduce((sum: number, e: any) => {
                    const dur =
                      e?.duration_minutes ??
                      e?.workout?.duration_minutes ??
                      (typeof e?.actions?.duration_seconds === 'number'
                        ? e.actions.duration_seconds / 60
                        : 0)
                    return sum + (Number(dur) || 0)
                  }, 0)

                  return (
                    <div className="bg-white border border-gray-200/80 rounded-xl p-3.5 mb-3 shadow-xs">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <div className="text-sm font-bold text-gray-800">
                              {dayDetail?.workout_plan?.title || 'Workout Plan'}
                            </div>
                            {totalCount > 0 && (
                              <span
                                className={`text-[10px] font-semibold border px-2 py-0.5 rounded-full ${
                                  progressPct === 100
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : progressPct > 0
                                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                                      : 'bg-gray-50 text-gray-600 border-gray-200'
                                }`}
                              >
                                {doneCount}/{totalCount} Completed (
                                {progressPct}%)
                              </span>
                            )}
                          </div>
                          {dayDetail?.workout_plan?.description && (
                            <div className="text-[11px] text-gray-500 mt-0.5 line-clamp-2">
                              {dayDetail.workout_plan.description}
                            </div>
                          )}
                          <div className="text-xs text-gray-600 mt-2 flex items-center gap-2 flex-wrap">
                            <span className="bg-slate-50 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-md font-medium text-[11px]">
                              🏋️ {totalCount}{' '}
                              {totalCount === 1 ? 'Exercise' : 'Exercises'}
                            </span>
                            {totalEstMinutes > 0 && (
                              <span className="bg-teal-50 text-teal-700 border border-teal-200/80 px-2 py-0.5 rounded-md font-medium text-[11px]">
                                ⏱ Est. {totalEstMinutes.toFixed(1)} mins
                              </span>
                            )}
                            {inProgressCount > 0 && (
                              <span className="bg-amber-50 text-amber-700 border border-amber-200/80 px-2 py-0.5 rounded-md font-medium text-[11px]">
                                ⏳ {inProgressCount} in progress
                              </span>
                            )}
                          </div>
                        </div>

                        {canEditDay && effectiveCanAccessWorkout && (
                          <button
                            type="button"
                            className="px-3 py-1.5 text-xs border rounded-lg btn-primary flex items-center gap-1 font-medium shadow-xs shrink-0"
                            onClick={onEditWorkoutPlan}
                          >
                            <Icons name="edit" className="w-3.5 h-3.5" />
                            <span>Update Day</span>
                          </button>
                        )}
                      </div>

                      {/* Plan-level progress bar */}
                      {totalCount > 0 && (
                        <div className="mt-2.5">
                          <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${progressPct}%`,
                                background:
                                  progressPct === 100
                                    ? '#22c55e'
                                    : progressPct > 50
                                      ? 'linear-gradient(90deg, #3b82f6, #06b6d4)'
                                      : progressPct > 0
                                        ? '#f59e0b'
                                        : '#e2e8f0',
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })()}

                {/* ── Exercises Grouped by Category & Subcategory ── */}
                {dayDetail?.workout_plan ? (
                  (() => {
                    const exs: any[] = Array.isArray(
                      dayDetail.workout_plan.exercises
                    )
                      ? dayDetail.workout_plan.exercises
                      : []

                    if (exs.length === 0)
                      return (
                        <div className="text-xs text-gray-400 text-center py-8">
                          No exercises assigned.
                        </div>
                      )

                    // Helper to extract full metadata
                    const getWorkoutMeta = (ex: any) => {
                      const workoutId =
                        ex?.workout_id || ex?.workout?.id || ex?.id
                      const canonical = workoutsById?.get(String(workoutId))
                      const subId =
                        ex?.category?.id ??
                        ex?.subcategory_id ??
                        ex?.subcategory?.id ??
                        ex?.category_id ??
                        ex?.workout?.subcategory_id ??
                        ex?.workout?.category?.id ??
                        canonical?.category?.id ??
                        canonical?.subcategory?.id ??
                        canonical?.subcategory_id

                      const subMeta =
                        subId != null && subcategoryParentMap
                          ? subcategoryParentMap[String(subId)]
                          : undefined

                      const catName = toTitleCase(
                        subMeta?.categoryName ??
                          canonical?.category?.main_category?.name ??
                          canonical?.category?.parent?.name ??
                          canonical?.category_name ??
                          canonical?.category?.name ??
                          ex?.category?.main_category?.name ??
                          ex?.category?.parent?.name ??
                          ex?.workout?.category?.main_category?.name ??
                          ex?.workout?.category?.parent?.name ??
                          ex?.workout?.category_name ??
                          ex?.category?.main_category_name ??
                          ex?.main_category_name ??
                          ex?.category_name ??
                          (typeof ex?.category === 'string'
                            ? ex.category
                            : '') ??
                          ''
                      )

                      const subName = toTitleCase(
                        subMeta?.subcategoryName ??
                          canonical?.subcategory?.name ??
                          canonical?.subcategory_name ??
                          ex?.subcategory?.name ??
                          ex?.subcategory_name ??
                          ex?.workout?.subcategory?.name ??
                          ex?.workout?.subcategory_name ??
                          (subMeta?.label &&
                          catName &&
                          subMeta.label
                            .toLowerCase()
                            .startsWith(catName.toLowerCase())
                            ? subMeta.label
                                .slice(catName.length)
                                .replace(/^[\s\-:]+/, '')
                            : subMeta?.label) ??
                          (typeof ex?.subcategory === 'string'
                            ? ex.subcategory
                            : '') ??
                          canonical?.category?.name ??
                          ex?.category?.name ??
                          ex?.workout?.category?.name ??
                          ''
                      )

                      const workoutName = toTitleCase(
                        ex?.workout_name ??
                          ex?.workout?.title ??
                          ex?.workout?.name ??
                          canonical?.name ??
                          canonical?.title ??
                          ex?.title ??
                          ex?.name ??
                          '--'
                      )

                      const videoUrl =
                        ex?.video_url ??
                        ex?.workout?.video_url ??
                        canonical?.video_url ??
                        null

                      const reps =
                        ex?.reps ?? ex?.workout?.reps ?? canonical?.reps ?? null
                      const sets =
                        ex?.sets ?? ex?.workout?.sets ?? canonical?.sets ?? null

                      const action = ex?.actions
                      const durationSec =
                        typeof action?.duration_seconds === 'number'
                          ? action.duration_seconds
                          : null

                      const durationMin =
                        ex?.duration_minutes ??
                        ex?.workout?.duration_minutes ??
                        canonical?.duration_minutes ??
                        (durationSec != null
                          ? (durationSec / 60).toFixed(1)
                          : null)

                      const intensity = toTitleCase(
                        ex?.intensity ??
                          ex?.workout?.intensity ??
                          canonical?.intensity ??
                          ex?.difficulty ??
                          canonical?.difficulty ??
                          ''
                      )

                      const exerciseType = toTitleCase(
                        ex?.exercise_type ??
                          ex?.workout?.workout_type ??
                          canonical?.workout_type ??
                          ex?.workout_type ??
                          ''
                      )

                      const thumbnailUrl =
                        ex?.thumbnail_url ??
                        ex?.workout?.thumbnail_url ??
                        canonical?.thumbnail_url ??
                        ex?.thumbnail ??
                        ex?.workout?.thumbnail ??
                        canonical?.thumbnail ??
                        null

                      return {
                        catName,
                        subName,
                        workoutName,
                        videoUrl,
                        thumbnailUrl,
                        reps,
                        sets,
                        durationMin,
                        intensity,
                        exerciseType,
                        action,
                      }
                    }

                    // Group by resolved category & subcategory preserving linear order
                    const grouped: Record<
                      string,
                      {
                        groupKey: string
                        items: { ex: any; linearIndex: number }[]
                      }
                    > = {}

                    exs.forEach((ex: any, linearIndex: number) => {
                      const meta = getWorkoutMeta(ex)
                      const groupKey = formatCategoryGroupTitle(
                        meta.catName,
                        meta.subName,
                        'General Workout'
                      )

                      if (!grouped[groupKey]) {
                        grouped[groupKey] = { groupKey, items: [] }
                      }
                      grouped[groupKey].items.push({ ex, linearIndex })
                    })

                    const groupList = Object.values(grouped)

                    // Helper: identify Extra Activity groups by name convention.
                    const isExtraActivityGroup = (key: string) =>
                      key.toLowerCase().includes('extra')

                    // Build a combined flat list of all NON-extra-activity exercises.
                    // Regular exercises play as one continuous sequence so the player
                    // shows "Workout Complete" only after ALL regular exercises end.
                    // Extra Activities remain isolated in their own per-group list.
                    let _nonExtraLinearIdx = 0
                    const nonExtraFlatItems: WorkoutExerciseItem[] = []
                    const nonExtraIndexMap = new Map<string | number, number>()
                    groupList.forEach(({ groupKey: gk, items: gItems }) => {
                      if (isExtraActivityGroup(gk)) return
                      gItems.forEach(({ ex }) => {
                        const m = getWorkoutMeta(ex)
                        const itemId = ex?.id ?? _nonExtraLinearIdx
                        nonExtraIndexMap.set(String(itemId), _nonExtraLinearIdx)
                        nonExtraFlatItems.push({
                          id: itemId,
                          workoutId:
                            ex?.workout_id || ex?.workout?.id || ex?.id,
                          workoutName: m.workoutName,
                          catName: m.catName,
                          subName: m.subName,
                          videoUrl: m.videoUrl,
                          thumbnailUrl: m.thumbnailUrl,
                          reps: m.reps,
                          sets: m.sets,
                          durationMin: m.durationMin,
                          intensity: m.intensity,
                          exerciseType: m.exerciseType,
                          action: m.action,
                          linearIndex: _nonExtraLinearIdx,
                          rawExercise: ex,
                        })
                        _nonExtraLinearIdx++
                      })
                    })

                    // Curated aesthetic group palettes
                    const groupColors = [
                      {
                        bg: 'bg-violet-50/80',
                        border: 'border-violet-200/80',
                        text: 'text-violet-800',
                        dot: 'bg-violet-500',
                        badge: 'bg-violet-100 text-violet-700',
                      },
                      {
                        bg: 'bg-sky-50/80',
                        border: 'border-sky-200/80',
                        text: 'text-sky-800',
                        dot: 'bg-sky-500',
                        badge: 'bg-sky-100 text-sky-700',
                      },
                      {
                        bg: 'bg-emerald-50/80',
                        border: 'border-emerald-200/80',
                        text: 'text-emerald-800',
                        dot: 'bg-emerald-500',
                        badge: 'bg-emerald-100 text-emerald-700',
                      },
                      {
                        bg: 'bg-amber-50/80',
                        border: 'border-amber-200/80',
                        text: 'text-amber-800',
                        dot: 'bg-amber-500',
                        badge: 'bg-amber-100 text-amber-700',
                      },
                      {
                        bg: 'bg-rose-50/80',
                        border: 'border-rose-200/80',
                        text: 'text-rose-800',
                        dot: 'bg-rose-500',
                        badge: 'bg-rose-100 text-rose-700',
                      },
                      {
                        bg: 'bg-teal-50/80',
                        border: 'border-teal-200/80',
                        text: 'text-teal-800',
                        dot: 'bg-teal-500',
                        badge: 'bg-teal-100 text-teal-700',
                      },
                    ]

                    return (
                      <div className="flex flex-col gap-3">
                        {groupList.map(({ groupKey, items }, gi) => {
                          const col = groupColors[gi % groupColors.length]
                          const groupDone = items.filter(({ ex }) =>
                            isExerciseCompleted(
                              ex?.actions,
                              localProgressMap[String(ex?.id)]
                            )
                          ).length

                          // Build a flat list scoped to this group only so the
                          // player does NOT auto-advance into another category's
                          // exercises (e.g. Extra Activities).
                          const groupFlatItems: WorkoutExerciseItem[] =
                            items.map(({ ex }, itemIdx) => {
                              const m = getWorkoutMeta(ex)
                              return {
                                id: ex?.id ?? itemIdx,
                                workoutId:
                                  ex?.workout_id || ex?.workout?.id || ex?.id,
                                workoutName: m.workoutName,
                                catName: m.catName,
                                subName: m.subName,
                                videoUrl: m.videoUrl,
                                thumbnailUrl: m.thumbnailUrl,
                                reps: m.reps,
                                sets: m.sets,
                                durationMin: m.durationMin,
                                intensity: m.intensity,
                                exerciseType: m.exerciseType,
                                action: m.action,
                                linearIndex: itemIdx,
                                rawExercise: ex,
                              }
                            })

                          return (
                            <div
                              key={groupKey}
                              className={`rounded-xl border ${col.border} overflow-hidden bg-white shadow-xs`}
                            >
                              {/* Group Header */}
                              <div
                                className={`${col.bg} px-3.5 py-2 flex items-center justify-between border-b ${col.border}`}
                              >
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`w-2 h-2 rounded-full ${col.dot} shrink-0 ring-2 ring-white`}
                                  />
                                  <span
                                    className={`text-[12px] font-semibold ${col.text}`}
                                  >
                                    {groupKey}
                                  </span>
                                </div>
                                <span
                                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${col.badge}`}
                                >
                                  {groupDone}/{items.length} completed
                                </span>
                              </div>

                              {/* Exercise Cards with Video Thumbnails */}
                              <div className="divide-y divide-gray-100">
                                {items.map(
                                  ({ ex }: { ex: any }, exIdx: number) => {
                                    const meta = getWorkoutMeta(ex)
                                    const action = meta.action
                                    const progress =
                                      localProgressMap[String(ex?.id)]
                                    const isCompleted = isExerciseCompleted(
                                      action,
                                      progress
                                    )
                                    const backendStatus = String(
                                      action?.status || ''
                                    ).toLowerCase()
                                    const isMissed =
                                      backendStatus === 'missed' ||
                                      backendStatus === 'failed'
                                    const isInProgress =
                                      !isCompleted &&
                                      backendStatus === 'in_progress'
                                    const displayStatus = isCompleted
                                      ? 'completed'
                                      : isMissed
                                        ? backendStatus
                                        : isInProgress
                                          ? 'in_progress'
                                          : backendStatus

                                    const watchPct = isCompleted
                                      ? 100
                                      : action?.video_watch_percentage != null
                                        ? Number(action.video_watch_percentage)
                                        : null

                                    // Locking conditions:
                                    // - Videos can be played only for current day
                                    // - Card with no video_url is locked
                                    // - First exercise available immediately
                                    // - Later exercises unlock only after previous completed
                                    // - Completed exercises remain unlocked even when replayed
                                    const lockState = getExerciseLockState({
                                      dateStr: dayDetail?.date,
                                      isToday,
                                      hasVideoUrl: !!meta.videoUrl,
                                      // exIdx = within-group index; scopes locking to this
                                      // category so Extra Activities do not inherit lock
                                      // state from previous categories.
                                      linearIndex: exIdx,
                                      flatExercises: groupFlatItems,
                                      localProgressMap,
                                    })

                                    // Status pill
                                    const statusPill = isCompleted
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : isMissed
                                        ? 'bg-red-50 text-red-700 border-red-200'
                                        : isInProgress
                                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                                          : displayStatus
                                            ? 'bg-slate-50 text-slate-600 border-slate-200'
                                            : ''

                                    // Status left accent bar
                                    const leftAccent = isCompleted
                                      ? 'border-l-[3px] border-l-emerald-500'
                                      : isMissed
                                        ? 'border-l-[3px] border-l-red-500'
                                        : isInProgress
                                          ? 'border-l-[3px] border-l-amber-500'
                                          : 'border-l-[3px] border-l-gray-300'

                                    return (
                                      <div
                                        key={`${ex?.id}-${exIdx}`}
                                        className={`bg-white px-3.5 py-2.5 ${leftAccent} hover:bg-slate-50/50 transition-colors flex items-start gap-3`}
                                      >
                                        {/* Video Thumbnail (replaces plain text link tab) */}
                                        <ExerciseThumbnail
                                          thumbnailUrl={meta.thumbnailUrl}
                                          videoUrl={meta.videoUrl}
                                          title={meta.workoutName}
                                          durationText={meta.durationMin}
                                          isLocked={lockState.isLocked}
                                          lockReason={lockState.reason}
                                          isCompleted={isCompleted}
                                          onPlay={() => {
                                            if (
                                              isExtraActivityGroup(groupKey)
                                            ) {
                                              // Extra Activities: scope to this group only
                                              // — isolated, no Workout Complete screen.
                                              setActivePlayerExercises(
                                                groupFlatItems
                                              )
                                              setActivePlayerIndex(exIdx)
                                            } else {
                                              // Regular exercise: play through ALL non-extra
                                              // exercises so Workout Complete only appears
                                              // after the last regular exercise finishes.
                                              const nIdx =
                                                nonExtraIndexMap.get(
                                                  String(ex?.id)
                                                ) ?? exIdx
                                              setActivePlayerExercises(
                                                nonExtraFlatItems
                                              )
                                              setActivePlayerIndex(nIdx)
                                            }
                                            setIsPlayerWorkoutMode(false)
                                            setPlayerModalOpen(true)
                                          }}
                                          onLockedClick={(reason) => {
                                            enqueueSnackbar(reason, {
                                              variant: 'info',
                                            })
                                          }}
                                        />

                                        {/* Exercise Details & Badges */}
                                        <div className="flex-1 min-w-0">
                                          {/* Top row: name + status */}
                                          <div className="flex items-start justify-between gap-2">
                                            <div className="flex-1 min-w-0 flex items-center gap-1.5 flex-wrap">
                                              <span className="text-[12px] font-semibold text-gray-800 leading-tight">
                                                {meta.workoutName}
                                              </span>
                                              {meta.exerciseType && (
                                                <span className="text-[9px] bg-slate-100 text-slate-600 border border-slate-200 px-1.5 py-0.2 rounded font-medium">
                                                  {meta.exerciseType}
                                                </span>
                                              )}
                                            </div>
                                            {displayStatus && (
                                              <span
                                                className={`shrink-0 text-[9px] font-semibold border rounded-full px-2 py-0.5 capitalize ${statusPill}`}
                                              >
                                                {isCompleted && '✓ '}
                                                {isInProgress && '⏳ '}
                                                {isMissed && '✕ '}
                                                {displayStatus.replace(
                                                  /_/g,
                                                  ' '
                                                )}
                                              </span>
                                            )}
                                          </div>

                                          {/* Tags row: compact micro-badges */}
                                          <div className="flex flex-wrap items-center gap-1 mt-1.5">
                                            {/* Video watch % */}
                                            {watchPct != null && (
                                              <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/80 rounded px-1.5 py-0.5 shadow-2xs">
                                                👁 {watchPct}% watched
                                              </span>
                                            )}

                                            {/* Reps */}
                                            {meta.reps != null && (
                                              <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold bg-sky-50 text-sky-700 border border-sky-200/80 rounded px-1.5 py-0.5 shadow-2xs">
                                                <span>🔁</span>
                                                <span>{meta.reps} reps</span>
                                              </span>
                                            )}

                                            {/* Sets */}
                                            {meta.sets != null && (
                                              <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold bg-sky-50 text-sky-700 border border-sky-200/80 rounded px-1.5 py-0.5 shadow-2xs">
                                                <span>📦</span>
                                                <span>{meta.sets} sets</span>
                                              </span>
                                            )}

                                            {/* Duration */}
                                            {meta.durationMin != null && (
                                              <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold bg-teal-50 text-teal-700 border border-teal-200/80 rounded px-1.5 py-0.5 shadow-2xs">
                                                <span>⏱</span>
                                                <span>{meta.durationMin}m</span>
                                              </span>
                                            )}

                                            {/* Intensity */}
                                            {meta.intensity && (
                                              <span
                                                className={`inline-flex items-center gap-0.5 text-[9px] font-semibold border rounded px-1.5 py-0.5 shadow-2xs ${
                                                  meta.intensity.toLowerCase() ===
                                                  'high'
                                                    ? 'bg-red-50 text-red-700 border-red-200'
                                                    : meta.intensity.toLowerCase() ===
                                                        'moderate'
                                                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                                                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                }`}
                                              >
                                                <span>⚡</span>
                                                <span>{meta.intensity}</span>
                                              </span>
                                            )}

                                            {/* Completed timestamp */}
                                            {(action?.completed_at ||
                                              progress?.completedAt) && (
                                              <span className="inline-flex items-center gap-0.5 text-[9px] text-gray-500 bg-gray-50 border border-gray-200 rounded px-1.5 py-0.5">
                                                <span className="text-emerald-500 font-bold">
                                                  ✓
                                                </span>
                                                <span>
                                                  {new Date(
                                                    action?.completed_at ||
                                                      progress?.completedAt ||
                                                      ''
                                                  ).toLocaleTimeString([], {
                                                    hour: '2-digit',
                                                    minute: '2-digit',
                                                  })}
                                                </span>
                                              </span>
                                            )}

                                            {/* Notes */}
                                            {action?.notes && (
                                              <span className="inline-flex items-center gap-0.5 text-[9px] text-gray-600 bg-amber-50/60 border border-amber-200/60 rounded px-1.5 py-0.5 italic">
                                                <span>💬</span>
                                                <span>
                                                  &ldquo;{action.notes}&rdquo;
                                                </span>
                                              </span>
                                            )}
                                          </div>

                                          {/* Video watch progress bar */}
                                          {watchPct != null && watchPct > 0 && (
                                            <div className="mt-1.5 h-1 bg-gray-100 rounded-full overflow-hidden">
                                              <div
                                                className="h-full bg-indigo-500 rounded-full transition-all duration-300"
                                                style={{
                                                  width: `${Math.min(
                                                    watchPct,
                                                    100
                                                  )}%`,
                                                }}
                                              />
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    )
                                  }
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )
                  })()
                ) : (
                  <div className="text-xs text-gray-400 text-center py-8">
                    No workout plan assigned.
                  </div>
                )}
              </div>
            </Tab>
          )}

          {effectiveCanAccessYoga && (
            <Tab id="yoga">
              <YogaTemplateAssign
                subscriptionId={subscriptionId}
                currentName={
                  dayDetail?.yoga_template?.name ||
                  dayDetail?.subscription?.yoga_template_name
                }
                currentTemplateId={
                  dayDetail?.yoga_template?.id ||
                  dayDetail?.subscription?.yoga_template_id
                }
                selectedDayDate={selectedDayDate}
                readOnly={!canAssignTemplate}
                onAssigned={refreshDayDetail as any}
              />
              <div>
                {/* ── Yoga Plan Header Card ── */}
                {(() => {
                  const yexs: any[] = Array.isArray(
                    dayDetail?.yoga_plan?.exercises
                  )
                    ? dayDetail.yoga_plan.exercises
                    : Array.isArray(dayDetail?.user_specific_yogas)
                      ? dayDetail.user_specific_yogas
                      : Array.isArray(dayDetail?.yoga_exercises)
                        ? dayDetail.yoga_exercises
                        : []
                  const totalCount = yexs.length
                  const doneCount = yexs.filter((e: any) =>
                    isExerciseCompleted(
                      e?.actions,
                      localProgressMap[String(e?.id)]
                    )
                  ).length
                  const inProgressCount = yexs.filter((e: any) => {
                    const isDone = isExerciseCompleted(e?.actions)
                    if (isDone) return false
                    return (
                      String(e?.actions?.status || '').toLowerCase() ===
                      'in_progress'
                    )
                  }).length
                  const progressPct =
                    totalCount > 0
                      ? Math.round((doneCount / totalCount) * 100)
                      : 0

                  const totalEstMinutes = yexs.reduce((sum: number, e: any) => {
                    const dur =
                      e?.yoga_duration_minutes ??
                      e?.duration_minutes ??
                      (typeof e?.actions?.duration_seconds === 'number'
                        ? e.actions.duration_seconds / 60
                        : 0)
                    return sum + (Number(dur) || 0)
                  }, 0)

                  return (
                    <div className="bg-white border border-gray-200/80 rounded-xl p-3.5 mb-3 shadow-xs">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <div className="text-sm font-bold text-gray-800">
                              {dayDetail?.yoga_plan?.title || 'Yoga Plan'}
                            </div>
                            {totalCount > 0 && (
                              <span
                                className={`text-[10px] font-semibold border px-2 py-0.5 rounded-full ${
                                  progressPct === 100
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : progressPct > 0
                                      ? 'bg-purple-50 text-purple-700 border-purple-200'
                                      : 'bg-gray-50 text-gray-600 border-gray-200'
                                }`}
                              >
                                {doneCount}/{totalCount} Completed (
                                {progressPct}%)
                              </span>
                            )}
                          </div>
                          {dayDetail?.yoga_plan?.description && (
                            <div className="text-[11px] text-gray-500 mt-0.5 line-clamp-2">
                              {dayDetail.yoga_plan.description}
                            </div>
                          )}
                          <div className="text-xs text-gray-600 mt-2 flex items-center gap-2 flex-wrap">
                            <span className="bg-slate-50 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-md font-medium text-[11px]">
                              🧘 {totalCount}{' '}
                              {totalCount === 1
                                ? 'Asana / Exercise'
                                : 'Asanas / Exercises'}
                            </span>
                            {totalEstMinutes > 0 && (
                              <span className="bg-teal-50 text-teal-700 border border-teal-200/80 px-2 py-0.5 rounded-md font-medium text-[11px]">
                                ⏱ Est. {totalEstMinutes.toFixed(1)} mins
                              </span>
                            )}
                            {inProgressCount > 0 && (
                              <span className="bg-amber-50 text-amber-700 border border-amber-200/80 px-2 py-0.5 rounded-md font-medium text-[11px]">
                                ⏳ {inProgressCount} in progress
                              </span>
                            )}
                          </div>
                        </div>

                        {canEditDay && effectiveCanAccessYoga && (
                          <button
                            type="button"
                            className="px-3 py-1.5 text-xs border rounded-lg btn-primary flex items-center gap-1 font-medium shadow-xs shrink-0"
                            onClick={onEditYogaPlan}
                          >
                            <Icons name="edit" className="w-3.5 h-3.5" />
                            <span>Update Day</span>
                          </button>
                        )}
                      </div>

                      {/* Plan-level progress bar */}
                      {totalCount > 0 && (
                        <div className="mt-2.5">
                          <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${progressPct}%`,
                                background:
                                  progressPct === 100
                                    ? '#22c55e'
                                    : progressPct > 50
                                      ? 'linear-gradient(90deg, #8b5cf6, #ec4899)'
                                      : progressPct > 0
                                        ? '#f59e0b'
                                        : '#e2e8f0',
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })()}

                {dayDetail?.yoga_plan ||
                (Array.isArray(dayDetail?.user_specific_yogas) &&
                  dayDetail.user_specific_yogas.length > 0) ||
                (Array.isArray(dayDetail?.yoga_exercises) &&
                  dayDetail.yoga_exercises.length > 0) ? (
                  (() => {
                    const yexs: any[] = Array.isArray(
                      dayDetail?.yoga_plan?.exercises
                    )
                      ? dayDetail.yoga_plan.exercises
                      : Array.isArray(dayDetail?.user_specific_yogas)
                        ? dayDetail.user_specific_yogas
                        : Array.isArray(dayDetail?.yoga_exercises)
                          ? dayDetail.yoga_exercises
                          : []

                    if (yexs.length === 0)
                      return (
                        <div className="text-xs text-gray-400 text-center py-8">
                          No yoga exercises assigned.
                        </div>
                      )

                    // Helper to extract full yoga metadata
                    const getYogaMeta = (exercise: any) => {
                      const yogaId =
                        exercise?.yoga_id || exercise?.yoga?.id || exercise?.id
                      const canonical = yogasById?.get(String(yogaId))
                      const subId =
                        exercise?.category?.id ??
                        exercise?.subcategory_id ??
                        exercise?.subcategory?.id ??
                        exercise?.category_id ??
                        canonical?.category?.id ??
                        canonical?.subcategory?.id

                      const subMeta =
                        subId != null && yogaSubcategoryParentMap
                          ? yogaSubcategoryParentMap[String(subId)]
                          : undefined

                      const catName = toTitleCase(
                        subMeta?.categoryName ??
                          canonical?.category?.main_category?.name ??
                          canonical?.category?.parent?.name ??
                          canonical?.category_name ??
                          canonical?.category?.name ??
                          exercise?.category?.main_category?.name ??
                          exercise?.category?.parent?.name ??
                          exercise?.category?.main_category_name ??
                          exercise?.main_category_name ??
                          exercise?.category_name ??
                          (typeof exercise?.category === 'string'
                            ? exercise.category
                            : '') ??
                          ''
                      )

                      const subName = toTitleCase(
                        subMeta?.subcategoryName ??
                          canonical?.subcategory?.name ??
                          canonical?.subcategory_name ??
                          exercise?.subcategory?.name ??
                          exercise?.subcategory_name ??
                          (subMeta?.label &&
                          catName &&
                          subMeta.label
                            .toLowerCase()
                            .startsWith(catName.toLowerCase())
                            ? subMeta.label
                                .slice(catName.length)
                                .replace(/^[\s\-:]+/, '')
                            : subMeta?.label) ??
                          (typeof exercise?.subcategory === 'string'
                            ? exercise.subcategory
                            : '') ??
                          canonical?.category?.name ??
                          exercise?.category?.name ??
                          ''
                      )

                      const yogaName = toTitleCase(
                        exercise?.yoga_name ??
                          exercise?.yoga?.title ??
                          exercise?.yoga?.name ??
                          canonical?.name ??
                          canonical?.title ??
                          exercise?.title ??
                          exercise?.name ??
                          '--'
                      )

                      const videoUrl =
                        exercise?.video_url ??
                        exercise?.yoga?.video_url ??
                        canonical?.video_url ??
                        null

                      const action = exercise?.actions
                      const durationSec =
                        typeof action?.duration_seconds === 'number'
                          ? action.duration_seconds
                          : null

                      const durationMin =
                        exercise?.yoga_duration_minutes ??
                        exercise?.duration_minutes ??
                        canonical?.duration_minutes ??
                        (durationSec != null
                          ? (durationSec / 60).toFixed(1)
                          : null)

                      const intensity = toTitleCase(
                        exercise?.intensity ??
                          exercise?.difficulty ??
                          canonical?.intensity ??
                          canonical?.difficulty ??
                          ''
                      )

                      const yogaType = toTitleCase(
                        exercise?.yoga_type ??
                          canonical?.yoga_type ??
                          exercise?.type ??
                          ''
                      )

                      const reps =
                        exercise?.reps ??
                        exercise?.yoga?.reps ??
                        canonical?.reps ??
                        null
                      const rounds =
                        exercise?.rounds ??
                        exercise?.yoga?.rounds ??
                        canonical?.rounds ??
                        null
                      const holdSeconds =
                        exercise?.hold_seconds ??
                        exercise?.yoga?.hold_seconds ??
                        canonical?.hold_seconds ??
                        null

                      const thumbnailUrl =
                        exercise?.thumbnail_url ??
                        exercise?.yoga?.thumbnail_url ??
                        canonical?.thumbnail_url ??
                        exercise?.thumbnail ??
                        exercise?.yoga?.thumbnail ??
                        canonical?.thumbnail ??
                        null

                      return {
                        catName,
                        subName,
                        yogaName,
                        videoUrl,
                        thumbnailUrl,
                        durationMin,
                        intensity,
                        yogaType,
                        reps,
                        rounds,
                        holdSeconds,
                        action,
                      }
                    }

                    // Group by resolved category & subcategory preserving order
                    const yogaGrouped: Record<
                      string,
                      {
                        groupKey: string
                        items: { ex: any; linearIndex: number }[]
                      }
                    > = {}

                    yexs.forEach((ex: any, linearIndex: number) => {
                      const meta = getYogaMeta(ex)
                      const groupKey = formatCategoryGroupTitle(
                        meta.catName,
                        meta.subName,
                        'General Yoga'
                      )

                      if (!yogaGrouped[groupKey]) {
                        yogaGrouped[groupKey] = { groupKey, items: [] }
                      }
                      yogaGrouped[groupKey].items.push({ ex, linearIndex })
                    })

                    const yogaGroupList = Object.values(yogaGrouped)

                    // Helper: identify Extra Activity groups by name convention.
                    const isExtraYogaGroup = (key: string) =>
                      key.toLowerCase().includes('extra')

                    // Combined flat list of all NON-extra yoga exercises.
                    // Clicking a regular yoga exercise plays through all regular
                    // exercises and shows Workout Complete at the end only.
                    // Extra Activity yoga exercises remain isolated.
                    let _nonExtraYogaIdx = 0
                    const nonExtraYogaFlatItems: WorkoutExerciseItem[] = []
                    const nonExtraYogaIndexMap = new Map<
                      string | number,
                      number
                    >()
                    yogaGroupList.forEach(({ groupKey: gk, items: gItems }) => {
                      if (isExtraYogaGroup(gk)) return
                      gItems.forEach(({ ex: ey }) => {
                        const m = getYogaMeta(ey)
                        const itemId = ey?.id ?? _nonExtraYogaIdx
                        nonExtraYogaIndexMap.set(
                          String(itemId),
                          _nonExtraYogaIdx
                        )
                        nonExtraYogaFlatItems.push({
                          id: itemId,
                          workoutId: ey?.yoga_id || ey?.yoga?.id || ey?.id,
                          workoutName: m.yogaName,
                          catName: m.catName,
                          subName: m.subName,
                          videoUrl: m.videoUrl,
                          thumbnailUrl: m.thumbnailUrl,
                          reps: m.reps,
                          sets: m.rounds,
                          durationMin: m.durationMin,
                          intensity: m.intensity,
                          exerciseType: m.yogaType,
                          action: m.action,
                          linearIndex: _nonExtraYogaIdx,
                          rawExercise: ey,
                        })
                        _nonExtraYogaIdx++
                      })
                    })

                    const yogaGroupColors = [
                      {
                        bg: 'bg-purple-50/80',
                        border: 'border-purple-200/80',
                        text: 'text-purple-800',
                        dot: 'bg-purple-500',
                        badge: 'bg-purple-100 text-purple-700',
                      },
                      {
                        bg: 'bg-pink-50/80',
                        border: 'border-pink-200/80',
                        text: 'text-pink-800',
                        dot: 'bg-pink-500',
                        badge: 'bg-pink-100 text-pink-700',
                      },
                      {
                        bg: 'bg-teal-50/80',
                        border: 'border-teal-200/80',
                        text: 'text-teal-800',
                        dot: 'bg-teal-500',
                        badge: 'bg-teal-100 text-teal-700',
                      },
                      {
                        bg: 'bg-indigo-50/80',
                        border: 'border-indigo-200/80',
                        text: 'text-indigo-800',
                        dot: 'bg-indigo-500',
                        badge: 'bg-indigo-100 text-indigo-700',
                      },
                      {
                        bg: 'bg-orange-50/80',
                        border: 'border-orange-200/80',
                        text: 'text-orange-800',
                        dot: 'bg-orange-500',
                        badge: 'bg-orange-100 text-orange-700',
                      },
                      {
                        bg: 'bg-cyan-50/80',
                        border: 'border-cyan-200/80',
                        text: 'text-cyan-800',
                        dot: 'bg-cyan-500',
                        badge: 'bg-cyan-100 text-cyan-700',
                      },
                    ]

                    return (
                      <div className="flex flex-col gap-3">
                        {yogaGroupList.map(({ groupKey, items }, gi) => {
                          const col =
                            yogaGroupColors[gi % yogaGroupColors.length]
                          const gDone = items.filter(({ ex }) =>
                            isExerciseCompleted(
                              ex?.actions,
                              localProgressMap[String(ex?.id)]
                            )
                          ).length

                          // Per-group flat list — player stays within this yoga
                          // category and does NOT auto-advance into other groups.
                          const groupYogaFlatItems: WorkoutExerciseItem[] =
                            items.map(({ ex: ey }, itemIdx) => {
                              const m = getYogaMeta(ey)
                              return {
                                id: ey?.id ?? itemIdx,
                                workoutId:
                                  ey?.yoga_id || ey?.yoga?.id || ey?.id,
                                workoutName: m.yogaName,
                                catName: m.catName,
                                subName: m.subName,
                                videoUrl: m.videoUrl,
                                thumbnailUrl: m.thumbnailUrl,
                                reps: m.reps,
                                sets: m.rounds,
                                durationMin: m.durationMin,
                                intensity: m.intensity,
                                exerciseType: m.yogaType,
                                action: m.action,
                                linearIndex: itemIdx,
                                rawExercise: ey,
                              }
                            })

                          return (
                            <div
                              key={groupKey}
                              className={`rounded-xl border ${col.border} overflow-hidden bg-white shadow-xs`}
                            >
                              {/* Group Header */}
                              <div
                                className={`${col.bg} px-3.5 py-2 flex items-center justify-between border-b ${col.border}`}
                              >
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`w-2 h-2 rounded-full ${col.dot} shrink-0 ring-2 ring-white`}
                                  />
                                  <span
                                    className={`text-[12px] font-semibold ${col.text}`}
                                  >
                                    {groupKey}
                                  </span>
                                </div>
                                <span
                                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${col.badge}`}
                                >
                                  {gDone}/{items.length} completed
                                </span>
                              </div>

                              {/* Yoga Cards with Thumbnails */}
                              <div className="divide-y divide-gray-100">
                                {items.map(
                                  (
                                    { ex: exercise }: { ex: any },
                                    exIdx: number
                                  ) => {
                                    const meta = getYogaMeta(exercise)
                                    const action = meta.action
                                    const progress =
                                      localProgressMap[String(exercise?.id)]
                                    const isC = isExerciseCompleted(
                                      action,
                                      progress
                                    )
                                    const bStatus = String(
                                      action?.status || ''
                                    ).toLowerCase()
                                    const isM =
                                      bStatus === 'missed' ||
                                      bStatus === 'failed'
                                    const isIP =
                                      !isC && bStatus === 'in_progress'
                                    const displayStatus = isC
                                      ? 'completed'
                                      : isM
                                        ? bStatus
                                        : isIP
                                          ? 'in_progress'
                                          : bStatus

                                    const watchPct = isC
                                      ? 100
                                      : action?.video_watch_percentage != null
                                        ? Number(action.video_watch_percentage)
                                        : null

                                    const lockState = getExerciseLockState({
                                      dateStr: dayDetail?.date,
                                      isToday,
                                      hasVideoUrl: !!meta.videoUrl,
                                      linearIndex: exIdx,
                                      flatExercises: groupYogaFlatItems,
                                      localProgressMap,
                                    })

                                    const statusPill = isC
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : isM
                                        ? 'bg-red-50 text-red-700 border-red-200'
                                        : isIP
                                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                                          : displayStatus
                                            ? 'bg-slate-50 text-slate-600 border-slate-200'
                                            : ''

                                    const leftAccent = isC
                                      ? 'border-l-[3px] border-l-emerald-500'
                                      : isM
                                        ? 'border-l-[3px] border-l-red-500'
                                        : isIP
                                          ? 'border-l-[3px] border-l-amber-500'
                                          : 'border-l-[3px] border-l-gray-300'

                                    return (
                                      <div
                                        key={exercise?.id || exIdx}
                                        className={`bg-white px-3.5 py-2.5 ${leftAccent} hover:bg-slate-50/50 transition-colors flex items-start gap-3`}
                                      >
                                        {/* Yoga Video Thumbnail */}
                                        <ExerciseThumbnail
                                          thumbnailUrl={meta.thumbnailUrl}
                                          videoUrl={meta.videoUrl}
                                          title={meta.yogaName}
                                          durationText={meta.durationMin}
                                          isLocked={lockState.isLocked}
                                          lockReason={lockState.reason}
                                          isCompleted={isC}
                                          onPlay={() => {
                                            if (isExtraYogaGroup(groupKey)) {
                                              // Extra Activities: scope to this group only
                                              // — isolated, no Workout Complete screen.
                                              setActivePlayerExercises(
                                                groupYogaFlatItems
                                              )
                                              setActivePlayerIndex(exIdx)
                                            } else {
                                              // Regular yoga exercise: play through ALL
                                              // non-extra exercises. Workout Complete
                                              // appears only after the last one ends.
                                              const nIdx =
                                                nonExtraYogaIndexMap.get(
                                                  String(exercise?.id)
                                                ) ?? exIdx
                                              setActivePlayerExercises(
                                                nonExtraYogaFlatItems
                                              )
                                              setActivePlayerIndex(nIdx)
                                            }
                                            setIsPlayerWorkoutMode(false)
                                            setPlayerModalOpen(true)
                                          }}
                                          onLockedClick={(reason) => {
                                            enqueueSnackbar(reason, {
                                              variant: 'info',
                                            })
                                          }}
                                        />

                                        {/* Yoga Details & Badges */}
                                        <div className="flex-1 min-w-0">
                                          {/* Top row */}
                                          <div className="flex items-start justify-between gap-2">
                                            <div className="flex-1 min-w-0 flex items-center gap-1.5 flex-wrap">
                                              <span className="text-[12px] font-semibold text-gray-800 leading-tight">
                                                {meta.yogaName}
                                              </span>
                                              {meta.yogaType && (
                                                <span className="text-[9px] bg-purple-50 text-purple-700 border border-purple-200 px-1.5 py-0.2 rounded font-medium">
                                                  {meta.yogaType}
                                                </span>
                                              )}
                                            </div>
                                            {displayStatus && (
                                              <span
                                                className={`shrink-0 text-[9px] font-semibold border rounded-full px-2 py-0.5 capitalize ${statusPill}`}
                                              >
                                                {isC && '✓ '}
                                                {isIP && '⏳ '}
                                                {isM && '✕ '}
                                                {displayStatus.replace(
                                                  /_/g,
                                                  ' '
                                                )}
                                              </span>
                                            )}
                                          </div>

                                          {/* Tags */}
                                          <div className="flex flex-wrap items-center gap-1 mt-1.5">
                                            {watchPct != null && (
                                              <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/80 rounded px-1.5 py-0.5 shadow-2xs">
                                                👁 {watchPct}% watched
                                              </span>
                                            )}

                                            {meta.durationMin != null && (
                                              <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold bg-teal-50 text-teal-700 border border-teal-200/80 rounded px-1.5 py-0.5 shadow-2xs">
                                                <span>⏱</span>
                                                <span>{meta.durationMin}m</span>
                                              </span>
                                            )}

                                            {meta.rounds != null && (
                                              <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold bg-pink-50 text-pink-700 border border-pink-200/80 rounded px-1.5 py-0.5 shadow-2xs">
                                                <span>🔄</span>
                                                <span>
                                                  {meta.rounds} rounds
                                                </span>
                                              </span>
                                            )}

                                            {meta.reps != null && (
                                              <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold bg-pink-50 text-pink-700 border border-pink-200/80 rounded px-1.5 py-0.5 shadow-2xs">
                                                <span>🔁</span>
                                                <span>{meta.reps} reps</span>
                                              </span>
                                            )}

                                            {meta.holdSeconds != null && (
                                              <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/80 rounded px-1.5 py-0.5 shadow-2xs">
                                                <span>⏳</span>
                                                <span>
                                                  {meta.holdSeconds}s hold
                                                </span>
                                              </span>
                                            )}

                                            {meta.intensity && (
                                              <span
                                                className={`inline-flex items-center gap-0.5 text-[9px] font-semibold border rounded px-1.5 py-0.5 shadow-2xs ${
                                                  meta.intensity.toLowerCase() ===
                                                  'high'
                                                    ? 'bg-red-50 text-red-700 border-red-200'
                                                    : meta.intensity.toLowerCase() ===
                                                        'moderate'
                                                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                                                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                }`}
                                              >
                                                <span>⚡</span>
                                                <span>{meta.intensity}</span>
                                              </span>
                                            )}

                                            {(action?.completed_at ||
                                              progress?.completedAt) && (
                                              <span className="inline-flex items-center gap-0.5 text-[9px] text-gray-500 bg-gray-50 border border-gray-200 rounded px-1.5 py-0.5">
                                                <span className="text-emerald-500 font-bold">
                                                  ✓
                                                </span>
                                                <span>
                                                  {new Date(
                                                    action?.completed_at ||
                                                      progress?.completedAt ||
                                                      ''
                                                  ).toLocaleTimeString([], {
                                                    hour: '2-digit',
                                                    minute: '2-digit',
                                                  })}
                                                </span>
                                              </span>
                                            )}

                                            {action?.notes && (
                                              <span className="inline-flex items-center gap-0.5 text-[9px] text-gray-600 bg-amber-50/60 border border-amber-200/60 rounded px-1.5 py-0.5 italic">
                                                <span>💬</span>
                                                <span>
                                                  &ldquo;{action.notes}&rdquo;
                                                </span>
                                              </span>
                                            )}
                                          </div>

                                          {/* Video progress bar */}
                                          {watchPct != null && watchPct > 0 && (
                                            <div className="mt-1.5 h-1 bg-gray-100 rounded-full overflow-hidden">
                                              <div
                                                className="h-full bg-purple-500 rounded-full transition-all duration-300"
                                                style={{
                                                  width: `${Math.min(
                                                    watchPct,
                                                    100
                                                  )}%`,
                                                }}
                                              />
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    )
                                  }
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )
                  })()
                ) : (
                  <div className="text-xs text-gray-400 text-center py-8">
                    No yoga plan assigned.
                  </div>
                )}
              </div>
            </Tab>
          )}

          {effectiveCanAccessMeditation && (
            <Tab id="meditation">
              <div>
                {/* ── Meditation Plan Header Card ── */}
                {(() => {
                  const meds: any[] = Array.isArray(dayDetail?.meditations)
                    ? dayDetail.meditations
                    : []
                  const totalCount = meds.length
                  const doneCount = meds.filter((m: any) =>
                    isExerciseCompleted(
                      m?.actions,
                      localProgressMap[String(m?.id)]
                    )
                  ).length
                  const inProgressCount = meds.filter((m: any) => {
                    const isDone = isExerciseCompleted(m?.actions)
                    if (isDone) return false
                    return (
                      String(m?.actions?.status || '').toLowerCase() ===
                      'in_progress'
                    )
                  }).length
                  const progressPct =
                    totalCount > 0
                      ? Math.round((doneCount / totalCount) * 100)
                      : 0

                  const totalEstMinutes = meds.reduce((sum: number, m: any) => {
                    const dur =
                      m?.duration_minutes ??
                      m?.meditation_duration_minutes ??
                      (typeof m?.actions?.duration_seconds === 'number'
                        ? m.actions.duration_seconds / 60
                        : 0)
                    return sum + (Number(dur) || 0)
                  }, 0)

                  return (
                    <div className="bg-white border border-gray-200/80 rounded-xl p-3.5 mb-3 shadow-xs">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <div className="text-sm font-bold text-gray-800">
                              {dayDetail?.meditation_plan?.title ||
                                'Meditation Plan'}
                            </div>
                            {totalCount > 0 && (
                              <span
                                className={`text-[10px] font-semibold border px-2 py-0.5 rounded-full ${
                                  progressPct === 100
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : progressPct > 0
                                      ? 'bg-teal-50 text-teal-700 border-teal-200'
                                      : 'bg-gray-50 text-gray-600 border-gray-200'
                                }`}
                              >
                                {doneCount}/{totalCount} Completed (
                                {progressPct}%)
                              </span>
                            )}
                          </div>
                          {dayDetail?.meditation_plan?.description && (
                            <div className="text-[11px] text-gray-500 mt-0.5 line-clamp-2">
                              {dayDetail.meditation_plan.description}
                            </div>
                          )}
                          <div className="text-xs text-gray-600 mt-2 flex items-center gap-2 flex-wrap">
                            <span className="bg-slate-50 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-md font-medium text-[11px]">
                              🧘 {totalCount}{' '}
                              {totalCount === 1 ? 'Session' : 'Sessions'}
                            </span>
                            {totalEstMinutes > 0 && (
                              <span className="bg-teal-50 text-teal-700 border border-teal-200/80 px-2 py-0.5 rounded-md font-medium text-[11px]">
                                ⏱ Est. {totalEstMinutes.toFixed(1)} mins
                              </span>
                            )}
                            {inProgressCount > 0 && (
                              <span className="bg-amber-50 text-amber-700 border border-amber-200/80 px-2 py-0.5 rounded-md font-medium text-[11px]">
                                ⏳ {inProgressCount} in progress
                              </span>
                            )}
                          </div>
                        </div>

                        {canEditDay && effectiveCanAccessMeditation && (
                          <button
                            type="button"
                            className="px-3 py-1.5 text-xs border rounded-lg btn-primary flex items-center gap-1 font-medium shadow-xs shrink-0"
                            onClick={onEditMeditationPlan}
                          >
                            <Icons name="edit" className="w-3.5 h-3.5" />
                            <span>Update Day</span>
                          </button>
                        )}
                      </div>

                      {/* Plan-level progress bar */}
                      {totalCount > 0 && (
                        <div className="mt-2.5">
                          <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${progressPct}%`,
                                background:
                                  progressPct === 100
                                    ? '#22c55e'
                                    : progressPct > 50
                                      ? 'linear-gradient(90deg, #0d9488, #06b6d4)'
                                      : progressPct > 0
                                        ? '#f59e0b'
                                        : '#e2e8f0',
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })()}

                {/* ── Meditation Items List / Grouped ── */}
                {Array.isArray(dayDetail?.meditations) &&
                dayDetail.meditations.length > 0 ? (
                  (() => {
                    const meds = dayDetail.meditations

                    const getMeditationMeta = (m: any) => {
                      const catName = toTitleCase(
                        m?.category?.name ??
                          m?.category_name ??
                          m?.main_category_name ??
                          ''
                      )
                      const subName = toTitleCase(
                        m?.subcategory?.name ?? m?.subcategory_name ?? ''
                      )
                      const medTitle =
                        toTitleCase(
                          m?.title ?? m?.meditation_title ?? m?.name ?? ''
                        ) || '--'
                      const videoUrl =
                        m?.video_url || m?.meditation_video_url || null
                      const thumbnailUrl =
                        m?.thumbnail_url ??
                        m?.meditation?.thumbnail_url ??
                        m?.thumbnail ??
                        m?.meditation?.thumbnail ??
                        null
                      const action = m?.actions
                      const durationSec =
                        typeof action?.duration_seconds === 'number'
                          ? action.duration_seconds
                          : null
                      const durationMin =
                        m?.duration_minutes ??
                        m?.meditation_duration_minutes ??
                        (durationSec != null
                          ? (durationSec / 60).toFixed(1)
                          : null)
                      const meditationType = toTitleCase(
                        m?.type ?? m?.meditation_type ?? ''
                      )

                      return {
                        catName,
                        subName,
                        medTitle,
                        videoUrl,
                        thumbnailUrl,
                        durationMin,
                        meditationType,
                        action,
                      }
                    }

                    // Flatten normalized items for linear player sequence
                    const flatMedItems: WorkoutExerciseItem[] = meds.map(
                      (m: any, idx: number) => {
                        const meta = getMeditationMeta(m)
                        return {
                          id: m?.id ?? idx,
                          workoutId:
                            m?.meditation_id || m?.meditation?.id || m?.id,
                          workoutName: meta.medTitle,
                          catName: meta.catName,
                          subName: meta.subName,
                          videoUrl: meta.videoUrl,
                          thumbnailUrl: meta.thumbnailUrl,
                          reps: 1,
                          sets: 1,
                          durationMin: meta.durationMin,
                          exerciseType: meta.meditationType,
                          action: meta.action,
                          linearIndex: idx,
                          rawExercise: m,
                        }
                      }
                    )

                    // Group by category/subcategory if available, preserving linear index
                    const grouped: Record<
                      string,
                      {
                        groupKey: string
                        items: { m: any; linearIndex: number }[]
                      }
                    > = {}

                    meds.forEach((m: any, linearIndex: number) => {
                      const meta = getMeditationMeta(m)
                      const groupKey = formatCategoryGroupTitle(
                        meta.catName,
                        meta.subName,
                        'Guided Meditation'
                      )

                      if (!grouped[groupKey]) {
                        grouped[groupKey] = { groupKey, items: [] }
                      }
                      grouped[groupKey].items.push({ m, linearIndex })
                    })

                    const medGroupList = Object.values(grouped)

                    const medGroupColors = [
                      {
                        bg: 'bg-teal-50/80',
                        border: 'border-teal-200/80',
                        text: 'text-teal-800',
                        dot: 'bg-teal-500',
                        badge: 'bg-teal-100 text-teal-700',
                      },
                      {
                        bg: 'bg-cyan-50/80',
                        border: 'border-cyan-200/80',
                        text: 'text-cyan-800',
                        dot: 'bg-cyan-500',
                        badge: 'bg-cyan-100 text-cyan-700',
                      },
                      {
                        bg: 'bg-indigo-50/80',
                        border: 'border-indigo-200/80',
                        text: 'text-indigo-800',
                        dot: 'bg-indigo-500',
                        badge: 'bg-indigo-100 text-indigo-700',
                      },
                      {
                        bg: 'bg-sky-50/80',
                        border: 'border-sky-200/80',
                        text: 'text-sky-800',
                        dot: 'bg-sky-500',
                        badge: 'bg-sky-100 text-sky-700',
                      },
                    ]

                    return (
                      <div className="flex flex-col gap-3">
                        {medGroupList.map(({ groupKey, items }, gi) => {
                          const col = medGroupColors[gi % medGroupColors.length]
                          const gDone = items.filter(({ m }: { m: any }) =>
                            isExerciseCompleted(
                              m?.actions,
                              localProgressMap[String(m?.id)]
                            )
                          ).length

                          return (
                            <div
                              key={groupKey}
                              className={`rounded-xl border ${col.border} overflow-hidden bg-white shadow-xs`}
                            >
                              {/* Group Header */}
                              <div
                                className={`${col.bg} px-3.5 py-2 flex items-center justify-between border-b ${col.border}`}
                              >
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`w-2 h-2 rounded-full ${col.dot} shrink-0 ring-2 ring-white`}
                                  />
                                  <span
                                    className={`text-[12px] font-semibold ${col.text}`}
                                  >
                                    {groupKey}
                                  </span>
                                </div>
                                <span
                                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${col.badge}`}
                                >
                                  {gDone}/{items.length} completed
                                </span>
                              </div>

                              {/* Meditation Cards */}
                              <div className="divide-y divide-gray-100">
                                {items.map(
                                  (
                                    {
                                      m,
                                      linearIndex,
                                    }: { m: any; linearIndex: number },
                                    mIdx: number
                                  ) => {
                                    const meta = getMeditationMeta(m)
                                    const action = meta.action
                                    const progress =
                                      localProgressMap[String(m?.id)]
                                    const isCompleted = isExerciseCompleted(
                                      action,
                                      progress
                                    )
                                    const bStatus = String(
                                      action?.status || ''
                                    ).toLowerCase()
                                    const isMissed =
                                      bStatus === 'missed' ||
                                      bStatus === 'failed'
                                    const isInProgress =
                                      !isCompleted && bStatus === 'in_progress'
                                    const displayStatus = isCompleted
                                      ? 'completed'
                                      : isMissed
                                        ? bStatus
                                        : isInProgress
                                          ? 'in_progress'
                                          : bStatus

                                    const watchPct = isCompleted
                                      ? 100
                                      : action?.video_watch_percentage != null
                                        ? Number(action.video_watch_percentage)
                                        : null

                                    const lockState = getExerciseLockState({
                                      dateStr: dayDetail?.date,
                                      isToday,
                                      hasVideoUrl: !!meta.videoUrl,
                                      linearIndex,
                                      flatExercises: flatMedItems,
                                      localProgressMap,
                                    })

                                    const statusPill = isCompleted
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : isMissed
                                        ? 'bg-red-50 text-red-700 border-red-200'
                                        : isInProgress
                                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                                          : displayStatus
                                            ? 'bg-slate-50 text-slate-600 border-slate-200'
                                            : ''

                                    const leftAccent = isCompleted
                                      ? 'border-l-[3px] border-l-emerald-500'
                                      : isMissed
                                        ? 'border-l-[3px] border-l-red-500'
                                        : isInProgress
                                          ? 'border-l-[3px] border-l-amber-500'
                                          : 'border-l-[3px] border-l-gray-300'

                                    return (
                                      <div
                                        key={m?.id || mIdx}
                                        className={`bg-white px-3.5 py-2.5 ${leftAccent} hover:bg-slate-50/50 transition-colors flex items-start gap-3`}
                                      >
                                        {/* Meditation Video Thumbnail */}
                                        <ExerciseThumbnail
                                          thumbnailUrl={meta.thumbnailUrl}
                                          videoUrl={meta.videoUrl}
                                          title={meta.medTitle}
                                          durationText={meta.durationMin}
                                          isLocked={lockState.isLocked}
                                          lockReason={lockState.reason}
                                          isCompleted={isCompleted}
                                          onPlay={() => {
                                            setActivePlayerExercises(
                                              flatMedItems
                                            )
                                            setActivePlayerIndex(linearIndex)
                                            setIsPlayerWorkoutMode(false)
                                            setPlayerModalOpen(true)
                                          }}
                                          onLockedClick={(reason) => {
                                            enqueueSnackbar(reason, {
                                              variant: 'info',
                                            })
                                          }}
                                        />

                                        {/* Meditation Details & Badges */}
                                        <div className="flex-1 min-w-0">
                                          {/* Top row: name + type + status */}
                                          <div className="flex items-start justify-between gap-2">
                                            <div className="flex-1 min-w-0 flex items-center gap-1.5 flex-wrap">
                                              <span className="text-[12px] font-semibold text-gray-800 leading-tight">
                                                {meta.medTitle}
                                              </span>
                                              {meta.meditationType && (
                                                <span className="text-[9px] bg-teal-50 text-teal-700 border border-teal-200 px-1.5 py-0.2 rounded font-medium">
                                                  {meta.meditationType}
                                                </span>
                                              )}
                                            </div>
                                            {displayStatus && (
                                              <span
                                                className={`shrink-0 text-[9px] font-semibold border rounded-full px-2 py-0.5 capitalize ${statusPill}`}
                                              >
                                                {isCompleted && '✓ '}
                                                {isInProgress && '⏳ '}
                                                {isMissed && '✕ '}
                                                {displayStatus.replace(
                                                  /_/g,
                                                  ' '
                                                )}
                                              </span>
                                            )}
                                          </div>

                                          {/* Description if any */}
                                          {m?.description && (
                                            <div className="text-[11px] text-gray-500 mt-1 line-clamp-2">
                                              {m.description}
                                            </div>
                                          )}

                                          {/* Tags row: compact micro-badges */}
                                          <div className="flex flex-wrap items-center gap-1 mt-1.5">
                                            {/* Video watch % */}
                                            {watchPct != null && (
                                              <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/80 rounded px-1.5 py-0.5 shadow-2xs">
                                                👁 {watchPct}% watched
                                              </span>
                                            )}

                                            {/* Duration */}
                                            {meta.durationMin != null && (
                                              <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold bg-cyan-50 text-cyan-700 border border-cyan-200/80 rounded px-1.5 py-0.5 shadow-2xs">
                                                <span>⏱</span>
                                                <span>{meta.durationMin}m</span>
                                              </span>
                                            )}

                                            {/* Completed timestamp */}
                                            {action?.completed_at && (
                                              <span className="inline-flex items-center gap-0.5 text-[9px] text-gray-500 bg-gray-50 border border-gray-200 rounded px-1.5 py-0.5">
                                                <span className="text-emerald-500 font-bold">
                                                  ✓
                                                </span>
                                                <span>
                                                  {new Date(
                                                    action.completed_at
                                                  ).toLocaleTimeString([], {
                                                    hour: '2-digit',
                                                    minute: '2-digit',
                                                  })}
                                                </span>
                                              </span>
                                            )}

                                            {/* Notes */}
                                            {action?.notes && (
                                              <span className="inline-flex items-center gap-0.5 text-[9px] text-gray-600 bg-amber-50/60 border border-amber-200/60 rounded px-1.5 py-0.5 italic">
                                                <span>💬</span>
                                                <span>
                                                  &ldquo;{action.notes}&rdquo;
                                                </span>
                                              </span>
                                            )}
                                          </div>

                                          {/* Video watch progress bar */}
                                          {watchPct != null && watchPct > 0 && (
                                            <div className="mt-1.5 h-1 bg-gray-100 rounded-full overflow-hidden">
                                              <div
                                                className="h-full bg-teal-500 rounded-full transition-all duration-300"
                                                style={{
                                                  width: `${Math.min(
                                                    watchPct,
                                                    100
                                                  )}%`,
                                                }}
                                              />
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    )
                                  }
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )
                  })()
                ) : (
                  <div className="text-xs text-gray-400 text-center py-8">
                    No meditation sessions assigned.
                  </div>
                )}
              </div>
            </Tab>
          )}
        </TabContainer>
      </div>

      <DialogModal
        isOpen={mealTimeEditOpen}
        onClose={closeMealTimeEdit}
        title="Edit Meal Timing"
        actionLabel="Save"
        actionLoader={isUpdatingMealTime}
        onSubmit={mealTimeForm.handleSubmit((values) => {
          const missing: string[] = []
          if (!selectedMealTiming) missing.push('meal')
          if (!userId) missing.push('user_id')
          if (
            (subscriptionId === null ||
              subscriptionId === undefined ||
              subscriptionId === '') &&
            (templateId === null ||
              templateId === undefined ||
              templateId === '')
          ) {
            missing.push('subscription_id')
          }

          if (missing.length) {
            enqueueSnackbar(`Missing required details: ${missing.join(', ')}`, {
              variant: 'error',
            })
            return
          }

          const time12 = values.time
            ? moment(values.time, ['HH:mm:ss', 'HH:mm']).format('hh:mm A')
            : ''

          const newMealTime = String(values.meal_time || '')
            .trim()
            .toUpperCase()
          const oldMealTime = String(selectedMealTiming?.meal_time ?? '')
            .trim()
            .toUpperCase()

          updateUserMealTimingMutate({
            userId,
            payload: {
              user_meal_timing: {
                meal_time: newMealTime,
                old_meal_time: oldMealTime,
                time: time12,
                diet_plan_id: selectedMealTiming?.id,
                diet_plan_template_id: templateId,
                subscription_id: subscriptionId as any,
                sequence_number: Number(
                  selectedMealTiming?.sequence_number ?? 0
                ),
              },
            },
          })
        })}
        secondaryAction={closeMealTimeEdit}
        secondaryActionLabel="Cancel"
        small={false}
        body={
          <FormProvider {...mealTimeForm}>
            <div className="flex flex-col gap-4">
              <Controller
                name="meal_time"
                control={mealTimeForm.control}
                rules={{
                  required: 'Meal timing name is required.',
                  validate: (val) =>
                    Boolean(val && String(val).trim()) ||
                    'Meal timing name is required.',
                }}
                render={({ field: { value, onChange } }) => (
                  <TextField
                    id="edit-meal-time"
                    label="Meal Timing"
                    name="meal_time"
                    value={value || ''}
                    placeholder="e.g. MORNING DRINK, BREAKFAST..."
                    onChange={(e: any) => onChange(e?.target?.value ?? e)}
                    disabled={isUpdatingMealTime}
                    required
                    errors={mealTimeForm.formState.errors as any}
                  />
                )}
              />
              <Controller
                name="time"
                control={mealTimeForm.control}
                rules={{
                  required: 'Required.',
                  validate: (val) =>
                    Boolean(val && String(val).trim()) || 'Required.',
                }}
                render={({ field: { value, onChange } }) => (
                  <TimeSplitPicker
                    label="Time"
                    name="time"
                    value={value}
                    required
                    hidePeriodIcon
                    disabled={isUpdatingMealTime}
                    errors={mealTimeForm.formState.errors as any}
                    onChange={(data) => onChange(data.value)}
                  />
                )}
              />
            </div>
          </FormProvider>
        }
      />

      <DayDietEditorDrawer
        open={dayDietEditorOpen}
        handleClose={() => setDayDietEditorOpen(false)}
        dayDetail={dayDetail}
        subscriptionId={subscriptionId}
        onSuccess={async () => {
          try {
            await refreshDayDetail?.()
          } catch (err) {
            console.error(
              'Failed to refresh day detail after day diet update',
              err
            )
          }
        }}
      />

      {/* ── Native & YouTube Video Player Modal ── */}
      <WorkoutVideoModal
        isOpen={playerModalOpen}
        onClose={() => setPlayerModalOpen(false)}
        flatExercises={activePlayerExercises}
        initialExerciseIndex={activePlayerIndex}
        userId={userId || undefined}
        subscriptionId={subscriptionId || undefined}
        actionDate={dayDetail?.date || moment().format('YYYY-MM-DD')}
        localProgressMap={localProgressMap}
        onProgressUpdated={(newMap) => setLocalProgressMap(newMap)}
        onWorkoutCompleted={() => {
          try {
            refreshDayDetail?.()
          } catch {}
        }}
        isWorkout={isPlayerWorkoutMode}
      />
    </>
  )
}

export default DayDetailTabsSection

const toTitleCase = (value?: string | null) => {
  if (!value) return ''
  return value
    .toString()
    .toLowerCase()
    .replace(/\b([a-z])/g, (letter) => letter.toUpperCase())
}
