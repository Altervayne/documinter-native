import { describe, expect, it } from 'vitest'

import { scrollToReveal, tabMaxWidth, TAB_MAX_SHARE, TAB_MIN_PX, TAB_REVEAL_MARGIN_PX } from './tabStripLayout'

describe('tabMaxWidth', () => {
   it('caps a tab at 40% of the room the strip has for tabs', () => {
      expect(TAB_MAX_SHARE).toBe(0.4)
      expect(tabMaxWidth(1000)).toBe(400)
      expect(tabMaxWidth(1234)).toBe(493)
   })

   it('never caps a tab under its 120 px minimum, however narrow the strip', () => {
      expect(TAB_MIN_PX).toBe(120)
      expect(tabMaxWidth(200)).toBe(120)
      expect(tabMaxWidth(1)).toBe(120)
   })

   it('caps nothing before the strip is laid out', () => {
      expect(tabMaxWidth(0)).toBeNull()
      expect(tabMaxWidth(-30)).toBeNull()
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
