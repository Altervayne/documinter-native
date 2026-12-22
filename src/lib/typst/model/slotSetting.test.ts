import { describe, expect, it } from 'vitest'

import { flowDocument, leaf } from '../emitTestDocuments'
import { findNode } from './nodeIndex'
import { updateLeaf } from './operations'
import { parseTypstDocument } from './parse'
import { serializeTypstDocument } from './serialize'
import { canBeSlot, isSlot, isSlotEligible, setSlot, slotFrameOf, slotOf, slotTextFields } from './slotSetting'
import type { BlockNode, FlowNode, PlacedNode, SlotSetting, TypstDocument } from './types'

// The fill-in slot setting of a text leaf: which leaves carry it, turning a leaf into a slot and back with its text
// and formatting kept, the frame its overflow rule governs, and the setting through the stored payload.

const at = { dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 } } as const

const RECIPIENT: SlotSetting = { label: 'Recipient', placeholder: 'Name and address', overflow: 'shrink' }

function nodeOf(document: TypstDocument, id: string): FlowNode | undefined {
   return findNode(document, id)?.node
}

function letter(): TypstDocument {
   return flowDocument([
      leaf('heading', 'h3', { richText: [{ text: 'Invoice' }], align: 'center', spaceBelowPt: 11 }),
      leaf('table', 'table', { richHeaders: [[{ text: 'A' }]], richRows: [] }),
      {
         kind: 'placed', id: 'window', ...at, width: { unit: 'mm', value: 85 }, height: { unit: 'mm', value: 20 },
         body: [{ kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'cell', body: [leaf('address', 'p', { richText: [] })] }] }],
      },
      { kind: 'placed', id: 'loose', ...at, width: { unit: 'mm', value: 40 }, body: [leaf('note', 'callout', { richText: [] })] },
      leaf('anchor', 'p'),
   ])
}

describe('which nodes carry the slot setting', () => {
   it('is a paragraph, a heading or a callout, never another leaf or node', () => {
      const document = letter()
      expect(['heading', 'address', 'note'].map(id => isSlotEligible(nodeOf(document, id)!))).toEqual([true, true, true])
      expect(['table', 'window', 'grid'].map(id => isSlotEligible(nodeOf(document, id)!))).toEqual([false, false, false])
   })
})

describe('setSlot', () => {
   it('turns a text leaf into a slot, its text and formatting kept, and reads it back', () => {
      const result = setSlot(letter(), 'heading', RECIPIENT)
      expect(result.touched).toEqual(['heading'])
      const heading = nodeOf(result.document, 'heading')!
      expect(heading).toEqual({ kind: 'block', id: 'heading', type: 'h3', richText: [{ text: 'Invoice' }], align: 'center', spaceBelowPt: 11, slot: RECIPIENT })
      expect(isSlot(heading)).toBe(true)
      expect(slotOf(heading)).toEqual(RECIPIENT)
   })

   it('turns the slot back into a plain leaf, and changes its settings', () => {
      const slotted = setSlot(letter(), 'heading', RECIPIENT).document
      const relabeled = setSlot(slotted, 'heading', { ...RECIPIENT, label: 'Client' })
      expect(slotOf(nodeOf(relabeled.document, 'heading')!)?.label).toBe('Client')
      const plain = setSlot(relabeled.document, 'heading', null)
      expect(plain.touched).toEqual(['heading'])
      expect(nodeOf(plain.document, 'heading')).toEqual(nodeOf(letter(), 'heading'))
   })

   it('stores no overflow key when the rule is absent', () => {
      const slotted = setSlot(letter(), 'address', { label: 'Address', placeholder: '', overflow: undefined })
      expect(Object.keys(slotOf(nodeOf(slotted.document, 'address')!) ?? {})).toEqual(['label', 'placeholder'])
   })

   it('changes nothing for the same setting, a leaf that is no slot, or a node that cannot be one', () => {
      const document = letter()
      const slotted = setSlot(document, 'heading', RECIPIENT).document
      expect(setSlot(slotted, 'heading', { ...RECIPIENT }).document).toBe(slotted)
      expect(setSlot(document, 'heading', null).document).toBe(document)
      expect(setSlot(document, 'table', RECIPIENT)).toEqual({ document, touched: [] })
      expect(setSlot(document, 'window', RECIPIENT)).toEqual({ document, touched: [] })
      expect(setSlot(document, 'missing', RECIPIENT)).toEqual({ document, touched: [] })
   })

   it('is dropped when the leaf turns into a type holding no single rich text', () => {
      const slotted = setSlot(letter(), 'heading', RECIPIENT).document
      const levelled = updateLeaf(slotted, 'heading', { type: 'h2' }).document
      expect(slotOf(nodeOf(levelled, 'heading')!)).toEqual(RECIPIENT)
      const listed = updateLeaf(slotted, 'heading', { type: 'list', items: [] }).document
      expect(nodeOf(listed, 'heading')).not.toHaveProperty('slot')
   })
})

describe('slotFrameOf', () => {
   it('is the nearest placed frame of a set height, through grids, and nothing elsewhere', () => {
      const document = letter()
      expect((slotFrameOf(document, 'address') as PlacedNode).id).toBe('window')
      expect(slotFrameOf(document, 'note')).toBeNull()
      expect(slotFrameOf(document, 'heading')).toBeNull()
      expect(slotFrameOf(document, 'missing')).toBeNull()
   })
})

describe('the stored slot setting', () => {
   it('survives the payload round trip and keeps it at version 1', () => {
      const document = setSlot(setSlot(letter(), 'address', { label: 'Address', placeholder: 'Recipient' }).document, 'heading', RECIPIENT).document
      const stored = JSON.parse(JSON.stringify(serializeTypstDocument(document)))
      expect(stored.version).toBe(1)
      expect(stored.flow[0].slot).toEqual(RECIPIENT)
      const parsed = parseTypstDocument(stored)
      expect(parsed.status === 'ok' && parsed.document).toEqual(document)
      expect(parsed.status === 'ok' && (nodeOf(parsed.document, 'address') as BlockNode).slot).toEqual({ label: 'Address', placeholder: 'Recipient' })
   })
})

describe('a slot inside a Repeat', () => {
   const repeated = (): TypstDocument => flowDocument([
      leaf('intro', 'p', { richText: [{ text: 'Exhibitors' }] }),
      { kind: 'repeat', id: 'cards', array: 'exhibitors', body: [leaf('card', 'p', { richText: [] }), leaf('kept', 'p', { richText: [], slot: RECIPIENT })] },
   ])

   it('is refused: the template prints once per item, a slot is filled once', () => {
      const document = repeated()
      expect(canBeSlot(document, 'intro')).toBe(true)
      expect(canBeSlot(document, 'card')).toBe(false)
      expect(setSlot(document, 'card', RECIPIENT).touched).toEqual([])
   })

   it('still lets an existing one change or go', () => {
      const document = repeated()
      expect(setSlot(document, 'kept', { ...RECIPIENT, label: 'Name' }).touched).toEqual(['kept'])
      expect(setSlot(document, 'kept', null).touched).toEqual(['kept'])
   })
})

describe('a quote as a slot', () => {
   const TESTIMONIAL: SlotSetting = { label: 'Testimonial', placeholder: 'What they said', sourcePlaceholder: 'Who said it' }

   const page = (): TypstDocument => flowDocument([
      leaf('quote', 'quote', { richText: [{ text: 'Passage' }], richAttribution: [{ text: 'Author' }] }),
      leaf('paragraph', 'p', { richText: [] }),
      { kind: 'repeat', id: 'cards', array: 'reviews', body: [leaf('review', 'quote', { richText: [] })] },
   ])

   it('is eligible as one slot over both texts, and still refused inside a Repeat template', () => {
      const document = page()
      expect(isSlotEligible(nodeOf(document, 'quote')!)).toBe(true)
      expect(canBeSlot(document, 'quote')).toBe(true)
      expect(canBeSlot(document, 'review')).toBe(false)
      expect(setSlot(document, 'review', TESTIMONIAL).touched).toEqual([])
   })

   it('keeps the source placeholder on a quote only', () => {
      const quote = setSlot(page(), 'quote', TESTIMONIAL)
      expect(slotOf(nodeOf(quote.document, 'quote')!)).toEqual(TESTIMONIAL)
      expect(setSlot(quote.document, 'quote', { ...TESTIMONIAL }).document).toBe(quote.document)
      const paragraph = setSlot(page(), 'paragraph', TESTIMONIAL)
      expect(slotOf(nodeOf(paragraph.document, 'paragraph')!)).toEqual({ label: 'Testimonial', placeholder: 'What they said' })
   })

   it('loses its source and source placeholder when it turns into another text leaf', () => {
      const slotted = setSlot(page(), 'quote', TESTIMONIAL).document
      const turned = updateLeaf(slotted, 'quote', { type: 'p' }).document
      expect(nodeOf(turned, 'quote')).toEqual({
         kind: 'block', id: 'quote', type: 'p', richText: [{ text: 'Passage' }], slot: { label: 'Testimonial', placeholder: 'What they said' },
      })
   })

   it('removes a source cleared to nothing', () => {
      const cleared = updateLeaf(page(), 'quote', { richAttribution: [] }).document
      expect(nodeOf(cleared, 'quote')).not.toHaveProperty('richAttribution')
   })

   it('is filled passage first, then source; any other slot through its text alone', () => {
      const document = page()
      expect(slotTextFields(nodeOf(document, 'quote') as BlockNode)).toEqual([{ kind: 'richText' }, { kind: 'attribution' }])
      expect(slotTextFields(nodeOf(document, 'paragraph') as BlockNode)).toEqual([{ kind: 'richText' }])
   })
})
