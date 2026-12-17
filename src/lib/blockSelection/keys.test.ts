import { describe, expect, it } from 'vitest'

import { blockKeyActionOf, type BlockKeyEvent } from './keys'

// Where each layout puts the clipboard letters when it types no Latin letter there (Cyrillic JCUKEN).
const CYRILLIC = { x: 'ч', c: 'с', v: 'м' }

function keydown(overrides: Partial<BlockKeyEvent>): BlockKeyEvent {
   return {
      key: '', code: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
      repeat: false, isComposing: false, defaultPrevented: false, ...overrides,
   }
}

const chord = (key: string, code: string, overrides: Partial<BlockKeyEvent> = {}): BlockKeyEvent =>
   keydown({ key, code, ctrlKey: true, ...overrides })

describe('the clipboard chords', () => {
   const LAYOUTS: { layout: string; keys: Record<'x' | 'c' | 'v', [string, string]> }[] = [
      { layout: 'qwerty', keys: { x: ['x', 'KeyX'], c: ['c', 'KeyC'], v: ['v', 'KeyV'] } },
      { layout: 'azerty', keys: { x: ['x', 'KeyX'], c: ['c', 'KeyC'], v: ['v', 'KeyV'] } },
      { layout: 'german', keys: { x: ['x', 'KeyX'], c: ['c', 'KeyC'], v: ['v', 'KeyV'] } },
      { layout: 'cyrillic', keys: { x: [CYRILLIC.x, 'KeyX'], c: [CYRILLIC.c, 'KeyC'], v: [CYRILLIC.v, 'KeyV'] } },
   ]
   const ACTION = { x: 'cut', c: 'copy', v: 'paste' } as const

   for (const { layout, keys } of LAYOUTS) {
      it(`reads Ctrl+X, C and V on ${layout}`, () => {
         for (const letter of ['x', 'c', 'v'] as const) {
            const [key, code] = keys[letter]
            expect(blockKeyActionOf(chord(key, code)), `${layout} ${letter}`).toBe(ACTION[letter])
         }
      })
   }

   it('reads a capital letter with Caps Lock on, and the Command key', () => {
      expect(blockKeyActionOf(chord('X', 'KeyX'))).toBe('cut')
      expect(blockKeyActionOf(keydown({ key: 'c', code: 'KeyC', metaKey: true }))).toBe('copy')
   })

   it('does not read a Latin letter by its place when the layout types another Latin letter there', () => {
      expect(blockKeyActionOf(chord('b', 'KeyX'))).toBeNull()
      expect(blockKeyActionOf(chord('z', 'KeyV'))).toBeNull()
   })

   it('takes no repeat of Cut, Copy or Paste', () => {
      for (const [key, code] of [['x', 'KeyX'], ['c', 'KeyC'], ['v', 'KeyV']]) {
         expect(blockKeyActionOf(chord(key, code, { repeat: true }))).toBeNull()
      }
   })

   it('takes no Shift, Alt or AltGr variant', () => {
      for (const extra of [{ shiftKey: true }, { altKey: true }]) {
         expect(blockKeyActionOf(chord('x', 'KeyX', extra))).toBeNull()
         expect(blockKeyActionOf(chord('c', 'KeyC', extra))).toBeNull()
         expect(blockKeyActionOf(chord('v', 'KeyV', extra))).toBeNull()
      }
   })

   it('takes the letters without a command key as typing', () => {
      expect(blockKeyActionOf(keydown({ key: 'x', code: 'KeyX' }))).toBeNull()
   })

   it('takes no other command chord', () => {
      expect(blockKeyActionOf(chord('z', 'KeyZ'))).toBeNull()
      expect(blockKeyActionOf(chord('ArrowUp', 'ArrowUp'))).toBeNull()
      expect(blockKeyActionOf(chord('Delete', 'Delete'))).toBeNull()
   })
})

describe('the plain keys', () => {
   it('reads the arrows, Delete, Enter and Escape', () => {
      expect(blockKeyActionOf(keydown({ key: 'ArrowUp' }))).toBe('previous')
      expect(blockKeyActionOf(keydown({ key: 'ArrowDown' }))).toBe('next')
      expect(blockKeyActionOf(keydown({ key: 'Delete' }))).toBe('delete')
      expect(blockKeyActionOf(keydown({ key: 'Enter' }))).toBe('edit')
      expect(blockKeyActionOf(keydown({ key: 'Escape' }))).toBe('escape')
   })

   it('repeats the arrows and nothing else', () => {
      expect(blockKeyActionOf(keydown({ key: 'ArrowUp', repeat: true }))).toBe('previous')
      expect(blockKeyActionOf(keydown({ key: 'ArrowDown', repeat: true }))).toBe('next')
      for (const key of ['Delete', 'Enter', 'Escape']) {
         expect(blockKeyActionOf(keydown({ key, repeat: true })), key).toBeNull()
      }
   })

   it('leaves Backspace alone', () => {
      expect(blockKeyActionOf(keydown({ key: 'Backspace' }))).toBeNull()
   })

   it('takes no modified arrow, Delete, Enter or Escape', () => {
      for (const key of ['ArrowUp', 'ArrowDown', 'Delete', 'Enter', 'Escape']) {
         for (const extra of [{ shiftKey: true }, { altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
            expect(blockKeyActionOf(keydown({ key, ...extra })), `${key} ${Object.keys(extra)[0]}`).toBeNull()
         }
      }
   })

   it('takes nothing during composition or once another handler claimed the key', () => {
      expect(blockKeyActionOf(keydown({ key: 'ArrowDown', isComposing: true }))).toBeNull()
      expect(blockKeyActionOf(keydown({ key: 'Escape', defaultPrevented: true }))).toBeNull()
      expect(blockKeyActionOf(chord('v', 'KeyV', { defaultPrevented: true }))).toBeNull()
   })
})
