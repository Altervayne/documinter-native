import { describe, it, expect } from 'vitest'

import { bandFitOf, blankHeightIn, captionedBandFit, figureSizingIn, nestedBandFit, svgAspect } from './bandFit'
import { testMaster } from './emitTestDocuments'
import { resolveColors } from './documintStyle'
import { PT_PER_MM } from './pageContentArea'
import { resolvedStyle } from './styles/resolve'

// A 20 mm top margin leaves a header 14 mm (39.69 pt) tall across 170 mm (481.89 pt).
const HEADER = bandFitOf(testMaster(), 'header', 11)

describe('the room a band gives what is written into it', () => {
   it('is the header\'s height and width, and the em it is set in', () => {
      expect(HEADER.heightPt).toBeCloseTo(14 * PT_PER_MM)
      expect(HEADER.widthPt).toBeCloseTo(170 * PT_PER_MM)
      expect(HEADER.emPt).toBe(11)
      expect(nestedBandFit(HEADER)).toEqual({ ...HEADER, widthPt: null })
      expect(nestedBandFit(undefined)).toBeUndefined()
   })
})

describe('a blank box in a band', () => {
   it('keeps its em height when it fits, else takes the room, rounded down', () => {
      expect(blankHeightIn(HEADER, 2.5)).toBe('2.5em')
      expect(blankHeightIn(HEADER, 8)).toBe('39.68pt')
      expect(blankHeightIn(undefined, 8)).toBe('8em')
   })
})

describe('a figure in a band', () => {
   it('stands at the room\'s height when its width would make it taller, its alignment kept', () => {
      expect(figureSizingIn(HEADER, { align: 'left', widthPercent: 100 }, 4)).toEqual({ align: 'left', heightPt: 39.68 })
      expect(figureSizingIn(HEADER, { widthPercent: 100 }, 440 / 720)).toEqual({ heightPt: 39.68 })
   })

   it('is written as it is when it fits the room', () => {
      const strip = { align: 'center' as const, widthPercent: 100 }
      expect(figureSizingIn(HEADER, strip, 20 / 400)).toBe(strip)
      expect(figureSizingIn(HEADER, { align: 'center', widthPercent: 10 }, 0.5)).toEqual({ align: 'center', widthPercent: 10 })
   })

   it('holds a display height of its own to the room, even inside a container of the band', () => {
      expect(figureSizingIn(nestedBandFit(HEADER), { align: 'center', heightPt: 120 }, null)).toEqual({ align: 'center', heightPt: 39.68 })
      expect(figureSizingIn(nestedBandFit(HEADER), { align: 'center', heightPt: 20 }, null)).toEqual({ align: 'center', heightPt: 20 })
   })

   it('leaves its caption one line and the gap above it', () => {
      const look = resolvedStyle({ styles: { base: 'plain', named: { caption: { sizePt: 9, spaceAbovePt: 6 } } } }, 'caption', resolveColors(undefined))
      expect(captionedBandFit(HEADER, look).heightPt).toBeCloseTo(HEADER.heightPt - 15)
      expect(captionedBandFit({ ...HEADER, heightPt: 10 }, look).heightPt).toBeGreaterThan(0)
   })

   it('leaves a percentage width alone inside a container, where the width it counts from is not known', () => {
      const sizing = { align: 'center' as const, widthPercent: 100 }
      expect(figureSizingIn(nestedBandFit(HEADER), sizing, 4)).toBe(sizing)
   })

   it('leaves a frame-filling image, and anything outside a band, alone', () => {
      const filling = { widthPercent: 100, heightPercent: 100, fit: 'cover' as const }
      expect(figureSizingIn(HEADER, filling, 4)).toBe(filling)
      const sizing = { widthPercent: 100 }
      expect(figureSizingIn(undefined, sizing, 4)).toBe(sizing)
   })
})

describe('an SVG\'s shape', () => {
   it('is read off its viewBox, whatever its origin', () => {
      expect(svgAspect('<svg viewBox="0 0 720 440">')).toBeCloseTo(440 / 720)
      expect(svgAspect('<svg viewBox="16 16 168 244">')).toBeCloseTo(244 / 168)
      expect(svgAspect('<svg viewBox="-5,-5,10,20">')).toBe(2)
      expect(svgAspect('<svg width="10">')).toBeNull()
   })
})
