import { describe, expect, it } from 'vitest'

import { pageGeometryArguments } from './documintStyle'
import { emitTypstDocument } from './emitDocument'
import { flowDocument, testMaster, TEST_ENVELOPE } from './emitTestDocuments'
import { NAMED_PAPERS } from './paperCatalog'
import type { PageMaster } from './model/types'

const MARGIN = 'margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff")'

function paperArguments(overrides: Partial<PageMaster>): string {
   return pageGeometryArguments(testMaster(overrides), '#ffffff').replace(`, ${MARGIN}`, '')
}

describe('the paper of a page template in #set page', () => {
   it('names each Typst paper, flipped only when the shape is not the one Typst draws it in', () => {
      const emitted = Object.fromEntries(NAMED_PAPERS.map(paper => [paper, [
         paperArguments({ paper }),
         paperArguments({ paper, landscape: true }),
      ]]))
      expect(emitted).toEqual({
         'a3':                ['paper: "a3"', 'paper: "a3", flipped: true'],
         'a4':                ['paper: "a4"', 'paper: "a4", flipped: true'],
         'a5':                ['paper: "a5"', 'paper: "a5", flipped: true'],
         'a6':                ['paper: "a6"', 'paper: "a6", flipped: true'],
         'iso-b5':            ['paper: "iso-b5"', 'paper: "iso-b5", flipped: true'],
         'us-letter':         ['paper: "us-letter"', 'paper: "us-letter", flipped: true'],
         'us-legal':          ['paper: "us-legal"', 'paper: "us-legal", flipped: true'],
         'us-tabloid':        ['paper: "us-tabloid"', 'paper: "us-tabloid", flipped: true'],
         'us-executive':      ['paper: "us-executive"', 'paper: "us-executive", flipped: true'],
         'presentation-16-9': ['paper: "presentation-16-9", flipped: true', 'paper: "presentation-16-9"'],
         'presentation-4-3':  ['paper: "presentation-4-3", flipped: true', 'paper: "presentation-4-3"'],
         'dl':                ['width: 110mm, height: 220mm', 'width: 220mm, height: 110mm'],
         'iso-c5':            ['paper: "iso-c5"', 'paper: "iso-c5", flipped: true'],
         'eu-business-card':  ['paper: "eu-business-card", flipped: true', 'paper: "eu-business-card"'],
      })
   })

   it('writes a custom paper as its width and height', () => {
      expect(paperArguments({ paper: { width: 170, height: 240 } })).toBe('width: 170mm, height: 240mm')
      expect(paperArguments({ paper: { width: 184.15, height: 20 } })).toBe('width: 184.15mm, height: 20mm')
   })

   it('keeps the margins, the fill and the flip where the page rule has always had them', () => {
      expect(pageGeometryArguments(testMaster({ paper: 'iso-c5', landscape: true }), '#ffffff'))
         .toBe(`paper: "iso-c5", ${MARGIN}, flipped: true`)
      expect(pageGeometryArguments(testMaster({ paper: 'dl', landscape: true }), '#ffffff'))
         .toBe(`width: 220mm, height: 110mm, ${MARGIN}`)
   })

   it('sets each master of a document on its own paper', () => {
      const masters = [testMaster({ paper: 'presentation-16-9', landscape: true }), testMaster({ id: 'card', paper: { width: 90, height: 50 } })]
      const flow = [{ kind: 'break' as const, id: 'switch', break: 'page' as const, master: 'card' }]
      const main = emitTypstDocument(flowDocument(flow, { masters }), TEST_ENVELOPE, { layout: 'standalone' }).main
      expect(main).toContain('#set page(paper: "presentation-16-9", margin:')
      expect(main).toContain('#set page(width: 90mm, height: 50mm, margin:')
   })
})
