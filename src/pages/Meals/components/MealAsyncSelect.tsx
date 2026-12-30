import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { fetchMeals } from '../api'

type MealAsyncSelectProps = {
  mealTime?: string
  value?: number | string | null
  selectedMeal?: any
  excludeIds?: number[]
  placeholder?: string
  disabled?: boolean
  error?: string
  perPage?: number
  onChange: (meal: any | null) => void
}

const PER_PAGE_DEFAULT = 25

export default function MealAsyncSelect({
  mealTime,
  value,
  selectedMeal,
  excludeIds = [],
  placeholder = 'Select meal',
  disabled = false,
  error,
  perPage = PER_PAGE_DEFAULT,
  onChange,
}: MealAsyncSelectProps) {
  const [open, setOpen] = useState(false)
  const [searchText, setSearchText] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [items, setItems] = useState<any[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({})

  const containerRef = useRef<HTMLDivElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const requestIdRef = useRef(0)

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchText.trim())
    }, 300)
    return () => clearTimeout(timer)
  }, [searchText])

  // Position portal dropdown relative to trigger
  const updatePosition = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const viewportHeight = window.innerHeight
    const dropdownMaxHeight = 280
    const spaceBelow = viewportHeight - rect.bottom
    const spaceAbove = rect.top
    const openUpwards =
      spaceBelow < dropdownMaxHeight && spaceAbove > spaceBelow

    const width = Math.max(rect.width, 260)
    const left = Math.min(rect.left, Math.max(8, window.innerWidth - width - 8))

    setDropdownStyle({
      position: 'fixed',
      left,
      width,
      zIndex: 9999,
      ...(openUpwards
        ? { bottom: viewportHeight - rect.top + 4 }
        : { top: rect.bottom + 4 }),
    })
  }, [])

  useEffect(() => {
    if (!open) return
    updatePosition()
    const handleReposition = () => updatePosition()
    window.addEventListener('resize', handleReposition)
    window.addEventListener('scroll', handleReposition, true)
    return () => {
      window.removeEventListener('resize', handleReposition)
      window.removeEventListener('scroll', handleReposition, true)
    }
  }, [open, updatePosition])

  // Focus search input when dropdown opens
  useEffect(() => {
    if (open) {
      setTimeout(() => searchInputRef.current?.focus(), 0)
    } else {
      setSearchText('')
      setDebouncedSearch('')
    }
  }, [open])

  // Close on click outside
  useEffect(() => {
    if (!open) return
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node
      if (
        containerRef.current?.contains(target) ||
        dropdownRef.current?.contains(target)
      ) {
        return
      }
      setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [open])

  // Fetch meals page from API
  const loadPage = useCallback(
    async (targetPage: number, query: string, append: boolean) => {
      const reqId = ++requestIdRef.current
      if (append) {
        setLoadingMore(true)
      } else {
        setLoading(true)
      }

      try {
        const effectivePerPage = query ? Math.max(perPage, 100) : perPage
        const qLower = query.trim().toLowerCase()

        let currentPage = targetPage
        let nextTotalPages = targetPage
        let nextTotalCount = 0
        const collected: any[] = []
        const seenIds = new Set<string>()
        const maxExtraPages = qLower && !append ? 5 : 1

        for (let step = 0; step < maxExtraPages; step++) {
          const res: any = await fetchMeals({
            page: currentPage,
            per_page: effectivePerPage,
            search: query || undefined,
            meal_time: mealTime || undefined,
            status: 'active',
          } as any)

          if (reqId !== requestIdRef.current) return

          const rawFetchedMeals = Array.isArray(res?.meals) ? res.meals : []
          const matched = qLower
            ? rawFetchedMeals.filter((m: any) =>
                String(m?.name ?? '')
                  .trim()
                  .toLowerCase()
                  .startsWith(qLower)
              )
            : rawFetchedMeals

          matched.forEach((m: any) => {
            if (!seenIds.has(String(m.id))) {
              seenIds.add(String(m.id))
              collected.push(m)
            }
          })

          const meta = res?.meta ?? {}
          currentPage = Number(meta?.current_page ?? currentPage)
          nextTotalPages = Number(
            meta?.total_pages ??
              (rawFetchedMeals.length < effectivePerPage
                ? currentPage
                : currentPage + 1)
          )
          nextTotalCount = Number(meta?.total_count ?? collected.length)

          if (
            !qLower ||
            collected.length >= perPage ||
            currentPage >= nextTotalPages
          ) {
            break
          }
          currentPage += 1
        }

        const fetchedMeals = qLower
          ? collected.sort((a: any, b: any) =>
              String(a?.name ?? '').localeCompare(String(b?.name ?? ''))
            )
          : collected

        setPage(currentPage)
        setTotalPages(Math.max(1, nextTotalPages))
        setTotalCount(nextTotalCount)

        if (append) {
          setItems((prev) => {
            const seen = new Set(prev.map((m) => String(m.id)))
            const merged = [...prev]
            fetchedMeals.forEach((m: any) => {
              if (!seen.has(String(m.id))) {
                seen.add(String(m.id))
                merged.push(m)
              }
            })
            return merged
          })
        } else {
          setItems(fetchedMeals)
        }
      } catch {
        if (reqId !== requestIdRef.current) return
        if (!append) {
          setItems([])
          setTotalPages(1)
          setTotalCount(0)
        }
      } finally {
        if (reqId === requestIdRef.current) {
          setLoading(false)
          setLoadingMore(false)
        }
      }
    },
    [mealTime, perPage]
  )

  // Load first page whenever dropdown opens, search changes, or mealTime changes
  useEffect(() => {
    if (!open) return
    loadPage(1, debouncedSearch, false)
  }, [open, debouncedSearch, mealTime, loadPage])

  const hasMore = page < totalPages

  const handleLoadMore = useCallback(() => {
    if (loading || loadingMore || !hasMore) return
    loadPage(page + 1, debouncedSearch, true)
  }, [loading, loadingMore, hasMore, loadPage, page, debouncedSearch])

  const handleListScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 60) {
      handleLoadMore()
    }
  }

  const visibleItems = useMemo(() => {
    const excluded = new Set(excludeIds.map((id) => String(id)))
    const selectedIdStr = value ? String(value) : ''
    return items.filter(
      (m) => !excluded.has(String(m.id)) || String(m.id) === selectedIdStr
    )
  }, [items, excludeIds, value])

  const displayValue = selectedMeal?.name ?? ''

  const handleSelect = (meal: any) => {
    onChange(meal)
    setOpen(false)
  }

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation()
    onChange(null)
  }

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={`flex h-[38px] w-full items-center justify-between rounded-md border bg-white px-2.5 text-left text-xs transition-colors ${
          error
            ? 'border-red-500'
            : open
              ? 'border-primaryGreen ring-1 ring-primaryGreen/30'
              : 'border-gray-300 hover:border-gray-400'
        } ${disabled ? 'cursor-not-allowed bg-gray-100 text-gray-400' : 'cursor-pointer'}`}
      >
        <span
          className={`truncate pr-1 ${
            displayValue ? 'text-gray-900' : 'text-gray-400'
          }`}
          title={displayValue || placeholder}
        >
          {displayValue || placeholder}
        </span>

        <span className="flex shrink-0 items-center gap-1 text-gray-400">
          {displayValue && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear meal"
              onClick={handleClear}
              className="flex h-4 w-4 items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-700"
            >
              ×
            </span>
          )}
          <svg
            className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M19 9l-7 7-7-7"
            />
          </svg>
        </span>
      </button>

      {open &&
        createPortal(
          <div
            ref={dropdownRef}
            style={dropdownStyle}
            className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg"
          >
            <div className="border-b border-gray-100 p-2">
              <input
                ref={searchInputRef}
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search meals..."
                className="w-full rounded-md border border-gray-300 px-2.5 py-1.5 text-xs text-gray-900 placeholder:text-gray-400 focus:border-primaryGreen focus:outline-none"
              />
            </div>

            <div
              onScroll={handleListScroll}
              className="max-h-[210px] overflow-y-auto"
            >
              {loading ? (
                <div className="py-6 text-center text-xs text-gray-500">
                  Loading meals...
                </div>
              ) : visibleItems.length === 0 ? (
                <div className="py-6 text-center text-xs text-gray-500">
                  No meals found
                </div>
              ) : (
                <>
                  {visibleItems.map((meal) => {
                    const isSelected = String(meal.id) === String(value ?? '')
                    const calories =
                      meal?.per_serving?.calories ??
                      meal?.total_calories ??
                      meal?.calories_breakdown?.calories
                    return (
                      <button
                        key={meal.id}
                        type="button"
                        onClick={() => handleSelect(meal)}
                        className={`flex w-full flex-col px-3 py-2 text-left text-xs transition-colors hover:bg-emerald-50 ${
                          isSelected
                            ? 'bg-emerald-50 font-semibold text-primaryGreen'
                            : 'text-gray-800'
                        }`}
                      >
                        <span className="truncate">{meal.name}</span>
                        {(calories != null || meal.serving_unit) && (
                          <span className="text-[10px] text-gray-500">
                            {calories != null ? `${calories} kcal` : ''}
                            {calories != null && meal.serving_unit ? ' · ' : ''}
                            {meal.serving_unit ? meal.serving_unit : ''}
                          </span>
                        )}
                      </button>
                    )
                  })}

                  {loadingMore && (
                    <div className="py-2 text-center text-[11px] text-gray-500">
                      Loading more...
                    </div>
                  )}

                  {!loadingMore && hasMore && (
                    <button
                      type="button"
                      onClick={handleLoadMore}
                      className="w-full border-t border-gray-100 py-2 text-center text-[11px] font-medium text-primaryGreen hover:bg-gray-50"
                    >
                      Load more ({items.length} of {totalCount})
                    </button>
                  )}
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}
