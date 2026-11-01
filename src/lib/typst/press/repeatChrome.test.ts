import { describe, expect, it } from 'vitest'

import { buildExhibitorDocument, CARDS_ID, EXHIBITOR_SAMPLES, PAPERS_ID } from '../pressGate/exhibitorDocument'
import { buildTreeInvoiceDocument, TREE_TABLE_ID } from '../pressGate/invoiceTreeDocument'
import { withoutTree } from '../model/treeBinding'
import { translations, type T } from '../../i18n'
import { hiddenMarkersOnPage } from './pageRuleMarks'
import {
   copyItemName, copyStatusOf, copyStatusText, groupTagText, repeatChromeByPage, repeatChromeOn, selectionLeavingCopy, templateHolderOf, tooTallCopies,
   treeLineOf, treeLinesOf, treeRangeOf, treeStatusText, wholeNodeCopy,
} from './repeatChrome'
import type { ClickRegion } from '../compilePreview'
import type { RepeatNode, TypstDocument } from '../model/types'

// The exhibitor guide's chrome over a stand-in click map: six cards two per line, copies 0 to 3 on page 0 and 4 and 5
// on page 1, each card boxed as the walk boxes it (the Repeat per copy and per page, the heading and the stand line in
// every copy), and the papers' row with three rows on page 1.

const en = translations.en as T

function card(copy: number): ClickRegion[] {
   const page = copy < 4 ? 0 : 1
   const x = copy % 2 === 0 ? 60 : 310
   const y = 100 + Math.floor((copy % 4) / 2) * 120
   return [
      { id: CARDS_ID, page, x, y, width: 230, height: 100, copy: [copy] },
      { id: 'card-name', page, x, y, width: 230, height: 16, copy: [copy] },
      { id: 'card-stand', page, x, y: y + 20, width: 230, height: 14, copy: [copy] },
   ]
}

const CLICK_MAP: ClickRegion[] = [
   { id: 'exhibitors-heading', page: 0, x: 60, y: 70, width: 480, height: 20 },
   { id: CARDS_ID, page: 0, x: 60, y: 100, width: 480, height: 220 },
   { id: CARDS_ID, page: 1, x: 60, y: 100, width: 480, height: 100 },
   ...[0, 1, 2, 3, 4, 5].flatMap(card),
   { id: 'papers-heading', page: 1, x: 60, y: 300, width: 480, height: 20 },
   { id: PAPERS_ID, page: 1, x: 60, y: 330, width: 480, height: 60 },
   ...[0, 1, 2].map((copy): ClickRegion => ({ id: PAPERS_ID, page: 1, x: 60, y: 330 + copy * 20, width: 480, height: 18, copy: [copy] })),
]

describe('the template a node belongs to', () => {
   it('is the Repeat around a node of its template, the repeated grid itself for its row and its cells', () => {
      const document = buildExhibitorDocument()
      expect(templateHolderOf(document, 'card-name')?.id).toBe(CARDS_ID)
      expect(templateHolderOf(document, PAPERS_ID)?.id).toBe(PAPERS_ID)
      expect(templateHolderOf(document, 'paper-name-text')?.id).toBe(PAPERS_ID)
      expect(templateHolderOf(document, CARDS_ID)).toBeNull()
      expect(templateHolderOf(document, 'intro')).toBeNull()
   })
})

describe('the chrome of the copies', () => {
   it('at rest draws only a bracket per repeat on each page its copies reach, with no outline and no linked ring', () => {
      const chrome = repeatChromeByPage(buildExhibitorDocument(), CLICK_MAP, 'intro', null)
      const first = repeatChromeOn(chrome, 0)
      expect(first.brackets).toEqual([{ holderId: CARDS_ID, x: 60, top: 100, bottom: 320, isActive: false, showsTag: true, isTree: false }])
      expect(repeatChromeOn(chrome, 1).brackets.map(bracket => [bracket.holderId, bracket.showsTag])).toEqual([[CARDS_ID, false], [PAPERS_ID, true]])
      expect([...chrome.values()].flatMap(page => [...page.copyOutlines, ...page.linkedRings])).toEqual([])
   })

   it('rings the picked copy and links the node in every other copy, the group outlined and its bracket active', () => {
      const chrome = repeatChromeByPage(buildExhibitorDocument(), CLICK_MAP, 'card-name', [1])
      const first = repeatChromeOn(chrome, 0)
      expect(first.linkedRings.map(region => region.copy)).toEqual([[0], [2], [3]])
      expect(repeatChromeOn(chrome, 1).linkedRings.map(region => region.copy)).toEqual([[4], [5]])
      expect(first.copyOutlines.map(region => region.copy)).toEqual([[0], [1], [2], [3]])
      expect(first.brackets[0].isActive).toBe(true)
      expect(repeatChromeOn(chrome, 1).brackets.find(bracket => bracket.holderId === PAPERS_ID)?.isActive).toBe(false)
   })

   it('links the first copy drawn when no copy was picked', () => {
      const chrome = repeatChromeByPage(buildExhibitorDocument(), CLICK_MAP, 'card-stand', null)
      expect(repeatChromeOn(chrome, 0).linkedRings.map(region => region.copy)).toEqual([[1], [2], [3]])
   })

   it('outlines the copies of a selected Repeat and rings none of them', () => {
      const chrome = repeatChromeByPage(buildExhibitorDocument(), CLICK_MAP, CARDS_ID, null)
      expect(repeatChromeOn(chrome, 0).copyOutlines).toHaveLength(4)
      expect(repeatChromeOn(chrome, 0).linkedRings).toEqual([])
   })

   it('links the other rows of a selected repeated row, without outlines', () => {
      const chrome = repeatChromeByPage(buildExhibitorDocument(), CLICK_MAP, PAPERS_ID, [2])
      const page = repeatChromeOn(chrome, 1)
      expect(page.linkedRings.map(region => region.copy)).toEqual([[0], [1]])
      expect(page.copyOutlines).toEqual([])
      expect(page.brackets.find(bracket => bracket.holderId === PAPERS_ID)?.isActive).toBe(true)
   })

   it('tags a bracket with its array and its count, filtered items as printed of all', () => {
      expect(groupTagText(buildExhibitorDocument(), CARDS_ID, en)).toBe('For each: exhibitors (6)')
      expect(groupTagText(buildExhibitorDocument({ filtered: true }), CARDS_ID, en)).toBe('For each: exhibitors (3/6)')
      expect(groupTagText(buildExhibitorDocument(), PAPERS_ID, en)).toBe('For each: papers (8)')
   })
})

describe('the line under the Block panel header', () => {
   it('names the picked copy by its first String field and its place among the items', () => {
      const status = copyStatusOf(buildExhibitorDocument(), 'card-name', [2])
      expect(status).toEqual({ kind: 'copies', count: 6, name: 'Reliure Ferrand', index: 3, total: 6 })
      expect(status === null ? '' : copyStatusText(status, en)).toBe('Edits apply to all 6 copies. This copy: Reliure Ferrand, item 3 of 6.')
      expect(status === null ? '' : copyStatusText(status, translations.fr as T))
         .toBe('Les modifications s\'appliquent aux 6 copies. Cette copie : Reliure Ferrand, élément 3 sur 6.')
   })

   it('counts the copies that print, keeps the item number of the data, and falls back to the first copy', () => {
      const filtered = buildExhibitorDocument({ filtered: true })
      expect(copyStatusOf(filtered, 'card-stand', [4])).toMatchObject({ count: 3, index: 5, total: 6, name: 'Studio Grain' })
      expect(copyStatusOf(filtered, 'card-stand', null)).toMatchObject({ index: 1, name: 'Atelier Pli' })
      // Encres Delorme (item 2) does not print with the filter: the line speaks for the first copy that does.
      expect(copyStatusOf(filtered, 'card-stand', [1])).toMatchObject({ index: 1 })
   })

   it('says rows for a repeated grid row and stays away from the Repeat itself and an empty sample', () => {
      const document = buildExhibitorDocument()
      expect(copyStatusOf(document, 'paper-price-text', [1])).toMatchObject({ kind: 'rows', count: 8, index: 2 })
      expect(copyStatusOf(document, CARDS_ID, [1])).toBeNull()
      expect(copyStatusOf(document, 'intro', null)).toBeNull()
      expect(copyStatusOf(buildExhibitorDocument({ activeSample: EXHIBITOR_SAMPLES.empty }), 'card-name', [1])).toBeNull()
   })
})

describe('the selection once a copy stops printing', () => {
   it('moves to the Repeat when the compile no longer draws its copy, and stays while it does', () => {
      const document = buildExhibitorDocument()
      expect(selectionLeavingCopy(document, CLICK_MAP, 'card-name', [5])).toBeNull()
      expect(selectionLeavingCopy(document, CLICK_MAP.filter(region => region.page === 0), 'card-name', [5])).toEqual({ nodeId: CARDS_ID, copy: null })
      expect(selectionLeavingCopy(document, [], 'card-name', [0])).toEqual({ nodeId: CARDS_ID, copy: null })
      expect(selectionLeavingCopy(document, CLICK_MAP, 'card-name', null)).toBeNull()
      expect(selectionLeavingCopy(document, [], 'intro', null)).toBeNull()
   })

   it('keeps a node a rule hides in its copy while the copy itself still prints', () => {
      const withoutOffer = CLICK_MAP.filter(region => region.id !== 'card-offer')
      expect(selectionLeavingCopy(buildExhibitorDocument(), withoutOffer, 'card-offer', [1])).toBeNull()
   })

   it('moves a repeated row picked in a row that is gone to the grid as a whole', () => {
      expect(selectionLeavingCopy(buildExhibitorDocument(), CLICK_MAP, PAPERS_ID, [7])).toEqual({ nodeId: PAPERS_ID, copy: null })
   })
})

describe('the hairline of a node hidden in every copy', () => {
   it('is drawn in each copy, placed from its neighbours in that copy only', () => {
      const markers = hiddenMarkersOnPage(buildExhibitorDocument(), new Set(['card-stand']), CLICK_MAP.filter(region => region.id !== 'card-stand'), 0)
      // The stand line has no box of its own: each hairline sits under the heading of its own copy.
      expect(markers.map(marker => [marker.copy, marker.x, marker.y])).toEqual([
         [[0], 60, 119], [[1], 310, 119], [[2], 60, 239], [[3], 310, 239],
      ])
   })
})

describe('a copy taller than a page', () => {
   const overflow = { overflowPt: 400, hiddenLines: 0 }

   it('is a copy of a Repeat whose box reports an overflow, once, never a box of no copy', () => {
      const document = buildExhibitorDocument({ activeSample: EXHIBITOR_SAMPLES.long })
      const map: ClickRegion[] = CLICK_MAP.map(region => {
         if (region.id === CARDS_ID && region.copy?.[0] === 2) return { ...region, overflow }
         if ((region.id === PAPERS_ID || region.id === CARDS_ID) && region.copy === undefined) return { ...region, overflow }
         return region
      })
      expect(tooTallCopies(document, [...map, { ...card(2)[0], overflow }]).map(entry => [entry.holderId, entry.copy, entry.page])).toEqual([[CARDS_ID, [2], 0]])
      expect(tooTallCopies(document, CLICK_MAP)).toEqual([])
   })

   it('is a row of a repeated grid row kept on one page whose box reports an overflow', () => {
      const document = buildExhibitorDocument()
      const map: ClickRegion[] = CLICK_MAP.map(region => (region.id === PAPERS_ID && region.copy?.[0] === 1 ? { ...region, overflow } : region))
      expect(tooTallCopies(document, map).map(entry => [entry.holderId, entry.copy, entry.page])).toEqual([[PAPERS_ID, [1], 1]])
   })

   it('names the item its copy prints in the sample shown', () => {
      expect(copyItemName(buildExhibitorDocument({ activeSample: EXHIBITOR_SAMPLES.long }), CARDS_ID, [2])).toBe('Reliure Ferrand')
      expect(copyItemName(buildExhibitorDocument({ filtered: true }), CARDS_ID, [1])).toBeNull()
      expect(copyItemName(buildExhibitorDocument(), PAPERS_ID, [7])).toBe('Keaykolour')
   })
})

// ##########
// # A TREE #
// ##########

// The tree invoice of scene 15 (invoiceTreeDocument.ts): one table range walking a tree of lines, each printed line a
// copy of the table on the page. The march invoice prints 14 of its 18 lines: an unbilled line and the lines under it,
// and a line billing nothing, are left out.

/** The table's box on page 0 and a box per printed line, as the walk boxes them. */
function treeClickMap(trails: readonly (readonly number[])[]): ClickRegion[] {
   return [
      { id: TREE_TABLE_ID, page: 0, x: 50, y: 110, width: 490, height: 300 },
      ...trails.map((trail, index): ClickRegion => ({ id: TREE_TABLE_ID, page: 0, x: 55, y: 135 + index * 17, width: 480, height: 7, copy: [...trail] })),
   ]
}

const MARCH_TRAILS = [[0], [0, 0], [0, 1], [0, 1, 0], [0, 1, 1], [0, 2], [1], [1, 0], [1, 1], [1, 1, 1], [1, 2], [3], [3, 0], [3, 1]]

/** The invoice with its tree table in a Repeat's template, over an array of invoices. */
function treeInRepeat(): TypstDocument {
   const document = buildTreeInvoiceDocument({ sceneRules: true })
   const table = document.flow.find(node => node.id === TREE_TABLE_ID)
   if (table === undefined) throw new Error('no tree table')
   const repeat: RepeatNode = { kind: 'repeat', id: 'invoices', array: 'invoices', body: [table] }
   return { ...document, flow: [...document.flow.filter(node => node.id !== TREE_TABLE_ID), repeat] }
}

describe('the lines of a tree table', () => {
   it('counts the printed lines at every level against every line the tree holds', () => {
      const document = buildTreeInvoiceDocument({ sceneRules: true })
      expect(treeLinesOf(document, TREE_TABLE_ID)).toEqual({ printed: 14, total: 18 })
      expect(treeLinesOf(buildTreeInvoiceDocument(), TREE_TABLE_ID)).toEqual({ printed: 18, total: 18 })
      expect(treeLinesOf(document, 'customer')).toBeNull()
   })

   it('names the line picked by its trail: its label, its outline and its level, read from the twin', () => {
      const document = buildTreeInvoiceDocument({ sceneRules: true })
      expect(treeLineOf(document, TREE_TABLE_ID, [0, 1, 0])).toEqual({ label: 'Folding and gathering', outline: '1.2.1', level: 3 })
      // The line before it under "Foil stamping" is left out, so the trail and the outline part ways.
      expect(treeLineOf(document, TREE_TABLE_ID, [1, 1, 1])).toEqual({ label: 'Stamping run', outline: '2.2.1', level: 3 })
      expect(treeLineOf(document, TREE_TABLE_ID, [3])).toEqual({ label: 'Delivery, two pickups', outline: '3', level: 1 })
      expect(treeLineOf(document, TREE_TABLE_ID, [1, 1, 0])).toBeNull()
      expect(treeLineOf(document, TREE_TABLE_ID, null)).toBeNull()
   })

   it('reads no line of a tree in a Repeat\'s template, nor of a table that stopped nesting', () => {
      expect(treeLinesOf(treeInRepeat(), TREE_TABLE_ID)).toBeNull()
      expect(treeLineOf(treeInRepeat(), TREE_TABLE_ID, [0, 0, 1])).toBeNull()
      const flat = buildTreeInvoiceDocument({ sceneRules: true })
      const table = flat.flow.find(node => node.id === TREE_TABLE_ID)
      if (table?.kind !== 'block') throw new Error('no tree table')
      const stopped: TypstDocument = { ...flat, flow: flat.flow.map(node => (node === table ? { ...table, rowBindings: table.rowBindings?.map(withoutTree) } : node)) }
      expect(treeRangeOf(stopped, TREE_TABLE_ID)).toBeNull()
      expect(treeLinesOf(stopped, TREE_TABLE_ID)).toBeNull()
   })

   it('draws the table whole for a line picked in it: in no copy at the top level, in the Repeat\'s copy in a template', () => {
      expect(wholeNodeCopy(buildTreeInvoiceDocument(), TREE_TABLE_ID, [0, 1, 0])).toBeNull()
      expect(wholeNodeCopy(treeInRepeat(), TREE_TABLE_ID, [2, 0, 1])).toEqual([2])
      expect(wholeNodeCopy(buildExhibitorDocument(), 'card-name', [2])).toEqual([2])
      expect(wholeNodeCopy(buildTreeInvoiceDocument(), TREE_TABLE_ID, null)).toBeNull()
   })
})

describe('the selection once a line of a tree stops printing', () => {
   const document = buildTreeInvoiceDocument({ sceneRules: true })

   it('stays on the line while it prints, and goes to the table, never to another line, once it does not', () => {
      expect(selectionLeavingCopy(document, treeClickMap(MARCH_TRAILS), TREE_TABLE_ID, [0, 1, 0])).toBeNull()
      const withoutLine = treeClickMap(MARCH_TRAILS.filter(trail => trail.join('.') !== '0.1.0'))
      expect(selectionLeavingCopy(document, withoutLine, TREE_TABLE_ID, [0, 1, 0])).toEqual({ nodeId: TREE_TABLE_ID, copy: null })
      // Stop nesting: the table prints no line as a copy any more.
      expect(selectionLeavingCopy(document, treeClickMap([]), TREE_TABLE_ID, [0, 1, 0])).toEqual({ nodeId: TREE_TABLE_ID, copy: null })
      expect(selectionLeavingCopy(document, withoutLine, TREE_TABLE_ID, null)).toBeNull()
   })

   it('in a Repeat\'s template, goes to the table in its copy while that copy prints, else to the Repeat', () => {
      const repeated = treeInRepeat()
      const copy: ClickRegion[] = [
         { id: 'invoices', page: 0, x: 50, y: 100, width: 490, height: 320, copy: [2] },
         { id: TREE_TABLE_ID, page: 0, x: 50, y: 110, width: 490, height: 300, copy: [2] },
      ]
      const line: ClickRegion = { id: TREE_TABLE_ID, page: 0, x: 55, y: 135, width: 480, height: 7, copy: [2, 0, 1] }
      expect(selectionLeavingCopy(repeated, [...copy, line], TREE_TABLE_ID, [2, 0, 1])).toBeNull()
      expect(selectionLeavingCopy(repeated, copy, TREE_TABLE_ID, [2, 0, 1])).toEqual({ nodeId: TREE_TABLE_ID, copy: [2] })
      // A rule hides the table in that copy: it stays selected in the copy, as a hidden node of a template does.
      expect(selectionLeavingCopy(repeated, copy.slice(0, 1), TREE_TABLE_ID, [2, 0, 1])).toEqual({ nodeId: TREE_TABLE_ID, copy: [2] })
      expect(selectionLeavingCopy(repeated, [], TREE_TABLE_ID, [2, 0, 1])).toEqual({ nodeId: 'invoices', copy: null })
      expect(selectionLeavingCopy(repeated, copy, TREE_TABLE_ID, [2])).toBeNull()
      expect(selectionLeavingCopy(repeated, [], TREE_TABLE_ID, [2])).toEqual({ nodeId: 'invoices', copy: null })
   })
})

describe('the bracket, the tag and the status of a tree table', () => {
   const document = buildTreeInvoiceDocument({ sceneRules: true })
   const clickMap = treeClickMap(MARCH_TRAILS)

   it('draws a bracket along the table\'s own left edge at rest, with no outline and no ring', () => {
      const page = repeatChromeOn(repeatChromeByPage(document, clickMap, null, null), 0)
      expect(page.brackets).toEqual([{ holderId: TREE_TABLE_ID, x: 50, top: 135, bottom: 135 + 13 * 17 + 7, isActive: false, showsTag: true, isTree: true }])
      expect([page.copyOutlines, page.linkedRings]).toEqual([[], []])
   })

   it('is active with a faint outline on every printed line while the table is selected whole', () => {
      const page = repeatChromeOn(repeatChromeByPage(document, clickMap, TREE_TABLE_ID, null), 0)
      expect(page.brackets[0]).toMatchObject({ isActive: true, isTree: true })
      expect(page.copyOutlines).toHaveLength(14)
      expect(page.linkedRings).toEqual([])
   })

   it('leaves the rings to the cell chrome once a line is picked: no outline, no linked ring of whole lines', () => {
      const page = repeatChromeOn(repeatChromeByPage(document, clickMap, TREE_TABLE_ID, [0, 1]), 0)
      expect(page.brackets[0].isActive).toBe(true)
      expect([page.copyOutlines, page.linkedRings]).toEqual([[], []])
   })

   it('has no bracket for a tree inside a Repeat\'s template, nor for a table that stopped nesting', () => {
      expect(repeatChromeByPage(treeInRepeat(), clickMap, null, null).size).toBe(0)
      const flat = buildTreeInvoiceDocument({ sceneRules: true })
      const table = flat.flow.find(node => node.id === TREE_TABLE_ID)
      if (table?.kind !== 'block') throw new Error('no tree table')
      const stopped: TypstDocument = { ...flat, flow: flat.flow.map(node => (node === table ? { ...table, rowBindings: table.rowBindings?.map(withoutTree) } : node)) }
      expect(repeatChromeByPage(stopped, clickMap, null, null).size).toBe(0)
   })

   it('tags the bracket with the printed lines of all the lines, at every level: "For each: lines (14/18)"', () => {
      expect(groupTagText(document, TREE_TABLE_ID, en)).toBe('For each: lines (14/18)')
      expect(groupTagText(buildTreeInvoiceDocument(), TREE_TABLE_ID, en)).toBe('For each: lines (18)')
      expect(groupTagText(treeInRepeat(), TREE_TABLE_ID, en)).toBe('')
   })

   it('says what an edit applies to under the panel header, the picked line named by its outline and level', () => {
      expect(treeStatusText(document, TREE_TABLE_ID, [0, 1], en)).toBe('Edits apply to all 14 rows, at every level. This row: Sewn text block, 1.2, level 2.')
      expect(treeStatusText(document, TREE_TABLE_ID, null, en)).toBeNull()
      expect(treeStatusText(document, TREE_TABLE_ID, [1, 1, 0], en)).toBeNull()
      expect(treeStatusText(treeInRepeat(), TREE_TABLE_ID, [0, 1], en)).toBeNull()
   })

   it('says it in French with the same figures', () => {
      const fr = translations.fr as T
      expect(treeStatusText(document, TREE_TABLE_ID, [0, 1], fr)).toBe('Les modifications s\'appliquent aux 14 lignes, à tous les niveaux. Cette ligne : Sewn text block, 1.2, niveau 2.')
   })
})
