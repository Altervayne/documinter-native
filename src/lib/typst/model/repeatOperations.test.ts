import { describe, expect, it } from 'vitest'
import { FIELD_CHIP_TEXT } from '../../inline'
import { nodesHiddenInActiveSample, nodesHiddenInSomeItems, repeatsPrintingNoCopy } from '../press/hiddenNodes'
import { buildPressFixture, compare, sequentialIds, styleRule, visibility } from './fixtures'
import { repeatNumbersItems } from './itemNumbering'
import { findNode } from './nodeIndex'
import { insertNodes, moveNode } from './operations'
import { anchorOf } from './placedAnchors'
import { repositionPlaced } from './placedOperations'
import { fieldUsages, renameField } from './pressFieldOperations'
import { ownRepeatSource } from './pressScope'
import {
   newRepeatNode, repeatGridRow, setCopiesGap, setCopiesPerLine, setRepeatArray, setRepeatSpace, stopRepeating, wrapInRepeat,
} from './repeatOperations'
import { printedItems, targetOutcomes } from './ruleEvaluation'
import { insertStyleRule, setVisibility } from './ruleOperations'
import { documentRuleSites } from './ruleSites'
import type { InlineRun } from '../../../types'
import type { RuleTarget } from './ruleSites'
import type { BlockNode, DataField, FlowNode, GridNode, PlacedNode, RepeatNode, TypstDocument } from './types'

// ############
// # FIXTURES #
// ############

const FIELDS: DataField[] = [
   { key: 'fair', type: 'object', fields: [{ key: 'name', type: 'string' }] },
   { key: 'exhibitors', type: 'array', itemType: 'object', fields: [
      { key: 'name', type: 'string' },
      { key: 'hall', type: 'string' },
      { key: 'featured', type: 'boolean' },
   ] },
   { key: 'papers', type: 'array', itemType: 'object', fields: [{ key: 'title', type: 'string' }] },
]

const EXHIBITORS = [
   { name: 'Atelier Brun', hall: 'A', featured: true },
   { name: 'Bois Fendu', hall: 'B', featured: true },
   { name: 'Carton Plein', hall: 'A', featured: false },
   { name: 'Dorure Fine', hall: 'C', featured: true },
   { name: 'Encre Vive', hall: 'A', featured: true },
   { name: 'Fil Rouge', hall: 'B', featured: false },
]

const SPRING_FAIR = JSON.stringify({ fair: { name: 'Spring fair' }, exhibitors: EXHIBITORS, papers: [{ title: 'Paper one' }, { title: 'Paper two' }] })

const ITEMS: RuleTarget = { kind: 'items', nodeId: 'cards' }

const HALL_A = visibility('showWhen', compare('exhibitors[].hall', 'equals', 'A')).visibility!

function chip(path: string): InlineRun {
   return { text: FIELD_CHIP_TEXT, field: path }
}

function paragraph(id: string, ...runs: InlineRun[]): BlockNode {
   return { kind: 'block', id, type: 'p', richText: runs }
}

function placed(id: string, ...body: FlowNode[]): PlacedNode {
   return { kind: 'placed', id, dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, width: { unit: 'mm', value: 30 }, body }
}

/** A fair's flow: a paragraph reading the root, a Repeat of cards over the exhibitors (a name reading the item and
 *  the root, a badge shown for a featured one), a logo anchored to a closing paragraph, and a grid whose row repeats
 *  over the papers. The sample has six exhibitors, three in hall A, four featured. */
function fairDocument(sampleJson = SPRING_FAIR): TypstDocument {
   const cards: RepeatNode = {
      kind: 'repeat', id: 'cards', array: 'exhibitors',
      body: [
         paragraph('card-name', chip('exhibitors[].name'), { text: ' at ' }, chip('fair.name')),
         { ...paragraph('card-badge', { text: 'Featured' }), rules: visibility('showWhen', compare('exhibitors[].featured', 'isTrue')) },
      ],
   }
   const papers: GridNode = {
      kind: 'grid', id: 'papers-grid', columns: [{ kind: 'auto' }, { kind: 'fr', value: 1 }],
      cells: [
         { id: 'paper-title', body: [paragraph('paper-title-text', chip('papers[].title'))] },
         { id: 'paper-note', body: [paragraph('paper-note-text', { text: 'Room 2' })] },
      ],
      repeat: { array: 'papers' },
   }
   const base = buildPressFixture()
   return {
      ...base,
      flow: [
         { kind: 'title', id: 'title', richText: [chip('fair.name')] },
         paragraph('intro', { text: 'Welcome to ' }, chip('fair.name')),
         cards,
         placed('logo', paragraph('logo-text', { text: 'Logo' })),
         paragraph('tail', { text: 'See you there.' }),
         papers,
      ],
      press: { fields: FIELDS, samples: [{ id: 'spring', name: 'Spring fair', json: sampleJson }], activeSample: 'spring' },
   }
}

function nodeOf<Node extends FlowNode>(document: TypstDocument, id: string): Node {
   return findNode(document, id)?.node as Node
}

function chipsOf(node: FlowNode): string[] {
   return node.kind === 'block' ? (node.richText ?? []).flatMap(run => (run.field === undefined ? [] : [run.field])) : []
}

/** The fair with a second Repeat over the papers, and a third over the exhibitors, both after the cards. */
function withMoreRepeats(): TypstDocument {
   const document = fairDocument()
   const talks: RepeatNode = { kind: 'repeat', id: 'talks', array: 'papers', body: [paragraph('talk-title', chip('papers[].title'))] }
   const stands: RepeatNode = { kind: 'repeat', id: 'stands', array: 'exhibitors', body: [paragraph('stand-hall', chip('exhibitors[].hall'))] }
   return { ...document, flow: [...document.flow, talks, stands] }
}

// ###############
// # WRAP / STOP #
// ###############

describe('wrapping in a Repeat and stopping it', () => {
   it('gives the document back: wrap, then stop', () => {
      const document = fairDocument()
      const wrapped = wrapInRepeat(document, 'intro', 'wrapper', 'exhibitors')
      expect(wrapped.touched).toEqual(['wrapper', 'intro'])
      expect(nodeOf<RepeatNode>(wrapped.document, 'wrapper')).toEqual({ kind: 'repeat', id: 'wrapper', array: 'exhibitors', body: [nodeOf(document, 'intro')] })
      expect(wrapped.document.flow.findIndex(node => node.id === 'wrapper')).toBe(1)
      const stopped = stopRepeating(wrapped.document, 'wrapper')
      expect(stopped.document).toEqual(document)
      expect(stopped.pruned).toBeUndefined()
   })

   it('wraps with no array chosen yet', () => {
      const wrapped = wrapInRepeat(fairDocument(), 'tail', 'wrapper')
      expect(nodeOf<RepeatNode>(wrapped.document, 'wrapper').array).toBeUndefined()
   })

   it('keeps a placed item anchored to a wrapped node in its place, now anchored to the Repeat', () => {
      const document = fairDocument()
      expect(anchorOf(document, 'logo')).toBe('tail')
      const wrapped = wrapInRepeat(document, 'tail', 'wrapper', 'exhibitors').document
      expect(anchorOf(wrapped, 'logo')).toBe('wrapper')
      expect(wrapped.flow.map(node => node.id)).toEqual(['title', 'intro', 'cards', 'logo', 'wrapper', 'papers-grid'])
      expect(nodeOf(wrapped, 'logo')).toBe(nodeOf(document, 'logo'))
   })

   it('stops a Repeat in place, removing and counting its item chips in one result', () => {
      const document = fairDocument()
      const stopped = stopRepeating(document, 'cards')
      expect(stopped.pruned).toBe(1)
      expect(stopped.document.flow.map(node => node.id)).toEqual(['title', 'intro', 'card-name', 'card-badge', 'logo', 'tail', 'papers-grid'])
      expect(chipsOf(nodeOf(stopped.document, 'card-name'))).toEqual(['fair.name'])
      // The rule reading the item stays, flagged on read.
      expect(nodeOf<BlockNode>(stopped.document, 'card-badge').rules).toEqual(nodeOf<BlockNode>(document, 'card-badge').rules)
      // The step is pure: the document before it, the undo snapshot, still holds the chip.
      expect(chipsOf(nodeOf(document, 'card-name'))).toEqual(['exhibitors[].name', 'fair.name'])
   })

   it('stops a grid repeating its row, its cells kept and their item chips counted', () => {
      const stopped = stopRepeating(fairDocument(), 'papers-grid')
      const grid = nodeOf<GridNode>(stopped.document, 'papers-grid')
      expect(grid.repeat).toBeUndefined()
      expect(grid.cells.map(cell => cell.id)).toEqual(['paper-title', 'paper-note'])
      expect(chipsOf(nodeOf(stopped.document, 'paper-title-text'))).toEqual([])
      expect(stopped.pruned).toBe(1)
   })

   it('refuses what a template may not hold and where a repeat may not sit', () => {
      const document = fairDocument()
      const refused = (result: { document: TypstDocument; touched: string[] }): void => {
         expect(result.document).toBe(document)
         expect(result.touched).toEqual([])
      }
      refused(wrapInRepeat(document, 'title', 'wrapper'))
      refused(wrapInRepeat(document, 'logo', 'wrapper'))
      refused(wrapInRepeat(document, 'cards', 'wrapper'))
      refused(wrapInRepeat(document, 'papers-grid', 'wrapper'))
      refused(wrapInRepeat(document, 'card-name', 'wrapper'))
      refused(wrapInRepeat(document, 'intro', 'tail'))
      refused(wrapInRepeat(document, 'intro', 'wrapper', 'exhibitors[].tags'))
      refused(wrapInRepeat(document, 'intro', 'wrapper', 'fair'))
      refused(wrapInRepeat(document, 'intro', 'wrapper', 'missing'))
      refused(wrapInRepeat(document, 'footer-text', 'wrapper'))
      refused(stopRepeating(document, 'intro'))
      const plainGrid = stopRepeating(document, 'papers-grid').document
      expect(stopRepeating(plainGrid, 'papers-grid').document).toBe(plainGrid)
      const invoice = buildPressFixture()
      expect(wrapInRepeat(invoice, 'items-table', 'wrapper').document).toBe(invoice)
   })
})

// ##########
// # ARRAYS #
// ##########

describe('the array of a repeat', () => {
   it('changes, pruning the chips that read the old one and keeping the item rules', () => {
      const document = fairDocument()
      const filtered = setVisibility(document, ITEMS, HALL_A).document
      const changed = setRepeatArray(filtered, 'cards', 'papers')
      const cards = nodeOf<RepeatNode>(changed.document, 'cards')
      expect(cards.array).toBe('papers')
      expect(cards.itemRules).toEqual({ visibility: HALL_A })
      expect(chipsOf(nodeOf(changed.document, 'card-name'))).toEqual(['fair.name'])
      expect(changed.pruned).toBe(1)
      expect(setRepeatArray(filtered, 'cards', 'exhibitors').document).toBe(filtered)
      expect(setRepeatArray(filtered, 'cards', 'fair').document).toBe(filtered)
      expect(setRepeatArray(filtered, 'intro', 'papers').document).toBe(filtered)
   })

   it('is set on a Repeat that has none', () => {
      const document = { ...fairDocument(), flow: [...fairDocument().flow, newRepeatNode(sequentialIds('new'))] }
      const repeat = document.flow[document.flow.length - 1]
      const set = setRepeatArray(document, repeat.id, 'exhibitors')
      expect(nodeOf<RepeatNode>(set.document, repeat.id).array).toBe('exhibitors')
      expect(set.pruned).toBeUndefined()
   })

   it('repeats a grid row, and refuses a grid with spans or more than one row', () => {
      const document = stopRepeating(fairDocument(), 'papers-grid').document
      const repeated = repeatGridRow(document, 'papers-grid', 'exhibitors')
      expect(nodeOf<GridNode>(repeated.document, 'papers-grid').repeat).toEqual({ array: 'exhibitors' })
      expect(repeatGridRow(repeated.document, 'papers-grid', 'papers').document).not.toBe(repeated.document)
      const grid = nodeOf<GridNode>(document, 'papers-grid')
      const twoRows: GridNode = { ...grid, cells: [...grid.cells, { id: 'third', body: [] }] }
      const spanning: GridNode = { ...grid, cells: [{ ...grid.cells[0], colSpan: 2 }] }
      for (const shape of [twoRows, spanning]) {
         const shaped = { ...document, flow: document.flow.map(node => (node.id === 'papers-grid' ? shape : node)) }
         expect(repeatGridRow(shaped, 'papers-grid', 'papers').document).toBe(shaped)
      }
      expect(repeatGridRow(document, 'papers-grid', 'fair').document).toBe(document)
   })
})

// ##########
// # LAYOUT #
// ##########

describe('the layout of a Repeat', () => {
   it('sets copies per line from 1 to 4, 1 stored absent', () => {
      const document = fairDocument()
      const two = setCopiesPerLine(document, 'cards', 2).document
      expect(nodeOf<RepeatNode>(two, 'cards').columns).toBe(2)
      expect(setCopiesPerLine(two, 'cards', 2).document).toBe(two)
      expect('columns' in nodeOf<RepeatNode>(setCopiesPerLine(two, 'cards', 1).document, 'cards')).toBe(false)
      for (const count of [0, 5, 1.5]) expect(setCopiesPerLine(document, 'cards', count).document).toBe(document)
      expect(setCopiesPerLine(document, 'papers-grid', 2).document).toBe(document)
   })

   it('sets the gap and the spaces above and below, cleared by null', () => {
      const document = fairDocument()
      const gapped = setCopiesGap(document, 'cards', { unit: 'mm', value: 4 }).document
      expect(nodeOf<RepeatNode>(gapped, 'cards').gap).toEqual({ unit: 'mm', value: 4 })
      expect(setCopiesGap(gapped, 'cards', { unit: 'mm', value: 4 }).document).toBe(gapped)
      expect('gap' in nodeOf<RepeatNode>(setCopiesGap(gapped, 'cards', null).document, 'cards')).toBe(false)
      expect(setCopiesGap(document, 'cards', { unit: 'mm', value: -1 }).document).toBe(document)
      const spaced = setRepeatSpace(document, 'cards', 'spaceAbovePt', 16.5).document
      expect(nodeOf<RepeatNode>(spaced, 'cards').spaceAbovePt).toBe(16.5)
      expect(setRepeatSpace(spaced, 'cards', 'spaceAbovePt', 16.5).document).toBe(spaced)
      expect('spaceBelowPt' in nodeOf<RepeatNode>(setRepeatSpace(setRepeatSpace(document, 'cards', 'spaceBelowPt', 11).document, 'cards', 'spaceBelowPt', null).document, 'cards')).toBe(false)
      expect(setRepeatSpace(document, 'cards', 'spaceBelowPt', Number.NaN).document).toBe(document)
   })
})

// ###########
// # INSERTS #
// ###########

describe('a new Repeat', () => {
   it('holds one empty paragraph and no array, and lands in the main flow only', () => {
      const repeat = newRepeatNode(sequentialIds('fresh'))
      expect(repeat.array).toBeUndefined()
      expect(repeat.body).toEqual([{ kind: 'block', id: repeat.body[0].id, type: 'p', richText: [] }])
      const document = fairDocument()
      expect(insertNodes(document, { kind: 'flow' }, 0, [repeat]).touched).toEqual([repeat.id])
      expect(insertNodes(document, { kind: 'body', nodeId: 'cards' }, 0, [repeat]).document).toBe(document)
      expect(insertNodes(document, { kind: 'masterRegion', masterId: 'master', region: 'footer' }, 0, [repeat]).document).toBe(document)
   })
})

describe('moves and inserts across a template boundary', () => {
   it('prune the item chips a node can no longer read, and count them', () => {
      const document = withMoreRepeats()
      const out = moveNode(document, 'card-name', { kind: 'flow' }, 0)
      expect(chipsOf(nodeOf(out.document, 'card-name'))).toEqual(['fair.name'])
      expect(out.pruned).toBe(1)
      const between = moveNode(document, 'card-name', { kind: 'body', nodeId: 'talks' }, 1)
      expect(chipsOf(nodeOf(between.document, 'card-name'))).toEqual(['fair.name'])
      expect(between.pruned).toBe(1)
      const sameArray = moveNode(document, 'card-name', { kind: 'body', nodeId: 'stands' }, 0)
      expect(nodeOf(sameArray.document, 'card-name')).toBe(nodeOf(document, 'card-name'))
      expect(sameArray.pruned).toBeUndefined()
      const into = moveNode(document, 'intro', { kind: 'body', nodeId: 'cards' }, 0)
      expect(nodeOf(into.document, 'intro')).toBe(nodeOf(document, 'intro'))
      expect(into.pruned).toBeUndefined()
      const reorder = moveNode(document, 'card-badge', { kind: 'body', nodeId: 'cards' }, 0)
      expect(reorder.pruned).toBeUndefined()
   })

   it('prune a pasted node carrying item chips where nothing repeats over its array', () => {
      const document = fairDocument()
      const pasted = paragraph('pasted', chip('exhibitors[].name'), chip('papers[].title'))
      const inFlow = insertNodes(document, { kind: 'flow' }, 1, [pasted])
      expect(chipsOf(nodeOf(inFlow.document, 'pasted'))).toEqual([])
      expect(inFlow.pruned).toBe(2)
      const inCards = insertNodes(document, { kind: 'body', nodeId: 'cards' }, 0, [pasted])
      expect(chipsOf(nodeOf(inCards.document, 'pasted'))).toEqual(['exhibitors[].name'])
      expect(inCards.pruned).toBe(1)
   })

   it('prune a placed item of a template re-anchored outside it, or sent to the page', () => {
      const base = fairDocument()
      const cards = nodeOf<RepeatNode>(base, 'cards')
      const stamp = placed('stamp', paragraph('stamp-text', chip('exhibitors[].hall')))
      const document = { ...base, flow: base.flow.map(node => (node.id === 'cards' ? { ...cards, body: [stamp, ...cards.body] } : node)) }
      const at = { dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 } } as const
      const inside = repositionPlaced(document, 'stamp', { kind: 'anchor', anchorId: 'card-badge' }, at)
      expect(inside.pruned).toBeUndefined()
      expect(chipsOf(nodeOf(inside.document, 'stamp-text'))).toEqual(['exhibitors[].hall'])
      const outside = repositionPlaced(document, 'stamp', { kind: 'anchor', anchorId: 'tail' }, at)
      expect(outside.pruned).toBe(1)
      expect(chipsOf(nodeOf(outside.document, 'stamp-text'))).toEqual([])
      expect(repositionPlaced(document, 'stamp', { kind: 'page', masterId: 'master', pages: null }, at).pruned).toBe(1)
   })

   it('refuse a move that breaks the placement rules, with no change', () => {
      const document = withMoreRepeats()
      expect(moveNode(document, 'talks', { kind: 'body', nodeId: 'cards' }, 0).document).toBe(document)
      expect(moveNode(document, 'title', { kind: 'body', nodeId: 'cards' }, 0).document).toBe(document)
      expect(moveNode(document, 'cards', { kind: 'masterRegion', masterId: 'master', region: 'footer' }, 0).document).toBe(document)
   })
})

// ##############
// # ITEM RULES #
// ##############

describe('the items target', () => {
   it('is a rule site of a Repeat and of a repeating grid, its filter unnumbered and its looks numbered', () => {
      const document = setVisibility(fairDocument(), ITEMS, HALL_A).document
      const site = documentRuleSites(document).find(entry => entry.target.kind === 'items')
      expect(site?.target).toEqual(ITEMS)
      expect(site?.visibilityScope).toEqual({ array: 'exhibitors', numbered: false })
      expect(site?.scope).toEqual({ array: 'exhibitors', numbered: true })
   })

   it('takes complete rules in the item scope only, and clears to no item rules', () => {
      const document = fairDocument()
      const filtered = setVisibility(document, ITEMS, HALL_A)
      expect(nodeOf<RepeatNode>(filtered.document, 'cards').itemRules).toEqual({ visibility: HALL_A })
      const numberedFilter = visibility('showWhen', compare('exhibitors[].#', 'greater', 1)).visibility!
      expect(setVisibility(document, ITEMS, numberedFilter).document).toBe(document)
      const styled = insertStyleRule(filtered.document, ITEMS, 0, styleRule(compare('exhibitors[].#', 'greater', 1), { background: '#f6f1e4' }))
      expect(nodeOf<RepeatNode>(styled.document, 'cards').itemRules?.styles).toHaveLength(1)
      expect(setVisibility(document, ITEMS, visibility('showWhen', compare('papers[].title', 'present')).visibility!).document).toBe(document)
      expect('itemRules' in nodeOf<RepeatNode>(setVisibility(filtered.document, ITEMS, null).document, 'cards')).toBe(false)
   })

   it('writes a grid repeat its item rules, and nothing on a grid that does not repeat', () => {
      const document = fairDocument()
      const rule = visibility('showWhen', compare('papers[].title', 'present')).visibility!
      const target: RuleTarget = { kind: 'items', nodeId: 'papers-grid' }
      expect(nodeOf<GridNode>(setVisibility(document, target, rule).document, 'papers-grid').repeat).toEqual({ array: 'papers', itemRules: { visibility: rule } })
      const plain = stopRepeating(document, 'papers-grid').document
      expect(setVisibility(plain, target, rule).document).toBe(plain)
   })
})

// ############
// # VERDICTS #
// ############

describe('verdicts over a Repeat', () => {
   it('print the items its filter keeps, numbered from 1, each keeping its trail from before the filter', () => {
      const document = setVisibility(fairDocument(), ITEMS, HALL_A).document
      const source = ownRepeatSource(nodeOf(document, 'cards'))!
      const printed = printedItems(FIELDS, source, JSON.parse(SPRING_FAIR))
      expect(printed.map(context => [context.itemNumber, context.trail, context.depth, (context.item as { name: string }).name])).toEqual([
         [1, [0], 0, 'Atelier Brun'],
         [2, [2], 0, 'Carton Plein'],
         [3, [4], 0, 'Encre Vive'],
      ])
      const outcomes = targetOutcomes(document, SPRING_FAIR)!
      expect(outcomes.find(outcome => outcome.site.target.kind === 'items')?.visibility).toEqual({ matches: 3, of: 6, incomplete: false })
      // The badge is tested on the three printed items: Carton Plein is not featured.
      expect(outcomes.find(outcome => outcome.site.target.kind === 'node' && outcome.site.target.nodeId === 'card-badge')?.visibility).toEqual({ matches: 2, of: 3, incomplete: false })
   })

   it('test an item style rule on the printed items', () => {
      const filtered = setVisibility(fairDocument(), ITEMS, HALL_A).document
      const document = insertStyleRule(filtered, ITEMS, 0, styleRule(compare('exhibitors[].featured', 'isTrue'), { background: '#f6f1e4' })).document
      expect(targetOutcomes(document, SPRING_FAIR)!.find(outcome => outcome.site.target.kind === 'items')?.styles).toEqual([{ matches: 2, of: 3, incomplete: false }])
   })

   it('count a node hidden in some copies, and leave it out of the hidden ones', () => {
      const document = fairDocument()
      expect(nodesHiddenInSomeItems(document).get('card-badge')).toEqual({ hidden: 2, of: 6 })
      expect(nodesHiddenInActiveSample(document).has('card-badge')).toBe(false)
      const noneFeatured = fairDocument(JSON.stringify({ fair: { name: 'Quiet fair' }, exhibitors: EXHIBITORS.map(entry => ({ ...entry, featured: false })) }))
      expect(nodesHiddenInSomeItems(noneFeatured).has('card-badge')).toBe(false)
      expect(nodesHiddenInActiveSample(noneFeatured).has('card-badge')).toBe(true)
   })

   it('name the repeats that print no copy, and why', () => {
      const document = fairDocument()
      expect(repeatsPrintingNoCopy(document).size).toBe(0)
      const unchosen = { ...document, flow: [...document.flow, { ...newRepeatNode(sequentialIds('n')), id: 'unchosen' }] }
      expect(repeatsPrintingNoCopy(unchosen).get('unchosen')).toBe('noArray')
      const empty = fairDocument(JSON.stringify({ fair: { name: 'Empty fair' }, exhibitors: [] }))
      expect([...repeatsPrintingNoCopy(empty)]).toEqual([['cards', 'empty'], ['papers-grid', 'empty']])
      const nobody = setVisibility(document, ITEMS, visibility('showWhen', compare('exhibitors[].hall', 'equals', 'Z')).visibility!).document
      expect(repeatsPrintingNoCopy(nobody).get('cards')).toBe('filtered')
   })
})

// #############
// # NUMBERING #
// #############

describe('whether a repeat numbers its items', () => {
   it('answers for a Repeat, a grid row and a table row range alike', () => {
      const document = fairDocument()
      const cards = nodeOf<RepeatNode>(document, 'cards')
      expect(repeatNumbersItems(cards, ownRepeatSource(cards)!)).toBe(false)
      const withNumber: RepeatNode = { ...cards, body: [...cards.body, paragraph('card-number', chip('exhibitors[].#'))] }
      expect(repeatNumbersItems(withNumber, ownRepeatSource(withNumber)!)).toBe(true)
      const deepRule: RepeatNode = { ...cards, body: [{ kind: 'columns', id: 'deep', count: 2, body: [{ ...paragraph('deep-text'), rules: visibility('showWhen', compare('exhibitors[].#', 'greater', 1)) }] }] }
      expect(repeatNumbersItems(deepRule, ownRepeatSource(deepRule)!)).toBe(true)
      const styled: RepeatNode = { ...cards, itemRules: { styles: [styleRule(compare('exhibitors[].#', 'greater', 1), { bold: true })] } }
      expect(repeatNumbersItems(styled, ownRepeatSource(styled)!)).toBe(true)
      // The filter runs before the numbering: it never asks for it.
      const filtering: RepeatNode = { ...cards, itemRules: visibility('showWhen', compare('exhibitors[].#', 'greater', 1)) }
      expect(repeatNumbersItems(filtering, ownRepeatSource(filtering)!)).toBe(false)
      const grid = nodeOf<GridNode>(document, 'papers-grid')
      const numberedGrid: GridNode = { ...grid, cells: [{ id: 'n', body: [paragraph('n-text', chip('papers[].#'))] }, grid.cells[1]] }
      expect(repeatNumbersItems(grid, ownRepeatSource(grid)!)).toBe(false)
      expect(repeatNumbersItems(numberedGrid, ownRepeatSource(numberedGrid)!)).toBe(true)
      const table = nodeOf<BlockNode>(buildPressFixture(), 'items-table')
      expect(repeatNumbersItems(table, { nodeId: table.id, array: 'items' })).toBe(true)
   })
})

// ###########
// # CASCADE #
// ###########

describe('renaming a field a repeat reads', () => {
   it('follows the array and the item fields its item rules read, everywhere', () => {
      const document = insertStyleRule(setVisibility(fairDocument(), ITEMS, HALL_A).document, ITEMS, 0, styleRule(compare('exhibitors[].featured', 'isTrue'), { bold: true })).document
      expect(fieldUsages(document, 'exhibitors[].hall').map(usage => [usage.kind, usage.target])).toEqual([['visibility', ITEMS]])
      const hall = renameField(document, 'exhibitors[].hall', 'zone').document
      expect(nodeOf<RepeatNode>(hall, 'cards').itemRules?.visibility?.condition.terms).toEqual([compare('exhibitors[].zone', 'equals', 'A')])
      const renamed = renameField(document, 'exhibitors', 'vendors').document
      const cards = nodeOf<RepeatNode>(renamed, 'cards')
      expect(cards.array).toBe('vendors')
      expect(cards.itemRules?.visibility?.condition.terms).toEqual([compare('vendors[].hall', 'equals', 'A')])
      expect(cards.itemRules?.styles?.[0].condition.terms).toEqual([compare('vendors[].featured', 'isTrue')])
      expect(chipsOf(nodeOf(renamed, 'card-name'))).toEqual(['vendors[].name', 'fair.name'])
      expect(targetOutcomes(renamed, renamed.press!.samples[0].json)!.find(outcome => outcome.site.target.kind === 'items')?.visibility).toEqual({ matches: 3, of: 6, incomplete: false })
   })
})
