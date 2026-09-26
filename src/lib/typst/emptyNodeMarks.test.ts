import { describe, it, expect } from 'vitest'

import { emptyNodeMarks } from './emptyNodeMarks'
import { flowDocument, leaf } from './emitTestDocuments'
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

   it('promises a double-click only where one opens an editor', () => {
      const withTitle = flowDocument([{ kind: 'title', id: 'title', richText: [] }, { kind: 'slot', id: 'slot', label: 'Slot', placeholder: '', richText: [] }])
      expect(emptyNodeMarks(withTitle, [region('title', 0, 40), region('slot', 0, 60)], 0).map(mark => mark.opensEditor)).toEqual([false, false])
   })

   it('asks an image with no file for a file', () => {
      expect(emptyNodeMarks(document, [region('picture', 0, 40)], 0)).toMatchObject([{ nodeId: 'picture', kind: 'image', choosesFile: true }])
   })
})
