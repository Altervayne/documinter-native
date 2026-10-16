import { describe, it, expect } from 'vitest'
import { appendJsonItem, insertJsonItem, jsonIndentUnit, jsonNodeText, moveJsonItem, readJsonObject, readJsonText, removeJsonItem, removeJsonMember, renameJsonKeys, setJsonValue } from './jsonText'
import { FRENCH_NOTE, LONG_SAMPLE_JSON, SHORT_SAMPLE_JSON } from './fixtures'

const E_ACUTE = String.fromCodePoint(0x00E9)

describe('readJsonText', () => {
   it('reads what JSON.parse reads, with the spans of keys and values', () => {
      for (const text of [LONG_SAMPLE_JSON, SHORT_SAMPLE_JSON, '[1, -2.5e3, "a\\u00e9\\n", true, false, null, {}]', ' "x" ']) {
         const result = readJsonText(text)
         expect(result.ok && result.value).toEqual(JSON.parse(text))
      }
      const read = readJsonObject('{ "total": 12.50 }')
      const member = read?.tree.members[0]
      expect(member && '{ "total": 12.50 }'.slice(member.value.start, member.value.end)).toBe('12.50')
   })

   it('refuses what JSON.parse refuses, with the line and column of the fault', () => {
      for (const text of ['', '{', '{"a": 1,}', '[01]', '{"a" 1}', "{'a': 1}", '"\\x"', '"tab\there"', '1 2', 'nul']) {
         expect(readJsonText(text).ok).toBe(false)
      }
      expect(readJsonText('{\n  "a": 1,\n  "b": ?\n}')).toEqual({ ok: false, offset: 19, line: 3, column: 8 })
   })

   it('keeps a __proto__ key as data', () => {
      const read = readJsonObject('{"__proto__": {"polluted": true}}')
      expect(Object.keys(read!.value)).toEqual(['__proto__'])
      expect(({} as Record<string, unknown>).polluted).toBeUndefined()
      expect(readJsonObject('[1]')).toBeNull()
   })
})

describe('renameJsonKeys', () => {
   it('rewrites only the key bytes, in every item of an array', () => {
      const outcome = renameJsonKeys(LONG_SAMPLE_JSON, [{ key: 'items', array: true }], 'unitPrice', 'price')
      expect(outcome).toEqual({ status: 'renamed', count: 2, text: LONG_SAMPLE_JSON.replaceAll('"unitPrice"', '"price"') })
   })

   it('leaves French text untouched and reports a key the object already holds', () => {
      const outcome = renameJsonKeys(SHORT_SAMPLE_JSON, [{ key: 'client', array: false }], 'city', 'town')
      expect(outcome.status === 'renamed' && outcome.text).toBe(SHORT_SAMPLE_JSON.replace('"city"', '"town"'))
      expect(outcome.status === 'renamed' && outcome.text.includes(FRENCH_NOTE)).toBe(true)
      expect(renameJsonKeys(SHORT_SAMPLE_JSON, [{ key: 'client', array: false }], 'city', 'name')).toEqual({ status: 'conflict' })
      expect(renameJsonKeys(SHORT_SAMPLE_JSON, [], 'missing', 'other')).toEqual({ status: 'renamed', count: 0, text: SHORT_SAMPLE_JSON })
      expect(renameJsonKeys('{', [], 'a', 'b')).toEqual({ status: 'invalid' })
   })
})

describe('setJsonValue', () => {
   it('replaces one value in place', () => {
      const text = setJsonValue(LONG_SAMPLE_JSON, ['items', 1, 'unitPrice'], '4.7')
      expect(text).toBe(LONG_SAMPLE_JSON.replace('"unitPrice": 4.60', '"unitPrice": 4.7'))
   })

   it('appends a missing key in the layout of its object', () => {
      expect(setJsonValue('{"a": 1}', ['b'], `"caf${E_ACUTE}"`)).toBe(`{"a": 1, "b": "caf${E_ACUTE}"}`)
      expect(setJsonValue('{}', ['b'], '2')).toBe('{"b": 2}')
      expect(setJsonValue('{\n  "a": 1\n}', ['b'], 'true')).toBe('{\n  "a": 1,\n  "b": true\n}')
      expect(setJsonValue('{"a": {"x": 1}}', ['a', 'y'], 'null')).toBe('{"a": {"x": 1, "y": null}}')
   })

   it('refuses a location it cannot reach', () => {
      expect(setJsonValue('{"a": 1}', ['b', 'c'], '1')).toBeNull()
      expect(setJsonValue('{"a": [1]}', ['a', 3], '1')).toBeNull()
      expect(setJsonValue('{"a": 1}', [], '1')).toBeNull()
   })
})

describe('removeJsonMember', () => {
   it('removes a member with the comma that separated it, keeping the layout around it', () => {
      const multiline = '{\n  "a": 1,\n  "b": { "x": 2, "y": 3 },\n  "c": 4\n}'
      expect(removeJsonMember(multiline, [], 'a')).toBe('{\n  "b": { "x": 2, "y": 3 },\n  "c": 4\n}')
      expect(removeJsonMember(multiline, [], 'c')).toBe('{\n  "a": 1,\n  "b": { "x": 2, "y": 3 }\n}')
      expect(removeJsonMember(multiline, ['b'], 'y')).toBe('{\n  "a": 1,\n  "b": { "x": 2 },\n  "c": 4\n}')
      expect(removeJsonMember('{"list":[{"only":true}]}', ['list', 0], 'only')).toBe('{"list":[{}]}')
   })

   it('returns null for a missing member, a path that reaches no object, or text that is not JSON', () => {
      expect(removeJsonMember('{"a": 1}', [], 'b')).toBeNull()
      expect(removeJsonMember('{"a": 1}', ['a'], 'x')).toBeNull()
      expect(removeJsonMember('{"a": ', [], 'a')).toBeNull()
   })
})

describe('the array item editors', () => {
   const TABBED = '{\n\t"rows": [\n\t\t{\n\t\t\t"a": 1\n\t\t},\n\t\t{"a": 2}\n\t]\n}'

   it('reads the indentation unit of a text, two spaces when it has none', () => {
      expect(jsonIndentUnit(TABBED)).toBe('\t')
      expect(jsonIndentUnit('{"a": 1}')).toBe('  ')
      expect(jsonIndentUnit('{\n    "a": 1\n}')).toBe('    ')
   })

   it('lifts a node off its indentation and writes it back at another one', () => {
      const read = readJsonText(TABBED)
      const rows = read.ok && read.tree.kind === 'object' ? read.tree.members[0].value : null
      expect(rows?.kind).toBe('array')
      if (rows?.kind !== 'array') return
      expect(jsonNodeText(TABBED, rows.items[0])).toBe('{\n\t"a": 1\n}')
      expect(insertJsonItem(TABBED, ['rows'], 2, '{\n\t"b": 3\n}')).toBe('{\n\t"rows": [\n\t\t{\n\t\t\t"a": 1\n\t\t},\n\t\t{"a": 2},\n\t\t{\n\t\t\t"b": 3\n\t\t}\n\t]\n}')
   })

   it('inserts at the front and inline, and fills an empty array', () => {
      expect(insertJsonItem('{"rows": [1, 2]}', ['rows'], 0, '0')).toBe('{"rows": [0, 1, 2]}')
      expect(insertJsonItem('{"rows": [1, 2]}', ['rows'], 1, '9')).toBe('{"rows": [1, 9, 2]}')
      expect(insertJsonItem('{"rows": []}', ['rows'], 0, '1')).toBe('{"rows": [1]}')
      expect(insertJsonItem('{\n  "rows": []\n}', ['rows'], 0, '1')).toBe('{\n  "rows": [\n    1\n  ]\n}')
      expect(insertJsonItem('{"rows": [1]}', ['rows'], 3, '1')).toBeNull()
      expect(insertJsonItem('{"rows": 1}', ['rows'], 0, '1')).toBeNull()
   })

   it('appends to an array, creating it when missing or null, refusing any other value', () => {
      expect(appendJsonItem('{"a": {"rows": [1]}}', ['a'], 'rows', '2')).toBe('{"a": {"rows": [1, 2]}}')
      expect(appendJsonItem('{"a": {}}', ['a'], 'rows', '2')).toBe('{"a": {"rows": [2]}}')
      expect(appendJsonItem('{"a": {"rows": null}}', ['a'], 'rows', '2')).toBe('{"a": {"rows": [2]}}')
      expect(appendJsonItem('{\n  "x": 1\n}', [], 'rows', '2')).toBe('{\n  "x": 1,\n  "rows": [\n    2\n  ]\n}')
      expect(appendJsonItem('{"a": {"rows": "no"}}', ['a'], 'rows', '2')).toBeNull()
   })

   it('removes an item with its comma, and moves items keeping the separators', () => {
      expect(removeJsonItem('{"rows": [1, 2, 3]}', ['rows'], 0)).toBe('{"rows": [2, 3]}')
      expect(removeJsonItem('{"rows": [1, 2, 3]}', ['rows'], 2)).toBe('{"rows": [1, 2]}')
      expect(removeJsonItem('{"rows": [\n  1\n]}', ['rows'], 0)).toBe('{"rows": []}')
      expect(moveJsonItem('{"rows": [1,2 ,  3]}', ['rows'], 0, 2)).toBe('{"rows": [2,3 ,  1]}')
      expect(moveJsonItem('{"rows": [1, 2]}', ['rows'], 0, 2)).toBeNull()
   })
})

