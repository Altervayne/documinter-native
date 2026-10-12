import { describe, expect, it } from 'vitest'

import { translations } from './i18n'
import {
   enteredLength, enteredMillimetres, enteredPoints, formatLength, formatLengthPt, formatSize, formatStored, lengthFormat,
   lengthNumber, parseLength, roundedMarginMm, sizeNumbers, steppedNumber, unitName,
} from './lengthUnits'
import type { LengthUnit } from './lengthUnits'

const english = (unit: LengthUnit) => lengthFormat(unit, translations.en)
const french = (unit: LengthUnit) => lengthFormat(unit, translations.fr)

describe('parseLength', () => {
   it('reads every accepted way of writing a length', () => {
      const cases: [string, LengthUnit, number, LengthUnit | null][] = [
         ['2,5cm', 'mm', 25, 'cm'],
         ['2.5 cm', 'mm', 25, 'cm'],
         ['1"', 'mm', 25.4, 'in'],
         ['1 in', 'mm', 25.4, 'in'],
         ['1inch', 'mm', 25.4, 'in'],
         ['2 inches', 'mm', 50.8, 'in'],
         ['1po', 'mm', 25.4, 'in'],
         ['1 pouce', 'mm', 25.4, 'in'],
         ['2 pouces', 'mm', 50.8, 'in'],
         ['72pt', 'mm', 25.4, 'pt'],
         ['12 PT', 'mm', 12 * 25.4 / 72, 'pt'],
         ['3 mm', 'in', 3, 'mm'],
         [',5 cm', 'mm', 5, 'cm'],
      ]
      for (const [text, preference, mm, typedUnit] of cases) {
         const reading = parseLength(text, preference)
         expect(reading.kind, text).toBe('length')
         if (reading.kind !== 'length') continue
         expect(reading.mm, text).toBeCloseTo(mm, 9)
         expect(reading.typedUnit, text).toBe(typedUnit)
      }
   })

   it('reads a bare number in the chosen unit, minus signs included', () => {
      expect(parseLength('-3', 'mm')).toEqual({ kind: 'length', mm: -3, unit: 'mm', number: -3, typedUnit: null })
      expect(parseLength('\u22123 mm', 'cm')).toEqual({ kind: 'length', mm: -3, unit: 'mm', number: -3, typedUnit: 'mm' })
      const threeQuarters = parseLength(' 0,75 ', 'in')
      expect(threeQuarters).toMatchObject({ kind: 'length', unit: 'in', number: 0.75, typedUnit: null })
      expect(threeQuarters.kind === 'length' ? threeQuarters.mm : null).toBeCloseTo(19.05, 9)
      expect(parseLength('12', 'pt')).toMatchObject({ unit: 'pt', number: 12, typedUnit: null })
   })

   it('tells an unknown unit from text that is not a length', () => {
      expect(parseLength('12px', 'mm')).toEqual({ kind: 'unknownUnit' })
      expect(parseLength('3 furlongs', 'mm')).toEqual({ kind: 'unknownUnit' })
      expect(parseLength('2 5cm', 'mm')).toEqual({ kind: 'invalid' })
      expect(parseLength('1 400', 'mm')).toEqual({ kind: 'invalid' })
      expect(parseLength('abc', 'mm')).toEqual({ kind: 'invalid' })
      expect(parseLength('1,5,2', 'mm')).toEqual({ kind: 'invalid' })
      expect(parseLength('   ', 'mm')).toEqual({ kind: 'empty' })
      expect(parseLength('', 'mm')).toEqual({ kind: 'empty' })
   })
})

describe('formatting', () => {
   it('rounds for display in each unit: mm and pt to the tenth, cm and in to the hundredth', () => {
      expect(formatLength(25, english('mm'))).toBe('25 mm')
      expect(formatLength(25, english('cm'))).toBe('2.5 cm')
      expect(formatLength(25, english('in'))).toBe('0.98 in')
      expect(formatLength(25, english('pt'))).toBe('70.9 pt')
      expect(formatLength(22.345, english('mm'))).toBe('22.3 mm')
      expect(lengthNumber(19.05, english('in'))).toBe('0.75')
      expect(formatLengthPt(72, english('in'))).toBe('1 in')
   })

   it('writes French with a decimal comma and inches as po', () => {
      expect(formatLength(25.4, french('mm'))).toBe('25,4 mm')
      expect(formatLength(25, french('in'))).toBe('0,98 po')
      expect(formatSize(215.9, 279.4, french('in'))).toBe('8,5 x 11 po')
   })

   it('never shows a negative zero', () => {
      expect(formatLength(-0.01, english('mm'))).toBe('0 mm')
      expect(formatLength(-0.001, english('in'))).toBe('0 in')
   })

   it('gives Letter as 8.5 x 11 in and rounds the paper cards harder', () => {
      expect(formatSize(215.9, 279.4, english('in'))).toBe('8.5 x 11 in')
      expect(formatSize(184.15, 266.7, english('mm'))).toBe('184.2 x 266.7 mm')
      expect(sizeNumbers(215.9, 279.4, english('mm'), 'card')).toBe('216 x 279')
      expect(sizeNumbers(215.9, 279.4, english('cm'), 'card')).toBe('21.6 x 27.9')
      expect(sizeNumbers(184.15, 266.7, english('in'), 'card')).toBe('7.25 x 10.5')
      expect(sizeNumbers(210, 297, english('pt'), 'card')).toBe('595 x 842')
   })

   it('shows a stored value exactly, in its own unit', () => {
      expect(formatStored({ unit: 'mm', value: 22.345 }, english('in'))).toBe('22.345 mm')
      expect(formatStored({ unit: 'pt', value: 10 }, french('mm'))).toBe('10 pt')
      expect(formatStored({ unit: 'mm', value: 25.4 }, french('mm'))).toBe('25,4 mm')
   })

   it('names each unit in the interface language', () => {
      expect(unitName('in', translations.en)).toBe('Inches')
      expect(unitName('in', translations.fr)).toBe('Pouces')
      expect(unitName('mm', translations.fr)).toBe('Millimètres')
   })
})

describe('writes', () => {
   it('keeps an inch exact and a value typed in points in points', () => {
      expect(enteredMillimetres({ mm: 25.4, unit: 'in', number: 1 })).toBe(25.4)
      expect(enteredMillimetres({ mm: 1.5875000000001, unit: 'in', number: 0.0625 })).toBe(1.588)
      expect(enteredLength({ mm: 10 * 25.4 / 72, unit: 'pt', number: 10 })).toEqual({ unit: 'pt', value: 10 })
      expect(enteredLength({ mm: 25.4, unit: 'in', number: 1 })).toEqual({ unit: 'mm', value: 25.4 })
      expect(enteredLength({ mm: 22.34567, unit: 'mm', number: 22.34567 })).toEqual({ unit: 'mm', value: 22.346 })
      expect(enteredPoints({ mm: 1, unit: 'pt', number: 2.75 })).toBe(2.75)
      expect(enteredPoints({ mm: 25.4, unit: 'in', number: 1 })).toBe(72)
   })

   it('steps to the next multiple first, then by whole steps', () => {
      expect(steppedNumber(0.98, 0.0625, 1, 1)).toBe(1)
      expect(steppedNumber(1, 0.0625, 1, 1)).toBe(1.0625)
      expect(steppedNumber(0.98, 0.0625, -1, 1)).toBe(0.9375)
      expect(steppedNumber(24.5, 1, 1, 10)).toBe(34)
      expect(steppedNumber(25, 1, -1, 10)).toBe(15)
   })
})

describe('roundedMarginMm', () => {
   it('lands a new margin on the unit\'s round values, a whole inch stored as 25.4 mm', () => {
      expect(roundedMarginMm(20, 'mm')).toBe(20)
      expect(roundedMarginMm(20, 'in')).toBe(19.05)
      expect(roundedMarginMm(25, 'in')).toBe(25.4)
      expect(roundedMarginMm(20, 'cm')).toBe(20)
      expect(roundedMarginMm(17.5, 'cm')).toBe(20)
      expect(roundedMarginMm(20, 'pt')).toBe(19.05)
      expect(roundedMarginMm(6.5, 'mm')).toBe(6.5)
   })

   it('never rounds a margin down to nothing', () => {
      expect(roundedMarginMm(2, 'in')).toBe(6.35)
      expect(roundedMarginMm(1, 'cm')).toBe(5)
      expect(roundedMarginMm(1, 'pt')).toBe(2.117)
   })
})
