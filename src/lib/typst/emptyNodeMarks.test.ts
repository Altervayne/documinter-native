import { describe, it, expect } from 'vitest'

import { emptyNodeMarks } from './emptyNodeMarks'
import { flowDocument, leaf, testMaster } from './emitTestDocuments'
import type { ClickRegion } from './compilePreview'

function region(id: string, page: number, y: number): ClickRegion {
   return { id, page, x: 56, y, width: 480, height: 8 }
}

describe('empty node marks', () => {
   const document = flowDocument([
      leaf('filled', 'p', { richText: [{ text: 'Text' }] }),
      leaf('empty', 'p', { richText: [] }),
      leaf('picture', 'image'),
      { kind: 'grid', id: 'row', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'cell', body: [leaf('inner', 'h3', { richText: [] })] }] },
   ])

   it('marks each box of an empty node on the page, and nothing that prints', () => {
      const clickMap = [region('filled', 0, 60), region('empty', 0, 80), region('empty', 1, 56), region('row', 0, 100), region('inner', 0, 100), region('gone', 0, 120)]
      expect(emptyNodeMarks(document, clickMap, 0)).toEqual([
         { nodeId: 'empty', kind: 'paragraph', choosesFile: false, opensEditor: true, region: clickMap[1] },
         { nodeId: 'inner', kind: 'heading', choosesFile: false, opensEditor: true, region: clickMap[4] },
      ])
      expect(emptyNodeMarks(document, clickMap, 1).map(mark => mark.nodeId)).toEqual(['empty'])
   })

   it('marks no shape item: it holds nothing, yet prints', () => {
      const withShape = flowDocument([leaf('flow', 'p', { richText: [{ text: 'Text' }] })], {
         masters: [testMaster({ items: [{
            kind: 'placed', id: 'rule', align: 'top-left', dx: { unit: 'mm', value: 20 }, dy: { unit: 'mm', value: 40 }, width: { unit: 'mm', value: 170 },
            layer: 'background', frame: { stroke: { widthPt: 1, color: '#7d8a9c' } }, shape: { kind: 'line' }, body: [],
         }] })],
      })
      expect(emptyNodeMarks(withShape, [region('rule', 0, 113)], 0)).toEqual([])
   })

   it('promises a double-click only where one opens an editor', () => {
      const withTitle = flowDocument([{ kind: 'title', id: 'title', richText: [] }, { kind: 'block', id: 'slot', type: 'p', richText: [], slot: { label: 'Slot', placeholder: '' } }])
      expect(emptyNodeMarks(withTitle, [region('title', 0, 40), region('slot', 0, 60)], 0).map(mark => mark.opensEditor)).toEqual([false, false])
   })

   it('marks a grid cell holding nothing, under the cell, and not the grid whose cells all hold nothing', () => {
      const hollow = flowDocument([
         { kind: 'grid', id: 'hollow', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }], cells: [{ id: 'left', body: [] }, { id: 'right', body: [] }] },
         { kind: 'grid', id: 'bare', columns: [{ kind: 'fr', value: 1 }], cells: [] },
      ])
      const clickMap = [region('hollow', 0, 40), region('left', 0, 40), region('right', 0, 40), region('bare', 0, 60)]
      expect(emptyNodeMarks(hollow, clickMap, 0)).toEqual([
         { nodeId: 'left', kind: 'cell', choosesFile: false, opensEditor: false, region: clickMap[1] },
         { nodeId: 'right', kind: 'cell', choosesFile: false, opensEditor: false, region: clickMap[2] },
         { nodeId: 'bare', kind: 'grid-row', choosesFile: false, opensEditor: false, region: clickMap[3] },
      ])
   })

   it('carries the placeholder of a slot, its label when it has none, and neither when both are blank', () => {
      const slots = flowDocument([
         { kind: 'block', id: 'address', type: 'p', richText: [], slot: { label: 'Recipient address', placeholder: 'Recipient name and address' } },
         { kind: 'block', id: 'blank', type: 'h3', richText: [], slot: { label: 'Blank', placeholder: '  ' } },
         { kind: 'block', id: 'filled', type: 'callout', richText: [{ text: 'Claire' }], slot: { label: 'Name', placeholder: 'Your name' } },
         { kind: 'block', id: 'nameless', type: 'p', richText: [], slot: { label: ' ', placeholder: '' } },
      ])
      const marks = emptyNodeMarks(slots, [region('address', 0, 40), region('blank', 0, 60), region('filled', 0, 80), region('nameless', 0, 100)], 0)
      expect(marks.map(mark => [mark.nodeId, mark.kind, mark.opensEditor])).toEqual([['address', 'slot', false], ['blank', 'slot', false], ['nameless', 'slot', false]])
      expect(marks[0]?.placeholder).toBe('Recipient name and address')
      expect(marks[1]?.placeholder).toBe('Blank')
      expect(marks[2]).not.toHaveProperty('placeholder')
   })

   it('asks an image with no file for a file', () => {
      expect(emptyNodeMarks(document, [region('picture', 0, 40)], 0)).toMatchObject([{ nodeId: 'picture', kind: 'image', choosesFile: true }])
   })
})
