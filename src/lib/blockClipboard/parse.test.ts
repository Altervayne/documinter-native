import { describe, expect, it } from 'vitest'

import { blockOfType } from './fixtures'
import { parseBlocksEnvelope, parseBlocksText } from './parse'
import { blocksEnvelope, DOCUMINT_BLOCKS_MAX_CHARS } from './payload'

// The strict reader: clipboard text is hostile, and anything off refuses the whole payload.

/** The envelope a copy writes, with `blocks` as they are given, unchecked. */
function envelopeOf(...blocks: unknown[]): Record<string, unknown> {
   const envelope = JSON.parse(JSON.stringify(blocksEnvelope({ source: { kind: 'documint' }, blocks: [] }))) as Record<string, unknown>
   return { ...envelope, blocks: JSON.parse(JSON.stringify(blocks)) as unknown }
}

function statusOf(raw: unknown): string {
   return parseBlocksEnvelope(raw).status
}

/** The path the reader names for a refused block. */
function faultOf(block: unknown): string | null {
   const result = parseBlocksEnvelope(envelopeOf(block))
   return result.status === 'malformed' ? result.path : null
}

describe('parseBlocksText', () => {
   it('refuses text that is not JSON', () => {
      expect(parseBlocksText('not json').status).toBe('malformed')
      expect(parseBlocksText('').status).toBe('malformed')
   })

   it('refuses text over the cap before parsing it', () => {
      expect(parseBlocksText(' '.repeat(DOCUMINT_BLOCKS_MAX_CHARS + 1))).toEqual({ status: 'tooLarge' })
   })

   it('refuses a payload nested past what the reader can walk', () => {
      let items = '[]'
      for (let depth = 0; depth < 20000; depth += 1) items = `[{"id":"i","children":${items}}]`
      const text = `{"format":"documinter.documint-blocks","version":1,"source":{"kind":"documint"},"blocks":[{"id":"l","type":"list","items":${items}}]}`
      expect(parseBlocksText(text).status).toBe('malformed')
   })
})

describe('the envelope', () => {
   it('refuses another format, a Typst envelope included', () => {
      expect(statusOf({ ...envelopeOf(blockOfType('p')), format: 'documinter.typst-nodes' })).toBe('malformed')
      expect(statusOf([])).toBe('malformed')
      expect(statusOf(null)).toBe('malformed')
   })

   it('reports a newer version as newer, and refuses a version it does not know', () => {
      expect(parseBlocksEnvelope({ ...envelopeOf(blockOfType('p')), version: 2 })).toEqual({ status: 'newer', version: 2 })
      expect(statusOf({ ...envelopeOf(blockOfType('p')), version: 0 })).toBe('malformed')
      expect(statusOf({ ...envelopeOf(blockOfType('p')), version: '1' })).toBe('malformed')
   })

   it('refuses an unknown key, another source and an empty block list', () => {
      expect(statusOf({ ...envelopeOf(blockOfType('p')), extra: true })).toBe('malformed')
      expect(statusOf({ ...envelopeOf(blockOfType('p')), source: { kind: 'typst' } })).toBe('malformed')
      expect(statusOf(envelopeOf())).toBe('malformed')
   })
})

describe('blocks', () => {
   it('refuses an unknown type, and a level-1 heading', () => {
      expect(faultOf({ id: 'b', type: 'video' })).toBe('clipboard.blocks[0].type')
      expect(faultOf({ id: 'b', type: 'h2', richText: [] })).toBe('clipboard.blocks[0].type')
   })

   it('refuses a block without an id, with an unknown key, or with a page fragment', () => {
      expect(faultOf({ type: 'p' })).toBe('clipboard.blocks[0].id')
      expect(faultOf({ id: 'b', type: 'p', onclick: 'x' })).toBe('clipboard.blocks[0].onclick')
      expect(statusOf(JSON.parse('{"format":"documinter.documint-blocks","version":1,"source":{"kind":"documint"},"blocks":[{"id":"b","type":"p","__proto__":{}}]}'))).toBe('malformed')
      expect(faultOf({ id: 'b', type: 'p', paragraphFragment: { charStart: 0, charEnd: 1, isTail: false } })).toBe('clipboard.blocks[0].paragraphFragment')
   })

   it('refuses fields of the wrong type', () => {
      expect(faultOf({ id: 'b', type: 'p', richText: 'text' })).toBe('clipboard.blocks[0].richText')
      expect(faultOf({ id: 'b', type: 'p', richText: [{ text: 1 }] })).toBe('clipboard.blocks[0].richText[0].text')
      expect(faultOf({ id: 'b', type: 'p', richText: [{ text: 'a', bold: 'yes' }] })).toBe('clipboard.blocks[0].richText[0].bold')
      expect(faultOf({ id: 'b', type: 'p', richText: [{ text: 'a', field: 'client.name' }] })).toBe('clipboard.blocks[0].richText[0].field')
      expect(faultOf({ id: 'b', type: 'code', code: 'x', lang: 'cobol' })).toBe('clipboard.blocks[0].lang')
      expect(faultOf({ id: 'b', type: 'callout', style: 'loud' })).toBe('clipboard.blocks[0].style')
      expect(faultOf({ id: 'b', type: 'image', imageHeight: '100px' })).toBe('clipboard.blocks[0].imageHeight')
      expect(faultOf({ id: 'b', type: 'p', keepTogether: false })).toBe('clipboard.blocks[0].keepTogether')
      expect(faultOf({ id: 'b', type: 'list', items: [{ id: 'i', children: 'none' }] })).toBe('clipboard.blocks[0].items[0].children')
      expect(faultOf({ id: 'b', type: 'list', listMarker: 'star' })).toBe('clipboard.blocks[0].listMarker')
      expect(faultOf({ id: 'b', type: 'table', richRows: [['cell']] })).toBe('clipboard.blocks[0].richRows[0][0]')
   })

   it('refuses a field on a block type that does not hold it', () => {
      expect(faultOf({ id: 'b', type: 'p', richAttribution: [] })).toBe('clipboard.blocks[0].richAttribution')
      expect(faultOf({ id: 'b', type: 'p', src: 'data:image/png;base64,AA' })).toBe('clipboard.blocks[0].src')
      expect(faultOf({ id: 'b', type: 'p', left: [] })).toBe('clipboard.blocks[0].left')
   })

   it('checks an image source as a string, and leaves its bytes to the image check', () => {
      expect(faultOf({ id: 'b', type: 'image', src: { href: 'x' } })).toBe('clipboard.blocks[0].src')
      expect(faultOf({ id: 'b', type: 'image', src: '"><script>alert(1)</script>' })).toBeNull()
   })

   it('refuses a container in a column', () => {
      const nested = { id: 'outer', type: 'container', left: [{ id: 'inner', type: 'container', left: [], right: [] }], right: [] }
      expect(faultOf(nested)).toBe('clipboard.blocks[0].left[0].type')
   })

   it('refuses a malformed inner block', () => {
      expect(faultOf({ id: 'outer', type: 'container', left: [], right: [{ id: 'inner', type: 'p', richText: [{}] }] })).toBe('clipboard.blocks[0].right[0].richText[0].text')
   })

   it('refuses a malformed graph, diagram and markup overlay', () => {
      const graph = blockOfType('graph')
      expect(faultOf({ ...graph, graph: { ...graph.graph, type: 'radar' } })).toBe('clipboard.blocks[0].graph.type')
      expect(faultOf({ ...graph, graph: { ...graph.graph, data: { labels: 'A', series: [] } } })).toBe('clipboard.blocks[0].graph.data.labels')
      expect(faultOf({ ...graph, graph: { ...graph.graph, data: { labels: [], series: [{ name: 's', values: ['1'] }] } } })).toBe('clipboard.blocks[0].graph.data.series[0].values[0]')
      expect(faultOf({ ...graph, graph: { ...graph.graph, source: { handle: '' } } })).toBe('clipboard.blocks[0].graph.source.handle')
      const diagram = blockOfType('diagram')
      const node = diagram.diagram?.nodes[0]
      expect(faultOf({ ...diagram, diagram: { ...diagram.diagram, nodes: [{ ...node, shape: 'cloud' }] } })).toBe('clipboard.blocks[0].diagram.nodes[0].shape')
      expect(faultOf({ ...diagram, diagram: { ...diagram.diagram, nodes: [{ ...node, x: 'left' }] } })).toBe('clipboard.blocks[0].diagram.nodes[0].x')
      const image = blockOfType('image')
      const markup = image.imageMarkup
      expect(faultOf({ ...image, imageMarkup: { ...markup, elements: [{ id: 'm', kind: 'laser' }] } })).toBe('clipboard.blocks[0].imageMarkup.elements[0].kind')
      expect(faultOf({ ...image, imageMarkup: { ...markup, elements: [{ id: 'm', kind: 'rect', x: 0, y: 0, w: 1 }] } })).toBe('clipboard.blocks[0].imageMarkup.elements[0].h')
      expect(faultOf({ ...image, imageMarkup: { ...markup, elements: [{ id: 'm', kind: 'text', x: 0, y: 0 }] } })).toBe('clipboard.blocks[0].imageMarkup.elements[0].text')
      expect(faultOf({ ...image, imageMarkup: { ...markup, elements: [{ id: 'm', kind: 'line', x1: 0, y1: 0, x2: 1, y2: 1, text: 'x' }] } })).toBe('clipboard.blocks[0].imageMarkup.elements[0].text')
   })
})
