import { describe, expect, it } from 'vitest'

import { neighbourAfterRemoval, nextBlockId, parentBlockId, previousBlockId } from './order'
import type { Block, Section } from '../../types'

const paragraph = (id: string): Block => ({ id, type: 'p', richText: [{ text: id }] })
const container = (id: string, left: string[], right: string[]): Block =>
   ({ id, type: 'container', ratio: 0.5, left: left.map(paragraph), right: right.map(paragraph) })
const section = (id: string, blocks: Block[]): Section => ({ id, title: id, collapsed: false, blocks })

// s1: a, box (left l1 l2, right r1), b | s2: empty | s3: c | s4: d
const SECTIONS: Section[] = [
   section('s1', [paragraph('a'), container('box', ['l1', 'l2'], ['r1']), paragraph('b')]),
   section('s2', []),
   section('s3', [paragraph('c')]),
   section('s4', [paragraph('d')]),
]

describe('nextBlockId and previousBlockId', () => {
   it('walk the top level through sections and skip an empty section', () => {
      expect(nextBlockId(SECTIONS, 'a')).toBe('box')
      expect(nextBlockId(SECTIONS, 'b')).toBe('c')
      expect(nextBlockId(SECTIONS, 'c')).toBe('d')
      expect(previousBlockId(SECTIONS, 'c')).toBe('b')
      expect(previousBlockId(SECTIONS, 'd')).toBe('c')
      expect(previousBlockId(SECTIONS, 'box')).toBe('a')
   })

   it('treat a container as one block', () => {
      expect(nextBlockId(SECTIONS, 'box')).toBe('b')
      expect(previousBlockId(SECTIONS, 'b')).toBe('box')
   })

   it('stop at the ends of the document', () => {
      expect(previousBlockId(SECTIONS, 'a')).toBeNull()
      expect(nextBlockId(SECTIONS, 'd')).toBeNull()
   })

   it('keep a column block in its column', () => {
      expect(nextBlockId(SECTIONS, 'l1')).toBe('l2')
      expect(previousBlockId(SECTIONS, 'l2')).toBe('l1')
      expect(nextBlockId(SECTIONS, 'l2')).toBeNull()
      expect(previousBlockId(SECTIONS, 'l1')).toBeNull()
      expect(nextBlockId(SECTIONS, 'r1')).toBeNull()
      expect(previousBlockId(SECTIONS, 'r1')).toBeNull()
   })

   it('answer null for an unknown id and for a document with no blocks', () => {
      expect(nextBlockId(SECTIONS, 'nope')).toBeNull()
      expect(previousBlockId(SECTIONS, 'nope')).toBeNull()
      expect(nextBlockId([section('empty', [])], 'a')).toBeNull()
      expect(nextBlockId([], 'a')).toBeNull()
   })

   it('read a container with one column absent', () => {
      const lopsided = [section('s', [{ id: 'box', type: 'container', ratio: 0.5, left: [paragraph('l1')] }, paragraph('after')])]
      expect(nextBlockId(lopsided, 'l1')).toBeNull()
      expect(nextBlockId(lopsided, 'box')).toBe('after')
   })
})

describe('parentBlockId', () => {
   it('names the container of a column block, left or right', () => {
      expect(parentBlockId(SECTIONS, 'l2')).toBe('box')
      expect(parentBlockId(SECTIONS, 'r1')).toBe('box')
   })

   it('is null for a top-level block, a container and an unknown id', () => {
      expect(parentBlockId(SECTIONS, 'a')).toBeNull()
      expect(parentBlockId(SECTIONS, 'box')).toBeNull()
      expect(parentBlockId(SECTIONS, 'nope')).toBeNull()
   })
})

describe('neighbourAfterRemoval', () => {
   it('prefers the next block, across a section boundary too', () => {
      expect(neighbourAfterRemoval(SECTIONS, 'a')).toBe('box')
      expect(neighbourAfterRemoval(SECTIONS, 'b')).toBe('c')
   })

   it('falls back to the previous block at the end', () => {
      expect(neighbourAfterRemoval(SECTIONS, 'd')).toBe('c')
      expect(neighbourAfterRemoval(SECTIONS, 'l2')).toBe('l1')
   })

   it('is null when nothing else is left at the level', () => {
      expect(neighbourAfterRemoval(SECTIONS, 'r1')).toBeNull()
      expect(neighbourAfterRemoval([section('s', [paragraph('only')])], 'only')).toBeNull()
      expect(neighbourAfterRemoval(SECTIONS, 'nope')).toBeNull()
   })
})
