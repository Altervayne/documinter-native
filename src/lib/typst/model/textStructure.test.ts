import { describe, expect, it } from 'vitest'

import { fieldChipRun } from '../../inline'
import { flowDocument, imageLeaf, leaf } from '../emitTestDocuments'
import { findNode } from './nodeIndex'
import { joinWithNext, joinWithPrevious, splitTextField, type JoinOutcome, type SplitIds, type StructureEdit } from './textStructure'
import type { InlineContent, ListItem } from '../../../types'
import type { TextFieldRef } from './textEdits'
import type { BlockNode, FlowNode, PlacedNode, TypstDocument } from './types'

const IDS: SplitIds = { node: 'new-node', list: 'new-list', item: 'new-item' }

function newId(): string {
   return 'fresh-range'
}
const BODY: TextFieldRef = { kind: 'richText' }

function text(content: InlineContent | undefined): string {
   return (content ?? []).map(run => run.text).join('')
}

function item(id: string, words: string, children: ListItem[] = []): ListItem {
   return { id, richText: words === '' ? [] : [{ text: words }], children }
}

function block(document: TypstDocument, id: string): BlockNode {
   const node = findNode(document, id)?.node
   if (node?.kind !== 'block') throw new Error(`no block ${id}`)
   return node
}

function flowIds(document: TypstDocument): string[] {
   return document.flow.map(node => node.id)
}

function split(document: TypstDocument, nodeId: string, field: TextFieldRef, start: number, end = start, isLineBreak = false): StructureEdit {
   const edit = splitTextField(document, { nodeId, field, start, end }, IDS, isLineBreak)
   if (edit === null) throw new Error('no split')
   return edit
}

function joined(outcome: JoinOutcome): StructureEdit {
   if (outcome.kind !== 'joined') throw new Error(`not joined: ${outcome.kind}`)
   return outcome.edit
}

function placedBefore(id: string): PlacedNode {
   return { kind: 'placed', id, dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [] }
}

const slot = { label: 'Objet', placeholder: '' }

describe('splitTextField', () => {
   it('splits a paragraph at the caret, the text after it in a new paragraph of the same settings', () => {
      const document = flowDocument([leaf('first', 'p', { richText: [{ text: 'Bonjour ' }, { text: 'monde', bold: true }], align: 'center', handle: 'intro' })])
      const edit = split(document, 'first', BODY, 9)
      const after = edit.result.document
      expect(flowIds(after)).toEqual(['first', 'new-node'])
      expect(block(after, 'first').richText).toEqual([{ text: 'Bonjour ' }, { text: 'm', bold: true }])
      expect(block(after, 'new-node')).toEqual({ kind: 'block', id: 'new-node', type: 'p', align: 'center', richText: [{ text: 'onde', bold: true }] })
      expect(edit.caret).toEqual({ nodeId: 'new-node', field: BODY, offset: 0 })
   })

   it('replaces the selection, then splits where it started', () => {
      const document = flowDocument([leaf('first', 'p', { richText: [{ text: 'abcdef' }] })])
      const after = split(document, 'first', BODY, 2, 4).result.document
      expect([text(block(after, 'first').richText), text(block(after, 'new-node').richText)]).toEqual(['ab', 'ef'])
   })

   it('puts an empty block before a field split at its start, the text keeping its block', () => {
      const document = flowDocument([placedBefore('logo'), leaf('first', 'p', { richText: [{ text: 'Texte' }] })])
      const edit = split(document, 'first', BODY, 0)
      expect(flowIds(edit.result.document)).toEqual(['new-node', 'logo', 'first'])
      expect(text(block(edit.result.document, 'first').richText)).toBe('Texte')
      const heading = flowDocument([leaf('title', 'h3', { richText: [{ text: 'Titre' }] })])
      expect(block(split(heading, 'title', BODY, 0).result.document, 'new-node')).toMatchObject({ type: 'h3', richText: [] })
      expect(edit.caret).toEqual({ nodeId: 'first', field: BODY, offset: 0 })
   })

   it('gives a paragraph at the end of a heading, and a heading in its middle', () => {
      const document = flowDocument([leaf('title', 'h2', { richText: [{ text: 'Profil' }] })])
      expect(block(split(document, 'title', BODY, 6).result.document, 'new-node')).toEqual({ kind: 'block', id: 'new-node', type: 'p', richText: [] })
      expect(block(split(document, 'title', BODY, 3).result.document, 'new-node').type).toBe('h2')
   })

   it('carries chips and text ranges into the half that holds them', () => {
      const document = flowDocument([leaf('first', 'p', {
         richText: [{ text: 'Chez ' }, fieldChipRun('company'), { text: ' demain', range: 'later' }],
         ranges:   [{ id: 'later', rules: { styles: [] } }],
      })])
      const after = split(document, 'first', BODY, 6).result.document
      expect(block(after, 'first').ranges).toBeUndefined()
      expect(block(after, 'new-node').richText).toEqual([{ text: ' demain', range: 'later' }])
      expect(block(after, 'new-node').ranges).toEqual([{ id: 'later', rules: { styles: [] } }])
      expect(block(after, 'first').richText?.[1]).toEqual(fieldChipRun('company'))
   })

   it('takes a line break in a slot, and with Shift anywhere', () => {
      const document = flowDocument([leaf('object', 'p', { richText: [{ text: 'ab' }], slot }), leaf('body', 'h3', { richText: [{ text: 'cd' }] })])
      const inSlot = split(document, 'object', BODY, 1)
      expect([text(block(inSlot.result.document, 'object').richText), inSlot.caret.offset]).toEqual(['a\nb', 2])
      expect(text(block(split(document, 'body', BODY, 2, 2, true).result.document, 'body').richText)).toBe('cd\n')
      expect(flowIds(inSlot.result.document)).toEqual(['object', 'body'])
   })

   it('breaks the line in a callout, and leaves it from an empty last line for a paragraph after', () => {
      const document = flowDocument([leaf('note', 'callout', { richText: [{ text: 'Note' }] })])
      const broken = split(document, 'note', BODY, 4)
      expect(text(block(broken.result.document, 'note').richText)).toBe('Note\n')
      const left = split(broken.result.document, 'note', BODY, 5)
      expect(text(block(left.result.document, 'note').richText)).toBe('Note')
      expect(flowIds(left.result.document)).toEqual(['note', 'new-node'])
      expect(left.caret).toEqual({ nodeId: 'new-node', field: BODY, offset: 0 })
   })

   it('gives a paragraph after a quote from its source, the source kept', () => {
      const document = flowDocument([leaf('quote', 'quote', { richText: [{ text: 'Dit' }], richAttribution: [{ text: 'Camus' }] })])
      const edit = split(document, 'quote', { kind: 'attribution' }, 2)
      expect(text(block(edit.result.document, 'quote').richAttribution)).toBe('Camus')
      expect(flowIds(edit.result.document)).toEqual(['quote', 'new-node'])
   })

   it('makes a new item after a list item, which takes the item\'s own items', () => {
      const document = flowDocument([leaf('list', 'list', { items: [item('one', 'Alpha', [item('child', 'Sub')]), item('two', 'Beta')] })])
      const edit = split(document, 'list', { kind: 'listItem', itemId: 'one' }, 2)
      const items = block(edit.result.document, 'list').items ?? []
      expect(items.map(entry => [entry.id, text(entry.richText), entry.children.map(child => child.id)])).toEqual([
         ['one', 'Al', []], ['new-item', 'pha', ['child']], ['two', 'Beta', []],
      ])
      expect(edit.caret).toEqual({ nodeId: 'list', field: { kind: 'listItem', itemId: 'new-item' }, offset: 0 })
   })

   it('outdents an empty nested item, its later siblings staying after it', () => {
      const document = flowDocument([leaf('list', 'list', { items: [item('one', 'Alpha', [item('a', 'A'), item('empty', ''), item('b', 'B')])] })])
      const edit = split(document, 'list', { kind: 'listItem', itemId: 'empty' }, 0)
      const items = block(edit.result.document, 'list').items ?? []
      expect(items.map(entry => [entry.id, entry.children.map(child => child.id)])).toEqual([['one', ['a']], ['empty', ['b']]])
      expect(edit.caret).toEqual({ nodeId: 'list', field: { kind: 'listItem', itemId: 'empty' }, offset: 0 })
   })

   it('leaves the list from an empty top item, cutting it in two around a paragraph', () => {
      const document = flowDocument([leaf('list', 'list', { listMarker: 'square', items: [item('one', 'Alpha'), item('empty', ''), item('two', 'Beta')] })])
      const edit = split(document, 'list', { kind: 'listItem', itemId: 'empty' }, 0)
      const after = edit.result.document
      expect(flowIds(after)).toEqual(['list', 'new-node', 'new-list'])
      expect((block(after, 'list').items ?? []).map(entry => entry.id)).toEqual(['one'])
      expect(block(after, 'new-list')).toMatchObject({ type: 'list', listMarker: 'square', items: [{ id: 'two' }] })
      expect(block(after, 'new-node').type).toBe('p')
      expect(edit.caret).toEqual({ nodeId: 'new-node', field: BODY, offset: 0 })
   })

   it('leaves a list from its only item or its last one without a second list', () => {
      const only = flowDocument([leaf('list', 'list', { items: [item('empty', '')] })])
      expect(flowIds(split(only, 'list', { kind: 'listItem', itemId: 'empty' }, 0).result.document)).toEqual(['new-node'])
      const last = flowDocument([leaf('list', 'list', { items: [item('one', 'Alpha'), item('empty', '')] })])
      expect(flowIds(split(last, 'list', { kind: 'listItem', itemId: 'empty' }, 0).result.document)).toEqual(['list', 'new-node'])
   })

   it('refuses an id already in use', () => {
      const document = flowDocument([leaf('first', 'p', { richText: [{ text: 'ab' }] }), leaf('new-node', 'p')])
      expect(splitTextField(document, { nodeId: 'first', field: BODY, start: 1, end: 1 }, IDS, false)).toBeNull()
   })
})

describe('joinWithPrevious and joinWithNext', () => {
   it('joins a paragraph into the heading before it, which keeps its kind, marks and chips shifted after the seam', () => {
      const document = flowDocument([
         leaf('title', 'h3', { richText: [{ text: 'Objet' }] }),
         leaf('body', 'p', { richText: [{ text: ' : ' }, fieldChipRun('job_title', { bold: true }), { text: ' fin', italic: true }] }),
      ])
      const edit = joined(joinWithPrevious(document, { nodeId: 'body', field: BODY }, newId))
      const after = edit.result.document
      expect(flowIds(after)).toEqual(['title'])
      expect(block(after, 'title').type).toBe('h3')
      expect(block(after, 'title').richText).toEqual([{ text: 'Objet : ' }, fieldChipRun('job_title', { bold: true }), { text: ' fin', italic: true }])
      expect(edit.caret).toEqual({ nodeId: 'title', field: BODY, offset: 5 })
   })

   it('mirrors the join with Delete at the end of a field', () => {
      const document = flowDocument([leaf('first', 'p', { richText: [{ text: 'ab' }] }), leaf('second', 'p', { richText: [{ text: 'cd' }] })])
      const edit = joined(joinWithNext(document, { nodeId: 'first', field: BODY }, newId))
      expect(text(block(edit.result.document, 'first').richText)).toBe('abcd')
      expect(edit.caret).toEqual({ nodeId: 'first', field: BODY, offset: 2 })
   })

   it('moves the text ranges of the block that goes, shifted after the seam', () => {
      const document = flowDocument([
         leaf('first', 'p', { richText: [{ text: 'ab' }] }),
         leaf('second', 'p', { richText: [{ text: 'cd', range: 'late' }], ranges: [{ id: 'late', rules: { styles: [] } }] }),
      ])
      const after = joined(joinWithPrevious(document, { nodeId: 'second', field: BODY }, newId)).result.document
      expect(block(after, 'first').richText).toEqual([{ text: 'ab' }, { text: 'cd', range: 'late' }])
      expect(block(after, 'first').ranges).toEqual([{ id: 'late', rules: { styles: [] } }])
   })

   it('joins list items, the item that goes handing its own items to the one before it', () => {
      const document = flowDocument([leaf('list', 'list', { items: [item('one', 'Alpha'), item('two', 'Beta', [item('child', 'Sub')])] })])
      const edit = joined(joinWithPrevious(document, { nodeId: 'list', field: { kind: 'listItem', itemId: 'two' } }, newId))
      const items = block(edit.result.document, 'list').items ?? []
      expect(items.map(entry => [entry.id, text(entry.richText), entry.children.map(child => child.id)])).toEqual([['one', 'AlphaBeta', ['child']]])
      expect(edit.caret).toEqual({ nodeId: 'list', field: { kind: 'listItem', itemId: 'one' }, offset: 5 })
   })

   it('joins a paragraph into the last item of the list before it, and a list\'s first item into the paragraph before it', () => {
      const document = flowDocument([
         leaf('intro', 'p', { richText: [{ text: 'Intro' }] }),
         leaf('list', 'list', { items: [item('one', 'Alpha'), item('two', 'Beta', [item('deep', 'Deep')])] }),
         leaf('outro', 'p', { richText: [{ text: 'Fin' }] }),
      ])
      const intoList = joined(joinWithPrevious(document, { nodeId: 'outro', field: BODY }, newId))
      expect(flowIds(intoList.result.document)).toEqual(['intro', 'list'])
      expect(intoList.caret).toEqual({ nodeId: 'list', field: { kind: 'listItem', itemId: 'deep' }, offset: 4 })
      const intoParagraph = joined(joinWithPrevious(document, { nodeId: 'list', field: { kind: 'listItem', itemId: 'one' } }, newId))
      expect(text(block(intoParagraph.result.document, 'intro').richText)).toBe('IntroAlpha')
      expect((block(intoParagraph.result.document, 'list').items ?? []).map(entry => entry.id)).toEqual(['two'])
   })

   it('gives fresh ids to the incoming text ranges whose ids the kept block already holds', () => {
      const rules = { styles: [] }
      const document = flowDocument([
         leaf('first', 'p', { richText: [{ text: 'ab', range: 'shared' }], ranges: [{ id: 'shared', rules }] }),
         leaf('second', 'p', { richText: [{ text: 'cd', range: 'shared' }, { text: 'ef', range: 'own' }], ranges: [{ id: 'shared', rules }, { id: 'own', rules }] }),
      ])
      const after = joined(joinWithPrevious(document, { nodeId: 'second', field: BODY }, newId)).result.document
      expect(block(after, 'first').richText).toEqual([{ text: 'ab', range: 'shared' }, { text: 'cd', range: 'fresh-range' }, { text: 'ef', range: 'own' }])
      expect((block(after, 'first').ranges ?? []).map(entry => entry.id)).toEqual(['shared', 'fresh-range', 'own'])
   })

   it('moves the placed items anchored to the block that goes to the block it joins, their offsets kept', () => {
      const logo: PlacedNode = { ...placedBefore('logo'), dx: { unit: 'mm', value: 4 }, dy: { unit: 'mm', value: 2 } }
      const document = flowDocument([placedBefore('badge'), leaf('first', 'p', { richText: [{ text: 'ab' }] }), logo, leaf('second', 'p', { richText: [{ text: 'cd' }] }), leaf('third', 'p')])
      const backspace = joined(joinWithPrevious(document, { nodeId: 'second', field: BODY }, newId)).result.document
      expect(flowIds(backspace)).toEqual(['badge', 'logo', 'first', 'third'])
      expect(findNode(backspace, 'logo')?.node).toEqual(logo)
      const deleted = joined(joinWithNext(document, { nodeId: 'first', field: BODY }, newId)).result.document
      expect(flowIds(deleted)).toEqual(['badge', 'logo', 'first', 'third'])
   })

   it('leaves the anchored items before a heading that joins, anchored to what follows it', () => {
      const document = flowDocument([leaf('title', 'h2', { richText: [{ text: 'Objet' }] }), placedBefore('logo'), leaf('body', 'p', { richText: [{ text: 'cd' }] }), leaf('next', 'p')])
      const after = joined(joinWithPrevious(document, { nodeId: 'body', field: BODY }, newId)).result.document
      expect(flowIds(after)).toEqual(['title', 'logo', 'next'])
   })

   it('steps from a quote\'s source holding text to the end of its passage, nothing joined', () => {
      const document = flowDocument([leaf('quote', 'quote', { richText: [{ text: 'Dit' }], richAttribution: [{ text: 'Camus' }] })])
      expect(joinWithPrevious(document, { nodeId: 'quote', field: { kind: 'attribution' } }, newId)).toEqual({ kind: 'caret', caret: { nodeId: 'quote', field: BODY, offset: 3 } })
      expect(joinWithNext(document, { nodeId: 'quote', field: BODY }, newId)).toEqual({ kind: 'caret', caret: { nodeId: 'quote', field: { kind: 'attribution' }, offset: 0 } })
   })

   it('removes an empty quote source, the caret at the end of the passage', () => {
      const document = flowDocument([leaf('quote', 'quote', { richText: [{ text: 'Dit' }], richAttribution: [] })])
      const edit = joined(joinWithPrevious(document, { nodeId: 'quote', field: { kind: 'attribution' } }, newId))
      expect(block(edit.result.document, 'quote')).not.toHaveProperty('richAttribution')
      expect(text(block(edit.result.document, 'quote').richText)).toBe('Dit')
      expect(edit.caret).toEqual({ nodeId: 'quote', field: BODY, offset: 3 })
      const absent = flowDocument([leaf('quote', 'quote', { richText: [{ text: 'Dit' }] })])
      expect(joinWithPrevious(absent, { nodeId: 'quote', field: { kind: 'attribution' } }, newId)).toEqual({ kind: 'caret', caret: { nodeId: 'quote', field: BODY, offset: 3 } })
   })

   it('selects a neighbour that holds no typed text first', () => {
      const document = flowDocument([imageLeaf('photo', 'data:image/png;base64,AA'), leaf('caption', 'p', { richText: [{ text: 'Vue' }] }), leaf('table', 'table')])
      expect(joinWithPrevious(document, { nodeId: 'caption', field: BODY }, newId)).toEqual({ kind: 'neighbour', nodeId: 'photo' })
      expect(joinWithNext(document, { nodeId: 'caption', field: BODY }, newId)).toEqual({ kind: 'neighbour', nodeId: 'table' })
   })

   it('does nothing at a slot\'s edge, on either side of it', () => {
      const document = flowDocument([leaf('date', 'p', { richText: [{ text: '3 mars' }], slot }), leaf('body', 'p', { richText: [{ text: 'Texte' }] })])
      expect(joinWithPrevious(document, { nodeId: 'body', field: BODY }, newId)).toEqual({ kind: 'none' })
      expect(joinWithNext(document, { nodeId: 'date', field: BODY }, newId)).toEqual({ kind: 'none' })
      expect(joinWithPrevious(flowDocument([imageLeaf('photo', 'data:image/png;base64,AA'), leaf('date', 'p', { slot })]), { nodeId: 'date', field: BODY }, newId)).toEqual({ kind: 'none' })
   })

   it('refuses by selecting the block that would go when it carries rules, a data binding or a quote\'s source', () => {
      const ruled: FlowNode[] = [leaf('first', 'p', { richText: [{ text: 'ab' }] }), leaf('second', 'p', { richText: [{ text: 'cd' }], rules: { styles: [] } })]
      expect(joinWithPrevious(flowDocument(ruled), { nodeId: 'second', field: BODY }, newId)).toEqual({ kind: 'refused', nodeId: 'second' })
      expect(joinWithNext(flowDocument(ruled), { nodeId: 'first', field: BODY }, newId)).toEqual({ kind: 'refused', nodeId: 'second' })
      const bound: FlowNode[] = [leaf('first', 'p', { richText: [{ text: 'ab' }] }), leaf('note', 'callout', { richText: [], from: { calloutColor: 'brand' } })]
      expect(joinWithPrevious(flowDocument(bound), { nodeId: 'note', field: BODY }, newId)).toEqual({ kind: 'refused', nodeId: 'note' })
      const quoted: FlowNode[] = [leaf('first', 'p', { richText: [{ text: 'ab' }] }), leaf('quote', 'quote', { richText: [{ text: 'Dit' }], richAttribution: [{ text: 'Camus' }] })]
      expect(joinWithPrevious(flowDocument(quoted), { nodeId: 'quote', field: BODY }, newId)).toEqual({ kind: 'refused', nodeId: 'quote' })
      expect(joinWithNext(flowDocument(quoted), { nodeId: 'first', field: BODY }, newId)).toEqual({ kind: 'refused', nodeId: 'quote' })
   })

   it('does nothing at the start of the container', () => {
      const document = flowDocument([leaf('first', 'p', { richText: [{ text: 'ab' }] })])
      expect(joinWithPrevious(document, { nodeId: 'first', field: BODY }, newId)).toEqual({ kind: 'none' })
      expect(joinWithNext(document, { nodeId: 'first', field: BODY }, newId)).toEqual({ kind: 'none' })
   })
})

describe('table cells and the title', () => {
   const table = (): TypstDocument => flowDocument([
      { kind: 'title', id: 'title', richText: [{ text: 'Bilan' }] },
      leaf('table', 'table', { richHeaders: [[{ text: 'Item' }], [{ text: 'Prix' }]], richRows: [[[{ text: 'Stylo' }], [{ text: '2' }]]] }),
      leaf('after', 'p', { richText: [{ text: 'Fin' }] }),
   ])

   it('takes a line break in a cell and a header cell, the caret after it', () => {
      const cell = split(table(), 'table', { kind: 'tableCell', row: 0, column: 0 }, 2)
      expect(text(block(cell.result.document, 'table').richRows?.[0][0])).toBe('St\nylo')
      expect(cell.caret).toEqual({ nodeId: 'table', field: { kind: 'tableCell', row: 0, column: 0 }, offset: 3 })
      expect(flowIds(cell.result.document)).toEqual(['title', 'table', 'after'])
      const header = split(table(), 'table', { kind: 'tableHeader', column: 1 }, 4)
      expect(text(block(header.result.document, 'table').richHeaders?.[1])).toBe('Prix\n')
   })

   it('replaces a selection in a cell with the line break', () => {
      const edit = split(table(), 'table', { kind: 'tableCell', row: 0, column: 0 }, 1, 3)
      expect(text(block(edit.result.document, 'table').richRows?.[0][0])).toBe('S\nlo')
   })

   it('does nothing on Enter in the title, one line of its own', () => {
      expect(splitTextField(table(), { nodeId: 'title', field: { kind: 'title' }, start: 2, end: 2 }, IDS, false)).toBeNull()
   })

   it('does nothing at a cell edge, whatever sits beside it', () => {
      const document = table()
      for (const field of [{ kind: 'tableHeader', column: 0 }, { kind: 'tableCell', row: 0, column: 1 }] as const) {
         expect(joinWithPrevious(document, { nodeId: 'table', field }, newId), field.kind).toEqual({ kind: 'none' })
         expect(joinWithNext(document, { nodeId: 'table', field }, newId), field.kind).toEqual({ kind: 'none' })
      }
   })

   it('does nothing at the title\'s edge, and selects the table from the paragraph after it', () => {
      const document = table()
      expect(joinWithNext(document, { nodeId: 'title', field: { kind: 'title' } }, newId)).toEqual({ kind: 'none' })
      expect(joinWithPrevious(document, { nodeId: 'after', field: BODY }, newId)).toEqual({ kind: 'neighbour', nodeId: 'table' })
   })
})
