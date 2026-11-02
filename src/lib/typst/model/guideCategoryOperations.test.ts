import { describe, expect, it } from 'vitest'

import { flowDocument, leaf, testMaster } from '../emitTestDocuments'
import { buildPressFixture, buildTypstFixture } from './fixtures'
import {
   addGuideCategory, deleteGuideCategory, renameGuideCategory, setGuideCategoryColor, setGuideCategoryLocked, setGuideCategoryShown,
} from './guideCategoryOperations'
import { parseTypstDocument } from './parse'
import { serializeTypstDocument } from './serialize'
import type { GuideCategory, PageGuide, PageMaster, TypstDocument } from './types'

// The document's guide categories as the model keeps them: each operation and its refusals, Uncategorized's settings,
// the dropped empty containers, and the categories in a file (read, written, repaired).

const COLUMNS: GuideCategory = { id: 'columns', name: 'Colonnes', color: '#be185d' }
const LETTER: GuideCategory = { id: 'letter', name: 'Letter head', color: '#c2410c', locked: true }

function guide(id: string, value: number, extra: Partial<PageGuide> = {}): PageGuide {
   return { id, axis: 'vertical', at: { unit: 'mm', value }, ...extra }
}

function documentWith(extra: Partial<TypstDocument> = {}, masters: PageMaster[] = [testMaster()]): TypstDocument {
   return { ...flowDocument([leaf('text', 'p', { richText: [{ text: 'Body' }] })], { masters }), ...extra }
}

function storedText(document: TypstDocument): string {
   return JSON.stringify(serializeTypstDocument(document))
}

// ##############
// # OPERATIONS #
// ##############

describe('addGuideCategory and renameGuideCategory', () => {
   it('adds a category last, trimmed, its color in lower case, touching no node', () => {
      const first = addGuideCategory(documentWith(), COLUMNS)
      expect(first.touched).toEqual([])
      const second = addGuideCategory(first.document, { id: 'margins', name: '  Margins ', color: '#0E7490', hidden: true })
      expect(second.document.guideCategories).toEqual([COLUMNS, { id: 'margins', name: 'Margins', color: '#0e7490', hidden: true }])
   })

   it('refuses an empty or used id, an empty or taken name (accents and case folded) and a bad color', () => {
      const start = documentWith({ guideCategories: [COLUMNS] })
      expect(addGuideCategory(start, { ...COLUMNS, name: 'Other' }).document).toBe(start)
      expect(addGuideCategory(start, { id: ' ', name: 'Other', color: '#000000' }).document).toBe(start)
      expect(addGuideCategory(start, { id: 'other', name: '  ', color: '#000000' }).document).toBe(start)
      expect(addGuideCategory(start, { id: 'other', name: 'colonnes', color: '#000000' }).document).toBe(start)
      expect(addGuideCategory(start, { id: 'other', name: 'Other', color: '#000' }).document).toBe(start)
   })

   it('renames a category, and refuses an empty name, a taken one and an unknown category', () => {
      const start = documentWith({ guideCategories: [COLUMNS, LETTER] })
      expect(renameGuideCategory(start, 'columns', ' Grid ').document.guideCategories?.[0].name).toBe('Grid')
      expect(renameGuideCategory(start, 'columns', 'COLONNES').document.guideCategories?.[0].name).toBe('COLONNES')
      expect(renameGuideCategory(start, 'columns', 'Colonnes').document).toBe(start)
      expect(renameGuideCategory(start, 'columns', '').document).toBe(start)
      expect(renameGuideCategory(start, 'columns', 'letter héad').document).toBe(start)
      expect(renameGuideCategory(start, 'ghost', 'Grid').document).toBe(start)
   })
})

describe('a category\'s color, visibility and lock', () => {
   it('sets them on a category, and changes nothing when they already hold', () => {
      const start = documentWith({ guideCategories: [COLUMNS] })
      const colored = setGuideCategoryColor(start, 'columns', '#6D28D9').document
      expect(colored.guideCategories).toEqual([{ ...COLUMNS, color: '#6d28d9' }])
      expect(setGuideCategoryColor(colored, 'columns', '#6d28d9').document).toBe(colored)
      expect(setGuideCategoryColor(start, 'columns', 'purple').document).toBe(start)
      const hidden = setGuideCategoryShown(start, 'columns', false).document
      expect(hidden.guideCategories).toEqual([{ ...COLUMNS, hidden: true }])
      expect(setGuideCategoryShown(hidden, 'columns', false).document).toBe(hidden)
      expect(setGuideCategoryShown(hidden, 'columns', true).document.guideCategories).toEqual([COLUMNS])
      const locked = setGuideCategoryLocked(hidden, 'columns', true).document
      expect(locked.guideCategories).toEqual([{ ...COLUMNS, hidden: true, locked: true }])
      expect(setGuideCategoryLocked(locked, 'columns', false).document.guideCategories).toEqual([{ ...COLUMNS, hidden: true }])
      expect(setGuideCategoryLocked(start, 'ghost', true).document).toBe(start)
   })

   it('keeps Uncategorized\'s settings, dropping its default color and the whole entry when nothing is set', () => {
      const start = documentWith()
      const colored = setGuideCategoryColor(start, null, '#4d7c0f').document
      expect(colored.uncategorizedGuides).toEqual({ color: '#4d7c0f' })
      expect('uncategorizedGuides' in setGuideCategoryColor(colored, null, '#1D4ED8').document).toBe(false)
      expect(setGuideCategoryColor(start, null, '#1d4ed8').document).toBe(start)
      const locked = setGuideCategoryLocked(setGuideCategoryShown(start, null, false).document, null, true).document
      expect(locked.uncategorizedGuides).toEqual({ hidden: true, locked: true })
      const back = setGuideCategoryLocked(setGuideCategoryShown(locked, null, true).document, null, false).document
      expect('uncategorizedGuides' in back).toBe(false)
      expect(storedText(back)).toBe(storedText(start))
   })
})

describe('deleteGuideCategory', () => {
   const masters = [
      testMaster({ id: 'one', guides: [guide('a', 20, { category: 'columns' }), guide('b', 40)] }),
      testMaster({ id: 'two', name: 'Two', guides: [guide('c', 60, { category: 'columns', color: '#000000' }), guide('d', 80, { category: 'letter' })] }),
      testMaster({ id: 'three', name: 'Three' }),
   ]

   it('moves its guides on every template to Uncategorized, keeping their own colors, and drops the emptied list', () => {
      const start = documentWith({ guideCategories: [COLUMNS] }, masters.map(master => ({
         ...master, guides: master.guides?.filter(entry => entry.category !== 'letter'),
      })))
      const deleted = deleteGuideCategory(start, 'columns')
      expect(deleted.touched).toEqual([])
      expect('guideCategories' in deleted.document).toBe(false)
      expect(deleted.document.masters[0].guides).toEqual([guide('a', 20), guide('b', 40)])
      expect(deleted.document.masters[1].guides).toEqual([guide('c', 60, { color: '#000000' })])
      expect(deleted.document.masters[2]).toBe(start.masters[2])
   })

   it('refuses a locked category and an unknown one', () => {
      const start = documentWith({ guideCategories: [COLUMNS, LETTER] }, masters)
      expect(deleteGuideCategory(start, 'letter').document).toBe(start)
      expect(deleteGuideCategory(start, 'ghost').document).toBe(start)
      expect(deleteGuideCategory(start, 'columns').document.guideCategories).toEqual([LETTER])
   })
})

// #########
// # FILES #
// #########

describe('guide categories in a file', () => {
   it('stores a document without categories byte-identically, and back after adding and deleting one', () => {
      const document = buildTypstFixture()
      const before = storedText(document)
      const added = addGuideCategory(document, COLUMNS).document
      expect(storedText(added)).not.toBe(before)
      expect(storedText(deleteGuideCategory(added, 'columns').document)).toBe(before)
   })

   it('writes the categories then Uncategorized after the preamble and before the Press, in a fixed key order', () => {
      const document: TypstDocument = {
         ...buildPressFixture(),
         preamble: '#let x = 1',
         uncategorizedGuides: { locked: true, color: '#4d7c0f' },
         guideCategories: [{ locked: true, color: '#c2410c', name: 'Letter head', id: 'letter' } as GuideCategory],
      }
      const payload = serializeTypstDocument(document)
      expect(Object.keys(payload)).toEqual(['version', 'styles', 'masters', 'flow', 'assets', 'preamble', 'guideCategories', 'uncategorizedGuides', 'press'])
      expect(JSON.stringify(payload.guideCategories)).toBe('[{"id":"letter","name":"Letter head","color":"#c2410c","locked":true}]')
      expect(JSON.stringify(payload.uncategorizedGuides)).toBe('{"color":"#4d7c0f","locked":true}')
   })

   it('never raises the payload version, and round-trips through JSON text in both versions', () => {
      const plain = documentWith({ guideCategories: [COLUMNS, LETTER], uncategorizedGuides: { hidden: true } })
      const raw = JSON.parse(storedText(plain))
      expect(raw.version).toBe(1)
      expect(parseTypstDocument(raw)).toEqual({ status: 'ok', document: plain, notices: [] })
      const pressed: TypstDocument = { ...buildPressFixture(), guideCategories: [COLUMNS] }
      const pressedRaw = JSON.parse(storedText(pressed))
      expect(pressedRaw.version).toBe(2)
      const read = parseTypstDocument(pressedRaw)
      expect(read.status === 'ok' ? read.document.guideCategories : read).toEqual([COLUMNS])
   })

   it('refuses an empty list, a duplicate id or name, a bad color or flag, and empty Uncategorized settings', () => {
      const raw = (extra: Record<string, unknown>) => {
         const payload = JSON.parse(storedText(documentWith()))
         Object.assign(payload, extra)
         const result = parseTypstDocument(payload)
         return result.status === 'malformed' ? result.path : result.status
      }
      expect(raw({ guideCategories: [] })).toBe('typst.guideCategories')
      expect(raw({ guideCategories: [COLUMNS, { ...LETTER, id: 'columns' }] })).toBe('typst.guideCategories[1].id')
      expect(raw({ guideCategories: [COLUMNS, { ...LETTER, name: 'colonnes' }] })).toBe('typst.guideCategories[1].name')
      expect(raw({ guideCategories: [{ ...COLUMNS, name: ' Colonnes' }] })).toBe('typst.guideCategories[0].name')
      expect(raw({ guideCategories: [{ ...COLUMNS, color: 'pink' }] })).toBe('typst.guideCategories[0].color')
      expect(raw({ guideCategories: [{ id: 'columns', name: 'Colonnes' }] })).toBe('typst.guideCategories[0].color')
      expect(raw({ guideCategories: [{ ...COLUMNS, hidden: false }] })).toBe('typst.guideCategories[0].hidden')
      expect(raw({ guideCategories: [{ ...COLUMNS, order: 1 }] })).toBe('typst.guideCategories[0].order')
      expect(raw({ uncategorizedGuides: {} })).toBe('typst.uncategorizedGuides')
      expect(raw({ uncategorizedGuides: { locked: 'yes' } })).toBe('typst.uncategorizedGuides.locked')
      expect(raw({ uncategorizedGuides: { name: 'None' } })).toBe('typst.uncategorizedGuides.name')
      expect(raw({ uncategorizedGuides: { color: '#4d7c0f' } })).toBe('ok')
   })

   it('moves a guide naming a category the document does not hold to Uncategorized, with a notice', () => {
      const payload = JSON.parse(storedText(documentWith({ guideCategories: [COLUMNS] }, [
         testMaster({ id: 'one', guides: [guide('a', 20, { category: 'ghost', color: '#000000' }), guide('b', 40, { category: 'columns' })] }),
      ])))
      const result = parseTypstDocument(payload)
      expect(result.status).toBe('ok')
      if (result.status !== 'ok') return
      expect(result.document.masters[0].guides).toEqual([guide('a', 20, { color: '#000000' }), guide('b', 40, { category: 'columns' })])
      expect(result.notices).toEqual([{ kind: 'guideCategoryCleared', masterId: 'one', guideId: 'a', category: 'ghost' }])
   })
})
