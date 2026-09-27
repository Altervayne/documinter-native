import { describe, it, expect } from 'vitest'

import { pageItemAtViewCenter, pageItemDrop, pageItemFrameAt, templateBandRects, templateZoneAt } from './templateDropTarget'
import { contentAreaOfPage, PT_PER_MM, ptToMm } from './pageContentArea'
import type { PageMaster } from './model/types'

const A4 = { widthPt: 595.28, heightPt: 841.89 }

const MASTER: PageMaster = { id: 'm', name: 'Page', paper: 'a4', margins: { top: 25, right: 20, bottom: 25, left: 20 }, items: [] }

describe('the bands of an open page template', () => {
   it('are its top and bottom margins across the text width, inset from the paper edge and the text', () => {
      const bands = templateBandRects(MASTER, A4)
      expect(ptToMm(bands.header.x)).toBe(20)
      expect(ptToMm(bands.header.width)).toBe(170)
      expect(ptToMm(bands.header.y)).toBe(6)
      expect(ptToMm(bands.header.y + bands.header.height)).toBe(24)
      expect(ptToMm(bands.footer.y)).toBe(273)
      expect(ptToMm(bands.footer.y + bands.footer.height)).toBe(291)
   })

   it('take a card held over them or just short of them; the page takes the rest', () => {
      const bands = templateBandRects(MASTER, A4)
      const tolerance = 3
      expect(templateZoneAt(bands, 10 * PT_PER_MM, tolerance)).toBe('header')
      expect(templateZoneAt(bands, 24 * PT_PER_MM + 2, tolerance)).toBe('header')
      expect(templateZoneAt(bands, 120 * PT_PER_MM, tolerance)).toBe('page')
      expect(templateZoneAt(bands, 280 * PT_PER_MM, tolerance)).toBe('footer')
   })
})

describe('a page item made by a card', () => {
   const area = contentAreaOfPage(MASTER, 0, A4)

   it('is a new item frame centered on the pointer, with offsets from the page corner', () => {
      const point = { x: 300, y: 400 }
      const drop = pageItemDrop(point, A4, area, 3, true)
      const frame = pageItemFrameAt(point)
      expect(drop.frame).toEqual(frame)
      expect(ptToMm(frame.width)).toBe(60)
      expect(drop.dx).toEqual({ unit: 'mm', value: ptToMm(frame.x) })
      expect(drop.dy).toEqual({ unit: 'mm', value: ptToMm(frame.y) })
      expect(drop.guides).toEqual([])
   })

   it('snaps to the margins unless free', () => {
      const width = 60 * PT_PER_MM
      const nearLeft = { x: area.x + width / 2 + 1, y: 300 }
      const snapped = pageItemDrop(nearLeft, A4, area, 3, false)
      expect(snapped.frame.x).toBeCloseTo(area.x)
      expect(snapped.dx).toEqual({ unit: 'mm', value: 20 })
      expect(snapped.guides.length).toBeGreaterThan(0)
      expect(pageItemDrop(nearLeft, A4, area, 3, true).frame.x).toBeCloseTo(area.x + 1)
   })

   it('lands at the center of the part of the page in view for a click, on the page center line', () => {
      const visible = { x: 0, y: 200, width: A4.widthPt, height: 300 }
      const drop = pageItemAtViewCenter(visible, A4, area, 3)
      expect(drop.frame.x + drop.frame.width / 2).toBeCloseTo(A4.widthPt / 2)
      expect(drop.frame.y + drop.frame.height / 2).toBeCloseTo(350)
   })
})
