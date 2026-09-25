import { describe, expect, it } from 'vitest'
import { formatFieldValue, formatPressDate, formatPressNumber, pressLocaleOf } from './pressFormat'
import type { DataField } from './types'

const NARROW = '\u202F'
const NO_BREAK = '\u00A0'

describe('formatPressNumber', () => {
   it('groups thousands with the locale marks', () => {
      expect(formatPressNumber(1400, 'en')).toBe('1,400')
      expect(formatPressNumber(1400, 'fr')).toBe(`1${NARROW}400`)
      expect(formatPressNumber(1234567.5, 'en')).toBe('1,234,567.5')
      expect(formatPressNumber(12.5, 'fr')).toBe('12,5')
   })

   it('rounds and pads to fixed decimals', () => {
      expect(formatPressNumber(4.6, 'en', 2)).toBe('4.60')
      expect(formatPressNumber(0.125, 'en', 2)).toBe('0.13')
      expect(formatPressNumber(9.995, 'en', 2)).toBe('10.00')
      expect(formatPressNumber('1999.50', 'en', 0)).toBe('2,000')
   })

   it('writes a minus sign and never a negative zero', () => {
      expect(formatPressNumber(-12, 'en')).toBe('\u221212')
      expect(formatPressNumber(-0.001, 'en', 2)).toBe('0.00')
   })

   it('reads nothing but numbers and decimal strings', () => {
      expect(formatPressNumber('two', 'en')).toBeNull()
      expect(formatPressNumber(true, 'en')).toBeNull()
      expect(formatPressNumber(1e20, 'en')).toBeNull()
   })
})

describe('formatPressDate', () => {
   it('writes the long date per locale, with 1er in French', () => {
      expect(formatPressDate('2026-09-14', 'en')).toBe('14 September 2026')
      expect(formatPressDate('2026-10-01', 'fr')).toBe('1er octobre 2026')
      expect(formatPressDate('2026-10-01T10:00:00Z', 'en')).toBe('1 October 2026')
   })

   it('refuses a date that does not exist', () => {
      expect(formatPressDate('2026-02-30', 'en')).toBeNull()
      expect(formatPressDate('14/09/2026', 'en')).toBeNull()
      expect(formatPressDate('2026-02-30', 'fr', 'iso')).toBeNull()
   })

   it('writes the short date with the month shortened per locale, and the ISO date as its text', () => {
      expect(formatPressDate('2026-10-14', 'en', 'short')).toBe('14 Oct 2026')
      expect(formatPressDate('2026-02-01', 'fr', 'short')).toBe('1er f\u{E9}vr. 2026')
      expect(formatPressDate('2026-12-24', 'fr', 'short')).toBe('24 d\u{E9}c. 2026')
      expect(formatPressDate('2026-10-14T09:30:00Z', 'fr', 'iso')).toBe('2026-10-14')
   })

   it('prints a date field in its format, the long form by default', () => {
      expect(formatFieldValue({ key: 'due', type: 'date' }, '2026-10-14', 'en')).toBe('14 October 2026')
      expect(formatFieldValue({ key: 'due', type: 'date', format: 'shortDate' }, '2026-10-14', 'en')).toBe('14 Oct 2026')
      expect(formatFieldValue({ key: 'due', type: 'date', format: 'isoDate' }, '2026-10-14', 'fr')).toBe('2026-10-14')
      expect(formatFieldValue({ key: 'days', type: 'array', itemType: 'date', format: 'shortDate' }, ['2026-08-03', '2026-09-01'], 'fr')).toBe('3 ao\u{FB}t 2026, 1er sept. 2026')
   })
})

describe('formatFieldValue', () => {
   const money: DataField = { key: 'total', type: 'number', format: 'money', currency: 'EUR' }

   it('prints money with the currency sign where the locale puts it', () => {
      expect(formatFieldValue(money, 1400, 'en')).toBe('\u20AC1,400.00')
      expect(formatFieldValue(money, 1400, 'fr')).toBe(`1${NARROW}400,00${NO_BREAK}\u20AC`)
      expect(formatFieldValue({ ...money, currency: 'CHF' }, 3, 'en')).toBe(`3.00${NO_BREAK}CHF`)
   })

   it('prints percents, amounts and plain numbers', () => {
      expect(formatFieldValue({ key: 'rate', type: 'number', format: 'percent' }, 20, 'fr')).toBe(`20${NARROW}%`)
      expect(formatFieldValue({ key: 'price', type: 'number', format: 'amount' }, 850, 'en')).toBe('850.00')
      expect(formatFieldValue({ key: 'qty', type: 'number' }, 3, 'en')).toBe('3')
   })

   it('prints strings as they are and dates written out', () => {
      expect(formatFieldValue({ key: 'name', type: 'string' }, 'Domaine des Aubiers', 'en')).toBe('Domaine des Aubiers')
      expect(formatFieldValue({ key: 'due', type: 'date' }, '2026-10-14', 'en')).toBe('14 October 2026')
   })

   it('joins the items of an array of plain values', () => {
      expect(formatFieldValue({ key: 'tags', type: 'array', itemType: 'string' }, ['a', 'b'], 'en')).toBe('a, b')
   })

   it('prints nothing for a missing, mistyped or container value', () => {
      expect(formatFieldValue({ key: 'qty', type: 'number' }, undefined, 'en')).toBeNull()
      expect(formatFieldValue({ key: 'due', type: 'date' }, 12, 'en')).toBeNull()
      expect(formatFieldValue({ key: 'client', type: 'object', fields: [] }, {}, 'en')).toBeNull()
      expect(formatFieldValue({ key: 'paid', type: 'boolean' }, 'yes', 'en')).toBeNull()
      expect(formatFieldValue({ key: 'paid', type: 'boolean' }, true, 'en')).toBe('true')
   })
})

describe('pressLocaleOf', () => {
   it('reads the primary language subtag', () => {
      expect(pressLocaleOf({ base: 'plain', text: { lang: 'fr-CA' } })).toBe('fr')
      expect(pressLocaleOf({ base: 'plain' })).toBe('en')
      expect(pressLocaleOf({ base: 'plain', text: { lang: 'de' } })).toBe('en')
   })
})
