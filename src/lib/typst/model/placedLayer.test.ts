import { describe, expect, it } from 'vitest'

import { buildTypstFixture } from './fixtures'
import { outermostPlacedOf, placedPaintLayer, placedTakesLayer } from './placedLayer'

import type { FlowNode, PlacedNode, TypstDocument } from './types'

const origin = { dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 } } as const

function paragraph(id: string): FlowNode {
   return { kind: 'block', id, type: 'p', richText: [{ text: id }] }
}

/** A behind flow item holding a flow item, a page item behind the text, and a flow item in a header. */
function layered(): TypstDocument {
   const fixture = buildTypstFixture()
   const inner: PlacedNode = { kind: 'placed', id: 'inner', ...origin, body: [paragraph('inner-text')] }
   const outer: PlacedNode = { kind: 'placed', id: 'outer', ...origin, layer: 'background', body: [inner, paragraph('outer-text')] }
   const inHeader: PlacedNode = { kind: 'placed', id: 'in-header', ...origin, layer: 'background', body: [paragraph('header-item-text')] }
   const master = { ...fixture.masters[0], header: [inHeader, paragraph('header-text')] }
   return { ...fixture, masters: [master, ...fixture.masters.slice(1)], flow: [outer, paragraph('anchor')] }
}

describe('placed layers', () => {
   it('takes a layer on a page item and on a flow item of the main flow only', () => {
      const document = layered()
      expect(placedTakesLayer(document, 'outer')).toBe(true)
      expect(placedTakesLayer(document, 'stamp')).toBe(true)
      expect(placedTakesLayer(document, 'inner')).toBe(false)
      expect(placedTakesLayer(document, 'in-header')).toBe(false)
      expect(placedTakesLayer(document, 'anchor')).toBe(false)
   })

   it('paints what a placed item holds on its outermost item\'s layer, and a band\'s item in front', () => {
      const document = layered()
      expect(outermostPlacedOf(document, 'inner-text')?.id).toBe('outer')
      expect(outermostPlacedOf(document, 'anchor')).toBeNull()
      expect(['outer', 'inner', 'inner-text', 'stamp-text'].map(id => placedPaintLayer(document, id))).toEqual(['background', 'background', 'background', 'background'])
      expect(['in-header', 'header-item-text', 'anchor'].map(id => placedPaintLayer(document, id))).toEqual(['foreground', 'foreground', 'foreground'])
   })
})
