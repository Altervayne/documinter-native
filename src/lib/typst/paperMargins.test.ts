import { describe, expect, it } from 'vitest'

import { NAMED_PAPERS, PAPER_CATALOG } from './paperCatalog'
import { isTextRoomSmall, newDocumentMarginMm, newDocumentMargins, scaledMarginMm, scaledMargins, textRoomMm } from './paperMargins'

describe('margins scaled to the paper', () => {
   it('keeps 20 mm on the large papers and scales the small ones to half millimetres', () => {
      const margins = Object.fromEntries(NAMED_PAPERS.map(id => [id, scaledMarginMm(PAPER_CATALOG[id])]))
      expect(margins).toEqual({
         'a3': 20, 'a4': 20, 'a5': 17.5, 'a6': 12.5, 'iso-b5': 20,
         'us-letter': 20, 'us-legal': 20, 'us-tabloid': 20, 'us-executive': 20,
         'presentation-16-9': 20, 'presentation-4-3': 20,
         'dl': 13, 'iso-c5': 19.5, 'eu-business-card': 6.5,
      })
   })

   it('reads the shorter side whatever the orientation, and puts the margin on all four sides', () => {
      expect(scaledMarginMm({ width: 55, height: 85 })).toBe(scaledMarginMm({ width: 85, height: 55 }))
      expect(scaledMarginMm({ width: 170, height: 240 })).toBe(20)
      expect(scaledMarginMm({ width: 20, height: 5000 })).toBe(2.5)
      expect(scaledMargins({ width: 85, height: 55 })).toEqual({ top: 6.5, right: 6.5, bottom: 6.5, left: 6.5 })
   })

   it('rounds the margins of a new document to the unit lengths show in, and leaves the scaled margin itself alone', () => {
      const a4 = { width: 210, height: 297 }
      expect(newDocumentMarginMm(a4, 'mm')).toBe(20)
      expect(newDocumentMarginMm(a4, 'in')).toBe(19.05)
      expect(newDocumentMarginMm(a4, 'cm')).toBe(20)
      expect(newDocumentMarginMm(a4, 'pt')).toBe(19.05)
      expect(newDocumentMarginMm({ width: 148, height: 210 }, 'cm')).toBe(20)
      expect(newDocumentMarginMm({ width: 85, height: 55 }, 'in')).toBe(6.35)
      expect(newDocumentMargins(a4, 'in')).toEqual({ top: 19.05, right: 19.05, bottom: 19.05, left: 19.05 })
      expect(scaledMargins(a4)).toEqual({ top: 20, right: 20, bottom: 20, left: 20 })
   })

   it('names the room kept margins leave, small under 30 mm across or down', () => {
      const letter = { top: 25, right: 20, bottom: 25, left: 20 }
      const card = textRoomMm({ width: 85, height: 55 }, letter)
      expect(card).toEqual({ width: 45, height: 5 })
      expect(isTextRoomSmall(card)).toBe(true)
      expect(isTextRoomSmall(textRoomMm({ width: 210, height: 297 }, letter))).toBe(false)
      expect(isTextRoomSmall({ width: 30, height: 30 })).toBe(false)
      expect(isTextRoomSmall({ width: 29.9, height: 200 })).toBe(true)
      expect(isTextRoomSmall(textRoomMm({ width: 85, height: 55 }, scaledMargins({ width: 85, height: 55 })))).toBe(false)
   })
})
