import { describe, expect, it } from 'vitest'

import { serializeStandaloneMint } from '../filesystem/mintFile'
import { blockOfType, countingIds, fixtureSections } from './fixtures'
import { pasteBlocks, withFreshIds } from './paste'
import { buildBlocksPayload } from './payload'
import { verifyImages } from './verifyImages'
import type { Block, ListItem, Section } from '../../types'
import type { VerifiedBlocksPayload } from './verifyImages'

// A paste lands as Duplicate would: fresh ids everywhere, references kept and counted, refusals leave the document.

function verified(...blocks: Block[]): VerifiedBlocksPayload {
   return verifyImages({ source: { kind: 'documint' }, blocks })
}

function copied(sections: Section[], blockId: string): VerifiedBlocksPayload {
   const payload = buildBlocksPayload(sections, blockId)
   if (payload === null) throw new Error(`no block ${blockId}`)
   return verifyImages(payload)
}

function itemIds(items: ListItem[]): string[] {
   return items.flatMap(item => [item.id, ...itemIds(item.children)])
}

function everyId(block: Block): string[] {
   return [block.id, ...itemIds(block.items ?? []), ...(block.left ?? []).flatMap(everyId), ...(block.right ?? []).flatMap(everyId)]
}

function mintOf(sections: Section[]): string {
   return serializeStandaloneMint({ kind: 'documint', sections, meta: { title: 'Doc', fields: [] }, docTheme: 'light', docAccent: '#2563eb' })
}

describe('withFreshIds', () => {
   it('gives the block, every list item at any depth and every column block a fresh id', () => {
      const list = blockOfType('list')
      const fresh = withFreshIds(list, countingIds())
      expect(everyId(fresh)).toEqual(['fresh-1', 'fresh-2', 'fresh-3'])
      expect(fresh.items?.[0].childMarker).toBe('lower-alpha')
      const container = withFreshIds(blockOfType('container'), countingIds())
      expect(everyId(container)).toEqual(['fresh-1', 'fresh-2', 'fresh-3', 'fresh-4'])
   })

   it('leaves the block it copies untouched', () => {
      const container = blockOfType('container')
      const before = JSON.stringify(container)
      withFreshIds(container, countingIds())
      expect(JSON.stringify(container)).toBe(before)
   })
})

describe('pasteBlocks', () => {
   it('lands right after a top-level block', () => {
      const result = pasteBlocks(fixtureSections(), verified(blockOfType('p')), { kind: 'after', blockId: 'h3-1' }, countingIds())
      expect(result.refusal).toBeNull()
      expect(result.pasted).toEqual(['fresh-1'])
      expect(result.sections[0].blocks.map(block => block.id).slice(0, 3)).toEqual(['p-1', 'h3-1', 'fresh-1'])
   })

   it('lands at the end of a section', () => {
      const result = pasteBlocks(fixtureSections(), verified(blockOfType('hr')), { kind: 'sectionEnd', sectionId: 'section-2' }, countingIds())
      expect(result.sections[1].blocks.map(block => block.id)).toEqual(['p-2', 'fresh-1'])
   })

   it('lands after an inner block in that column', () => {
      const result = pasteBlocks(fixtureSections(), verified(blockOfType('code')), { kind: 'after', blockId: 'inner-left' }, countingIds())
      const container = result.sections[0].blocks.find(block => block.id === 'container-1')
      expect(container?.left?.map(block => block.id)).toEqual(['inner-left', 'fresh-1'])
      expect(container?.right?.map(block => block.id)).toEqual(['inner-right'])
   })

   it('refuses a container into a column and leaves the sections as they were', () => {
      const sections = fixtureSections()
      const result = pasteBlocks(sections, verified(blockOfType('container')), { kind: 'after', blockId: 'inner-right' }, countingIds())
      expect(result.refusal).toBe('containerInColumn')
      expect(result.pasted).toEqual([])
      expect(result.sections).toBe(sections)
   })

   it('pastes a container after a top-level block', () => {
      const result = pasteBlocks(fixtureSections(), verified(blockOfType('container')), { kind: 'after', blockId: 'p-1' }, countingIds())
      expect(result.refusal).toBeNull()
      expect(result.sections[0].blocks[1].left?.[0].id).toBe('fresh-2')
   })

   it('refuses a place that is gone', () => {
      expect(pasteBlocks(fixtureSections(), verified(blockOfType('p')), { kind: 'after', blockId: 'deleted' }, countingIds()).refusal).toBe('placeGone')
      expect(pasteBlocks(fixtureSections(), verified(blockOfType('p')), { kind: 'sectionEnd', sectionId: 'deleted' }, countingIds()).refusal).toBe('placeGone')
   })

   it('has nothing to paste when every block was an unreadable image', () => {
      const result = pasteBlocks(fixtureSections(), verified({ id: 'i', type: 'image', src: 'https://example.com/a.png' }), { kind: 'sectionEnd', sectionId: 'section-2' }, countingIds())
      expect(result.refusal).toBe('nothingToPaste')
      expect(result.skippedImages).toBe(1)
   })

   it('gives every pasted id a fresh value, none the source had', () => {
      const sections = fixtureSections()
      const sourceIds = new Set(sections.flatMap(section => section.blocks.flatMap(everyId)))
      for (const block of sections[0].blocks) {
         const result = pasteBlocks(sections, copied(sections, block.id), { kind: 'sectionEnd', sectionId: 'section-2' }, countingIds())
         const pasted = result.sections[1].blocks[1]
         for (const id of everyId(pasted)) expect(sourceIds.has(id)).toBe(false)
         expect(everyId(pasted).length).toBe(everyId(block).length)
      }
   })

   it('keeps an anchor the document already uses, and counts it', () => {
      const sections = fixtureSections()
      const result = pasteBlocks(sections, copied(sections, 'h3-1'), { kind: 'sectionEnd', sectionId: 'section-2' }, countingIds())
      expect(result.sections[1].blocks[1].handle).toBe('heading')
      expect(result.duplicateAnchors).toBe(1)
   })

   it('counts no anchor when the target does not use it', () => {
      const target: Section[] = [{ id: 'target', title: '', collapsed: false, blocks: [] }]
      const result = pasteBlocks(target, copied(fixtureSections(), 'h3-1'), { kind: 'sectionEnd', sectionId: 'target' }, countingIds())
      expect(result.sections[0].blocks[0].handle).toBe('heading')
      expect(result.duplicateAnchors).toBe(0)
   })

   it('counts an anchor used twice inside a pasted container', () => {
      const container: Block = {
         id: 'c', type: 'container',
         left: [{ id: 'a', type: 'p', richText: [], handle: 'twice' }], right: [{ id: 'b', type: 'p', richText: [], handle: 'twice' }],
      }
      const target: Section[] = [{ id: 'target', title: '', collapsed: false, blocks: [] }]
      expect(pasteBlocks(target, verified(container), { kind: 'sectionEnd', sectionId: 'target' }, countingIds()).duplicateAnchors).toBe(2)
   })

   it('keeps a chart linked to its table where the table is, and counts no unlinked chart', () => {
      const sections = fixtureSections()
      const result = pasteBlocks(sections, copied(sections, 'graph-1'), { kind: 'sectionEnd', sectionId: 'section-2' }, countingIds())
      expect(result.sections[1].blocks[1].graph?.source?.handle).toBe('numbers')
      expect(result.unlinkedCharts).toBe(0)
   })

   it('keeps the link of a chart pasted where its table is not, data and all, and counts it', () => {
      const target: Section[] = [{ id: 'target', title: '', collapsed: false, blocks: [] }]
      const payload = copied(fixtureSections(), 'graph-1')
      const result = pasteBlocks(target, payload, { kind: 'sectionEnd', sectionId: 'target' }, countingIds())
      expect(result.sections[0].blocks[0].graph).toEqual(payload.blocks[0].graph)
      expect(result.unlinkedCharts).toBe(1)
   })

   it('never touches the blocks it does not paste: they serialize as before', () => {
      const sections = fixtureSections()
      const before = mintOf(sections)
      const result = pasteBlocks(sections, copied(sections, 'container-1'), { kind: 'sectionEnd', sectionId: 'section-2' }, countingIds())
      expect(mintOf(sections)).toBe(before)
      const withoutPasted = result.sections.map(section => ({ ...section, blocks: section.blocks.filter(block => !result.pasted.includes(block.id)) }))
      expect(mintOf(withoutPasted)).toBe(before)
      expect(result.sections[0].blocks).toBe(sections[0].blocks)
   })

   it('mints ids the same way on a second run with the same source', () => {
      const sections = fixtureSections()
      const payload = copied(sections, 'list-1')
      const first = pasteBlocks(sections, payload, { kind: 'after', blockId: 'p-2' }, countingIds())
      const second = pasteBlocks(sections, payload, { kind: 'after', blockId: 'p-2' }, countingIds())
      expect(second.sections).toEqual(first.sections)
   })
})
