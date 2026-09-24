import { describe, it, expect } from 'vitest'

import { isEmptyTypstDocument, typstHeadingTitles, typstPreviewSections, typstSearchText } from './text'
import { leafAsBlock, leafPatchFromBlockPatch } from './leafBlock'
import { buildTypstFixture, PNG_DATA_URL, PNG_KEY } from './fixtures'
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
         masters: [{ ...fixture.masters[0], header: undefined, footer: undefined, items: [] }],
         flow:    [{ kind: 'title', id: 't', text: ' ' }, { kind: 'block', id: 'p', type: 'p', richText: [] }],
      }
      expect(isEmptyTypstDocument(bare)).toBe(true)
      expect(isEmptyTypstDocument(withFlow(bare, [{ kind: 'block', id: 'hr', type: 'hr' }]))).toBe(false)
      expect(isEmptyTypstDocument(withFlow(bare, [{ kind: 'title', id: 't', text: 'Titre' }]))).toBe(false)
      expect(isEmptyTypstDocument(fixture)).toBe(false)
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
