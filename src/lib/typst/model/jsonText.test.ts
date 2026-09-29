import { describe, it, expect } from 'vitest'
import { readJsonObject, readJsonText, removeJsonMember, renameJsonKeys, setJsonValue } from './jsonText'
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
