import { handleFormKeyDown } from './formKeyboardNavigation'

function dispatchKey(
  target: HTMLElement,
  key: string,
  options: KeyboardEventInit = {}
) {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...options,
  })
  target.dispatchEvent(event)
  return event
}

function mockRect(
  el: HTMLElement,
  rect: { left: number; top: number; width: number; height: number }
) {
  el.getBoundingClientRect = () =>
    ({
      left: rect.left,
      top: rect.top,
      right: rect.left + rect.width,
      bottom: rect.top + rect.height,
      width: rect.width,
      height: rect.height,
      x: rect.left,
      y: rect.top,
      toJSON: () => ({}),
    }) as DOMRect
}

describe('formKeyboardNavigation', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    document.addEventListener('keydown', handleFormKeyDown)
  })

  afterEach(() => {
    document.removeEventListener('keydown', handleFormKeyDown)
    document.body.innerHTML = ''
  })

  it('moves forward on Enter and backward on Shift+Enter across inputs in a form scope', () => {
    document.body.innerHTML = `
      <div data-form-nav-scope="true">
        <input id="f1" type="text" />
        <input id="f2" type="text" />
        <input id="f3" type="text" disabled />
        <input id="f4" type="text" />
      </div>
    `
    const f1 = document.getElementById('f1') as HTMLInputElement
    const f2 = document.getElementById('f2') as HTMLInputElement
    const f4 = document.getElementById('f4') as HTMLInputElement

    f1.focus()
    expect(document.activeElement).toBe(f1)

    const e1 = dispatchKey(f1, 'Enter')
    expect(e1.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(f2)

    // Skips disabled f3 and jumps to f4
    dispatchKey(f2, 'Enter')
    expect(document.activeElement).toBe(f4)

    // Shift+Enter moves back to f2
    dispatchKey(f4, 'Enter', { shiftKey: true })
    expect(document.activeElement).toBe(f2)
  })

  it('supports ArrowDown, ArrowUp, ArrowRight, and ArrowLeft in a 2D grid', () => {
    document.body.innerHTML = `
      <div data-form-nav-scope="true">
        <input id="r1c1" type="text" />
        <input id="r1c2" type="text" />
        <input id="r2c1" type="text" />
        <input id="r2c2" type="text" />
      </div>
    `
    const r1c1 = document.getElementById('r1c1') as HTMLInputElement
    const r1c2 = document.getElementById('r1c2') as HTMLInputElement
    const r2c1 = document.getElementById('r2c1') as HTMLInputElement
    const r2c2 = document.getElementById('r2c2') as HTMLInputElement

    mockRect(r1c1, { left: 0, top: 0, width: 100, height: 36 })
    mockRect(r1c2, { left: 120, top: 0, width: 100, height: 36 })
    mockRect(r2c1, { left: 0, top: 60, width: 100, height: 36 })
    mockRect(r2c2, { left: 120, top: 60, width: 100, height: 36 })

    r1c1.focus()
    dispatchKey(r1c1, 'ArrowRight')
    expect(document.activeElement).toBe(r1c2)

    dispatchKey(r1c2, 'ArrowDown')
    expect(document.activeElement).toBe(r2c2)

    dispatchKey(r2c2, 'ArrowLeft')
    expect(document.activeElement).toBe(r2c1)

    dispatchKey(r2c1, 'ArrowUp')
    expect(document.activeElement).toBe(r1c1)
  })

  it('preserves caret movement inside non-empty text inputs until boundary is reached', () => {
    document.body.innerHTML = `
      <div data-form-nav-scope="true">
        <input id="f1" type="text" value="hello" />
        <input id="f2" type="text" value="world" />
      </div>
    `
    const f1 = document.getElementById('f1') as HTMLInputElement
    const f2 = document.getElementById('f2') as HTMLInputElement

    f1.focus()
    f1.setSelectionRange(2, 2)

    const midEvent = dispatchKey(f1, 'ArrowRight')
    expect(midEvent.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(f1)

    f1.setSelectionRange(5, 5)
    const endEvent = dispatchKey(f1, 'ArrowRight')
    expect(endEvent.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(f2)
  })

  it('preserves Enter for newlines in textarea and allows Ctrl+Enter to advance', () => {
    document.body.innerHTML = `
      <div data-form-nav-scope="true">
        <textarea id="ta">line 1\nline 2</textarea>
        <input id="next" type="text" />
      </div>
    `
    const ta = document.getElementById('ta') as HTMLTextAreaElement
    const next = document.getElementById('next') as HTMLInputElement

    ta.focus()
    const plainEnter = dispatchKey(ta, 'Enter')
    expect(plainEnter.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(ta)

    const ctrlEnter = dispatchKey(ta, 'Enter', { ctrlKey: true })
    expect(ctrlEnter.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(next)
  })

  it('does not hijack inputs outside a form scope', () => {
    document.body.innerHTML = `
      <div>
        <input id="search1" type="text" />
        <input id="search2" type="text" />
      </div>
    `
    const s1 = document.getElementById('search1') as HTMLInputElement
    s1.focus()
    const ev = dispatchKey(s1, 'Enter')
    expect(ev.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(s1)
  })

  it('navigates open qbs-core AutoComplete suggestions with ArrowDown/Enter and advances to next field', () => {
    jest.useFakeTimers()
    document.body.innerHTML = `
      <div data-form-nav-scope="true">
        <div class="fullWidth">
          <input id="ac" class="qbs-textfield-default" type="text" />
          <ul class="qbs-autocomplete-suggestions bottom">
            <li id="opt1">Breakfast</li>
            <li id="opt2">Lunch</li>
          </ul>
        </div>
        <input id="after" type="text" />
      </div>
    `
    const ac = document.getElementById('ac') as HTMLInputElement
    const opt2 = document.getElementById('opt2') as HTMLElement
    const after = document.getElementById('after') as HTMLInputElement
    const onOpt2Click = jest.fn()
    opt2.addEventListener('click', onOpt2Click)

    ac.focus()
    dispatchKey(ac, 'ArrowDown')
    dispatchKey(ac, 'ArrowDown')
    expect(opt2.getAttribute('data-kbd-active')).toBe('true')

    dispatchKey(ac, 'Enter')
    expect(onOpt2Click).toHaveBeenCalledTimes(1)

    jest.runAllTimers()
    expect(document.activeElement).toBe(after)
    jest.useRealTimers()
  })
})
