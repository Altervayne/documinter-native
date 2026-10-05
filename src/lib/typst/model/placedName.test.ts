import { describe, it, expect } from 'vitest'

import { buildTypstFixture, sequentialIds } from './fixtures'
import { findNode } from './nodeIndex'
import { duplicateNode } from './operations'
import { parseTypstDocument } from './parse'
import { loneTextBlockOf, placedOwnName, setPlacedLabel, setSlotKeepingName } from './placedName'
import { serializeTypstDocument } from './serialize'
import { emitTypstDocument, projectEmitOptions, typstDocumentSource } from '../emitDocument'
import { TEST_ENVELOPE } from '../emitTestDocuments'
import { buildTypstFolder, typstFolderZip } from '../exportFolder'
import { captureTypstTemplate, instantiateTypstTemplate } from '../templateLibrary/typstTemplate'
import type { BlockNode, PlacedNode, TypstDocument } from './types'

// A placed item's label: stored trimmed or not at all, read back strictly, never emitted, carried by every copy,
// and one name with the slot its lone block can be.

const FIXED_DATE = new Date(Date.UTC(2026, 9, 5, 12, 0, 0))

function placedIn(document: TypstDocument, id: string): PlacedNode {
   const node = findNode(document, id)?.node
   if (node?.kind !== 'placed') throw new Error(`no placed node ${id}`)
   return node
}

function blockIn(document: TypstDocument, id: string): BlockNode {
   const node = findNode(document, id)?.node
   if (node?.kind !== 'block') throw new Error(`no block ${id}`)
   return node
}

/** The fixture with its page item and its flow item labelled. */
function labelled(): TypstDocument {
   const withStamp = setPlacedLabel(buildTypstFixture(), 'stamp', 'Stamp').document
   return setPlacedLabel(withStamp, 'placed', 'Margin note').document
}

function reopened(document: TypstDocument): TypstDocument {
   const result = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(document))))
   if (result.status !== 'ok') throw new Error(result.status)
   expect(result.notices).toEqual([])
   return result.document
}

describe('setPlacedLabel', () => {
   it('stores the label trimmed, clears it when empty and changes nothing for the same text', () => {
      const named = setPlacedLabel(buildTypstFixture(), 'stamp', '  Stamp  ')
      expect(named.touched).toEqual(['stamp'])
      expect(placedIn(named.document, 'stamp').label).toBe('Stamp')
      expect(setPlacedLabel(named.document, 'stamp', 'Stamp ').touched).toEqual([])
      const cleared = setPlacedLabel(named.document, 'stamp', '   ')
      expect(cleared.touched).toEqual(['stamp'])
      expect('label' in placedIn(cleared.document, 'stamp')).toBe(false)
      expect(setPlacedLabel(buildTypstFixture(), 'stamp', '').touched).toEqual([])
   })

   it('refuses any node that is not a placed item', () => {
      expect(setPlacedLabel(buildTypstFixture(), 'paragraph', 'Intro').touched).toEqual([])
   })
})

describe('a placed label in a saved file', () => {
   it('survives a save and a reopen, on a page item and on a flow item', () => {
      const document = labelled()
      const back = reopened(document)
      expect(placedIn(back, 'stamp').label).toBe('Stamp')
      expect(placedIn(back, 'placed').label).toBe('Margin note')
   })

   it('leaves a document without labels written as before', () => {
      const plain = serializeTypstDocument(buildTypstFixture())
      expect(JSON.stringify(plain)).not.toContain('"label":"Stamp"')
      expect(JSON.stringify(serializeTypstDocument(setPlacedLabel(buildTypstFixture(), 'stamp', 'Stamp').document)))
         .toBe(JSON.stringify(plain).replace('"kind":"placed","id":"stamp"', '"kind":"placed","id":"stamp","label":"Stamp"'))
   })

   it('refuses an empty or untrimmed label', () => {
      for (const label of ['', ' Stamp', 'Stamp ', 3]) {
         const payload = JSON.parse(JSON.stringify(serializeTypstDocument(buildTypstFixture()))) as { masters: { items: Record<string, unknown>[] }[] }
         payload.masters[0].items[0].label = label
         const result = parseTypstDocument(payload)
         expect(result.status).toBe('malformed')
         expect(result.status === 'malformed' ? result.path : '').toMatch(/masters\[0\]\.items\[0\]\.label$/)
      }
   })
})

describe('a placed label in the exports', () => {
   it('never reaches the Typst source: Single, Folder and the live preview stay byte-identical', async () => {
      const plain = buildTypstFixture()
      const document = labelled()
      expect(typstDocumentSource(document, TEST_ENVELOPE)).toBe(typstDocumentSource(plain, TEST_ENVELOPE))
      const preview = (source: TypstDocument) => emitTypstDocument(source, TEST_ENVELOPE, projectEmitOptions(() => null))
      expect(preview(document)).toEqual(preview(plain))
      const folderOf = async (source: TypstDocument) => typstFolderZip('doc', await buildTypstFolder(source, TEST_ENVELOPE), FIXED_DATE)
      expect(await folderOf(document)).toEqual(await folderOf(plain))
   })
})

describe('copies of a labelled placed item', () => {
   it('keep the label on a duplicate', () => {
      const result = duplicateNode(labelled(), 'placed', sequentialIds('copy'))
      expect(placedIn(result.document, result.touched[0]).label).toBe('Margin note')
   })

   it('keep the label through Save as template and a new document made from it', () => {
      const template = captureTypstTemplate({
         name: 'Letter', source: { typst: labelled(), docTheme: 'light', docAccent: '#2dcea8' }, startsWith: 'pageTemplateAndText',
         thumbnail: null, id: 'template', createdAt: 1, now: 1, newId: sequentialIds('kept'),
      })
      expect(placedIn(template.typst, 'stamp').label).toBe('Stamp')
      const made = instantiateTypstTemplate(template, sequentialIds('new')).typst
      const labels: string[] = []
      for (const item of made.masters[0].items) if (item.label !== undefined) labels.push(item.label)
      expect(labels).toEqual(['Stamp'])
   })
})

describe('one name for a placed item and its lone slot', () => {
   it('names an item by its label, else by its lone slot block, and names nothing else', () => {
      const document = labelled()
      expect(placedOwnName(placedIn(document, 'stamp'))).toBe('Stamp')
      expect(placedOwnName(placedIn(buildTypstFixture(), 'stamp'))).toBe('')
      expect(placedOwnName(blockIn(document, 'paragraph'))).toBe('')
      expect(loneTextBlockOf(placedIn(document, 'stamp'))?.id).toBe('stamp-text')
   })

   it('moves the item label into the slot when its lone block becomes one, and back when it stops, each one step', () => {
      const document = labelled()
      const on = setSlotKeepingName(document, 'stamp-text', { label: 'Brouillon', placeholder: '' })
      expect(on.touched).toEqual(['stamp-text', 'stamp'])
      expect('label' in placedIn(on.document, 'stamp')).toBe(false)
      expect(blockIn(on.document, 'stamp-text').slot).toEqual({ label: 'Stamp', placeholder: '' })
      expect(placedOwnName(placedIn(on.document, 'stamp'))).toBe('Stamp')

      const renamed = setSlotKeepingName(on.document, 'stamp-text', { label: 'Recipient address', placeholder: '' })
      expect(renamed.touched).toEqual(['stamp-text'])
      expect(placedOwnName(placedIn(renamed.document, 'stamp'))).toBe('Recipient address')

      const off = setSlotKeepingName(renamed.document, 'stamp-text', null)
      expect(off.touched).toEqual(['stamp-text', 'stamp'])
      expect(blockIn(off.document, 'stamp-text').slot).toBeUndefined()
      expect(blockIn(off.document, 'stamp-text').richText).toEqual(blockIn(document, 'stamp-text').richText)
      expect(placedIn(off.document, 'stamp').label).toBe('Recipient address')
      expect(placedIn(off.document, 'stamp').frame).toEqual(placedIn(document, 'stamp').frame)
   })

   it('seeds nothing on an unlabelled item and hands nothing back for an emptied slot label', () => {
      const on = setSlotKeepingName(buildTypstFixture(), 'stamp-text', { label: 'Brouillon', placeholder: '' })
      expect(on.touched).toEqual(['stamp-text'])
      expect(blockIn(on.document, 'stamp-text').slot?.label).toBe('Brouillon')
      const blank = setSlotKeepingName(on.document, 'stamp-text', { label: ' ', placeholder: '' })
      const off = setSlotKeepingName(blank.document, 'stamp-text', null)
      expect(off.touched).toEqual(['stamp-text'])
      expect('label' in placedIn(off.document, 'stamp')).toBe(false)
   })

   it('leaves a text block outside a lone placed frame to setSlot alone', () => {
      const result = setSlotKeepingName(labelled(), 'paragraph', { label: 'Intro', placeholder: '' })
      expect(result.touched).toEqual(['paragraph'])
      expect(placedIn(result.document, 'stamp').label).toBe('Stamp')
   })
})
