import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { moveFormFocus } from '../../../utilities/formKeyboardNavigation'

export type SelectOption = {
  id: string | number
  name: string
  sublabel?: string
}

type SearchableSelectProps = {
  options: SelectOption[]
  value?: string | number | null
  placeholder?: string
  searchPlaceholder?: string
  searchable?: boolean
  clearable?: boolean
  disabled?: boolean
  error?: string
  onChange: (option: SelectOption | null) => void
}

export default function SearchableSelect({
  options,
  value,
  placeholder = 'Select...',
  searchPlaceholder = 'Search...',
  searchable = true,
  clearable = false,
  disabled = false,
  error,
  onChange,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [highlightedIndex, setHighlightedIndex] = useState(-1)
  const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({})

  const triggerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const selectedOption = useMemo(
    () =>
      options.find(
        (opt) =>
          String(opt.id) === String(value ?? '') ||
          String(opt.name) === String(value ?? '')
      ) ?? null,
    [options, value]
  )

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return options
    return options.filter((opt) => opt.name.toLowerCase().includes(q))
  }, [options, search])

  const updatePosition = useCallback(() => {
    const el = triggerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const viewportHeight = window.innerHeight
    const maxHeight = 260
    const spaceBelow = viewportHeight - rect.bottom
    const spaceAbove = rect.top
    const openUpwards = spaceBelow < maxHeight && spaceAbove > spaceBelow

    const width = Math.max(rect.width, 200)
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

  useEffect(() => {
    if (open) {
      const selectedIdx = selectedOption
        ? filteredOptions.findIndex(
            (opt) => String(opt.id) === String(selectedOption.id)
          )
        : -1
      setHighlightedIndex(
        selectedIdx >= 0 ? selectedIdx : filteredOptions.length > 0 ? 0 : -1
      )
      if (searchable) {
        setTimeout(() => inputRef.current?.focus(), 0)
      }
    } else {
      setSearch('')
      setHighlightedIndex(-1)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, searchable])

  useEffect(() => {
    if (!open) return
    setHighlightedIndex(filteredOptions.length > 0 ? 0 : -1)
  }, [search, open, filteredOptions.length])

  useEffect(() => {
    if (!open) return
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node
      if (
        triggerRef.current?.contains(target) ||
        dropdownRef.current?.contains(target)
      ) {
        return
      }
      setOpen(false)
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setOpen(false)
        buttonRef.current?.focus()
        return
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setHighlightedIndex((prev) =>
          filteredOptions.length === 0
            ? -1
            : prev < filteredOptions.length - 1
              ? prev + 1
              : 0
        )
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setHighlightedIndex((prev) =>
          filteredOptions.length === 0
            ? -1
            : prev > 0
              ? prev - 1
              : filteredOptions.length - 1
        )
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        const chosen =
          filteredOptions[highlightedIndex] ?? filteredOptions[0] ?? null
        if (chosen) {
          onChange(chosen)
        }
        setOpen(false)
        const triggerBtn = buttonRef.current
        if (triggerBtn) {
          window.setTimeout(() => {
            if (!moveFormFocus(triggerBtn, e.shiftKey ? 'prev' : 'next')) {
              triggerBtn.focus()
            }
          }, 0)
        }
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, filteredOptions, highlightedIndex, onChange])

  const handleSelect = (opt: SelectOption) => {
    onChange(opt)
    setOpen(false)
  }

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation()
    onChange(null)
  }

  return (
    <div ref={triggerRef} className="relative w-full">
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        aria-expanded={open}
        data-form-nav-field="true"
        onClick={() => !disabled && setOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (!open && e.key === ' ') {
            e.preventDefault()
            if (!disabled) setOpen(true)
          }
        }}
        className={`flex h-[36px] w-full items-center justify-between rounded-md border bg-white px-2.5 text-left text-xs transition-all ${
          error
            ? 'border-red-400 ring-1 ring-red-200'
            : open
              ? 'border-primaryGreen ring-2 ring-primaryGreen/20'
              : 'border-gray-300 hover:border-gray-400'
        } ${disabled ? 'cursor-not-allowed bg-gray-100 text-gray-400' : 'cursor-pointer'}`}
      >
        <span
          className={`truncate pr-1.5 ${
            selectedOption ? 'font-medium text-gray-800' : 'text-gray-400'
          }`}
          title={selectedOption?.name || placeholder}
        >
          {selectedOption?.name || placeholder}
        </span>

        <span className="flex shrink-0 items-center gap-1 text-gray-400">
          {clearable && selectedOption && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear selection"
              onClick={handleClear}
              className="flex h-4 w-4 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700"
            >
              ×
            </span>
          )}
          <svg
            className={`h-3.5 w-3.5 transition-transform duration-150 ${
              open ? 'rotate-180 text-primaryGreen' : ''
            }`}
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
            data-searchable-select-dropdown="true"
            style={dropdownStyle}
            className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-xl"
          >
            {searchable && (
              <div className="border-b border-gray-100 bg-gray-50/70 p-2">
                <div className="relative">
                  <svg
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z"
                    />
                  </svg>
                  <input
                    ref={inputRef}
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="w-full rounded-md border border-gray-300 bg-white py-1.5 pl-8 pr-2.5 text-xs text-gray-900 placeholder:text-gray-400 focus:border-primaryGreen focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="max-h-[210px] overflow-y-auto py-1">
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-gray-400">
                  No matching options
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected =
                    selectedOption != null &&
                    String(selectedOption.id) === String(opt.id)
                  const isHighlighted = idx === highlightedIndex
                  return (
                    <button
                      key={String(opt.id)}
                      type="button"
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => handleSelect(opt)}
                      className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                        isSelected
                          ? 'bg-emerald-50 font-semibold text-primaryGreen'
                          : isHighlighted
                            ? 'bg-gray-100 text-gray-900'
                            : 'text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      <span className="truncate">{opt.name}</span>
                      {isSelected && (
                        <svg
                          className="h-3.5 w-3.5 shrink-0 text-primaryGreen"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2.5}
                            d="M5 13l4 4L19 7"
                          />
                        </svg>
                      )}
                    </button>
                  )
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}
