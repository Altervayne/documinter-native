import { describe, it, expect } from 'vitest'

import { isEmptyTypstDocument, typstHeadingTitles, typstPreviewSections, typstSearchText } from './text'
import { leafAsBlock, leafPatchFromBlockPatch } from './leafBlock'
import { buildPressFixture, buildTypstFixture, PNG_DATA_URL, PNG_KEY } from './fixtures'
import type { BlockNode, TypstDocument } from './types'

function withFlow(document: TypstDocument, flow: TypstDocument['flow']): TypstDocument {
   return { ...document, flow }
}

describe('Typst document text', () => {
   it('collects every text: flow, cells, masters, slots, raw source and the title', () => {
      const text = typstSearchText(buildTypstFixture())
      for (const part of ['Bonjour', 'monde', 'Droite', 'En-tête', 'Pied', 'Brouillon', 'Première', '#lorem(5)', 'Tableau', 'A1']) {
         expect(text).toContain(part)
      }
   })

   it('reads the level-1 headings of the main flow, a heading inside a cell included', () => {
      const fixture = buildTypstFixture()
      const nested: BlockNode = { kind: 'block', id: 'nested-heading', type: 'h2', richText: [{ text: 'Inside' }] }
      const withNested = withFlow(fixture, [...fixture.flow, { kind: 'grid', id: 'g2', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'c', body: [nested] }] }])
      expect(typstHeadingTitles(withNested)).toEqual(['Section', 'Inside'])
   })

   it('groups the preview under its headings, leaves before the first heading untitled', () => {
      const fixture = buildTypstFixture()
      const intro: BlockNode = { kind: 'block', id: 'intro', type: 'p', richText: [{ text: 'Intro' }] }
      const sections = typstPreviewSections(withFlow(fixture, [intro, ...fixture.flow]))
      expect(sections.map(section => section.title)).toEqual(['', 'Section'])
      expect(sections[0].blocks.map(block => block.id)).toEqual(['intro'])
      expect(sections[1].blocks.length).toBeLessThanOrEqual(8)
   })

   it('is empty only while every node is an empty title or an empty text leaf', () => {
      const fixture = buildTypstFixture()
      const bare: TypstDocument = {
         ...fixture,
         masters: [{ ...fixture.masters[0], header: undefined, footer: undefined, items: [], following: undefined }],
         flow:    [{ kind: 'title', id: 't', richText: [{ text: ' ' }] }, { kind: 'block', id: 'p', type: 'p', richText: [] }],
      }
      expect(isEmptyTypstDocument(bare)).toBe(true)
      expect(isEmptyTypstDocument(withFlow(bare, [{ kind: 'block', id: 'hr', type: 'hr' }]))).toBe(false)
      expect(isEmptyTypstDocument(withFlow(bare, [{ kind: 'title', id: 't', richText: [{ text: 'Titre' }] }]))).toBe(false)
      expect(isEmptyTypstDocument(fixture)).toBe(false)
   })

   it('reads both texts of a quote, and holds a quote empty only while both are blank', () => {
      const fixture = buildTypstFixture()
      const bare: TypstDocument = { ...fixture, masters: [{ ...fixture.masters[0], header: undefined, footer: undefined, items: [], following: undefined }] }
      const quote: BlockNode = { kind: 'block', id: 'quote', type: 'quote', richText: [{ text: 'Passage' }], richAttribution: [{ text: 'Author' }] }
      expect(typstSearchText(withFlow(bare, [quote]))).toBe('Passage Author')
      expect(isEmptyTypstDocument(withFlow(bare, [{ ...quote, richText: [], richAttribution: [{ text: ' ' }] }]))).toBe(true)
      expect(isEmptyTypstDocument(withFlow(bare, [{ ...quote, richText: [] }]))).toBe(false)
   })
})

describe('a leaf as the block editors see it', () => {
   const image: BlockNode = { kind: 'block', id: 'img', type: 'image', asset: PNG_KEY, alt: 'Logo' }

   it('resolves an image leaf to its bytes, and to nothing when they are missing', () => {
      const block = leafAsBlock(image, { [PNG_KEY]: { src: PNG_DATA_URL } })
      expect(block).toEqual({ id: 'img', type: 'image', alt: 'Logo', src: PNG_DATA_URL })
      expect(leafAsBlock(image, {}).src).toBe('')
      expect('src' in leafAsBlock({ kind: 'block', id: 'p', type: 'p' }, {})).toBe(false)
   })

   it('turns an editor patch back into a leaf patch, a new image left for the caller to key', () => {
      expect(leafPatchFromBlockPatch({ richText: [{ text: 'x' }], left: [], ratio: 0.5 })).toEqual({ patch: { richText: [{ text: 'x' }] }, source: null })
      expect(leafPatchFromBlockPatch({ src: '', alt: '' })).toEqual({ patch: { alt: '', asset: undefined }, source: null })
      expect(leafPatchFromBlockPatch({ src: PNG_DATA_URL, imageMarkup: { width: 1, height: 1, elements: [] } }))
         .toEqual({ patch: { imageMarkup: { width: 1, height: 1, elements: [] } }, source: PNG_DATA_URL })
   })
})

describe('chips in the text the binder reads', () => {
   it('reads a chip as its label in braces, its path when it has none, never as U+FFFC', () => {
      const document = buildPressFixture()
      const text = typstSearchText(document)
      expect(text).toContain('Client : {client.name}, {client.city}')
      expect(text).toContain('Facture {Invoice number}')
      expect(text).toContain('{items[].#}')
      expect(text).not.toContain('\ufffc')
      expect(typstPreviewSections(document)[0].blocks[0]).toMatchObject({ richText: [{ text: 'Client : ' }, { text: '{client.name}', bold: true }, { text: ', ' }, { text: '{client.city}' }] })
   })

   it('counts a document with a data layer as worth keeping, and keeps bindings out of the block editors', () => {
      const document = buildPressFixture()
      expect(isEmptyTypstDocument({ ...document, flow: [], masters: [{ ...document.masters[0], footer: [] }] })).toBe(false)
      const table = document.flow[2] as BlockNode
      const block = leafAsBlock(table, {})
      expect('rowBindings' in block || 'columnAlign' in block).toBe(false)
      expect(block.richRows).toBe(table.richRows)
   })
})
