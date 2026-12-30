import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  getData,
  postData,
  updateData,
  deleteData,
  patchData,
} from '../../apis/api.helpers'
import apiUrl from '../../apis/api.url'
import { QueryParams } from '../../common/types'
import { parseQueryParams } from '../../utilities/parsers'
import { useSnackbarManager } from '../../components/common/snackbar'

const buildUrlWithParams = (baseUrl: string, params: QueryParams) => {
  return `${baseUrl}${parseQueryParams(params)}`
}

export const fetchMeals = async (input: QueryParams) => {
  const url = buildUrlWithParams(apiUrl.MEALS, { ...input })
  const response = await getData(url)
  return response
}

export const useMeals = (input: QueryParams) => {
  return useQuery(['meals_list', input], () => fetchMeals(input))
}

export const createMeal = (payload: any) => {
  return postData(`${apiUrl.MEALS}`, payload)
}

export const useCreateMeal = () => {
  const { enqueueSnackbar } = useSnackbarManager()
  const queryClient = useQueryClient()

  return useMutation(createMeal, {
    onSuccess: () => {
      enqueueSnackbar('Meal created successfully', { variant: 'success' })
      queryClient.invalidateQueries({ queryKey: ['meals_list'] })
    },
    onError: (error: any) => {
      const errorData = error?.response?.data
      if (Array.isArray(errorData?.errors)) {
        // Show the first error message from the array
        enqueueSnackbar(errorData.errors[0], { variant: 'error' })
      } else {
        enqueueSnackbar(errorData?.message || 'Failed to create meal', {
          variant: 'error',
        })
      }
    },
  })
}

export const updateMeal = (id: string | number, payload: any) => {
  return updateData(`${apiUrl.MEALS}/${id}`, payload)
}

export const useUpdateMeal = () => {
  const { enqueueSnackbar } = useSnackbarManager()
  const queryClient = useQueryClient()
  return useMutation(
    ({ id, payload }: { id: string | number; payload: any }) =>
      updateMeal(id, payload),
    {
      onSuccess: () => {
        enqueueSnackbar('Meal updated successfully', { variant: 'success' })
        queryClient.invalidateQueries({ queryKey: ['meals_list'] })
      },
      onError: (error: any) => {
        const errorData = error?.response?.data
        if (Array.isArray(errorData?.errors)) {
          // Show the first error message from the array
          enqueueSnackbar(errorData.errors[0], { variant: 'error' })
        } else {
          enqueueSnackbar(errorData?.message || 'Failed to update meal', {
            variant: 'error',
          })
        }
      },
    }
  )
}

export const deleteMeal = (id: string | number) => {
  return deleteData(`${apiUrl.MEALS}/${id}`)
}

export const useDeleteMeal = () => {
  const { enqueueSnackbar } = useSnackbarManager()
  const queryClient = useQueryClient()
  return useMutation((id: string | number) => deleteMeal(id), {
    onSuccess: () => {
      enqueueSnackbar('Meal deleted successfully', { variant: 'success' })
      queryClient.invalidateQueries({ queryKey: ['meals_list'] })
    },
    onError: (error: any) => {
      const apiMessage =
        error?.response?.data?.errors?.[0] || error?.response?.data?.message
      enqueueSnackbar(apiMessage || 'Failed to delete meal', {
        variant: 'error',
      })
    },
  })
}
export const getMealDetails = async (id: string | number) => {
  const response = await getData(`${apiUrl.MEALS}/${id}`)
  return response
}
const fetchMealCategories = async () => {
  const response = await getData(
    `${apiUrl.MEAL_CATEGORIES}?page=1&per_page=999`
  )
  return response
}

export const useMealCategories = () => {
  return useQuery(['meal_categories'], fetchMealCategories)
}

const DEFAULT_SERVING_UNITS = [
  'piece',
  'bowl',
  'cup',
  'plate',
  'slice',
  'glass',
  'portion',
  'serving',
  'gram',
  'katori',
  'ml',
  'tbsp',
  'scoop',
]

export const fetchServingUnits = async (mealCategoryId?: number) => {
  const url =
    mealCategoryId != null
      ? `${apiUrl.SERVING_UNITS}?meal_category_id=${mealCategoryId}`
      : apiUrl.SERVING_UNITS

  const response = await getData(url)
  return response
}

export const useServingUnits = (mealCategoryId?: number) => {
  return useQuery(
    ['serving_units', mealCategoryId],
    () => fetchServingUnits(mealCategoryId),
    {
      enabled: mealCategoryId != null,
    }
  )
}

export const useServingUnitsForCategories = (mealCategoryIds: number[]) => {
  const sortedUniqueIds = Array.from(
    new Set(mealCategoryIds.filter((id) => Number.isFinite(id) && id > 0))
  ).sort((a, b) => a - b)

  return useQuery(
    ['serving_units_multi', sortedUniqueIds.join(',')],
    async () => {
      if (sortedUniqueIds.length === 0) {
        try {
          const res: any = await fetchServingUnits(undefined)
          const map = res?.serving_units_by_category
          if (map && typeof map === 'object') {
            const seen = new Set<string>()
            const merged: string[] = []
            Object.values(map).forEach((arr: any) => {
              if (!Array.isArray(arr)) return
              arr.forEach((u) => {
                const s = String(u ?? '').trim()
                if (s && !seen.has(s.toLowerCase())) {
                  seen.add(s.toLowerCase())
                  merged.push(s)
                }
              })
            })
            if (merged.length > 0) return merged
          }
        } catch {
          // fall back to default units
        }
        return DEFAULT_SERVING_UNITS
      }

      const responses = await Promise.all(
        sortedUniqueIds.map((id) => fetchServingUnits(id).catch(() => null))
      )
      const seen = new Set<string>()
      const merged: string[] = []
      responses.forEach((res: any) => {
        const list = Array.isArray(res?.serving_units)
          ? res.serving_units
          : Array.isArray(res)
            ? res
            : []
        list.forEach((u: any) => {
          const s =
            typeof u === 'string' ? u.trim() : String(u?.name ?? '').trim()
          if (s && !seen.has(s.toLowerCase())) {
            seen.add(s.toLowerCase())
            merged.push(s)
          }
        })
      })

      return merged.length > 0 ? merged : DEFAULT_SERVING_UNITS
    },
    {
      keepPreviousData: true,
    }
  )
}

export const bulkStatusChange = (payload: {
  ids: number[]
  status: string
}) => {
  console.log('Bulk PATCH status change API call:', {
    url: apiUrl.MEALS_STATUS_CHANGE,
    payload,
  })
  return patchData(apiUrl.MEALS_STATUS_CHANGE, payload)
}

export const useBulkStatusChange = () => {
  const { enqueueSnackbar } = useSnackbarManager()
  const queryClient = useQueryClient()

  return useMutation(bulkStatusChange, {
    onSuccess: () => {
      enqueueSnackbar('Status changed successfully', { variant: 'success' })
      queryClient.invalidateQueries({ queryKey: ['meals_list'] })
    },
    onError: (error: any) => {
      console.error('Bulk status change error:', error)
      console.error('Error response:', error?.response)
      console.error('Error data:', error?.response?.data)

      const errorData = error?.response?.data
      if (Array.isArray(errorData?.errors)) {
        // Show the first error message from the array
        console.log('Error messages:', errorData.errors)
        enqueueSnackbar(errorData.errors[0], { variant: 'error' })
      } else {
        console.log('Single error message:', errorData?.message)
        enqueueSnackbar(errorData?.message || 'Failed to change status', {
          variant: 'error',
        })
      }
    },
  })
}
