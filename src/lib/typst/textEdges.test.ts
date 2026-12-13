import { describe, expect, it } from 'vitest'

import { emitPreviewBundle, isSameBundle, patchPreviewBundle } from './bundlePatch'
import { emitTypstDocument, previewEmitOptions } from './emitDocument'
import { findNode } from './model/nodeIndex'
import { editText } from './model/textEdits'
import { joinWithNext, joinWithPrevious, splitTextField } from './model/textStructure'
import { isTypableField, typableFieldsOf } from './typableFields'
import { buildBandsDocument, cellsEnvelope } from './typingFixtures'
import type { FlowNode, PlacedNode, TypstDocument } from './model/types'

// Text in the page template, grid cells and page items: what types, where a join stops, what a typed edit leaves
// alone, and that a typed key patches the bundle as the whole emit would.

const BODY = { kind: 'richText' } as const
const IDS = { node: 'new-node', list: 'new-list', item: 'new-item' }
const newId = (): string => 'fresh-range'
const resolver = (): string | null => null

function paragraph(id: string, words: string): FlowNode {
   return { kind: 'block', id, type: 'p', richText: words === '' ? [] : [{ text: words }] }
}

/** The bands fixture with a second paragraph after the first of the first grid cell, the header and the note frame. */
function withNeighbours(): TypstDocument {
   const document = buildBandsDocument()
   const flow = document.flow.map(node => {
      if (node.kind === 'grid') return { ...node, cells: node.cells.map(cell => (cell.id === 'cell-filled' ? { ...cell, body: [...cell.body, paragraph('cell-more', 'Deux')] } : cell)) }
      if (node.kind === 'placed') return { ...node, body: [...node.body, paragraph('note-more', 'Trois')] }
      return node
   })
   const [master, ...rest] = document.masters
   return { ...document, flow, masters: [{ ...master, header: [...(master.header ?? []), paragraph('head-more', 'Sous-titre')] }, ...rest] }
}

describe('what types in each mode', () => {
   it('types grid cell text, a page item\'s and a flow item\'s in content mode, never the bands', () => {
      const document = buildBandsDocument()
      for (const nodeId of ['cell-text', 'cell-blank', 'note-text', 'note-blank', 'stamp-text']) expect(typableFieldsOf(document, nodeId, 'content'), nodeId).toEqual([BODY])
      for (const nodeId of ['running-head', 'first-head', 'footer-text', 'footer-blank']) expect(typableFieldsOf(document, nodeId, 'content'), nodeId).toEqual([])
   })

   it('types band text, the page item\'s and the footer grid\'s in template mode, never the flow', () => {
      const document = buildBandsDocument()
      for (const nodeId of ['running-head', 'first-head', 'footer-text', 'footer-blank', 'stamp-text']) expect(isTypableField(document, nodeId, BODY, 'template'), nodeId).toBe(true)
      for (const nodeId of ['cell-text', 'note-text', 'closing', 'title']) expect(typableFieldsOf(document, nodeId, 'template'), nodeId).toEqual([])
   })

   it('leaves a locked page item to its window in content mode and types it in template mode', () => {
      const document = buildBandsDocument()
      const [master, ...rest] = document.masters
      const locked = { ...document, masters: [{ ...master, items: master.items.map((item): PlacedNode => ({ ...item, lock: 'locked' })) }, ...rest] }
      expect(typableFieldsOf(locked, 'stamp-text', 'content')).toEqual([])
      expect(typableFieldsOf(locked, 'stamp-text', 'template')).toEqual([BODY])
   })
})

describe('the edges of a container', () => {
   it('joins two paragraphs of one grid cell, one placed item and one band', () => {
      const document = withNeighbours()
      const cell = joinWithPrevious(document, { nodeId: 'cell-more', field: BODY }, newId)
      expect(cell.kind).toBe('joined')
      const item = joinWithNext(document, { nodeId: 'note-text', field: BODY }, newId)
      expect(item.kind).toBe('joined')
      const band = joinWithPrevious(document, { nodeId: 'head-more', field: BODY }, newId, 'template')
      expect(band.kind).toBe('joined')
   })

   it('selects a band neighbour in content mode, where the band is not typed, and joins it in template mode', () => {
      const document = withNeighbours()
      expect(joinWithPrevious(document, { nodeId: 'head-more', field: BODY }, newId).kind).toBe('neighbour')
   })

   it('does nothing at the first and last edge of a cell, a page item and a band', () => {
      const document = withNeighbours()
      expect(joinWithPrevious(document, { nodeId: 'cell-text', field: BODY }, newId).kind).toBe('none')
      expect(joinWithNext(document, { nodeId: 'cell-more', field: BODY }, newId).kind).toBe('none')
      expect(joinWithPrevious(document, { nodeId: 'note-text', field: BODY }, newId).kind).toBe('none')
      expect(joinWithNext(document, { nodeId: 'note-more', field: BODY }, newId).kind).toBe('none')
      expect(joinWithPrevious(document, { nodeId: 'running-head', field: BODY }, newId, 'template').kind).toBe('none')
      expect(joinWithNext(document, { nodeId: 'head-more', field: BODY }, newId, 'template').kind).toBe('none')
      expect(joinWithPrevious(document, { nodeId: 'footer-text', field: BODY }, newId, 'template').kind).toBe('none')
   })

   it('splits a paragraph in a cell into the same cell', () => {
      const edit = splitTextField(buildBandsDocument(), { nodeId: 'cell-text', field: BODY, start: 3, end: 3 }, IDS, false)
      const after = edit?.result.document
      if (after === undefined) throw new Error('no split')
      expect(findNode(after, 'new-node')?.parent).toEqual({ kind: 'cell', gridId: 'columns', cellId: 'cell-filled' })
   })
})

describe('typing in a page item', () => {
   it('leaves the frame\'s place and size as they were', () => {
      const document = buildBandsDocument()
      const before = findNode(document, 'note')?.node
      const typed = editText(document, { nodeId: 'note-text', field: BODY, splice: { offset: 4, deleteLength: 0, insert: 'xyz' } }).document
      const after = findNode(typed, 'note')?.node
      if (before?.kind !== 'placed' || after?.kind !== 'placed') throw new Error('a placed frame')
      expect([after.dx, after.dy, after.width, after.height, after.align, after.lock]).toEqual([before.dx, before.dy, before.width, before.height, before.align, before.lock])
   })
})

describe('a typed key in these places', () => {
   const envelope = cellsEnvelope()

   it('patches the bundle as the whole emit would for a grid cell and a flow item, empty or not', () => {
      const document = buildBandsDocument()
      const base = emitPreviewBundle(document, envelope, resolver, [])
      for (const nodeId of ['cell-text', 'cell-blank', 'note-text', 'note-blank']) {
         for (const insert of ['a', '*', '//', 'é']) {
            const typed = editText(document, { nodeId, field: BODY, splice: { offset: 0, deleteLength: 0, insert } }).document
            const patched = patchPreviewBundle(base, typed, envelope, resolver, [])
            const whole = emitTypstDocument(typed, envelope, { ...previewEmitOptions(resolver, new Map()), cache: false })
            if (patched !== null) expect(isSameBundle(patched.emitted.bundle, whole), `${nodeId} ${insert}`).toBe(true)
         }
      }
   })

   it('emits the whole document for a band or a page item edit', () => {
      const document = buildBandsDocument()
      const base = emitPreviewBundle(document, envelope, resolver, [])
      for (const nodeId of ['running-head', 'footer-text', 'stamp-text']) {
         const typed = editText(document, { nodeId, field: BODY, splice: { offset: 0, deleteLength: 0, insert: 'a' } }).document
         expect(patchPreviewBundle(base, typed, envelope, resolver, []), nodeId).toBeNull()
      }
   })
})
