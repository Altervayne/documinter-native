import { describe, expect, it } from 'vitest'
import { DATA_FIELD_TYPES, formatsForType, isFieldShapeValid } from '../model/pressFields'
import { patchedField } from '../model/pressFieldRetype'
import { linePatch, lineText, lineTokens, newLineSettings, readLine, suggestionsAt, withSuggestion } from './writtenNotation'
import type { DataField } from '../model/types'
import type { LineContext, LineSettings } from './writtenNotation'

const LOOK = { depth: 0, isOptional: false, listAround: 'lines' }
const CONTEXT = { takenNames: new Set<string>(), listAround: 'lines' }

function settingsOf(text: string): LineSettings {
   const reading = readLine(text, CONTEXT)
   if (reading.status !== 'read') throw new Error(`does not read: ${text}`)
   return reading.settings
}

/** The field after its line was rewritten. */
function edited(field: DataField, text: string): DataField {
   return patchedField(field, linePatch(settingsOf(lineText(field, LOOK)), settingsOf(text)))
}

/** One field of every type with every format, and lists of each. */
function everyField(): DataField[] {
   const plain = DATA_FIELD_TYPES.filter(type => type !== 'array').flatMap((type): DataField[] => {
      const base: DataField = type === 'object' ? { key: 'field', type, fields: [] } : { key: 'field', type }
      const formats = formatsForType(type).map(format => ({ ...base, format }))
      const decimals = type === 'number' ? [{ ...base, digits: 0 }, { ...base, digits: 1 }, { ...base, format: 'amount' as const, digits: 3 }, { ...base, format: 'percent' as const, digits: 1 }] : []
      const money = type === 'number' ? [{ ...base, format: 'money' as const, currency: 'USD' }, { ...base, format: 'money' as const, currency: 'JPY', digits: 0 }] : []
      return [base, ...formats, ...decimals, ...money]
   })
   const lists = plain.map((field): DataField => ({ ...field, type: 'array', itemType: field.type === 'array' ? 'object' : field.type }))
   return [...plain, ...lists, { key: 'field', type: 'array', itemType: 'object', recursive: true }]
}

describe('a field written as a line', () => {
   it('reads as in the examples', () => {
      expect(lineText({ key: 'number', type: 'string' }, LOOK)).toBe('number               string')
      expect(lineText({ key: 'issued', type: 'date' }, LOOK)).toBe('issued               date, long')
      expect(lineText({ key: 'price', type: 'number', format: 'money', currency: 'EUR' }, { ...LOOK, depth: 1 })).toBe('price              number, EUR')
      expect(lineText({ key: 'email', type: 'string', note: 'optional' }, { ...LOOK, isOptional: true })).toBe('email?               string                # optional')
      expect(lineText({ key: 'sub', type: 'array', itemType: 'object', recursive: true }, LOOK)).toBe('sub[]                same as lines')
      expect(lineText({ key: 'rate', type: 'number', digits: 2 }, LOOK)).toBe('rate                 number, 2 decimals')
      expect(lineText({ key: 'rate', type: 'number', digits: 1 }, LOOK)).toBe('rate                 number, 1 decimal')
   })

   it('keeps one space after a name longer than its column', () => {
      expect(lineText({ key: 'a'.repeat(30), type: 'string' }, LOOK)).toBe(`${'a'.repeat(30)} string`)
   })

   it('changes nothing for any type and format when only the note is edited', () => {
      for (const field of everyField()) {
         const line = lineText(field, LOOK)
         expect(linePatch(settingsOf(line), settingsOf(line)), line).toEqual({})
         expect(edited(field, `${line}  # why`), line).toEqual({ ...field, note: 'why' })
      }
   })

   it('makes the same field again from its line alone', () => {
      for (const field of everyField()) {
         const line = lineText(field, LOOK)
         const made = patchedField({ key: 'field', type: 'string' }, linePatch(newLineSettings('field'), settingsOf(line)))
         expect(isFieldShapeValid(made), line).toBe(true)
         expect(lineText(made, LOOK), line).toBe(line)
      }
   })

   it('keeps what the notation cannot say', () => {
      const field: DataField = { key: 'total', type: 'number', format: 'money', currency: 'EUR', digits: 3, label: 'Grand total', required: false, note: 'two\nlines', schemaFieldId: 'one' }
      const next = edited(field, lineText({ ...field, currency: 'USD' }, LOOK))
      expect(next).toEqual({ ...field, currency: 'USD' })
   })
})

describe('a line read back', () => {
   it('takes a line without a type as text, and a list as a list of objects', () => {
      expect(patchedField({ key: 'a', type: 'string' }, linePatch(newLineSettings('a'), settingsOf('a')))).toEqual({ key: 'a', type: 'string' })
      expect(patchedField({ key: 'a', type: 'string' }, linePatch(newLineSettings('a'), settingsOf('a[]')))).toEqual({ key: 'a', type: 'array', itemType: 'object', fields: [] })
   })

   it('leaves the type of a field whose type was wiped from its line', () => {
      const field: DataField = { key: 'client', type: 'object', fields: [{ key: 'name', type: 'string' }] }
      expect(edited(field, 'client   ')).toEqual(field)
      const price: DataField = { key: 'price', type: 'number', format: 'percent' }
      expect(edited(price, 'price')).toEqual(price)
   })

   it('drops the format of the type before', () => {
      expect(edited({ key: 'price', type: 'number', format: 'money', currency: 'EUR' }, 'price string')).toEqual({ key: 'price', type: 'string' })
      expect(edited({ key: 'price', type: 'number', format: 'money', currency: 'EUR' }, 'price number')).toEqual({ key: 'price', type: 'number' })
   })

   it('turns "same as" into a list of its own', () => {
      const same: DataField = { key: 'sub', type: 'array', itemType: 'object', recursive: true }
      expect(edited(same, 'sub[]  object')).toEqual({ key: 'sub', type: 'array', itemType: 'object', fields: [] })
      expect(edited(same, 'sub[]  number')).toEqual({ key: 'sub', type: 'array', itemType: 'number' })
      expect(edited(same, 'sub  string')).toEqual({ key: 'sub', type: 'string' })
   })

   it('says why it does not read', () => {
      const problem = (text: string, context: LineContext = CONTEXT) => {
         const reading = readLine(text, context)
         return reading.status === 'problem' ? reading.problem : reading.status
      }
      expect(problem('2nd string')).toEqual({ code: 'name' })
      expect(problem('__proto__ string')).toEqual({ code: 'name' })
      expect(problem('a string', { ...CONTEXT, takenNames: new Set(['a']) })).toEqual({ code: 'taken', name: 'a' })
      expect(problem('a money')).toEqual({ code: 'type', word: 'money' })
      expect(problem('a string, EUR')).toEqual({ code: 'format', word: 'EUR', type: 'string' })
      expect(problem('a number, EUR, percent')).toEqual({ code: 'format', word: 'percent', type: 'number' })
      expect(problem('a number, 16 decimals')).toEqual({ code: 'format', word: '16 decimals', type: 'number' })
      expect(problem('a same as lines')).toEqual({ code: 'sameAs' })
      expect(problem('a[] same as other')).toEqual({ code: 'sameAs' })
      expect(problem('a[] same as lines', { ...CONTEXT, listAround: null })).toEqual({ code: 'sameAs' })
   })

   it('says nothing in the middle of a word', () => {
      for (const text of ['', '  ', '# note', 'a[', 'a str', 'a number,', 'a number, E', 'a number, US', 'a number, 2', 'a number, 2 dec', 'a number, EUR,', 'a date, sh', 'a[] same', 'a[] same as li']) {
         expect(readLine(text, CONTEXT).status, text).toBe('unfinished')
      }
   })
})

describe('the parts of a line', () => {
   it('join back into the line', () => {
      for (const text of ['a[]?   number, EUR ,2 decimals  # a, note # more', 'sub[]  same as lines', ' odd ?? xx', '', 'a strin']) {
         expect(lineTokens(text).map(token => token.text).join('')).toBe(text)
      }
      expect(lineTokens('a[] number, EUR # n').filter(token => token.text.trim() !== '').map(token => token.kind)).toEqual(['name', 'mark', 'keyword', 'comma', 'format', 'note'])
   })
})

describe('the words offered at the caret', () => {
   const wordsAt = (marked: string, listAround: string | null = null) => {
      const caret = marked.indexOf('|')
      return suggestionsAt(marked.replace('|', ''), caret, listAround)?.options.map(option => option.word) ?? null
   }

   it('are types after a name and formats after a comma', () => {
      expect(wordsAt('a |')).toEqual(['string', 'number', 'date', 'boolean', 'color', 'image', 'object'])
      expect(wordsAt('a[] |', 'lines')?.[0]).toBe('same as lines')
      expect(wordsAt('a s|', 'lines')).toEqual(['string'])
      expect(wordsAt('a date, |')).toEqual(['long', 'short', 'iso'])
      expect(wordsAt('a number, E|')).toEqual(['EUR'])
      expect(wordsAt('a number, USD|')).toEqual(['plain', 'USD', 'amount', 'percent', '2 decimals'])
      expect(wordsAt('a number, EUR, |')).toEqual(['2 decimals'])
      expect(wordsAt('a num|ber')).toHaveLength(7)
      expect(wordsAt('a|')).toBeNull()
      expect(wordsAt('a string, |')).toBeNull()
      expect(wordsAt('a string # s|')).toBeNull()
   })

   it('replace the word they stand on, and a type drops the formats that no longer read', () => {
      const take = (marked: string, word: string) => {
         const text = marked.replace('|', '')
         const found = suggestionsAt(text, marked.indexOf('|'), null)!
         return withSuggestion(text, found, found.options.find(option => option.word === word)!)
      }
      expect(take('a  str|', 'string')).toEqual({ text: 'a  string', caret: 9 })
      expect(take('a  num|ber, EUR  # n', 'date')).toEqual({ text: 'a  date  # n', caret: 7 })
      expect(take('a  number|, EUR', 'number')).toEqual({ text: 'a  number, EUR', caret: 9 })
      expect(take('a  number, E|', 'EUR')).toEqual({ text: 'a  number, EUR', caret: 14 })
   })
})
