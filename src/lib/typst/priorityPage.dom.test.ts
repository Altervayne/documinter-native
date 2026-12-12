// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest'

import { priorityPageOf } from './priorityPage'

/** A canvas page element 612 pt wide, displayed `widthPx` CSS pixels wide. */
function pageElement(pageIndex: string, widthPx: number): HTMLElement {
   const element = document.createElement('div')
   element.dataset.pageIndex = pageIndex
   element.dataset.pageWidthPt = '612'
   element.dataset.pageHeightPt = '792'
   element.getBoundingClientRect = () => ({ width: widthPx } as DOMRect)
   return element
}

afterEach(() => {
   Object.assign(window, { devicePixelRatio: 1 })
})

describe('priorityPageOf', () => {
   it('reads the page and the density its image is asked at, in thousandths', () => {
      expect(priorityPageOf(pageElement('2', 760))).toEqual({ page: 2, milli: 1242 })
      Object.assign(window, { devicePixelRatio: 2 })
      expect(priorityPageOf(pageElement('2', 760))).toEqual({ page: 2, milli: 2484 })
   })

   it('follows the width the page image density follows over the displayed width', () => {
      const element = pageElement('1', 900)
      element.dataset.pageDensityWidth = '760'
      expect(priorityPageOf(element)).toEqual({ page: 1, milli: 1242 })
   })

   it('is null without an element, a page index or a width', () => {
      expect(priorityPageOf(null)).toBeNull()
      const unnumbered = pageElement('0', 760)
      delete unnumbered.dataset.pageIndex
      expect(priorityPageOf(unnumbered)).toBeNull()
      expect(priorityPageOf(pageElement('0', 0))).toBeNull()
   })
})
