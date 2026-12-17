import { describe, expect, it } from 'vitest'

import { blockKeyStandsDown, hasTextRange, type BlockKeyState } from './rules'
import type { BlockKeyAction } from './keys'

const OPEN: BlockKeyState = { isHostTarget: true, overlayOpen: false, dragActive: false, hasTextRange: false }
const ACTIONS: BlockKeyAction[] = ['cut', 'copy', 'paste', 'previous', 'next', 'delete', 'edit', 'escape']

describe('blockKeyStandsDown', () => {
   it('lets every action through on a quiet canvas host', () => {
      for (const action of ACTIONS) expect(blockKeyStandsDown(action, OPEN), action).toBe(false)
   })

   it('stands down when the press came from inside a block', () => {
      for (const action of ACTIONS) expect(blockKeyStandsDown(action, { ...OPEN, isHostTarget: false }), action).toBe(true)
   })

   it('stands down under a menu, a popover or a modal', () => {
      for (const action of ACTIONS) expect(blockKeyStandsDown(action, { ...OPEN, overlayOpen: true }), action).toBe(true)
   })

   it('stands down while a block is being dragged', () => {
      for (const action of ACTIONS) expect(blockKeyStandsDown(action, { ...OPEN, dragActive: true }), action).toBe(true)
   })

   it('leaves Cut and Copy to selected text, and nothing else', () => {
      const withRange = { ...OPEN, hasTextRange: true }
      expect(blockKeyStandsDown('cut', withRange)).toBe(true)
      expect(blockKeyStandsDown('copy', withRange)).toBe(true)
      expect(blockKeyStandsDown('paste', withRange)).toBe(false)
      expect(blockKeyStandsDown('next', withRange)).toBe(false)
   })
})

describe('hasTextRange', () => {
   it('is true only for a non-collapsed range', () => {
      expect(hasTextRange(null)).toBe(false)
      expect(hasTextRange({ isCollapsed: true, rangeCount: 1 })).toBe(false)
      expect(hasTextRange({ isCollapsed: true, rangeCount: 0 })).toBe(false)
      expect(hasTextRange({ isCollapsed: false, rangeCount: 0 })).toBe(false)
      expect(hasTextRange({ isCollapsed: false, rangeCount: 1 })).toBe(true)
   })
})
