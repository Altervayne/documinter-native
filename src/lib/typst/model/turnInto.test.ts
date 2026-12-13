import { describe, expect, it } from 'vitest'
import { buildTypstFixture } from './fixtures'
import { findNode } from './nodeIndex'
import { updateLeaf } from './operations'
import { turnLeafInto } from './turnInto'
import type { BlockNode, TypstDocument } from './types'

function leafOf(document: TypstDocument, id: string): BlockNode {
   return findNode(document, id)?.node as BlockNode
}

function counter(): () => string {
   let next = 0
   return () => `item-${(next += 1)}`
}

describe('turnLeafInto', () => {
   it('turns a paragraph into a heading and keeps its runs', () => {
      const document = buildTypstFixture()
      const before = leafOf(document, 'paragraph').richText
      const result = turnLeafInto(document, 'paragraph', 'heading', counter())
      expect(result.touched).toEqual(['paragraph'])
      expect(leafOf(result.document, 'paragraph')).toMatchObject({ type: 'h2', richText: before })
   })

   it('turns a text into a list of one item per line, and back', () => {
      const document = updateLeaf(buildTypstFixture(), 'paragraph', { richText: [{ text: 'one\n' }, { text: 'two', bold: true }] }).document
      const listed = turnLeafInto(document, 'paragraph', 'list', counter()).document
      expect(leafOf(listed, 'paragraph').type).toBe('list')
      expect(leafOf(listed, 'paragraph').items).toEqual([
         { id: 'item-1', richText: [{ text: 'one' }], children: [] },
         { id: 'item-2', richText: [{ text: 'two', bold: true }], children: [] },
      ])
      const back = turnLeafInto(listed, 'paragraph', 'paragraph', counter()).document
      expect(leafOf(back, 'paragraph')).toMatchObject({ type: 'p', richText: [{ text: 'one\n' }, { text: 'two', bold: true }] })
      expect(leafOf(back, 'paragraph').items).toBeUndefined()
   })

   it('gives a callout its starting style and takes it away again', () => {
      const callout = turnLeafInto(buildTypstFixture(), 'paragraph', 'callout', counter()).document
      expect(leafOf(callout, 'paragraph')).toMatchObject({ type: 'callout', style: 'info' })
      expect(leafOf(turnLeafInto(callout, 'paragraph', 'quote', counter()).document, 'paragraph').style).toBeUndefined()
   })

   it('refuses the kind the leaf already is, and a slot', () => {
      const document = buildTypstFixture()
      expect(turnLeafInto(document, 'paragraph', 'paragraph', counter()).touched).toEqual([])
      const slot = updateLeaf(document, 'paragraph', { slot: { label: 'Objet', placeholder: '' } }).document
      expect(turnLeafInto(slot, 'paragraph', 'heading', counter()).touched).toEqual([])
   })
})
