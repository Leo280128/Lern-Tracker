import { afterEach, describe, expect, it, vi } from 'vitest'
import { enterFocus, isFocused, leaveFocus, onFocusChange } from './focusMode'

describe('focusMode', () => {
  afterEach(() => leaveFocus())

  it('ist zunächst aus und lässt sich an- und ausschalten', () => {
    expect(isFocused()).toBe(false)
    enterFocus()
    expect(isFocused()).toBe(true)
    leaveFocus()
    expect(isFocused()).toBe(false)
  })

  it('meldet nur echte Änderungen und hört nach dem Abmelden auf', () => {
    const listener = vi.fn()
    const stop = onFocusChange(listener)
    enterFocus()
    enterFocus()
    expect(listener).toHaveBeenCalledTimes(1)
    leaveFocus()
    expect(listener).toHaveBeenCalledTimes(2)
    stop()
    enterFocus()
    expect(listener).toHaveBeenCalledTimes(2)
  })
})
