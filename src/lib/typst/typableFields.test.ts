import { describe, expect, it } from 'vitest'

import { endFieldOf, isTypableField, isTypableNode, readingOrder, tabLanding, tabOrder, tabTarget, typableFieldsOf, type ReadingStop } from './typableFields'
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

   it('keeps the window for text in a grid cell, a placed item, a Repeat or the page template, and for other leaves', () => {
      const document = typingDocument()
      for (const nodeId of ['cell-text', 'placed-text', 'repeat-text', 'header-text', 'footer-text', 'stamp-text', 'title', 'table', 'code', 'raw', 'cell-image', 'grid', 'missing']) {
         expect(typableFieldsOf(document, nodeId, 'content'), nodeId).toEqual([])
      }
   })

   it('types nothing in template mode', () => {
      const document = typingDocument()
      for (const nodeId of ['paragraph', 'slot', 'footer-slot', 'locked-slot']) expect(isTypableNode(document, nodeId, 'template'), nodeId).toBe(false)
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

   it('has no end where nothing is typed on the page, or in a list with no item', () => {
      const document = typingDocument()
      expect(endFieldOf(document, 'empty-list', 'content')).toBeNull()
      expect(endFieldOf(document, 'cell-image', 'content')).toBeNull()
      expect(endFieldOf(document, 'placed-text', 'content')).toBeNull()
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
   return stops.map(stop => stop.kind === 'image' ? stop.nodeId : stop.field.kind === 'listItem' ? stop.field.itemId : stop.field.kind === 'attribution' ? `${stop.nodeId}/source` : stop.nodeId)
}

function bodyGeometry(document: TypstDocument, nodeId: string, page: number, top: number): FieldGeometry {
   const key = geometryKeyOf(document, nodeId, { kind: 'richText' })
   if (key === null) throw new Error(nodeId)
   return { page, node: nodeId, field: key, lines: [{ top, baseline: top + 8, height: 10, clusters: [[0, 1, 10, 5]] }] }
}

describe('readingOrder', () => {
   it('reads the template slots by place, then the flow as it stands, an image of the flow where it sits', () => {
      expect(labels(readingOrder(walkedDocument(), []))).toEqual([
         'locked-slot', 'footer-slot', 'heading', 'paragraph', 'flow-image', 'list-a', 'list-a-1', 'slot', 'quote', 'quote/source', 'bare-quote', 'bare-quote/source',
         'callout', 'check-a', 'skill-a', 'skill-b',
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
      expect(order.slice(0, 2)).toEqual(['locked-slot', 'heading'])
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

   it('carries the copy of a repeat a field first prints in', () => {
      const document = walkedDocument()
      const geometry: FieldGeometry = { ...bodyGeometry(document, 'slot', 0, 10), copy: [2] }
      expect(readingOrder(document, [geometry]).find(stop => stop.kind === 'field' && stop.nodeId === 'slot')).toMatchObject({ copy: [2] })
   })
})

describe('tabOrder', () => {
   it('walks every typable field in Focused, images skipped', () => {
      expect(labels(tabOrder(walkedDocument(), 'focused', []))).toEqual([
         'locked-slot', 'footer-slot', 'heading', 'paragraph', 'list-a', 'list-a-1', 'slot', 'quote', 'quote/source', 'bare-quote', 'bare-quote/source',
         'callout', 'check-a', 'skill-a', 'skill-b',
      ])
   })

   it('walks the slots only in Standard and Pro, a list slot at its first item', () => {
      for (const level of ['standard', 'pro'] as const) {
         expect(labels(tabOrder(walkedDocument(), level, [])), level).toEqual(['locked-slot', 'footer-slot', 'slot', 'skill-a'])
      }
   })

   it('lands a slot with its text selected and any other field with the caret at its start', () => {
      const order = tabOrder(walkedDocument(), 'focused', [])
      expect(tabLanding(order[0])).toBe('select')
      expect(tabLanding(order[2])).toBe('start')
   })
})

describe('tabTarget', () => {
   const paragraph = { nodeId: 'paragraph', field: { kind: 'richText' } } as const
   const slot = { nodeId: 'slot', field: { kind: 'richText' } } as const

   it('moves to the next field in Focused, back with Shift+Tab, and wraps at both ends', () => {
      const document = walkedDocument()
      expect(tabTarget(document, 'focused', [], paragraph, 1)).toMatchObject({ nodeId: 'columns-list', field: { itemId: 'list-a' } })
      expect(tabTarget(document, 'focused', [], paragraph, -1)).toMatchObject({ nodeId: 'heading' })
      expect(tabTarget(document, 'focused', [], { nodeId: 'gone', field: { kind: 'richText' } }, 1)).toBeNull()
      expect(tabTarget(document, 'focused', [], { nodeId: 'list-slot', field: { kind: 'listItem', itemId: 'skill-b' } }, 1)).toMatchObject({ nodeId: 'locked-slot' })
      expect(tabTarget(document, 'focused', [], { nodeId: 'locked-slot', field: { kind: 'richText' } }, -1)).toMatchObject({ nodeId: 'list-slot', field: { itemId: 'skill-b' } })
   })

   it('moves slot to slot in Standard and Pro, wrapping', () => {
      const document = walkedDocument()
      for (const level of ['standard', 'pro'] as const) {
         expect(tabTarget(document, level, [], slot, 1), level).toMatchObject({ nodeId: 'list-slot', field: { itemId: 'skill-a' } })
         expect(tabTarget(document, level, [], { nodeId: 'locked-slot', field: { kind: 'richText' } }, -1), level).toMatchObject({ nodeId: 'list-slot' })
         expect(tabTarget(document, level, [], { nodeId: 'list-slot', field: { kind: 'listItem', itemId: 'skill-a' } }, 1), level).toBeNull()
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
