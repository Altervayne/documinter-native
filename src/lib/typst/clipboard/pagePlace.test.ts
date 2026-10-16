import { describe, expect, it } from 'vitest'

import { flowDocument, leaf } from '../emitTestDocuments'
import { pagePastePlace } from './pagePlace'
import type { CatalogBlockKind } from '../blockKinds'
import type { CatalogDropTarget } from '../catalogDropTarget'
import type { FlowNode } from '../model/types'

const document = flowDocument([leaf('first', 'p'), leaf('second', 'p'), leaf('third', 'p')])
const paragraph: FlowNode[] = [leaf('copied', 'p')]
const pageBreak: FlowNode[] = [{ kind: 'break', id: 'brk', break: 'page' }]

function flowDrop(index: number): CatalogDropTarget {
   return { kind: 'flow', gap: { index, page: 0, y: 100, left: 50, right: 500 } }
}

describe('where a paste from the page background lands', () => {
   it('holds a gap of the flow as "before node X", so it keeps its meaning if the flow moves', () => {
      expect(pagePastePlace(document, { nodes: paragraph }, () => flowDrop(1))).toEqual({
         kind: 'anchored', anchorId: 'second', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 },
      })
   })

   it('holds the gap after the last node as the end of the flow', () => {
      expect(pagePastePlace(document, { nodes: paragraph }, () => flowDrop(3))).toEqual({ kind: 'end' })
   })

   it('asks the drop of the payload\'s kind, a paragraph\'s while the payload is not read yet', () => {
      const asked: CatalogBlockKind[] = []
      const dropOf = (kind: CatalogBlockKind): CatalogDropTarget | null => { asked.push(kind); return flowDrop(0) }
      pagePastePlace(document, null, dropOf)
      pagePastePlace(document, { nodes: pageBreak }, dropOf)
      expect(asked).toEqual(['paragraph', 'page-break'])
   })

   it('falls back to a paragraph\'s spot for a kind the page offers no card for, and is null where nothing lands', () => {
      const onlyParagraph = (kind: CatalogBlockKind): CatalogDropTarget | null => kind === 'paragraph' ? flowDrop(0) : null
      expect(pagePastePlace(document, { nodes: pageBreak }, onlyParagraph)).toMatchObject({ kind: 'anchored', anchorId: 'first' })
      expect(pagePastePlace(document, { nodes: paragraph }, () => null)).toBeNull()
   })

   it('keeps a body place as the drop gives it', () => {
      const body: CatalogDropTarget = {
         kind: 'body', index: 2, line: null, replaces: null,
         body: { parent: { kind: 'cell', gridId: 'grid', cellId: 'cell' }, page: 0, box: { left: 0, top: 0, right: 1, bottom: 1 }, children: [], listLength: 2, replaces: null },
      }
      expect(pagePastePlace(document, { nodes: paragraph }, () => body)).toEqual({ kind: 'body', parent: { kind: 'cell', gridId: 'grid', cellId: 'cell' }, index: 2, replaces: null })
   })
})
