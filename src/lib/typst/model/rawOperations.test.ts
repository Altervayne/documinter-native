import { describe, expect, it } from 'vitest'

import { flowDocument, leaf } from '../emitTestDocuments'
import { canReplaceRawPageBreak, rawPageBreakRefusal, replaceRawPageBreak } from './rawOperations'
import type { FlowNode, PlacedNode, TypstDocument } from './types'

const placed: PlacedNode = {
   kind: 'placed', id: 'sticker', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, width: { unit: 'mm', value: 40 },
   body: [leaf('stickerText', 'p', { richText: [{ text: 'Hall 3' }] })],
}

function documentWith(source: string, extra: FlowNode[] = []): TypstDocument {
   return flowDocument([
      leaf('head', 'p', { richText: [{ text: 'Before' }] }),
      ...extra,
      { kind: 'raw', id: 'raw', source },
      leaf('tail', 'p', { richText: [{ text: 'After' }] }),
   ])
}

function newId(): () => string {
   let next = 0
   return () => `break-${next++}`
}

function flowIds(document: TypstDocument): string[] {
   return document.flow.map(node => node.id)
}

function sourceOf(document: TypstDocument): string {
   const raw = document.flow.find(node => node.id === 'raw')
   return raw?.kind === 'raw' ? raw.source : ''
}

describe('replaceRawPageBreak', () => {
   it('puts a Page break block before the raw node when only blank text came before the call', () => {
      const result = replaceRawPageBreak(documentWith('#pagebreak()\n#rect()'), 'raw', newId())
      expect(flowIds(result.document)).toEqual(['head', 'break-0', 'raw', 'tail'])
      expect(result.document.flow[1]).toEqual({ kind: 'break', id: 'break-0', break: 'page' })
      expect(sourceOf(result.document)).toBe('#rect()')
      expect(result.touched).toEqual(['raw', 'break-0'])
   })

   it('puts it after the raw node when only blank text came after the call', () => {
      const result = replaceRawPageBreak(documentWith('#rect()\n#pagebreak()\n'), 'raw', newId())
      expect(flowIds(result.document)).toEqual(['head', 'raw', 'break-0', 'tail'])
      expect(sourceOf(result.document)).toBe('#rect()\n')
   })

   it('replaces the raw node when the source was the call alone', () => {
      const result = replaceRawPageBreak(documentWith('#pagebreak()'), 'raw', newId())
      expect(flowIds(result.document)).toEqual(['head', 'break-0', 'tail'])
   })

   it('lands before the placed items anchored to the raw node, which stay with it', () => {
      const result = replaceRawPageBreak(documentWith('#pagebreak()\n#rect()', [placed]), 'raw', newId())
      expect(flowIds(result.document)).toEqual(['head', 'break-0', 'sticker', 'raw', 'tail'])
   })

   it('is refused with code on both sides of the call', () => {
      const document = documentWith('#rect()\n#pagebreak()\n#circle()')
      expect(replaceRawPageBreak(document, 'raw', newId())).toEqual({ document, touched: [] })
      expect(canReplaceRawPageBreak(document, 'raw')).toBe(false)
   })

   it('is refused when the call alone would replace a node that carries anchored items', () => {
      const document = documentWith('#pagebreak()', [placed])
      expect(replaceRawPageBreak(document, 'raw', newId()).document).toBe(document)
   })

   it('is refused when the break would open the flow', () => {
      const document = flowDocument([{ kind: 'raw', id: 'raw', source: '#pagebreak()\n#rect()' }, leaf('tail', 'p', { richText: [{ text: 'After' }] })])
      expect(replaceRawPageBreak(document, 'raw', newId()).document).toBe(document)
   })

   it('is refused for a node that is not raw, one that is missing, and a raw node inside a container', () => {
      const document = documentWith('#pagebreak()\n#rect()')
      expect(replaceRawPageBreak(document, 'head', newId()).document).toBe(document)
      expect(replaceRawPageBreak(document, 'nobody', newId()).document).toBe(document)
      const nested = flowDocument([{
         kind: 'columns', id: 'columns', count: 2,
         body: [{ kind: 'raw', id: 'raw', source: '#pagebreak()\n#rect()' }],
      } as FlowNode])
      expect(replaceRawPageBreak(nested, 'raw', newId()).document).toBe(nested)
   })

   it('offers the action when the page would stay the same', () => {
      expect(canReplaceRawPageBreak(documentWith('#pagebreak()\n#rect()'), 'raw')).toBe(true)
   })
})

describe('rawPageBreakRefusal', () => {
   it('is null when the call can move out', () => {
      expect(rawPageBreakRefusal(documentWith('#pagebreak()\n#rect()'), 'raw')).toBeNull()
   })

   it('names code on both sides of the call as the reason', () => {
      expect(rawPageBreakRefusal(documentWith('#rect()\n#pagebreak()\n#circle()'), 'raw')).toBe('codeOnBothSides')
   })

   it('says other for any other refusal: a call with arguments, anchored items, a missing node', () => {
      expect(rawPageBreakRefusal(documentWith('#pagebreak(weak: true)\n#rect()'), 'raw')).toBe('other')
      expect(rawPageBreakRefusal(documentWith('#pagebreak()', [placed]), 'raw')).toBe('other')
      expect(rawPageBreakRefusal(documentWith('#rect()'), 'nobody')).toBe('other')
   })
})
