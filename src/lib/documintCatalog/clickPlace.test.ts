import { describe, expect, it } from 'vitest'

import { clickPlace, withNewBlock, type BlockBox, type ClickFacts } from './clickPlace'
import type { Block, Section } from '../../types'

// Where a catalog card's click puts its block: the order of the anchors, the anchor's own list, the Two columns card
// next to a column, and the write that lands it.

const paragraph = (id: string): Block => ({ id, type: 'p', richText: [{ text: id }] })

const SECTIONS: Section[] = [
   { id: 'first', title: 'First', collapsed: false, blocks: [paragraph('intro'), paragraph('split'), paragraph('after')] },
   {
      id: 'second', title: 'Second', collapsed: false, blocks: [
         { id: 'box', type: 'container', ratio: 0.5, left: [paragraph('left1'), paragraph('left2')], right: [paragraph('right1')] },
         paragraph('closing'),
      ],
   },
   { id: 'empty', title: 'Empty', collapsed: false, blocks: [] },
]

function facts(overrides: Partial<ClickFacts> = {}): ClickFacts {
   return { selectedBlockId: null, caretBlockId: null, boxes: [], viewTop: 0, viewBottom: 500, ...overrides }
}

const box = (blockId: string, top: number, bottom: number): BlockBox => ({ blockId, top, bottom })

describe('clickPlace', () => {
   it('lands after the selected block, before the caret and the view', () => {
      const place = clickPlace(SECTIONS, 'callout', facts({ selectedBlockId: 'intro', caretBlockId: 'closing', boxes: [box('after', 0, 50)] }))
      expect(place).toEqual({ kind: 'list', loc: { kind: 'section', sectionId: 'first' }, beforeBlockId: 'split' })
   })

   it('lands after the block holding the caret when nothing is selected', () => {
      const place = clickPlace(SECTIONS, 'quote', facts({ caretBlockId: 'closing', boxes: [box('intro', 0, 50)] }))
      expect(place).toEqual({ kind: 'list', loc: { kind: 'section', sectionId: 'second' }, beforeBlockId: null })
   })

   it('keeps a column anchor in its column', () => {
      const place = clickPlace(SECTIONS, 'p', facts({ caretBlockId: 'left1' }))
      expect(place).toEqual({ kind: 'list', loc: { kind: 'column', sectionId: 'second', blockId: 'box', side: 'left' }, beforeBlockId: 'left2' })
   })

   it('lands after a selected container at section level', () => {
      const place = clickPlace(SECTIONS, 'p', facts({ selectedBlockId: 'box' }))
      expect(place).toEqual({ kind: 'list', loc: { kind: 'section', sectionId: 'second' }, beforeBlockId: 'closing' })
   })

   it('puts a Two columns card anchored in a column after that column\'s container', () => {
      const place = clickPlace(SECTIONS, 'container', facts({ selectedBlockId: 'right1' }))
      expect(place).toEqual({ kind: 'list', loc: { kind: 'section', sectionId: 'second' }, beforeBlockId: 'closing' })
   })

   it('lands after the last top-level block fully in view', () => {
      const place = clickPlace(SECTIONS, 'graph', facts({ boxes: [box('intro', 10, 100), box('split', 120, 300), box('after', 320, 600)] }))
      expect(place).toEqual({ kind: 'list', loc: { kind: 'section', sectionId: 'first' }, beforeBlockId: 'after' })
   })

   it('skips a split paragraph whose other fragment is out of view', () => {
      const boxes = [box('intro', 10, 100), box('split', 300, 480), box('split', 900, 1000)]
      const place = clickPlace(SECTIONS, 'graph', facts({ boxes }))
      expect(place).toEqual({ kind: 'list', loc: { kind: 'section', sectionId: 'first' }, beforeBlockId: 'split' })
   })

   it('lands at the end of the last section, its first slot when empty, with nothing in view', () => {
      const place = clickPlace(SECTIONS, 'p', facts({ boxes: [box('intro', 600, 700)] }))
      expect(place).toEqual({ kind: 'list', loc: { kind: 'section', sectionId: 'empty' }, beforeBlockId: null })
   })

   it('falls through an anchor the document no longer holds', () => {
      const place = clickPlace(SECTIONS, 'p', facts({ selectedBlockId: 'gone', caretBlockId: 'intro' }))
      expect(place).toEqual({ kind: 'list', loc: { kind: 'section', sectionId: 'first' }, beforeBlockId: 'split' })
   })

   it('asks for a first section in a document that has none', () => {
      expect(clickPlace([], 'p', facts())).toEqual({ kind: 'newSection' })
   })
})

describe('withNewBlock', () => {
   const fresh = paragraph('fresh')
   const idsOf = (blocks: Block[] | undefined) => (blocks ?? []).map(block => block.id)

   it('inserts before the named block of a section', () => {
      const next = withNewBlock(SECTIONS, { kind: 'list', loc: { kind: 'section', sectionId: 'first' }, beforeBlockId: 'split' }, fresh, 'Section')
      expect(idsOf(next[0].blocks)).toEqual(['intro', 'fresh', 'split', 'after'])
      expect(next[1]).toBe(SECTIONS[1])
   })

   it('appends to a column', () => {
      const next = withNewBlock(SECTIONS, { kind: 'list', loc: { kind: 'column', sectionId: 'second', blockId: 'box', side: 'right' }, beforeBlockId: null }, fresh, 'Section')
      expect(idsOf(next[1].blocks[0].right)).toEqual(['right1', 'fresh'])
   })

   it('never puts a container in a column', () => {
      const container: Block = { id: 'nested', type: 'container', ratio: 0.5, left: [], right: [] }
      const next = withNewBlock(SECTIONS, { kind: 'list', loc: { kind: 'column', sectionId: 'second', blockId: 'box', side: 'left' }, beforeBlockId: null }, container, 'Section')
      expect(next).toBe(SECTIONS)
   })

   it('leaves the sections alone when the list is gone', () => {
      expect(withNewBlock(SECTIONS, { kind: 'list', loc: { kind: 'section', sectionId: 'gone' }, beforeBlockId: null }, fresh, 'Section')).toBe(SECTIONS)
   })

   it('creates a first section holding the block', () => {
      const next = withNewBlock([], { kind: 'newSection' }, fresh, 'Section')
      expect(next).toHaveLength(1)
      expect(next[0].title).toBe('Section')
      expect(idsOf(next[0].blocks)).toEqual(['fresh'])
   })
})
