import { describe, expect, it } from 'vitest'
import { buildTypstFixture } from './fixtures'
import { findNode } from './nodeIndex'
import { updateLeaf } from './operations'
import { turnedCaretOf, turnLeafInto } from './turnInto'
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

describe('turnedCaretOf', () => {
   it('keeps the caret on its line and at its place in it into a list and back', () => {
      const document = updateLeaf(buildTypstFixture(), 'paragraph', { richText: [{ text: 'one\ntwo' }] }).document
      const listed = turnLeafInto(document, 'paragraph', 'list', counter()).document
      const intoFirst = turnedCaretOf(leafOf(document, 'paragraph'), leafOf(listed, 'paragraph'), { field: { kind: 'richText' }, offset: 2 })
      expect(intoFirst).toEqual({ field: { kind: 'listItem', itemId: 'item-1' }, offset: 2 })
      const intoSecond = turnedCaretOf(leafOf(document, 'paragraph'), leafOf(listed, 'paragraph'), { field: { kind: 'richText' }, offset: 5 })
      expect(intoSecond).toEqual({ field: { kind: 'listItem', itemId: 'item-2' }, offset: 1 })
      const back = turnLeafInto(listed, 'paragraph', 'paragraph', counter()).document
      expect(turnedCaretOf(leafOf(listed, 'paragraph'), leafOf(back, 'paragraph'), { field: { kind: 'listItem', itemId: 'item-2' }, offset: 1 })).toEqual({ field: { kind: 'richText' }, offset: 5 })
   })

   it('keeps the offset in a text that stays a text, and sends a quote\'s source caret to the end of the text', () => {
      const document = updateLeaf(buildTypstFixture(), 'paragraph', { richText: [{ text: 'Dit' }] }).document
      const heading = turnLeafInto(document, 'paragraph', 'heading', counter()).document
      expect(turnedCaretOf(leafOf(document, 'paragraph'), leafOf(heading, 'paragraph'), { field: { kind: 'richText' }, offset: 2 })).toEqual({ field: { kind: 'richText' }, offset: 2 })
      const quote = updateLeaf(turnLeafInto(document, 'paragraph', 'quote', counter()).document, 'paragraph', { richAttribution: [{ text: 'Camus' }] }).document
      const listed = turnLeafInto(quote, 'paragraph', 'list', counter()).document
      expect(turnedCaretOf(leafOf(quote, 'paragraph'), leafOf(listed, 'paragraph'), { field: { kind: 'attribution' }, offset: 1 })).toEqual({ field: { kind: 'listItem', itemId: 'item-1' }, offset: 3 })
   })
})
