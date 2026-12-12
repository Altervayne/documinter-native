import { describe, expect, it } from 'vitest'

import { densityOf, setDensity } from './density'
import { buildTypstFixture, sequentialIds } from './fixtures'
import { parseTypstDocument } from './parse'
import { serializeTypstDocument } from './serialize'
import { validateTypstDocument } from './validate'
import type { TypstDocument } from './types'

// A document's density level: stored only when it is not Standard, read back strictly, repaired when unknown, and
// changed by one operation that touches no node.

function throughJson(document: TypstDocument): Record<string, unknown> {
   return JSON.parse(JSON.stringify(serializeTypstDocument(document)))
}

function parsed(raw: unknown): TypstDocument {
   const result = parseTypstDocument(raw)
   if (result.status !== 'ok') throw new Error('expected a document that reads')
   return result.document
}

describe('the stored level', () => {
   it('is left out of a document without one, which serializes as it always did', () => {
      const before = JSON.stringify(serializeTypstDocument(buildTypstFixture()))
      expect(before).not.toContain('density')
      const roundTrip = parsed(throughJson(buildTypstFixture()))
      expect('density' in roundTrip).toBe(false)
      expect(JSON.stringify(serializeTypstDocument(roundTrip))).toBe(before)
   })

   it('is written for Focused and for Pro, before the Press, and reads back', () => {
      for (const density of ['focused', 'pro'] as const) {
         const payload = throughJson({ ...buildTypstFixture(), density })
         expect(payload.density).toBe(density)
         expect(parsed(payload).density).toBe(density)
         expect(JSON.stringify(serializeTypstDocument(parsed(payload)))).toBe(JSON.stringify(payload))
      }
   })

   it('is refused by the reader when it is not a level a file stores', () => {
      for (const value of ['standard', 'compact', 3, null]) {
         const result = parseTypstDocument({ ...throughJson(buildTypstFixture()), density: value })
         expect(result.status === 'malformed' ? result.path : null).toBe('typst.density')
      }
   })

   it('is dropped by the repair when a document in memory holds an unknown one', () => {
      const document = { ...buildTypstFixture(), density: 'compact' } as unknown as TypstDocument
      expect('density' in validateTypstDocument(document, sequentialIds('fix')).document).toBe(false)
   })
})

describe('setDensity', () => {
   it('reads an absent level as Standard', () => {
      expect(densityOf(buildTypstFixture())).toBe('standard')
      expect(densityOf({ ...buildTypstFixture(), density: 'focused' })).toBe('focused')
   })

   it('stores Focused and Pro, drops the stored level for Standard, and touches no node', () => {
      const document = buildTypstFixture()
      const focused = setDensity(document, 'focused')
      expect(focused.document.density).toBe('focused')
      expect(focused.touched).toEqual([])
      const pro = setDensity(focused.document, 'pro')
      expect(pro.document.density).toBe('pro')
      const standard = setDensity(pro.document, 'standard')
      expect('density' in standard.document).toBe(false)
      expect(standard.document).toEqual(document)
   })

   it('returns the same document when the level does not change', () => {
      const document = buildTypstFixture()
      expect(setDensity(document, 'standard').document).toBe(document)
      const focused = setDensity(document, 'focused').document
      expect(setDensity(focused, 'focused').document).toBe(focused)
   })
})
