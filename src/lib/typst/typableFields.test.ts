import { describe, expect, it } from 'vitest'

import {
   endFieldOf, isRepeatedCell, isTypableField, startFieldOf, isTypableNode, readingOrder, tabLanding, tabOrder, tabTarget, typableFieldsOf, type ReadingStop,
} from './typableFields'
import { buildCvDocument, CV_FILL_ORDER } from './gateB/cvTemplate'
import { buildLetterDocument, LETTER_FILL_ORDER } from './gateB/letterTemplate'
import { buildTypstFixture } from './model/fixtures'
import { geometryKeyOf } from './pageTextField'
import { isSlot } from './model/slotSetting'
import { walkDocument } from './model/nodeIndex'
import type { FieldGeometry } from './compilePreview'
import type { FlowNode, TypstDocument } from './model/types'

// ###########
// # FIXTURE #
// ###########

/** The Typst fixture with a quote with and without a source, a callout, a checklist, a Repeat holding a paragraph, an
 *  empty list, and slots in the page template: one in a locked page item, one in the footer. */
function withLock(document: TypstDocument, itemId: string, lock: 'locked' | 'position'): TypstDocument {
   const [master, ...rest] = document.masters
   return { ...document, masters: [{ ...master, items: (master.items ?? []).map(item => (item.id === itemId ? { ...item, lock } : item)) }, ...rest] }
}

function typingDocument(): TypstDocument {
   const fixture = buildTypstFixture()
   const master = fixture.masters[0]
   const extra: FlowNode[] = [
      { kind: 'block', id: 'quote', type: 'quote', richText: [{ text: 'Passage' }], richAttribution: [{ text: 'Source' }] },
      { kind: 'block', id: 'bare-quote', type: 'quote', richText: [{ text: 'Passage' }] },
      { kind: 'block', id: 'callout', type: 'callout', richText: [{ text: 'Note' }] },
      { kind: 'block', id: 'checklist', type: 'checklist', items: [{ id: 'check-a', richText: [{ text: 'A' }], children: [] }] },
      { kind: 'block', id: 'empty-list', type: 'list', items: [] },
      { kind: 'repeat', id: 'repeat', array: 'items', body: [{ kind: 'block', id: 'repeat-text', type: 'p', richText: [{ text: 'Item' }] }] },
      { kind: 'block', id: 'code', type: 'code', code: 'x' },
   ]
   return {
      ...fixture,
      masters: [{
         ...master,
         footer: [...(master.footer ?? []), { kind: 'block', id: 'footer-slot', type: 'p', richText: [], slot: { label: 'Date', placeholder: '' } }],
         items: [...(master.items ?? []), {
            kind: 'placed', id: 'locked-item', align: 'top-left', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, lock: 'locked',
            body: [{ kind: 'block', id: 'locked-slot', type: 'h3', richText: [], slot: { label: 'Name', placeholder: '' } }],
         }],
      }, ...fixture.masters.slice(1)],
      flow: [...fixture.flow, ...extra],
   }
}

// #########
// # TESTS #
// #########

describe('typableFieldsOf', () => {
   it('types paragraphs, headings, callouts and quotes of the main flow, and the lists of a columns body', () => {
      const document = typingDocument()
      expect(typableFieldsOf(document, 'paragraph', 'content')).toEqual([{ kind: 'richText' }])
      expect(typableFieldsOf(document, 'heading', 'content')).toEqual([{ kind: 'richText' }])
      expect(typableFieldsOf(document, 'callout', 'content')).toEqual([{ kind: 'richText' }])
      expect(typableFieldsOf(document, 'quote', 'content')).toEqual([{ kind: 'richText' }, { kind: 'attribution' }])
      expect(typableFieldsOf(document, 'columns-list', 'content')).toEqual([
         { kind: 'listItem', itemId: 'list-a' },
         { kind: 'listItem', itemId: 'list-a-1' },
      ])
      expect(typableFieldsOf(document, 'checklist', 'content')).toEqual([{ kind: 'listItem', itemId: 'check-a' }])
   })

   it('types a slot wherever it sits in content mode, whatever the lock of its frame', () => {
      const document = typingDocument()
      expect(isTypableNode(document, 'slot', 'content')).toBe(true)
      expect(isTypableNode(document, 'footer-slot', 'content')).toBe(true)
      expect(isTypableNode(document, 'locked-slot', 'content')).toBe(true)
   })

   it('types text in a grid cell and a placed item in content mode, the page item unless its frame is locked', () => {
      const document = typingDocument()
      for (const nodeId of ['cell-text', 'placed-text', 'stamp-text']) expect(typableFieldsOf(document, nodeId, 'content'), nodeId).toEqual([{ kind: 'richText' }])
      expect(typableFieldsOf(withLock(document, 'stamp', 'locked'), 'stamp-text', 'content')).toEqual([])
   })

   it('keeps the window for header and footer text in content mode, and for other leaves', () => {
      const document = typingDocument()
      for (const nodeId of ['header-text', 'footer-text', 'code', 'raw', 'cell-image', 'grid', 'missing']) {
         expect(typableFieldsOf(document, nodeId, 'content'), nodeId).toEqual([])
      }
   })

   it('types the text of a Repeat\'s template, nested Repeats and a grid cell inside it included', () => {
      const document = copiesDocument()
      for (const nodeId of ['repeat-text', 'inner-text', 'held-text']) expect(typableFieldsOf(document, nodeId, 'content'), nodeId).toEqual([{ kind: 'richText' }])
   })

   it('types the page template in template mode, header and footer text and a locked frame\'s text included, and no flow', () => {
      const document = typingDocument()
      for (const nodeId of ['header-text', 'footer-text', 'footer-slot', 'locked-slot', 'stamp-text']) expect(isTypableNode(document, nodeId, 'template'), nodeId).toBe(true)
      for (const nodeId of ['paragraph', 'slot', 'cell-text', 'placed-text']) expect(isTypableNode(document, nodeId, 'template'), nodeId).toBe(false)
   })
})

// ##########
// # TABLES #
// ##########

function cellStop(nodeId: string, row: number, column: number): { nodeId: string; field: { kind: 'tableCell'; row: number; column: number } } {
   return { nodeId, field: { kind: 'tableCell', row, column } }
}

/** The typing document with a 2 x 2 table of its own: a header row, two body rows, the second a repeated range. */
function tableDocument(options: { headerRow?: false; repeated?: boolean; flowAfter?: FlowNode[] } = {}): TypstDocument {
   const base = typingDocument()
   const table: FlowNode = {
      kind: 'block', id: 'grid-table', type: 'table',
      richHeaders: [[{ text: 'Item' }], [{ text: 'Price' }]],
      richRows: [[[{ text: 'Pen' }], [{ text: '2' }]], [[{ text: 'Ink' }], [{ text: '5' }]]],
      ...(options.headerRow === false ? { headerRow: false } : {}),
      ...(options.repeated === true ? { rowBindings: [{ row: 1, repeat: 'items' }] } : {}),
   }
   return {
      ...base,
      press:  options.repeated === true ? { fields: [], samples: [] } : base.press,
      flow:   [...base.flow.filter(node => node.id === 'paragraph'), table, ...(options.flowAfter ?? [])],
      masters: [{ ...base.masters[0], footer: [], items: [] }, ...base.masters.slice(1)],
   }
}

describe('a table and the title', () => {
   it('types the title as its one field', () => {
      expect(typableFieldsOf(typingDocument(), 'title', 'content')).toEqual([{ kind: 'title' }])
      expect(isTypableNode(typingDocument(), 'title', 'template')).toBe(false)
   })

   it('types the header cells, then the body cells row by row', () => {
      expect(typableFieldsOf(tableDocument(), 'grid-table', 'content')).toEqual([
         { kind: 'tableHeader', column: 0 }, { kind: 'tableHeader', column: 1 },
         { kind: 'tableCell', row: 0, column: 0 }, { kind: 'tableCell', row: 0, column: 1 },
         { kind: 'tableCell', row: 1, column: 0 }, { kind: 'tableCell', row: 1, column: 1 },
      ])
   })

   it('leaves out the header cells when the header row is turned off, and types the cells of a repeated row range', () => {
      expect(typableFieldsOf(tableDocument({ headerRow: false }), 'grid-table', 'content')[0]).toEqual({ kind: 'tableCell', row: 0, column: 0 })
      const document = tableDocument({ repeated: true })
      const repeated = typableFieldsOf(document, 'grid-table', 'content')
      expect(repeated.filter(field => field.kind === 'tableCell')).toEqual([
         { kind: 'tableCell', row: 0, column: 0 }, { kind: 'tableCell', row: 0, column: 1 }, { kind: 'tableCell', row: 1, column: 0 }, { kind: 'tableCell', row: 1, column: 1 },
      ])
      expect(isRepeatedCell(document, 'grid-table', { kind: 'tableCell', row: 1, column: 0 })).toBe(true)
      expect(isRepeatedCell(document, 'grid-table', { kind: 'tableCell', row: 0, column: 0 })).toBe(false)
      expect(isRepeatedCell(document, 'grid-table', { kind: 'tableHeader', column: 0 })).toBe(false)
   })

   it('knows a cell by its row and column', () => {
      const document = tableDocument()
      expect(isTypableField(document, 'grid-table', { kind: 'tableCell', row: 1, column: 1 }, 'content')).toBe(true)
      expect(isTypableField(document, 'grid-table', { kind: 'tableCell', row: 2, column: 0 }, 'content')).toBe(false)
      expect(isTypableField(document, 'grid-table', { kind: 'tableHeader', column: 1 }, 'content')).toBe(true)
   })

   it('ends a table on its last cell', () => {
      expect(endFieldOf(tableDocument(), 'grid-table', 'content')).toEqual({ kind: 'tableCell', row: 1, column: 1 })
   })

   it('starts a table on its first cell, and no other node', () => {
      expect(startFieldOf(tableDocument(), 'grid-table', 'content')).toEqual(typableFieldsOf(tableDocument(), 'grid-table', 'content')[0])
      expect(startFieldOf(typingDocument(), 'paragraph', 'content')).toBeNull()
      expect(startFieldOf(tableDocument(), 'grid-table', 'template')).toBeNull()
   })

   it('reads a row left to right whatever the height of its cells', () => {
      const document = tableDocument()
      const cell = (row: number, column: number, top: number): FieldGeometry => {
         const key = geometryKeyOf(document, 'grid-table', { kind: 'tableCell', row, column })
         if (key === null) throw new Error('no key')
         return { page: 0, node: 'grid-table', field: key, lines: [{ top, baseline: top + 8, height: 10, clusters: [[0, 1, 20 + column * 100, 5]] }] }
      }
      // The right cell of the row starts a little higher than the left one.
      const order = labels(readingOrder(document, [cell(0, 0, 100.4), cell(0, 1, 100), cell(1, 0, 130), cell(1, 1, 130.2)]))
      expect(order.filter(label => label.startsWith('grid-table/cell'))).toEqual(['grid-table/cell-0-0', 'grid-table/cell-0-1', 'grid-table/cell-1-0', 'grid-table/cell-1-1'])
   })

   it('tabs to the next cell and back, row by row, and lands with the cell text selected', () => {
      const document = tableDocument()
      for (const level of ['focused', 'standard', 'pro'] as const) {
         expect(tabTarget(document, level, [], cellStop('grid-table', 0, 1), 1), level).toMatchObject({ nodeId: 'grid-table', field: { kind: 'tableCell', row: 1, column: 0 } })
         expect(tabTarget(document, level, [], cellStop('grid-table', 1, 0), -1), level).toMatchObject({ field: { kind: 'tableCell', row: 0, column: 1 } })
         expect(tabTarget(document, level, [], { nodeId: 'grid-table', field: { kind: 'tableHeader', column: 1 } }, 1), level).toMatchObject({ field: { kind: 'tableCell', row: 0, column: 0 } })
      }
      const landing = tabTarget(document, 'standard', [], cellStop('grid-table', 0, 0), 1)
      expect(landing === null ? null : tabLanding(landing)).toBe('select')
   })

   it('leaves the table from its last and first cell: to the next field in Focused, the next slot in Standard', () => {
      const slot: FlowNode = { kind: 'block', id: 'after-slot', type: 'p', richText: [], slot: { label: 'After', placeholder: '' } }
      const document = tableDocument({ flowAfter: [slot] })
      expect(tabTarget(document, 'focused', [], cellStop('grid-table', 1, 1), 1)).toMatchObject({ nodeId: 'after-slot' })
      expect(tabTarget(document, 'standard', [], cellStop('grid-table', 1, 1), 1)).toMatchObject({ nodeId: 'after-slot' })
      expect(tabTarget(document, 'standard', [], { nodeId: 'grid-table', field: { kind: 'tableHeader', column: 0 } }, -1)).toMatchObject({ nodeId: 'after-slot' })
      expect(tabTarget(document, 'focused', [], { nodeId: 'grid-table', field: { kind: 'tableHeader', column: 0 } }, -1)).toMatchObject({ nodeId: 'paragraph' })
   })
})

describe('isTypableField', () => {
   it('knows the fields a node has, and an item by its id', () => {
      const document = typingDocument()
      expect(isTypableField(document, 'quote', { kind: 'attribution' }, 'content')).toBe(true)
      expect(isTypableField(document, 'paragraph', { kind: 'attribution' }, 'content')).toBe(false)
      expect(isTypableField(document, 'columns-list', { kind: 'listItem', itemId: 'list-a-1' }, 'content')).toBe(true)
      expect(isTypableField(document, 'columns-list', { kind: 'listItem', itemId: 'gone' }, 'content')).toBe(false)
   })
})

describe('endFieldOf', () => {
   it('ends a list on its last item as printed, and a quote on its source only when it has one', () => {
      const document = typingDocument()
      expect(endFieldOf(document, 'paragraph', 'content')).toEqual({ kind: 'richText' })
      expect(endFieldOf(document, 'columns-list', 'content')).toEqual({ kind: 'listItem', itemId: 'list-a-1' })
      expect(endFieldOf(document, 'quote', 'content')).toEqual({ kind: 'attribution' })
      expect(endFieldOf(document, 'bare-quote', 'content')).toEqual({ kind: 'richText' })
   })

   it('ends a page item\'s text and a band\'s in the mode that types it', () => {
      const document = typingDocument()
      expect(endFieldOf(document, 'placed-text', 'content')).toEqual({ kind: 'richText' })
      expect(endFieldOf(document, 'footer-text', 'template')).toEqual({ kind: 'richText' })
      expect(endFieldOf(document, 'footer-text', 'content')).toBeNull()
   })

   it('has no end where nothing is typed on the page, or in a list with no item', () => {
      const document = typingDocument()
      expect(endFieldOf(document, 'empty-list', 'content')).toBeNull()
      expect(endFieldOf(document, 'cell-image', 'content')).toBeNull()
      expect(endFieldOf(document, 'placed', 'content')).toBeNull()
   })
})

// ###################
// # TAB AND READING #
// ###################

const IMAGE: FlowNode = { kind: 'block', id: 'flow-image', type: 'image', asset: 'a1abfd410973b0111c215baa879b9edc' }

/** The typing document with a flow image after the paragraph and a list slot at the end. */
function walkedDocument(): TypstDocument {
   const document = typingDocument()
   const paragraph = document.flow.findIndex(node => node.id === 'paragraph')
   const listSlot: FlowNode = {
      kind: 'block', id: 'list-slot', type: 'list', slot: { label: 'Skills', placeholder: '' },
      items: [{ id: 'skill-a', richText: [], children: [] }, { id: 'skill-b', richText: [], children: [] }],
   }
   return { ...document, flow: [...document.flow.slice(0, paragraph + 1), IMAGE, ...document.flow.slice(paragraph + 1), listSlot] }
}

function labels(stops: readonly ReadingStop[]): string[] {
   return stops.map(stop => {
      if (stop.kind === 'image') return stop.nodeId
      switch (stop.field.kind) {
         case 'listItem':    return stop.field.itemId
         case 'attribution': return `${stop.nodeId}/source`
         case 'tableHeader': return `${stop.nodeId}/head-${stop.field.column}`
         case 'tableCell':   return `${stop.nodeId}/cell-${stop.field.row}-${stop.field.column}`
         default:            return stop.nodeId
      }
   })
}

const TABLE_STOPS = ['table/head-0', 'table/head-1', 'table/cell-0-0', 'table/cell-0-1']

function bodyGeometry(document: TypstDocument, nodeId: string, page: number, top: number): FieldGeometry {
   const key = geometryKeyOf(document, nodeId, { kind: 'richText' })
   if (key === null) throw new Error(nodeId)
   return { page, node: nodeId, field: key, lines: [{ top, baseline: top + 8, height: 10, clusters: [[0, 1, 10, 5]] }] }
}

describe('readingOrder', () => {
   it('reads the template slots by place, then the flow as it stands, an image of the flow where it sits', () => {
      expect(labels(readingOrder(walkedDocument(), []))).toEqual([
         'stamp-text', 'locked-slot', 'footer-slot', 'title', 'heading', 'paragraph', 'flow-image', 'cell-text', 'list-a', 'list-a-1', 'placed-text', ...TABLE_STOPS, 'slot', 'quote', 'quote/source', 'bare-quote', 'bare-quote/source',
         'callout', 'check-a', 'repeat-text', 'skill-a', 'skill-b',
      ])
   })

   it('leaves out an image that sits in a grid cell or a placed item', () => {
      expect(labels(readingOrder(typingDocument(), []))).not.toContain('cell-image')
   })

   it('orders the printed fields by page then top, wherever the template and the flow put them', () => {
      const document = walkedDocument()
      const pages = [
         bodyGeometry(document, 'locked-slot', 0, 5), bodyGeometry(document, 'heading', 0, 100), bodyGeometry(document, 'paragraph', 0, 200),
         bodyGeometry(document, 'footer-slot', 0, 780), bodyGeometry(document, 'slot', 1, 50),
      ]
      const order = labels(readingOrder(document, pages))
      expect(order.filter(label => label !== 'stamp-text').slice(0, 2)).toEqual(['locked-slot', 'heading'])
      expect(order.indexOf('footer-slot')).toBeGreaterThan(order.indexOf('paragraph'))
      expect(order.indexOf('footer-slot')).toBeLessThan(order.indexOf('slot'))
   })

   it('puts a field of a later page after one of an earlier page even when it comes first in the model', () => {
      const document = walkedDocument()
      const pages = [bodyGeometry(document, 'heading', 1, 10), bodyGeometry(document, 'paragraph', 0, 10)]
      const order = labels(readingOrder(document, pages))
      expect(order.indexOf('paragraph')).toBeLessThan(order.indexOf('heading'))
   })

   it('keeps an unprinted field after the field before it in the model', () => {
      const document = walkedDocument()
      const order = labels(readingOrder(document, [bodyGeometry(document, 'paragraph', 0, 10)]))
      expect(order.indexOf('flow-image')).toBe(order.indexOf('paragraph') + 1)
   })

   it('reads a grid row by row, each cell whole, whatever the height of the text in its cells', () => {
      const text = (id: string): FlowNode => ({ kind: 'block', id, type: 'p', richText: [{ text: id }] })
      const base = walkedDocument()
      const document: TypstDocument = {
         ...base,
         flow: [{
            kind: 'grid', id: 'rows', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }],
            cells: [
               { id: 'cell-a', body: [text('a1'), text('a2')] }, { id: 'cell-b', body: [text('b1'), text('b2')] },
               { id: 'cell-c', body: [text('c1')] }, { id: 'cell-d', body: [text('d1')] },
            ],
         }],
      }
      const at = (nodeId: string, top: number, left: number): FieldGeometry => {
         const geometry = bodyGeometry(document, nodeId, 0, top)
         return { ...geometry, lines: geometry.lines.map(line => ({ ...line, clusters: [[0, 1, left, 5]] })) }
      }
      // The right cell's second paragraph prints above the left cell's second one, and the second row's right cell a
      // little higher than its left.
      const pages = [at('a1', 100, 10), at('a2', 130, 12), at('b1', 100.5, 200), at('b2', 115, 200), at('c1', 150.4, 10), at('d1', 150, 200)]
      expect(labels(readingOrder(document, pages)).filter(label => /^[a-d]\d$/.test(label))).toEqual(['a1', 'a2', 'b1', 'b2', 'c1', 'd1'])
   })

   it('carries the copy of a repeat a field first prints in', () => {
      const document = walkedDocument()
      const geometry: FieldGeometry = { ...bodyGeometry(document, 'slot', 0, 10), copy: [2] }
      expect(readingOrder(document, [geometry]).find(stop => stop.kind === 'field' && stop.nodeId === 'slot')).toMatchObject({ copy: [2] })
   })
})

describe('tabOrder', () => {
   it('walks the slots and the flow\'s text in Focused, images and the fixed text of page items skipped', () => {
      expect(labels(tabOrder(walkedDocument(), 'focused', []))).toEqual([
         'locked-slot', 'footer-slot', 'title', 'heading', 'paragraph', 'cell-text', 'list-a', 'list-a-1', 'placed-text', ...TABLE_STOPS, 'slot', 'quote', 'quote/source', 'bare-quote', 'bare-quote/source',
         'callout', 'check-a', 'repeat-text', 'skill-a', 'skill-b',
      ])
   })

   it('walks the slots only in Standard and Pro, a list slot at its first item', () => {
      for (const level of ['standard', 'pro'] as const) {
         expect(labels(tabOrder(walkedDocument(), level, [])), level).toEqual(['locked-slot', 'footer-slot', 'slot', 'skill-a'])
      }
   })

   it('lands a slot with its text selected and any other field with the caret at its start', () => {
      const order = tabOrder(walkedDocument(), 'focused', [])
      expect(tabLanding(order[order.findIndex(stop => stop.nodeId === 'locked-slot')])).toBe('select')
      expect(tabLanding(order[order.findIndex(stop => stop.nodeId === 'title')])).toBe('start')
   })
})

describe('tabTarget', () => {
   const paragraph = { nodeId: 'paragraph', field: { kind: 'richText' } } as const
   const slot = { nodeId: 'slot', field: { kind: 'richText' } } as const

   it('moves to the next field in Focused, back with Shift+Tab, and wraps at both ends', () => {
      const document = walkedDocument()
      expect(tabTarget(document, 'focused', [], paragraph, 1)).toMatchObject({ nodeId: 'cell-text' })
      expect(tabTarget(document, 'focused', [], paragraph, -1)).toMatchObject({ nodeId: 'heading' })
      expect(tabTarget(document, 'focused', [], { nodeId: 'gone', field: { kind: 'richText' } }, 1)).toBeNull()
      expect(tabTarget(document, 'focused', [], { nodeId: 'list-slot', field: { kind: 'listItem', itemId: 'skill-b' } }, 1)).toMatchObject({ nodeId: 'locked-slot' })
      expect(tabTarget(document, 'focused', [], { nodeId: 'locked-slot', field: { kind: 'richText' } }, -1)).toMatchObject({ nodeId: 'list-slot', field: { itemId: 'skill-b' } })
   })

   it('goes from the fixed text of a page item in Focused to the stop after it in reading order, and back to the one before', () => {
      const document = walkedDocument()
      const stamp = { nodeId: 'stamp-text', field: { kind: 'richText' } } as const
      expect(tabTarget(document, 'focused', [], stamp, 1)).toMatchObject({ nodeId: 'locked-slot' })
      expect(tabTarget(document, 'focused', [], stamp, -1)).toMatchObject({ nodeId: 'list-slot', field: { itemId: 'skill-b' } })
   })

   it('walks every typable field of the page template in template mode, whatever the level, and none of the flow', () => {
      const document = walkedDocument()
      for (const level of ['focused', 'standard', 'pro'] as const) {
         expect(labels(tabOrder(document, level, [], undefined, 'template', document.masters[0].id)), level).toEqual(['header-text', 'stamp-text', 'locked-slot', 'footer-text', 'footer-slot'])
      }
      expect(labels(tabOrder(document, 'standard', [], undefined, 'template'))).toContain('wide-first-header')
      const header = { nodeId: 'header-text', field: { kind: 'richText' } } as const
      const masterId = document.masters[0].id
      expect(tabTarget(document, 'standard', [], header, 1, 'template', masterId)).toMatchObject({ nodeId: 'stamp-text' })
      expect(tabTarget(document, 'standard', [], header, -1, 'template', masterId)).toMatchObject({ nodeId: 'footer-slot' })
      expect(tabTarget(document, 'standard', [], { nodeId: 'paragraph', field: { kind: 'richText' } }, 1, 'template', masterId)).toBeNull()
   })

   it('moves slot to slot in Standard and Pro, wrapping, the item of a list slot included', () => {
      const document = walkedDocument()
      for (const level of ['standard', 'pro'] as const) {
         expect(tabTarget(document, level, [], slot, 1), level).toMatchObject({ nodeId: 'list-slot', field: { itemId: 'skill-a' } })
         expect(tabTarget(document, level, [], { nodeId: 'locked-slot', field: { kind: 'richText' } }, -1), level).toMatchObject({ nodeId: 'list-slot' })
         expect(tabTarget(document, level, [], { nodeId: 'list-slot', field: { kind: 'listItem', itemId: 'skill-a' } }, 1), level).toMatchObject({ nodeId: 'locked-slot' })
      }
   })

   it('does nothing in a paragraph, a heading or a list item in Standard and Pro', () => {
      const document = walkedDocument()
      for (const level of ['standard', 'pro'] as const) {
         expect(tabTarget(document, level, [], paragraph, 1), level).toBeNull()
         expect(tabTarget(document, level, [], { nodeId: 'heading', field: { kind: 'richText' } }, -1), level).toBeNull()
         expect(tabTarget(document, level, [], { nodeId: 'columns-list', field: { kind: 'listItem', itemId: 'list-a' } }, 1), level).toBeNull()
      }
   })

   it('goes to itself when it is the only field', () => {
      const document = { ...typingDocument(), masters: typingDocument().masters.slice(0, 1), flow: typingDocument().flow.filter(node => node.id === 'slot') }
      const lone = { ...document, masters: [{ ...document.masters[0], footer: [], items: [] }] }
      expect(tabTarget(lone, 'standard', [], slot, 1)).toMatchObject({ nodeId: 'slot' })
   })
})

describe('the Gate B templates under Focused', () => {
   function nodesOf(stops: readonly { nodeId: string }[]): string[] {
      return stops.filter((stop, index) => stop.nodeId !== stops[index - 1]?.nodeId).map(stop => stop.nodeId)
   }

   it('walk the letter in the order its testers fill it', async () => {
      expect(nodesOf(tabOrder(await buildLetterDocument(), 'focused', []))).toEqual([...LETTER_FILL_ORDER])
   })

   it('walk the CV in the order its testers fill it', () => {
      expect(nodesOf(tabOrder(buildCvDocument(), 'focused', []))).toEqual([...CV_FILL_ORDER])
   })

   it('walk only the slots of each in Standard, in the same relative order', async () => {
      for (const [document, order] of [[await buildLetterDocument(), LETTER_FILL_ORDER], [buildCvDocument(), CV_FILL_ORDER]] as const) {
         const slots = new Set<string>()
         walkDocument(document, ({ node }) => { if (isSlot(node)) slots.add(node.id) })
         expect(nodesOf(tabOrder(document, 'standard', []))).toEqual(order.filter(id => slots.has(id)))
      }
   })
})

// ##########
// # COPIES #
// ##########

/** The typing document with a Repeat over two items holding a paragraph, a Repeat nested in it and a grid. */
function copiesDocument(): TypstDocument {
   const base = typingDocument()
   const repeat: FlowNode = {
      kind: 'repeat', id: 'outer', array: 'items', body: [
         { kind: 'block', id: 'repeat-text', type: 'p', richText: [{ text: 'Item' }] },
         { kind: 'repeat', id: 'inner', array: 'items.parts', body: [{ kind: 'block', id: 'inner-text', type: 'p', richText: [{ text: 'Part' }] }] },
         { kind: 'grid', id: 'held', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'held-cell', body: [{ kind: 'block', id: 'held-text', type: 'p', richText: [{ text: 'Cell' }] }] }] },
      ],
   }
   return {
      ...base,
      flow:    [...base.flow.filter(node => node.id === 'paragraph'), repeat],
      masters: [{ ...base.masters[0], footer: [], items: [] }, ...base.masters.slice(1)],
   }
}

function copyGeometry(document: TypstDocument, nodeId: string, copy: number[], page: number, top: number, left = 10): FieldGeometry {
   const geometry = bodyGeometry(document, nodeId, page, top)
   return { ...geometry, copy, lines: geometry.lines.map(line => ({ ...line, clusters: line.clusters.map(([start, end, , advance]) => [start, end, left, advance]) })) }
}

/** A repeated row's cell on one page: one entry holding a line per item, each starting at the cell's start. */
function rowGeometry(page: number, tops: readonly number[]): FieldGeometry {
   return { page, node: 'grid-table', field: 'cell:1:0', lines: tops.map(top => ({ top, baseline: top + 8, height: 10, clusters: [[0, 3, 10, 15]] })) }
}

function places(stops: readonly ReadingStop[]): string[] {
   return stops.flatMap(stop => (stop.kind === 'field' ? [`${labels([stop])[0]}@${stop.copy?.join('.') ?? '-'}${stop.print === undefined ? '' : `#${stop.print}`}`] : []))
}

describe('the copies of a repeat', () => {
   const document = copiesDocument()
   const pages = [
      bodyGeometry(document, 'paragraph', 0, 10),
      copyGeometry(document, 'repeat-text', [0], 0, 40),
      copyGeometry(document, 'inner-text', [0, 0], 0, 60),
      copyGeometry(document, 'inner-text', [0, 1], 0, 80),
      copyGeometry(document, 'repeat-text', [1], 0, 100),
      copyGeometry(document, 'inner-text', [1, 0], 0, 120),
   ]

   it('reads one stop per copy, nested copies included, in the order the copies print', () => {
      expect(places(readingOrder(document, pages))).toEqual([
         'paragraph@-', 'repeat-text@0', 'inner-text@0.0', 'inner-text@0.1', 'repeat-text@1', 'inner-text@1.0', 'held-text@-',
      ])
   })

   it('reads copies printed side by side left to right', () => {
      const sideBySide = [copyGeometry(document, 'repeat-text', [1], 0, 40, 300), copyGeometry(document, 'repeat-text', [0], 0, 40, 10)]
      expect(places(readingOrder(document, sideBySide)).filter(place => place.startsWith('repeat-text'))).toEqual(['repeat-text@0', 'repeat-text@1'])
   })

   it('tabs from a field in one copy to the next stop as the copies print, and back', () => {
      const from = { nodeId: 'inner-text', field: { kind: 'richText' as const }, copy: [0, 1] }
      expect(tabTarget(document, 'focused', pages, from, 1)).toMatchObject({ nodeId: 'repeat-text', copy: [1] })
      expect(tabTarget(document, 'focused', pages, from, -1)).toMatchObject({ nodeId: 'inner-text', copy: [0, 0] })
      expect(tabTarget(document, 'focused', pages, { ...from, copy: [1, 0] }, 1)).toMatchObject({ nodeId: 'held-text', copy: null })
   })

   it('reads each print of a repeated row\'s cell, and tabs from one to the cell beside it in the same print', () => {
      const table = tableDocument({ repeated: true })
      const row = [rowGeometry(0, [50, 70]), rowGeometry(1, [20])]
      const order = places(readingOrder(table, row)).filter(place => place.startsWith('grid-table/cell-1-0'))
      expect(order).toEqual(['grid-table/cell-1-0@-#0', 'grid-table/cell-1-0@-#1', 'grid-table/cell-1-0@-#2'])
      const beside = { ...rowGeometry(0, [50, 70]), field: 'cell:1:1', lines: rowGeometry(0, [50, 70]).lines.map(line => ({ ...line, clusters: [[0, 1, 80, 5] as [number, number, number, number]] })) }
      const from = { nodeId: 'grid-table', field: { kind: 'tableCell' as const, row: 1, column: 0 }, copy: null, print: 1 }
      expect(tabTarget(table, 'focused', [...row, beside], from, 1)).toMatchObject({ field: { kind: 'tableCell', row: 1, column: 1 }, print: 1 })
   })
})
