import { describe, it, expect } from 'vitest'

import { clampedFirstTopMm, emptyMarginZones, firstTopMm, veilRect } from './templateVeil'
import { ptToMm } from './pageContentArea'
import type { PageMaster } from './model/types'

const A4 = { widthPt: 595.28, heightPt: 841.89 }

const LETTER: PageMaster = {
   id: 'm', name: 'Letter', paper: 'a4', margins: { top: 29, right: 20, bottom: 28, left: 20 }, items: [],
   firstContentTop: { unit: 'mm', value: 51 },
}

describe('the veil over the flow in template mode', () => {
   it('spans the paper width from where the text starts on each page to the bottom margin', () => {
      const first = veilRect(LETTER, 0, A4)
      expect(first.x).toBe(0)
      expect(first.width).toBe(A4.widthPt)
      expect(ptToMm(first.y)).toBe(51)
      expect(ptToMm(first.y + first.height)).toBe(269)
      expect(ptToMm(veilRect(LETTER, 1, A4).y)).toBe(29)
   })

   it('follows its dragged top edge on page one only', () => {
      expect(ptToMm(veilRect(LETTER, 0, A4, 60).y)).toBe(60)
      expect(ptToMm(veilRect(LETTER, 1, A4, 60).y)).toBe(29)
   })

   it('reads and clamps the first-page start in millimetres, to the half millimetre', () => {
      expect(firstTopMm(LETTER, A4)).toBe(51)
      expect(firstTopMm({ ...LETTER, firstContentTop: undefined }, A4)).toBe(29)
      expect(clampedFirstTopMm(51.3, LETTER, 297)).toBe(51.5)
      expect(clampedFirstTopMm(10, LETTER, 297)).toBe(29)
      expect(clampedFirstTopMm(290, LETTER, 297)).toBe(249)
   })

   it('marks the empty margins a double-click opens the template from, short of the text', () => {
      const zones = emptyMarginZones(LETTER, A4)
      expect(zones.top.y).toBe(0)
      expect(ptToMm(zones.top.height)).toBe(26)
      expect(ptToMm(zones.bottom.y)).toBe(272)
      expect(ptToMm(zones.bottom.y + zones.bottom.height)).toBe(297)
   })
})
