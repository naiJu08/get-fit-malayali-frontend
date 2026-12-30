export type NavDirection = 'next' | 'prev' | 'up' | 'down' | 'left' | 'right'

const FORM_SCOPE_SELECTOR = [
  '[data-form-nav-scope="true"]',
  '[data-testid="modal-outside"]',
  '[role="dialog"]',
  '.MuiDialog-root',
  '.MuiDrawer-root',
  'form',
].join(', ')

const NAVIGABLE_FIELD_SELECTOR = [
  'input:not([type="hidden"]):not([type="file"]):not([disabled])',
  'textarea:not([disabled])',
  'select:not([disabled])',
  '[contenteditable="true"]',
  '[data-form-nav-field="true"]:not([disabled])',
].join(', ')

const OPEN_POPUP_SELECTOR = [
  '[role="listbox"]',
  '.MuiAutocomplete-popper',
  '.MuiMenu-list',
  '.react-datepicker',
  '[data-searchable-select-dropdown="true"]',
].join(', ')

const NON_SELECTION_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'color',
  'range',
  'date',
  'time',
  'datetime-local',
  'month',
  'week',
])

export function findFormScope(element: HTMLElement | null): HTMLElement | null {
  if (!element) return null
  if (element.closest('[data-form-nav-ignore="true"]')) return null
  return element.closest<HTMLElement>(FORM_SCOPE_SELECTOR)
}

function isElementVisible(el: HTMLElement): boolean {
  if (el.hidden) return false
  if (el.getAttribute('aria-hidden') === 'true') return false
  if (el.tabIndex < 0) return false

  const style = window.getComputedStyle(el)
  if (style.display === 'none' || style.visibility === 'hidden') {
    return false
  }

  return true
}

function isNavigableField(el: HTMLElement): boolean {
  if (el.closest('[data-form-nav-ignore="true"]')) return false
  if (el.closest('.qbs-autocomplete-suggestions')) return false
  if (el.closest('[data-searchable-select-dropdown="true"]')) return false
  if (el.classList.contains('dropdown-search-input')) return false
  if (
    el.hasAttribute('disabled') ||
    el.getAttribute('aria-disabled') === 'true'
  ) {
    return false
  }

  // Skip readonly inputs unless they are custom dropdown triggers (e.g. qbs-core AutoComplete)
  if (
    el instanceof HTMLInputElement &&
    el.readOnly &&
    !el.classList.contains('qbs-textfield-default') &&
    el.getAttribute('data-form-nav-field') !== 'true'
  ) {
    return false
  }

  return isElementVisible(el)
}

export function getNavigableFormFields(scope: HTMLElement): HTMLElement[] {
  const candidates = Array.from(
    scope.querySelectorAll<HTMLElement>(NAVIGABLE_FIELD_SELECTOR)
  )
  return candidates.filter(isNavigableField)
}

function hasValidRect(rect: DOMRect): boolean {
  return rect.width > 0 && rect.height > 0
}

function findGeometricNeighbor(
  current: HTMLElement,
  fields: HTMLElement[],
  direction: 'up' | 'down' | 'left' | 'right'
): HTMLElement | null {
  const currentRect = current.getBoundingClientRect()
  if (!hasValidRect(currentRect)) return null

  const currentCenterX = currentRect.left + currentRect.width / 2
  const currentCenterY = currentRect.top + currentRect.height / 2
  const rowTolerance = Math.max(currentRect.height * 0.65, 22)

  let best: HTMLElement | null = null
  let bestScore = Number.POSITIVE_INFINITY

  for (const candidate of fields) {
    if (candidate === current) continue
    const rect = candidate.getBoundingClientRect()
    if (!hasValidRect(rect)) continue

    const centerX = rect.left + rect.width / 2
    const centerY = rect.top + rect.height / 2
    const dx = centerX - currentCenterX
    const dy = centerY - currentCenterY

    if (direction === 'down') {
      if (dy <= rowTolerance / 2) continue
      const horizontalOverlap =
        Math.min(currentRect.right, rect.right) -
        Math.max(currentRect.left, rect.left)
      const xPenalty = horizontalOverlap > 0 ? 0 : Math.abs(dx) * 2.5
      const score = dy + xPenalty
      if (score < bestScore) {
        bestScore = score
        best = candidate
      }
    } else if (direction === 'up') {
      if (dy >= -rowTolerance / 2) continue
      const horizontalOverlap =
        Math.min(currentRect.right, rect.right) -
        Math.max(currentRect.left, rect.left)
      const xPenalty = horizontalOverlap > 0 ? 0 : Math.abs(dx) * 2.5
      const score = Math.abs(dy) + xPenalty
      if (score < bestScore) {
        bestScore = score
        best = candidate
      }
    } else if (direction === 'right') {
      if (Math.abs(dy) > rowTolerance || dx <= 4) continue
      const score = dx + Math.abs(dy) * 3
      if (score < bestScore) {
        bestScore = score
        best = candidate
      }
    } else if (direction === 'left') {
      if (Math.abs(dy) > rowTolerance || dx >= -4) continue
      const score = Math.abs(dx) + Math.abs(dy) * 3
      if (score < bestScore) {
        bestScore = score
        best = candidate
      }
    }
  }

  return best
}

export function focusFormField(element: HTMLElement | null): boolean {
  if (!element) return false
  element.focus()
  if (typeof element.scrollIntoView === 'function') {
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  return true
}

export function moveFormFocus(
  current: HTMLElement,
  direction: NavDirection,
  scopeOverride?: HTMLElement | null
): boolean {
  const scope = scopeOverride ?? findFormScope(current)
  if (!scope) return false

  const fields = getNavigableFormFields(scope)
  if (fields.length <= 1) return false

  const currentIndex = fields.indexOf(current)
  if (currentIndex === -1) return false

  let target: HTMLElement | null = null

  if (direction === 'next') {
    target = fields[currentIndex + 1] ?? null
  } else if (direction === 'prev') {
    target = fields[currentIndex - 1] ?? null
  } else {
    target = findGeometricNeighbor(current, fields, direction)
    if (!target) {
      if (direction === 'down' || direction === 'right') {
        target = fields[currentIndex + 1] ?? null
      } else {
        target = fields[currentIndex - 1] ?? null
      }
    }
  }

  return focusFormField(target)
}

function isAtHorizontalBoundary(
  el: HTMLInputElement | HTMLTextAreaElement,
  direction: 'left' | 'right'
): boolean {
  if (
    el instanceof HTMLInputElement &&
    (NON_SELECTION_INPUT_TYPES.has(el.type) || el.readOnly)
  ) {
    return true
  }

  const valueLength = el.value.length
  if (valueLength === 0) return true

  try {
    const start = el.selectionStart
    const end = el.selectionEnd
    if (start === null || end === null) {
      return true
    }
    if (direction === 'left') {
      return start === 0 && end === 0
    }
    return start === valueLength && end === valueLength
  } catch {
    return true
  }
}

function isAtTextareaVerticalBoundary(
  el: HTMLTextAreaElement,
  direction: 'up' | 'down'
): boolean {
  const value = el.value
  if (!value) return true

  const start = el.selectionStart ?? 0
  const end = el.selectionEnd ?? value.length

  if (direction === 'up') {
    return !value.slice(0, start).includes('\n')
  }
  return !value.slice(end).includes('\n')
}

function handleQbsAutoCompleteKeyDown(
  event: KeyboardEvent,
  target: HTMLElement
): boolean {
  const container = target.closest<HTMLElement>('.fullWidth, .autoWidth')
  if (!container) return false

  const suggestionsList = container.querySelector<HTMLElement>(
    'ul.qbs-autocomplete-suggestions'
  )
  if (!suggestionsList) return false

  const items = Array.from(suggestionsList.querySelectorAll<HTMLElement>('li'))
  if (items.length === 0) return false

  const activeIndex = items.findIndex(
    (item) => item.getAttribute('data-kbd-active') === 'true'
  )

  const setActiveItem = (nextIndex: number) => {
    items.forEach((item, idx) => {
      if (idx === nextIndex) {
        item.setAttribute('data-kbd-active', 'true')
        item.style.backgroundColor = '#ecfdf5'
        if (typeof item.scrollIntoView === 'function') {
          item.scrollIntoView({ block: 'nearest' })
        }
      } else {
        item.removeAttribute('data-kbd-active')
        item.style.backgroundColor = ''
      }
    })
  }

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    const nextIndex = activeIndex < items.length - 1 ? activeIndex + 1 : 0
    setActiveItem(nextIndex)
    return true
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault()
    const prevIndex = activeIndex > 0 ? activeIndex - 1 : items.length - 1
    setActiveItem(prevIndex)
    return true
  }

  if (event.key === 'Enter') {
    event.preventDefault()
    const chosen = items[activeIndex >= 0 ? activeIndex : 0]
    chosen?.click()
    const mainInput =
      container.querySelector<HTMLElement>('input.qbs-textfield-default') ??
      target
    window.setTimeout(() => {
      moveFormFocus(mainInput, event.shiftKey ? 'prev' : 'next')
    }, 0)
    return true
  }

  if (event.key === 'Escape') {
    event.preventDefault()
    const toggleBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="toggle"]'
    )
    toggleBtn?.click()
    return true
  }

  return false
}

function hasOpenExternalPopup(target: HTMLElement): boolean {
  if (target.getAttribute('aria-expanded') === 'true') return true
  if (document.querySelector(OPEN_POPUP_SELECTOR)) return true
  return false
}

export function handleFormKeyDown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.altKey) return

  const key = event.key
  if (
    key !== 'Enter' &&
    key !== 'ArrowDown' &&
    key !== 'ArrowUp' &&
    key !== 'ArrowLeft' &&
    key !== 'ArrowRight' &&
    key !== 'Escape'
  ) {
    return
  }

  const target = event.target as HTMLElement | null
  if (!target) return

  // Handle qbs-core AutoComplete open dropdown before anything else
  if (
    target.classList.contains('qbs-textfield-default') ||
    target.classList.contains('dropdown-search-input')
  ) {
    if (handleQbsAutoCompleteKeyDown(event, target)) {
      return
    }
  }

  if (key === 'Escape') return

  const activeField = target.matches(NAVIGABLE_FIELD_SELECTOR)
    ? target
    : target.closest<HTMLElement>(
        '[contenteditable="true"], [data-form-nav-field="true"]'
      )

  if (!activeField || !isNavigableField(activeField)) return

  const scope = findFormScope(activeField)
  if (!scope) return

  // Do not hijack keys when an external popup/listbox/datepicker is open
  if (
    (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter') &&
    hasOpenExternalPopup(activeField)
  ) {
    return
  }

  const isTextarea = activeField instanceof HTMLTextAreaElement
  const isInput = activeField instanceof HTMLInputElement
  const isSelect = activeField instanceof HTMLSelectElement
  const isContentEditable =
    activeField.getAttribute('contenteditable') === 'true'

  if (key === 'Enter') {
    // Preserve newline in multiline editors unless Ctrl/Meta is held
    if (isTextarea || isContentEditable) {
      if (event.ctrlKey || event.metaKey) {
        if (
          moveFormFocus(activeField, event.shiftKey ? 'prev' : 'next', scope)
        ) {
          event.preventDefault()
        }
      }
      return
    }

    if (event.ctrlKey || event.metaKey) return

    if (moveFormFocus(activeField, event.shiftKey ? 'prev' : 'next', scope)) {
      event.preventDefault()
    }
    return
  }

  if (event.ctrlKey || event.metaKey) return

  if (key === 'ArrowDown' || key === 'ArrowUp') {
    if (isSelect) return
    if (isContentEditable) {
      const text = activeField.textContent?.trim() ?? ''
      if (text.length > 0) return
    }
    if (
      isTextarea &&
      !isAtTextareaVerticalBoundary(
        activeField,
        key === 'ArrowDown' ? 'down' : 'up'
      )
    ) {
      return
    }

    const direction = key === 'ArrowDown' ? 'down' : 'up'
    if (moveFormFocus(activeField, direction, scope)) {
      event.preventDefault()
    }
    return
  }

  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    if (isContentEditable || isSelect) return
    if (activeField.getAttribute('aria-expanded') === 'true') return
    const direction = key === 'ArrowLeft' ? 'left' : 'right'

    if (
      (isInput || isTextarea) &&
      !isAtHorizontalBoundary(activeField, direction)
    ) {
      return
    }

    if (moveFormFocus(activeField, direction, scope)) {
      event.preventDefault()
    }
  }
}
