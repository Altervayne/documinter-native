import { describe, expect, it } from 'vitest'

import { endFieldOf, isTypableField, isTypableNode, typableFieldsOf } from './typableFields'
import { buildTypstFixture } from './model/fixtures'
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
