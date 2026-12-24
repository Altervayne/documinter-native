import { describe, expect, it } from 'vitest'
import { invoiceSchema } from '../../filesystem/schemaTestSupport'
import { compareSchemas } from './compareSchemas'
import { sameFieldPairs, unsavedChanges, withNextVersion, withRenumberedIds } from './saveVersion'
import { idsByPath, object, text } from './schemaFixtures'

const BEFORE = [text('due'), text('fax'), object('client', text('name'))]

describe('the changes listed for a version', () => {
   it('are none before the first one', () => {
      expect(unsavedChanges({ version: 0, published: [], draft: BEFORE })).toEqual([])
      expect(unsavedChanges({ version: 1, published: BEFORE, draft: BEFORE })).toEqual([])
   })
})

describe('the same field question', () => {
   it('is asked for the same type in the same place, once per field', () => {
      const after = [text('due'), text('phone'), text('mobile'), object('client', text('name'))]
      expect(sameFieldPairs(BEFORE, after).map(pair => [pair.removed.id, pair.added.id])).toEqual([['fax', 'phone']])
   })

   it('is not asked across types, places, or for a field that holds fields', () => {
      expect(sameFieldPairs(BEFORE, [text('due'), text('phone', 'phone', { type: 'number' }), object('client', text('name'))])).toEqual([])
      expect(sameFieldPairs(BEFORE, [text('due'), object('client', text('name'), text('phone'))])).toEqual([])
      expect(sameFieldPairs(BEFORE, [text('due'), text('fax'), object('customer', text('title'))])).toEqual([])
   })

   it('turns the two into a rename on a yes', () => {
      const after = withRenumberedIds([text('due'), text('phone'), object('client', text('name'))], new Map([['phone', 'fax']]))
      expect(compareSchemas(BEFORE, after).map(change => [change.kind, change.fieldId])).toEqual([['renamed', 'fax']])
      expect(idsByPath(after)).toMatchObject({ phone: 'fax', 'client.name': 'name' })
   })

   it('leaves fields that hold both ids alone', () => {
      const both = [text('fax'), text('phone')]
      expect(withRenumberedIds(both, new Map([['phone', 'fax']]))).toBe(both)
   })
})

describe('a saved version', () => {
   it('freezes the draft under a revision of its own', () => {
      const record = invoiceSchema({ draft: BEFORE })
      const saved = withNextVersion(record, 'revision-3', '2026-02-02T00:00:00.000Z')
      expect(saved).toEqual({ ...record, version: 3, revision: 'revision-3', savedOn: '2026-02-02T00:00:00.000Z', published: BEFORE })
      expect(unsavedChanges(saved)).toEqual([])
   })
})
