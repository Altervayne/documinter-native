import { describe, expect, it } from 'vitest'
import { buildDocumentRecord } from '../../documentRecord'
import { followingDocument, invoiceSchema, TIMESTAMP } from '../../filesystem/schemaTestSupport'
import { followersBySchema, highestUses, matchingSchemas } from './schemaLibrary'
import type { BinderDocumentRecord } from '../../../types'
import type { LibraryTemplate } from '../../libraryTemplate'

const INVOICE = invoiceSchema()

function record(id: string, title: string): BinderDocumentRecord {
   return buildDocumentRecord({
      id, content: { kind: 'typst', typst: followingDocument(INVOICE, 1) }, meta: { title, fields: [] }, docTheme: 'light', docAccent: '',
      createdAt: TIMESTAMP, updatedAt: TIMESTAMP, lastOpenedAt: undefined, folderId: 'root', sortOrder: 0,
   })
}

describe('the search among schemas', () => {
   it('finds a name whatever its case and accents, and a field by its path', () => {
      const quote = invoiceSchema({ id: 'quote', name: 'Devis de réfection', draft: [] })
      expect(matchingSchemas([INVOICE, quote], '')).toHaveLength(2)
      expect(matchingSchemas([INVOICE, quote], 'REFECTION').map(match => match.schema.id)).toEqual(['quote'])
      const [match, ...others] = matchingSchemas([INVOICE, quote], 'client.na')
      expect(others).toEqual([])
      expect(match).toMatchObject({ schema: { id: 'invoice' }, found: [{ id: 'id:client.name', path: 'client.name' }] })
      expect(matchingSchemas([INVOICE, quote], 'nothing')).toEqual([])
   })
})

describe('what follows a schema', () => {
   it('is its documents and its templates, by title', () => {
      const template = { kind: 'typst', id: 'template', name: 'Blank invoice', typst: followingDocument(INVOICE, 2) } as unknown as LibraryTemplate
      const plain = { ...record('plain', 'Letter'), schema: undefined }
      const followers = followersBySchema([record('b', 'March'), plain, record('a', 'April')], [template])
      expect([...followers.keys()]).toEqual(['invoice'])
      expect(followers.get('invoice')!.map(({ id, kind, version }) => [id, kind, version])).toEqual([['a', 'document', 1], ['template', 'template', 2], ['b', 'document', 1]])
   })

   it('counts the places of the one that prints a field the most', () => {
      const follower = { id: '', kind: 'document' as const, version: 1, revision: '' }
      const uses = highestUses([{ ...follower, title: 'March', uses: { total: 2, name: 1 } }, { ...follower, title: 'April', uses: { total: 5 } }])
      expect(Object.fromEntries(uses)).toEqual({ total: { count: 5, title: 'April' }, name: { count: 1, title: 'March' } })
   })
})
