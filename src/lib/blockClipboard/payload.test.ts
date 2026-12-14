import { describe, expect, it } from 'vitest'

import { serializeStandaloneMint } from '../filesystem/mintFile'
import { everyBlockType, fixtureSections } from './fixtures'
import { parseBlocksText } from './parse'
import { blocksEnvelope, buildBlocksPayload, DOCUMINT_BLOCKS_FORMAT, DOCUMINT_BLOCKS_VERSION, serializeBlocksPayload } from './payload'
import type { Block, Section } from '../../types'
import type { DocumintBlocksPayload } from './payload'

// The payload a copy writes, and the round trip of every block type through the strict reader.

function payloadOf(sections: Section[], blockId: string): DocumintBlocksPayload {
   const payload = buildBlocksPayload(sections, blockId)
   if (payload === null) throw new Error(`no block ${blockId}`)
   return payload
}

function read(payload: DocumintBlocksPayload): DocumintBlocksPayload {
   const result = parseBlocksText(serializeBlocksPayload(payload))
   if (result.status !== 'ok') throw new Error(`payload refused: ${JSON.stringify(result)}`)
   return result.payload
}

describe('buildBlocksPayload', () => {
   it('holds the block in its envelope, under the format and version', () => {
      const payload = payloadOf(fixtureSections(), 'h3-1')
      expect(payload.blocks).toEqual([{ id: 'h3-1', type: 'h3', richText: [{ text: 'Heading' }], handle: 'heading' }])
      const envelope = blocksEnvelope(payload)
      expect(envelope.format).toBe(DOCUMINT_BLOCKS_FORMAT)
      expect(envelope.version).toBe(DOCUMINT_BLOCKS_VERSION)
      expect(envelope.source).toEqual({ kind: 'documint' })
   })

   it('finds a block in a container column, and a container with its columns', () => {
      expect(payloadOf(fixtureSections(), 'inner-right').blocks[0].type).toBe('list')
      const container = payloadOf(fixtureSections(), 'container-1').blocks[0]
      expect(container.left?.[0].id).toBe('inner-left')
      expect(container.right?.[0].items?.[0].id).toBe('inner-item')
   })

   it('is null for an unknown id', () => {
      expect(buildBlocksPayload(fixtureSections(), 'missing')).toBeNull()
   })

   it('never writes a paragraph fragment, at the top or in a column', () => {
      const fragment = { charStart: 0, charEnd: 2, isTail: false }
      const sections: Section[] = [{ id: 's', title: '', collapsed: false, blocks: [
         { id: 'p', type: 'p', richText: [{ text: 'ab' }], paragraphFragment: fragment },
         { id: 'c', type: 'container', left: [{ id: 'inner', type: 'p', richText: [{ text: 'cd' }], paragraphFragment: fragment }], right: [] },
      ] }]
      expect(serializeBlocksPayload(payloadOf(sections, 'p'))).not.toContain('paragraphFragment')
      expect(serializeBlocksPayload(payloadOf(sections, 'c'))).not.toContain('paragraphFragment')
      expect(serializeBlocksPayload({ source: { kind: 'documint' }, blocks: sections[0].blocks })).not.toContain('paragraphFragment')
   })

   it('leaves the document it copies from byte for byte as it was', () => {
      const sections = fixtureSections()
      const body = { kind: 'documint' as const, sections, meta: { title: 'Doc', fields: [] }, docTheme: 'light' as const, docAccent: '#2563eb' }
      const before = serializeStandaloneMint(body)
      for (const block of sections.flatMap(section => section.blocks)) serializeBlocksPayload(payloadOf(sections, block.id))
      serializeBlocksPayload(payloadOf(sections, 'inner-left'))
      expect(serializeStandaloneMint(body)).toBe(before)
   })
})

describe('round trip', () => {
   it.each(everyBlockType().map((block): [string, Block] => [block.type, block]))('reads a %s block back as it was copied', (_type, block) => {
      const sections: Section[] = [{ id: 's', title: '', collapsed: false, blocks: [block] }]
      expect(read(payloadOf(sections, block.id)).blocks).toEqual([block])
   })

   it('keeps a sparse category color list sparse', () => {
      const graph = read(payloadOf(fixtureSections(), 'graph-1')).blocks[0].graph
      expect(graph?.data.categoryColors).toEqual([undefined, '#ff0000'])
      expect(graph?.data.categoryColors?.[0]).toBeUndefined()
   })
})
