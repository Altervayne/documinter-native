import { describe, expect, it } from 'vitest'
import { buildPressFixture } from './fixtures'
import { JSON_MAX_DEPTH, readJsonObject, readJsonText } from './jsonText'
import { parseTypstDocument } from './parse'
import { validateSample } from './pressData'
import { replaceSampleJson } from './pressSampleOperations'
import { serializeTypstDocument } from './serialize'

/** A JSON object whose `deep` key holds arrays nested until the text is `depth` objects and arrays deep. */
function nested(depth: number): string {
   return `{"deep":${'['.repeat(depth - 1)}${']'.repeat(depth - 1)}}`
}

describe('the JSON depth guard', () => {
   it('reads as deep as the compiler does and refuses one level more', () => {
      expect(JSON_MAX_DEPTH).toBe(127)
      expect(readJsonText(nested(JSON_MAX_DEPTH)).ok).toBe(true)
      const refused = readJsonText(nested(JSON_MAX_DEPTH + 1))
      expect(refused).toMatchObject({ ok: false, reason: 'tooDeep', line: 1, column: 8 + JSON_MAX_DEPTH })
   })

   it('reports a sample ten thousand levels deep as a problem instead of overflowing the stack', () => {
      const text = nested(10_000)
      expect(() => readJsonText(text)).not.toThrow()
      expect(readJsonText(text)).toMatchObject({ ok: false, reason: 'tooDeep' })
      expect(readJsonObject(text)).toBeNull()
      expect(validateSample(buildPressFixture().press!, text)).toEqual([{ kind: 'tooDeep' }])
   })

   it('keeps a syntax error a plain failure', () => {
      const failure = readJsonText('{"a": ?}')
      expect(failure.ok).toBe(false)
      expect('reason' in failure).toBe(false)
   })

   it('never stores a sample nested too deep', () => {
      const document = buildPressFixture()
      expect(replaceSampleJson(document, 'long', nested(500)).document).toBe(document)
   })

   it('fails to open a stored document whose sample is nested too deep, with a parse error', () => {
      const payload = JSON.parse(JSON.stringify(serializeTypstDocument(buildPressFixture())))
      payload.press.samples[0].json = nested(10_000)
      expect(parseTypstDocument(payload)).toEqual({ status: 'malformed', path: 'typst.press.samples[0].json', reason: 'nested more than 127 levels deep' })
   })
})
