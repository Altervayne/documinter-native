import { describe, expect, it } from 'vitest'

import { sameTabModes, scrollToReveal, tabWidthMode, TAB_MAX_PX, TAB_REVEAL_MARGIN_PX } from './tabStripLayout'

describe('tabWidthMode', () => {
   it('keeps everything on the active tab, whatever its width', () => {
      expect(tabWidthMode(40, true)).toBe('full')
      expect(tabWidthMode(160, true)).toBe('full')
   })

   it('hides the x of an idle tab under 124 px, until hover', () => {
      expect(tabWidthMode(124, false)).toBe('full')
      expect(tabWidthMode(123, false)).toBe('narrow')
      expect(tabWidthMode(96, false)).toBe('narrow')
   })

   it('shows only the mark of an idle tab under 56 px', () => {
      expect(tabWidthMode(56, false)).toBe('narrow')
      expect(tabWidthMode(55, false)).toBe('mark')
   })

   it('hides nothing before the tab is laid out', () => {
      expect(tabWidthMode(0, false)).toBe('full')
   })

   it('has a 320 px ceiling', () => {
      expect(TAB_MAX_PX).toBe(320)
   })
})

describe('sameTabModes', () => {
   it('compares the whole map', () => {
      expect(sameTabModes({ a: 'full', b: 'narrow' }, { b: 'narrow', a: 'full' })).toBe(true)
      expect(sameTabModes({ a: 'full' }, { a: 'narrow' })).toBe(false)
      expect(sameTabModes({ a: 'full' }, { a: 'full', b: 'full' })).toBe(false)
   })
})

describe('scrollToReveal', () => {
   const viewportWidth = 600
   const contentWidth  = 1500

   it('leaves the scroll alone for a tab clear of both margins', () => {
      expect(scrollToReveal({ tabLeft: 300, tabWidth: 120, scrollLeft: 200, viewportWidth, contentWidth })).toBe(200)
   })

   it('scrolls right until the tab clears the right margin', () => {
      const next = scrollToReveal({ tabLeft: 700, tabWidth: 160, scrollLeft: 0, viewportWidth, contentWidth })
      expect(next).toBe(700 + 160 - viewportWidth + TAB_REVEAL_MARGIN_PX)
   })

   it('scrolls left until the tab clears the left margin', () => {
      expect(scrollToReveal({ tabLeft: 300, tabWidth: 160, scrollLeft: 400, viewportWidth, contentWidth })).toBe(300 - TAB_REVEAL_MARGIN_PX)
   })

   it('never scrolls past either end', () => {
      expect(scrollToReveal({ tabLeft: 10, tabWidth: 160, scrollLeft: 300, viewportWidth, contentWidth })).toBe(0)
      expect(scrollToReveal({ tabLeft: 1340, tabWidth: 160, scrollLeft: 0, viewportWidth, contentWidth })).toBe(contentWidth - viewportWidth)
   })

   it('has nothing to scroll when the tabs fit', () => {
      expect(scrollToReveal({ tabLeft: 100, tabWidth: 160, scrollLeft: 0, viewportWidth, contentWidth: viewportWidth })).toBe(0)
   })
})
