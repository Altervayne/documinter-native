import { describe, it, expect } from 'vitest'
import { buildPressFixture, buildTypstFixture, FRENCH_NOTE, LONG_SAMPLE_JSON, NARROW_NO_BREAK_SPACE, NO_BREAK_SPACE, SHORT_SAMPLE_JSON } from './fixtures'
import { activeSampleJson } from './pressData'
import {
   addSample, keepActiveSample, moveSample, removeSample, renameSample, replaceSampleJson, setActiveSample, setSampleValue,
} from './pressSampleOperations'
import { parseTypstDocument } from './parse'
import { serializeTypstDocument } from './serialize'

const E_ACUTE = String.fromCodePoint(0x00E9)

describe('addSample', () => {
   it('adds the first sample of a document and makes it active', () => {
      const result = addSample(buildTypstFixture(), { id: 's1', name: 'Exemple', json: SHORT_SAMPLE_JSON })
      expect(result.document.press).toEqual({ fields: [], samples: [{ id: 's1', name: 'Exemple', json: SHORT_SAMPLE_JSON }], activeSample: 's1' })
      expect(result.touched).toEqual([])
   })

   it('keeps the active sample when another is added, at the index given', () => {
      const document = addSample(buildPressFixture(), { id: 'third', name: 'Trois', json: '{}' }, 0).document
      expect(document.press!.samples.map(sample => sample.id)).toEqual(['third', 'long', 'short'])
      expect(document.press!.activeSample).toBe('long')
   })

   it('refuses a taken or empty id and text that is not a JSON object', () => {
      const document = buildPressFixture()
      expect(addSample(document, { id: 'long', name: 'x', json: '{}' }).document).toBe(document)
      expect(addSample(document, { id: ' ', name: 'x', json: '{}' }).document).toBe(document)
      expect(addSample(document, { id: 'x', name: 'x', json: '[]' }).document).toBe(document)
      expect(addSample(document, { id: 'x', name: 'x', json: '{"a":' }).document).toBe(document)
   })
})

describe('editing samples', () => {
   it('renames a sample', () => {
      const document = buildPressFixture()
      expect(renameSample(document, 'short', 'Une page').document.press!.samples[1].name).toBe('Une page')
      expect(renameSample(document, 'short', 'One page').document).toBe(document)
   })

   it('replaces the text verbatim, and keeps the last valid text when the new one is not an object', () => {
      const document = buildPressFixture()
      const french = `{"note": "${FRENCH_NOTE}", "ville": "Ch${E_ACUTE}zy"}`
      const replaced = replaceSampleJson(document, 'long', french).document
      expect(replaced.press!.samples[0].json).toBe(french)
      expect(replaceSampleJson(document, 'long', '{"a": ').document).toBe(document)
      expect(replaceSampleJson(document, 'long', LONG_SAMPLE_JSON).document).toBe(document)
   })

   it('stores French typographic spaces byte for byte through a save and a load', () => {
      const value = `"1${NARROW_NO_BREAK_SPACE}400,00${NO_BREAK_SPACE}\u20ac"`
      const edited = setSampleValue(buildPressFixture(), 'short', ['total'], value).document
      const text = JSON.stringify(serializeTypstDocument(edited))
      const reread = parseTypstDocument(JSON.parse(text))
      if (reread.status !== 'ok') throw new Error(reread.status)
      expect(reread.document.press!.samples[1].json).toBe(SHORT_SAMPLE_JSON.replace('"total":162.5', `"total":${value}`))
      expect([...reread.document.press!.samples[1].json].filter(character => character === NARROW_NO_BREAK_SPACE)).toHaveLength(3)
   })

   it('sets one value in place, or appends its key, and refuses what it cannot reach', () => {
      const document = buildPressFixture()
      expect(setSampleValue(document, 'long', ['items', 0, 'quantity'], '2').document.press!.samples[0].json)
         .toBe(LONG_SAMPLE_JSON.replace('"quantity": 1,', '"quantity": 2,'))
      expect(setSampleValue(document, 'short', ['client', 'vatNumber'], '"FR00"').document.press!.samples[1].json)
         .toContain(`"note":"${FRENCH_NOTE}", "vatNumber": "FR00"}`)
      expect(setSampleValue(document, 'short', ['payment', 'date'], '"2026-10-02"').document).toBe(document)
      expect(setSampleValue(document, 'short', ['total'], 'two').document).toBe(document)
      expect(setSampleValue(document, 'ghost', ['total'], '1').document).toBe(document)
   })
})

describe('removing and moving samples', () => {
   it('moves the active sample to the next one, the previous one for the last, none when none is left', () => {
      const document = buildPressFixture()
      expect(removeSample(document, 'long').document.press!.activeSample).toBe('short')
      const shortActive = setActiveSample(document, 'short').document
      expect(removeSample(shortActive, 'short').document.press!.activeSample).toBe('long')
      expect(removeSample(document, 'short').document.press!.activeSample).toBe('long')
      const lone = addSample(buildTypstFixture(), { id: 's', name: 'S', json: '{}' }).document
      expect(removeSample(lone, 's').document.press).toBeUndefined()
      expect(removeSample(document, 'ghost').document).toBe(document)
   })

   it('reorders samples', () => {
      const document = buildPressFixture()
      expect(moveSample(document, 'short', 0).document.press!.samples.map(sample => sample.id)).toEqual(['short', 'long'])
      expect(moveSample(document, 'short', 1).document).toBe(document)
   })
})

describe('the active sample', () => {
   it('switches the data file the page reads', () => {
      const document = setActiveSample(buildPressFixture(), 'short').document
      expect(activeSampleJson(document.press)).toBe(SHORT_SAMPLE_JSON)
      expect(activeSampleJson(setActiveSample(document, null).document.press)).toBe('{}')
      expect(setActiveSample(document, 'ghost').document).toBe(document)
      expect(setActiveSample(buildTypstFixture(), 'x').touched).toEqual([])
   })

   it('carries the current choice onto a document an undo brings back', () => {
      const before = buildPressFixture()
      const edited = renameSample(before, 'long', 'Deux pages').document
      const switched = setActiveSample(edited, 'short').document
      const undone = keepActiveSample(before, switched)
      expect(undone.press!.samples[0].name).toBe('Two pages')
      expect(undone.press!.activeSample).toBe('short')
      expect(keepActiveSample(before, before)).toBe(before)
      const withoutShort = removeSample(before, 'short').document
      expect(keepActiveSample(withoutShort, switched)).toBe(withoutShort)
   })
})
