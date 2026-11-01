import { describe, it, expect } from 'vitest'
import { emitTypstDocument, projectEmitOptions, typstDocumentSource } from '../emitDocument'
import { TEST_ENVELOPE } from '../emitTestDocuments'
import { pageTemplatePress } from '../templateLibrary/pageTemplateFields'
import { buildPressFixture, buildTypstFixture } from './fixtures'
import { parseTypstDocument } from './parse'
import { addField, removeField, renameField } from './pressFieldOperations'
import { keepPressView, removeSample, renameSample, setActiveSample, setSampleTableLayout } from './pressSampleOperations'
import { serializeTypstDocument } from './serialize'
import type { SampleTableLayout, TypstDocument } from './types'

const ITEMS: SampleTableLayout = { widths: { description: 180, amount: 90 }, pinned: ['description', 'amount'] }
const TAGS: SampleTableLayout = { pinned: [] }

/** The invoice fixture with an array of objects under its items, and a layout remembered for both tables. */
function documentWithTables(): TypstDocument {
   const nested = addField(buildPressFixture(), 'items', 4, { key: 'tags', type: 'array', itemType: 'object', fields: [{ key: 'label', type: 'string' }] }).document
   return { ...nested, press: { ...nested.press!, sampleTables: { 'items[].tags': TAGS, items: ITEMS } } }
}

function tablesOf(document: TypstDocument) {
   return document.press?.sampleTables
}

function throughJson(document: TypstDocument): unknown {
   return JSON.parse(JSON.stringify(serializeTypstDocument(document)))
}

// ###########
// # PAYLOAD #
// ###########

describe('the stored layout', () => {
   it('writes after the images, the tables by path and the widths by key, and reads back what was written', () => {
      const document = documentWithTables()
      const payload = serializeTypstDocument({ ...document, press: { ...document.press!, sampleTables: { items: { pinned: ['b'], widths: { z: 60, a: 70 } }, 'a.b': { pinned: [] } } } })
      expect(Object.keys(payload.press ?? {})).toEqual(['fields', 'samples', 'activeSample', 'sampleTables'])
      expect(JSON.stringify(payload.press?.sampleTables)).toBe('{"a.b":{"pinned":[]},"items":{"widths":{"a":70,"z":60},"pinned":["b"]}}')
      expect(parseTypstDocument(throughJson(document))).toEqual({ status: 'ok', document, notices: [] })
   })

   it('writes nothing for a document with no layout, or one whose layouts are all empty', () => {
      const plain = buildPressFixture()
      const empty = { ...plain, press: { ...plain.press!, sampleTables: { items: {}, other: { widths: {} } } } }
      expect(JSON.stringify(serializeTypstDocument(empty))).toBe(JSON.stringify(serializeTypstDocument(plain)))
   })

   it('is not part of the Typst source or its side files', () => {
      const withTables = documentWithTables()
      const { sampleTables: _tables, ...press } = withTables.press!
      const without = { ...withTables, press }
      const options = projectEmitOptions(() => null)
      expect(emitTypstDocument(withTables, TEST_ENVELOPE, options)).toEqual(emitTypstDocument(without, TEST_ENVELOPE, options))
      expect(typstDocumentSource(withTables, TEST_ENVELOPE)).toBe(typstDocumentSource(without, TEST_ENVELOPE))
   })

   it('is dropped when a page template is saved with the fields it reads', () => {
      const document = documentWithTables()
      expect(pageTemplatePress(document)).not.toBeNull()
      expect(pageTemplatePress(document)?.sampleTables).toBeUndefined()
   })
})

describe('reading a stored layout', () => {
   function malformed(tables: unknown): string | null {
      const payload = JSON.parse(JSON.stringify(serializeTypstDocument(buildPressFixture()))) as { press: Record<string, unknown> }
      payload.press.sampleTables = tables
      const result = parseTypstDocument(payload)
      return result.status === 'malformed' ? result.path : null
   }

   it('accepts a layout for a field the document lacks, and ignores it', () => {
      expect(malformed({ ghost: { widths: { x: 100 } } })).toBeNull()
   })

   it('refuses a record that is not a non-empty object', () => {
      expect(malformed([])).toBe('typst.press.sampleTables')
      expect(malformed({})).toBe('typst.press.sampleTables')
      expect(malformed(null)).toBe('typst.press.sampleTables')
   })

   it('refuses a table that is not a data path, and a layout that is empty or holds an unknown key', () => {
      expect(malformed({ 'bad path': { pinned: [] } })).toBe('typst.press.sampleTables.bad path')
      expect(malformed({ items: {} })).toBe('typst.press.sampleTables.items')
      expect(malformed({ items: { width: { a: 60 } } })).toBe('typst.press.sampleTables.items.width')
      expect(malformed({ items: [] })).toBe('typst.press.sampleTables.items')
   })

   it('refuses widths out of the drag range, not numbers, empty, or under a key that is not a data key', () => {
      expect(malformed({ items: { widths: { a: 47 } } })).toBe('typst.press.sampleTables.items.widths.a')
      expect(malformed({ items: { widths: { a: 601 } } })).toBe('typst.press.sampleTables.items.widths.a')
      expect(malformed({ items: { widths: { a: '90' } } })).toBe('typst.press.sampleTables.items.widths.a')
      expect(malformed({ items: { widths: { a: null } } })).toBe('typst.press.sampleTables.items.widths.a')
      expect(malformed({ items: { widths: {} } })).toBe('typst.press.sampleTables.items.widths')
      expect(malformed({ items: { widths: { 'a b': 90 } } })).toBe('typst.press.sampleTables.items.widths.a b')
      expect(malformed({ items: { widths: { a: 48, b: 600 } } })).toBeNull()
   })

   it('refuses a pin list that names a column twice or holds anything but a data key', () => {
      expect(malformed({ items: { pinned: ['a', 'a'] } })).toBe('typst.press.sampleTables.items.pinned[1]')
      expect(malformed({ items: { pinned: [1] } })).toBe('typst.press.sampleTables.items.pinned[0]')
      expect(malformed({ items: { pinned: ['a b'] } })).toBe('typst.press.sampleTables.items.pinned[0]')
      expect(malformed({ items: { pinned: 'a' } })).toBe('typst.press.sampleTables.items.pinned')
      expect(malformed({ items: { pinned: [] } })).toBeNull()
   })
})

// ##########
// # CARRY #
// ##########

describe('renaming a field', () => {
   it('moves the layout of its table, and of the tables under it, to the new path', () => {
      const renamed = renameField(documentWithTables(), 'items', 'lines').document
      expect(tablesOf(renamed)).toEqual({ lines: ITEMS, 'lines[].tags': TAGS })
   })

   it('renames its column in the layout of the table above', () => {
      const renamed = renameField(documentWithTables(), 'items[].description', 'label').document
      expect(tablesOf(renamed)?.items).toEqual({ widths: { label: 180, amount: 90 }, pinned: ['label', 'amount'] })
      expect(tablesOf(renamed)?.['items[].tags']).toEqual(TAGS)
   })

   it('leaves the layouts alone when the field is neither a table nor a column of one', () => {
      const document = documentWithTables()
      expect(tablesOf(renameField(document, 'client.name', 'full').document)).toEqual(tablesOf(document))
   })

   it('is refused as before, the layouts untouched', () => {
      const document = documentWithTables()
      expect(renameField(document, 'items', 'total').document).toBe(document)
   })
})

describe('removing a field', () => {
   it('drops the layout of its table and of the tables under it, and the record with the last one', () => {
      const removed = removeField(documentWithTables(), 'items').document
      expect(tablesOf(removed)).toBeUndefined()
      expect('sampleTables' in removed.press!).toBe(false)
      expect(tablesOf(removeField(documentWithTables(), 'items[].tags').document)).toEqual({ items: ITEMS })
   })

   it('drops its column from the layout of the table above', () => {
      const removed = removeField(documentWithTables(), 'items[].description').document
      expect(tablesOf(removed)?.items).toEqual({ widths: { amount: 90 }, pinned: ['amount'] })
   })

   it('drops a layout that held only that column, but keeps an explicit empty pin list', () => {
      const document = documentWithTables()
      const only = { ...document, press: { ...document.press!, sampleTables: { items: { widths: { description: 100 } } } } }
      expect(tablesOf(removeField(only, 'items[].description').document)).toBeUndefined()
      const pinned = { ...document, press: { ...document.press!, sampleTables: { items: { pinned: ['description'] } } } }
      expect(tablesOf(removeField(pinned, 'items[].description').document)).toEqual({ items: { pinned: [] } })
   })
})

// ##########
// # SETTING #
// ##########

describe('setSampleTableLayout', () => {
   it('remembers a layout, replaces it, and forgets it', () => {
      const base = buildPressFixture()
      const set = setSampleTableLayout(base, 'items', { widths: { amount: 120 } })
      expect(set.touched).toEqual([])
      expect(tablesOf(set.document)).toEqual({ items: { widths: { amount: 120 } } })
      expect(tablesOf(setSampleTableLayout(set.document, 'items', { pinned: [] }).document)).toEqual({ items: { pinned: [] } })
      const forgotten = setSampleTableLayout(set.document, 'items', null).document
      expect('sampleTables' in forgotten.press!).toBe(false)
   })

   it('treats an empty layout as none, and changes nothing when nothing changes', () => {
      const base = buildPressFixture()
      expect(setSampleTableLayout(base, 'items', {}).document).toBe(base)
      expect(setSampleTableLayout(base, 'items', { widths: {} }).document).toBe(base)
      expect(setSampleTableLayout(base, 'items', null).document).toBe(base)
      const set = setSampleTableLayout(base, 'items', { widths: { amount: 120 } }).document
      expect(setSampleTableLayout(set, 'items', { widths: { amount: 120 } }).document).toBe(set)
      expect('sampleTables' in setSampleTableLayout(set, 'items', {}).document.press!).toBe(false)
   })

   it('is refused for a path naming no field and for a document with no Press', () => {
      const base = buildPressFixture()
      expect(setSampleTableLayout(base, 'ghost', { pinned: [] }).document).toBe(base)
      expect(setSampleTableLayout(base, 'items[]', { pinned: [] }).document).toBe(base)
      const plain = buildTypstFixture()
      expect(setSampleTableLayout(plain, 'items', { pinned: [] }).document).toBe(plain)
   })

   it('keeps the other tables', () => {
      const set = setSampleTableLayout(documentWithTables(), 'items', { widths: { amount: 100 } }).document
      expect(tablesOf(set)).toEqual({ items: { widths: { amount: 100 } }, 'items[].tags': TAGS })
   })
})

describe('keepPressView', () => {
   it('carries the layouts of the document an undo leaves onto the one it brings back', () => {
      const before = buildPressFixture()
      const edited = renameSample(setSampleTableLayout(before, 'items', ITEMS).document, 'long', 'Deux pages').document
      const undone = keepPressView(before, edited)
      expect(undone.press!.samples[0].name).toBe('Two pages')
      expect(tablesOf(undone)).toEqual({ items: ITEMS })
   })

   it('carries a layout cleared since, and carries the active sample with it', () => {
      const withLayout = setSampleTableLayout(buildPressFixture(), 'items', ITEMS).document
      const cleared = setActiveSample(setSampleTableLayout(withLayout, 'items', null).document, 'short').document
      const redone = keepPressView(withLayout, cleared)
      expect(tablesOf(redone)).toBeUndefined()
      expect(redone.press!.activeSample).toBe('short')
   })

   it('returns the restored document itself when nothing needs carrying', () => {
      const document = documentWithTables()
      expect(keepPressView(document, document)).toBe(document)
      const plain = buildPressFixture()
      expect(keepPressView(plain, plain)).toBe(plain)
   })

   it('leaves out a layout whose field the restored document lacks', () => {
      const withTags = documentWithTables()
      const withoutTags = removeField(withTags, 'items[].tags').document
      const restored = keepPressView(withoutTags, withTags)
      expect(tablesOf(restored)).toEqual({ items: ITEMS })
   })

   it('does not carry a sample the restored document lacks', () => {
      const before = buildPressFixture()
      const withoutShort = removeSample(before, 'short').document
      const switched = setActiveSample(before, 'short').document
      expect(keepPressView(withoutShort, switched)).toBe(withoutShort)
   })
})
