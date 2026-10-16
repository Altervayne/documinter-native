import { describe, expect, it } from 'vitest'

import { emitTypstDocument, previewEmitOptions } from './emitDocument'
import { flowDocument, leaf } from './emitTestDocuments'
import { FIELD_CHIP_TEXT } from '../inline'
import type { QuarantinedNode } from './emitBlock'
import type { BlockNode, DataField, DataSample, TypstDocument } from './model/types'

// A node held out of the page is written from its last good version, which can read the data in ways the document
// no longer does (a color bound, an image bound, a chip printing a date). Its helpers are defined all the same, or
// the page calls one that does not exist and the compile stops.

const FIELDS: DataField[] = [
   { key: 'fair', type: 'object', fields: [{ key: 'accent', type: 'color' }, { key: 'poster', type: 'image' }, { key: 'opens', type: 'date' }] },
]
const SAMPLES: DataSample[] = [{ id: 's', name: 'Sample', json: '{"fair":{"accent":"#1c71d8","poster":"samples/poster.png","opens":"2026-05-09"}}' }]

function documentHolding(held: BlockNode): { document: TypstDocument; quarantine: ReadonlyMap<string, QuarantinedNode> } {
   const document: TypstDocument = {
      ...flowDocument([leaf('held', 'p', { richText: [{ text: 'Plain' }] })]),
      press: { fields: FIELDS, samples: SAMPLES, activeSample: 's' },
   }
   return { document, quarantine: new Map<string, QuarantinedNode>([['held', { kind: 'lastGood', node: held }]]) }
}

function emittedText(document: TypstDocument, quarantine?: ReadonlyMap<string, QuarantinedNode>): string {
   const written = emitTypstDocument(document, { title: 'Sheet', docTheme: 'light', docAccent: '#2dcea8' }, previewEmitOptions(() => null, quarantine))
   return [written.main, ...written.sideFiles.map(file => file.text)].join('\n')
}

describe('the helpers a quarantined node needs', () => {
   it('defines the color helper for a last good version that reads a color', () => {
      const held = leaf('held', 'callout', { richText: [{ text: 'Offer' }], from: { calloutColor: 'fair.accent' } })
      const { document, quarantine } = documentHolding(held)
      const text = emittedText(document, quarantine)
      expect(text).toContain('color-at(')
      expect(text).toContain('#let color-at(')
      // A control: the same document with the node written as it is now needs no color helper.
      expect(emittedText(document)).not.toContain('#let color-at(')
   })

   it('defines the image helper for a last good version that reads an image', () => {
      const held = leaf('held', 'image', { from: { image: 'fair.poster' } })
      const { document, quarantine } = documentHolding(held)
      const text = emittedText(document, quarantine)
      expect(text).toContain('#let data-image(')
      expect(emittedText(document)).not.toContain('#let data-image(')
   })

   it('defines the date format for a last good version that prints a date chip', () => {
      const held = leaf('held', 'p', { richText: [{ text: FIELD_CHIP_TEXT, field: 'fair.opens' }] })
      const { document, quarantine } = documentHolding(held)
      expect(emittedText(document, quarantine)).toContain('format-date')
      expect(emittedText(document)).not.toContain('format-date')
   })
})
