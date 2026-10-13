import { describe, expect, it } from 'vitest'

import { createKeyboardMenuGuard, isMenuKey, isMenuKeyRelease, type MenuKeyEvent } from './keyboardMenuGuard'

// The menu keys, and the guard that takes the one contextmenu event the webview raises for them.

function key(init: Partial<MenuKeyEvent>): MenuKeyEvent {
   return { key: '', code: '', shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...init }
}

describe('isMenuKey', () => {
   it('is Shift+F10 and the Menu key', () => {
      expect(isMenuKey(key({ key: 'F10', code: 'F10', shiftKey: true }))).toBe(true)
      expect(isMenuKey(key({ key: 'ContextMenu', code: 'ContextMenu' }))).toBe(true)
      expect(isMenuKey(key({ key: 'ContextMenu', code: 'ContextMenu', shiftKey: true }))).toBe(true)
      // A layout or a driver that names the key only by its place.
      expect(isMenuKey(key({ key: 'Unidentified', code: 'ContextMenu' }))).toBe(true)
   })

   it('is not F10 alone, nor either key with Ctrl, Alt or Meta', () => {
      expect(isMenuKey(key({ key: 'F10', code: 'F10' }))).toBe(false)
      expect(isMenuKey(key({ key: 'F10', code: 'F10', shiftKey: true, ctrlKey: true }))).toBe(false)
      expect(isMenuKey(key({ key: 'ContextMenu', code: 'ContextMenu', altKey: true }))).toBe(false)
      expect(isMenuKey(key({ key: 'ContextMenu', code: 'ContextMenu', metaKey: true }))).toBe(false)
   })

   it('knows either key\'s release, Shift let go first or not', () => {
      expect(isMenuKeyRelease({ key: 'F10', code: 'F10' })).toBe(true)
      expect(isMenuKeyRelease({ key: 'ContextMenu', code: 'ContextMenu' })).toBe(true)
      expect(isMenuKeyRelease({ key: 'Shift', code: 'ShiftLeft' })).toBe(false)
   })
})

describe('createKeyboardMenuGuard', () => {
   it('takes nothing until it is armed', () => {
      expect(createKeyboardMenuGuard().takes(0)).toBe(false)
   })

   it('takes the one contextmenu raised with the key down (Shift+F10)', () => {
      const guard = createKeyboardMenuGuard()
      guard.arm(100)
      expect(guard.takes(101)).toBe(true)
      expect(guard.takes(102)).toBe(false)
   })

   it('takes the Menu key\'s contextmenu raised on its release, after a long press', () => {
      const guard = createKeyboardMenuGuard()
      guard.arm(100)
      guard.release(2100)
      expect(guard.takes(2105)).toBe(true)
   })

   it('lapses shortly after the release, so a later right-click is never swallowed', () => {
      const guard = createKeyboardMenuGuard()
      guard.arm(100)
      guard.release(150)
      expect(guard.takes(1000)).toBe(false)
      // A lapsed guard is spent: the next right-click is a right-click.
      expect(guard.takes(1001)).toBe(false)
   })

   it('lapses after a very long hold whose release was never seen', () => {
      const guard = createKeyboardMenuGuard()
      guard.arm(0)
      expect(guard.takes(60_000)).toBe(false)
   })

   it('starts over on each press of the key', () => {
      const guard = createKeyboardMenuGuard()
      guard.arm(0)
      guard.release(10)
      guard.arm(5000)
      expect(guard.takes(5600)).toBe(true)
   })
})
