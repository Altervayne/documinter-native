import { describe, expect, it } from 'vitest'
import { boundNumber, numberEditText, readNumberText, stepNumber } from './numberText'
import { appendTokens, splitTokenText } from './tokenText'
import { readIsoDateText } from './isoDateText'

describe('readNumberText', () => {
   it('reads plain, signed and decimal numbers', () => {
      expect(readNumberText('42')).toEqual({ kind: 'number', value: 42 })
      expect(readNumberText('-3.5')).toEqual({ kind: 'number', value: -3.5 })
      expect(readNumberText('\u22123')).toEqual({ kind: 'number', value: -3 })
      expect(readNumberText('.5')).toEqual({ kind: 'number', value: 0.5 })
   })

   it('takes a comma as the decimal mark and spaces or apostrophes as grouping', () => {
      expect(readNumberText('1 400,50')).toEqual({ kind: 'number', value: 1400.5 })
      expect(readNumberText("1'400.5")).toEqual({ kind: 'number', value: 1400.5 })
      expect(readNumberText('1\u202F400')).toEqual({ kind: 'number', value: 1400 })
   })

   it('tells empty text from text that is not a number', () => {
      expect(readNumberText('  ')).toEqual({ kind: 'empty' })
      expect(readNumberText('two')).toEqual({ kind: 'invalid' })
      expect(readNumberText('1.2.3')).toEqual({ kind: 'invalid' })
      expect(readNumberText('1,2,3')).toEqual({ kind: 'invalid' })
      expect(readNumberText('-')).toEqual({ kind: 'invalid' })
   })
})

describe('stepNumber and boundNumber', () => {
   it('steps from the current value, or from zero', () => {
      expect(stepNumber(2, 1, 1, {})).toBe(3)
      expect(stepNumber(null, 10, -1, {})).toBe(-10)
      expect(stepNumber(0.1, 0.2, 1, {})).toBe(0.3)
   })

   it('keeps inside the bounds and rounds whole numbers', () => {
      expect(stepNumber(0, 1, -1, { min: 0 })).toBe(0)
      expect(boundNumber(7.6, { integer: true, max: 6 })).toBe(6)
      expect(boundNumber(2.4, { integer: true })).toBe(2)
   })

   it('shows a number for editing without grouping', () => {
      expect(numberEditText(1400.5)).toBe('1400.5')
      expect(numberEditText(null)).toBe('')
   })
})

describe('tokens', () => {
   it('splits pasted text on commas and drops blanks', () => {
      expect(splitTokenText('BE, DE,, LU ')).toEqual(['BE', 'DE', 'LU'])
   })

   it('refuses a duplicate and keeps the rest', () => {
      expect(appendTokens(['BE'], ['DE', 'BE', 'LU'])).toEqual({ tokens: ['BE', 'DE', 'LU'], refused: 'BE' })
      expect(appendTokens([], ['FR'])).toEqual({ tokens: ['FR'], refused: null })
   })
})

describe('readIsoDateText', () => {
   it('reads an existing ISO date and refuses anything else', () => {
      expect(readIsoDateText(' 2026-10-14 ')).toEqual({ kind: 'date', value: '2026-10-14' })
      expect(readIsoDateText('2026-02-30')).toEqual({ kind: 'invalid' })
      expect(readIsoDateText('14/10/2026')).toEqual({ kind: 'invalid' })
      expect(readIsoDateText('')).toEqual({ kind: 'empty' })
   })
})
