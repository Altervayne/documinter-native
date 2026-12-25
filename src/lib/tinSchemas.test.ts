import { describe, expect, it } from 'vitest'

import { TIMESTAMP, followingDocument, invoiceSchema } from './filesystem/schemaTestSupport'
import { newSchemaRecord } from './schemaRecord'
import { hasUnsavedDraft, linkedAfterMerge, schemasToAsk, withTinVersion } from './tinSchemas'

import type { SchemaRecord } from './schemaRecord'

// Which schemas a merge asks about, and what each choice does to a schema and to the documents that follow it.

const here = invoiceSchema({ version: 3, revision: 'ours' })
const unversioned = newSchemaRecord('invoice', 'Invoice', TIMESTAMP)

function drafted(schema: SchemaRecord): SchemaRecord {
   return { ...schema, draft: schema.draft.slice(1) }
}

describe('what a merge asks', () => {
   const theirs = invoiceSchema({ version: 3, revision: 'theirs' })

   it('asks only about a schema that is here at another revision, whatever the numbers', () => {
      expect(schemasToAsk([theirs], [here], null)).toEqual([{ here, inTin: theirs, hasDraft: false }])
      expect(schemasToAsk([invoiceSchema({ version: 9, revision: 'ours' })], [here], null)).toEqual([])
      expect(schemasToAsk([theirs], [], null)).toEqual([])
      expect(schemasToAsk([{ ...theirs, id: 'other' }], [here], null)).toEqual([])
   })

   it('asks nothing when the one in the Tin has no saved version', () => {
      expect(schemasToAsk([unversioned], [here], null)).toEqual([])
      expect(schemasToAsk([unversioned], [unversioned], null)).toEqual([])
   })

   it('says when taking the Tin\'s would lose changes, those of the open editor included', () => {
      expect(schemasToAsk([theirs], [drafted(here)], null)[0].hasDraft).toBe(true)
      expect(schemasToAsk([theirs], [here], 'invoice')[0].hasDraft).toBe(true)
      expect(schemasToAsk([theirs], [here], 'another')[0].hasDraft).toBe(false)
   })

   it('counts the fields of a schema that never had a version as unsaved', () => {
      expect(hasUnsavedDraft(unversioned)).toBe(false)
      expect(hasUnsavedDraft({ ...unversioned, draft: here.draft })).toBe(true)
   })
})

describe('taking the one in the Tin', () => {
   it('makes it the next version here, and keeps the name, samples, cards and skips', () => {
      const inTin = invoiceSchema({ name: 'Theirs', version: 1, revision: 'theirs', published: here.published.slice(1), samples: [], cards: {}, placed: [], view: 'map' })
      const own = { ...here, skipped: { bill: 'ours' } }
      expect(withTinVersion(own, inTin, 'now')).toEqual({ ...own, version: 4, revision: 'theirs', savedOn: 'now', updatedAt: 'now', published: inTin.published, draft: inTin.published })
   })

   it.each([
      ['its revision takes our number', 'theirs', 7, 4],
      ['its revision takes our number', 'theirs', 2, 4],
      ['a higher number goes below ours', 'later', 9, 3],
      ['the same number goes below ours', 'later', 4, 3],
      ['a lower number stays', 'earlier', 2, 2],
   ])('a document of the Tin: %s', (_case, revision, version, expected) => {
      const taken = { ...here, version: 4, revision: 'theirs' }
      const document = followingDocument(here, version, revision)
      const linked = linkedAfterMerge(document, { here: [taken], takenIds: new Set(['invoice']), brought: 1 })
      expect(linked).toEqual({ ...document, press: { ...document.press, schema: { ...document.press!.schema!, version: expected } } })
   })

   it('never gives a document a number its file could not hold', () => {
      const first = withTinVersion(unversioned, invoiceSchema({ version: 5, revision: 'theirs' }), 'now')
      expect(first.version).toBe(1)
      expect(linkedAfterMerge(followingDocument(here, 4, 'earlier'), { here: [first], takenIds: new Set(['invoice']), brought: 1 }).press?.schema?.version).toBe(1)
   })
})
