import { describe, it, expect } from 'vitest'

import { translations } from '../i18n'
import { blankTypstDocument } from './model/blank'
import { insertCatalogNode, newCatalogNode } from './catalogInsertion'
import { setFirstContentTop } from './model/masters'
import { findNode, masterRegionParent } from './model/nodeIndex'
import { updateLeaf } from './model/operations'
import { setPlacedGeometry, setPlacedLayer, setPlacedLock } from './model/placedOperations'
import { renameMaster, setMasterMargins, setShowsOn } from './model/templateOperations'
import { parseTypstDocument } from './model/parse'
import { serializeTypstDocument } from './model/serialize'
import { typstDocumentSource } from './emitDocument'
import { TEST_ENVELOPE } from './emitTestDocuments'
import { buildStructureTree } from './structureTree'
import { canDelete, canMove } from './editPermissions'
import type { OperationResult, TypstDocument } from './model/types'

// Gate C's letterhead, step by step through the operations the page, the Blocks panel and the Block panel call,
// from a blank Typst document: the template settings, the first-page text start, a logo and the company details
// on the first page only, a footer with the page number on every page, and a running header on the following
// pages only. Each step is one commit, as each gesture or field is one undo step.

const t = translations.en

let serial = 0
function newId(): string {
   serial += 1
   return `gate-${serial}`
}

/** Runs one commit, which must change the document. */
function commit(document: TypstDocument, operation: (document: TypstDocument) => OperationResult): TypstDocument {
   const result = operation(document)
   expect(result.touched.length).toBeGreaterThan(0)
   return result.document
}

function millimetres(value: number): { unit: 'mm'; value: number } {
   return { unit: 'mm', value }
}

describe('Gate C: the letterhead template, built from a blank document', () => {
   it('builds every step by hand through the template operations', () => {
      let document = blankTypstDocument({ masterName: t.typstDefaultMasterName, newId })
      const masterId = document.masters[0].id
      const flowBefore = document.flow

      // A1-A2: Document > Edit page template, then the template settings, one field at a time.
      document = commit(document, current => renameMaster(current, masterId, 'Letterhead'))
      document = commit(document, current => setMasterMargins(current, masterId, { top: 29 }))
      document = commit(document, current => setMasterMargins(current, masterId, { bottom: 28 }))
      // A4: the first page's text starts under the letterhead.
      document = commit(document, current => setFirstContentTop(current, masterId, millimetres(51)))

      // B1-B2: an Image card dropped at the top-left makes a page item, then Shows on: First page.
      const logoImage = newCatalogNode('image', t, newId)
      document = commit(document, current => insertCatalogNode(current, logoImage, { kind: 'pageItem', masterId, itemId: 'logo', dx: millimetres(20), dy: millimetres(15) }))
      document = commit(document, current => setShowsOn(current, 'logo', 'first'))
      document = commit(document, current => setPlacedGeometry(current, 'logo', { width: millimetres(36) }))

      // B3: the company block, a paragraph dropped top-right, typed, right-aligned, first page only.
      const company = newCatalogNode('paragraph', t, newId)
      document = commit(document, current => insertCatalogNode(current, company, { kind: 'pageItem', masterId, itemId: 'company', dx: millimetres(130), dy: millimetres(14) }))
      document = commit(document, current => updateLeaf(current, company.id, { richText: [{ text: 'Atelier Brune\n14 rue Burdeau\n69001 Lyon' }] }))
      document = commit(document, current => updateLeaf(current, company.id, { align: 'right' }))
      document = commit(document, current => setShowsOn(current, 'company', 'first'))
      document = commit(document, current => setPlacedLock(current, 'company', 'locked'))

      // C2: the footer, built once in the footer band: a legal line, then the Page number card beside it.
      const legal = newCatalogNode('paragraph', t, newId)
      document = commit(document, current => insertCatalogNode(current, legal, { kind: 'body', parent: masterRegionParent(masterId, 'footer', null), index: 0, replaces: null }))
      document = commit(document, current => updateLeaf(current, legal.id, { richText: [{ text: 'Atelier Brune SARL, SIRET 812 345 678' }] }))
      const pageNumber = newCatalogNode('page-number', t, newId)
      document = commit(document, current => insertCatalogNode(current, pageNumber, { kind: 'body', parent: masterRegionParent(masterId, 'footer', null), index: 1, replaces: null }))

      // C1: the running header in the header band, then Shows on: Following pages.
      const running = newCatalogNode('paragraph', t, newId)
      document = commit(document, current => insertCatalogNode(current, running, { kind: 'body', parent: masterRegionParent(masterId, 'header', null), index: 0, replaces: null }))
      document = commit(document, current => updateLeaf(current, running.id, { richText: [{ text: 'Letter, continued' }] }))
      document = commit(document, current => setShowsOn(current, running.id, 'following'))

      // B4: a watermark behind the text on the first page.
      const draft = newCatalogNode('paragraph', t, newId)
      document = commit(document, current => insertCatalogNode(current, draft, { kind: 'pageItem', masterId, itemId: 'draft', dx: millimetres(75), dy: millimetres(140) }))
      document = commit(document, current => setShowsOn(current, 'draft', 'first'))
      document = commit(document, current => setPlacedLayer(current, 'draft', 'background'))
      document = commit(document, current => setPlacedGeometry(current, 'draft', { rotation: -30 }))

      // The template, as the model holds it.
      const master = document.masters[0]
      expect(master.name).toBe('Letterhead')
      expect(master.margins).toEqual({ top: 29, right: 20, bottom: 28, left: 20 })
      expect(master.firstContentTop).toEqual(millimetres(51))
      expect(master.items).toEqual([])
      expect(master.header).toEqual([])
      expect(master.footer?.map(node => node.kind)).toEqual(['block', 'pageNumber'])
      expect(master.first?.items?.map(item => [item.id, item.lock, item.layer ?? 'foreground'])).toEqual([
         ['logo', 'position', 'foreground'], ['company', 'locked', 'foreground'], ['draft', 'position', 'background'],
      ])
      expect(master.following?.header?.map(node => node.id)).toEqual([running.id])
      expect(findNode(document, 'logo')?.node).toMatchObject({ align: 'top-left', dx: millimetres(20), dy: millimetres(15), width: millimetres(36) })
      expect(document.flow).toBe(flowBefore)

      // Structure shows each node once, in the section of the pages it prints on.
      const [every, first, following] = buildStructureTree(document).templates[0].sections
      expect(every.rows.map(row => row.nodeId)).toEqual([legal.id, pageNumber.id])
      expect(first.rows.filter(row => row.depth === 0).map(row => row.nodeId)).toEqual(['logo', 'company', 'draft'])
      expect(following.rows.map(row => row.nodeId)).toEqual([running.id])

      // P7: outside template mode the locked items neither move nor go; inside it everything does.
      expect(canMove(document, 'logo', 'content')).toBe(false)
      expect(canDelete(document, 'logo', 'content')).toBe(false)
      expect(canMove(document, 'logo', 'template')).toBe(true)
      expect(canDelete(document, 'company', 'template')).toBe(true)

      // E7: saved and reopened, the template comes back whole.
      const reopened = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(document))))
      expect(reopened.status === 'ok' ? reopened.notices : reopened).toEqual([])
      expect(reopened.status === 'ok' ? reopened.document.masters : null).toEqual(document.masters)

      // P1, P2: the first page starts its text lower and carries the letterhead, the following pages the running
      // header, every page the footer with its number.
      const source = typstDocumentSource(document, TEST_ENVELOPE)
      expect(source).toContain('here().page() == 1')
      expect(source).toMatch(/#v\(/)
      expect(source).toContain('counter(page)')
   })
})
