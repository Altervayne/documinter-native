import { describe, it, expect } from 'vitest'

import { translations } from '../i18n'
import { CATALOG_ENTRIES } from './blockKinds'
import { insertCatalogNode, newCatalogNode, opensEditorOnInsert } from './catalogInsertion'
import { buildTypstFixture, sequentialIds } from './model/fixtures'
import { findNode } from './model/nodeIndex'
import { blankTypstDocument } from './model/blank'
import { parseTypstDocument } from './model/parse'
import { serializeTypstDocument } from './model/serialize'

const t = translations.en

describe('the node a catalog card inserts', () => {
   it('builds a node for every card that inserts, saves and reopens unchanged', () => {
      for (const entry of CATALOG_ENTRIES) {
         const node = newCatalogNode(entry.kind, t, sequentialIds(`new-${entry.kind}`))
         const result = insertCatalogNode(buildTypstFixture(), node, { kind: 'end' })
         expect(result.touched, entry.kind).toEqual([node.id])
         const reopened = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(result.document))))
         expect(reopened.status === 'ok' ? reopened.notices : reopened, entry.kind).toEqual([])
         expect(reopened.status === 'ok' ? reopened.document.flow.at(-1) : null, entry.kind).toEqual(node)
      }
   })

   it('starts text blocks empty and gives the other shared block types the Documint picker defaults', () => {
      const paragraph = newCatalogNode('paragraph', t, sequentialIds('p'))
      expect(paragraph).toMatchObject({ kind: 'block', id: 'p-1', type: 'p', richText: [] })
      expect(newCatalogNode('heading', t, sequentialIds('h'))).toMatchObject({ type: 'h2', richText: [] })
      expect(newCatalogNode('callout', t, sequentialIds('c'))).toMatchObject({ type: 'callout', richText: [] })
      expect(newCatalogNode('divider', t, sequentialIds('d'))).toMatchObject({ type: 'hr' })
      expect(newCatalogNode('math', t, sequentialIds('m'))).toMatchObject({ type: 'math', mathLang: 'typst', typstMath: '' })
      expect(newCatalogNode('image', t, sequentialIds('i'))).not.toHaveProperty('src')
   })

   it('starts a grid row, columns and a placed item with empty paragraphs, the row in shares, the item unaligned and 60 mm wide', () => {
      const empty = { kind: 'block', type: 'p', richText: [] }
      const grid = newCatalogNode('grid-row', t, sequentialIds('g'))
      expect(grid).toMatchObject({ kind: 'grid', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }], cells: [{ body: [empty] }, { body: [empty] }] })
      expect(newCatalogNode('columns', t, sequentialIds('c'))).toMatchObject({ kind: 'columns', body: [empty] })
      const placed = newCatalogNode('placed', t, sequentialIds('p'))
      expect(placed).toMatchObject({ kind: 'placed', width: { unit: 'mm', value: 60 }, body: [empty] })
      expect(placed).not.toHaveProperty('align')
   })

   it('opens the editor window only for a block that prints nothing yet', () => {
      const opens = (kind: Parameters<typeof newCatalogNode>[0]) => opensEditorOnInsert(newCatalogNode(kind, t, sequentialIds(kind)))
      expect(opens('image')).toBe(true)
      expect(opens('figure')).toBe(true)
      expect(opens('math')).toBe(true)
      expect(opens('raw')).toBe(true)
      expect(opens('paragraph')).toBe(true)
      expect(opens('heading')).toBe(true)
      expect(opens('table')).toBe(false)
      expect(opens('grid-row')).toBe(false)
      expect(opens('slot')).toBe(false)
      expect(opens('list')).toBe(false)
      expect(opensEditorOnInsert({ kind: 'block', id: 'empty', type: 'p', richText: [] })).toBe(true)
   })
})

describe('where a catalog card lands', () => {
   const node = () => newCatalogNode('paragraph', t, sequentialIds('new'))

   it('goes right after the selected node, in its own list', () => {
      const result = insertCatalogNode(buildTypstFixture(), node(), { kind: 'after', nodeId: 'cell-text' })
      const location = findNode(result.document, 'new-1')!
      expect(location.parent).toEqual({ kind: 'cell', gridId: 'grid', cellId: 'cell-right' })
      expect(location.index).toBe(1)
   })

   it('goes after the top-level ancestor when the list refuses it', () => {
      const pageBreak = newCatalogNode('page-break', t, sequentialIds('break'))
      const result = insertCatalogNode(buildTypstFixture(), pageBreak, { kind: 'after', nodeId: 'cell-text' })
      const location = findNode(result.document, 'break-1')!
      expect(location.parent).toEqual({ kind: 'flow' })
      expect(result.document.flow[location.index - 1].id).toBe('grid')
   })

   it('goes to the end of the flow for nothing selected or a node on a page template', () => {
      for (const place of [{ kind: 'end' as const }, { kind: 'after' as const, nodeId: 'footer-text' }]) {
         const result = insertCatalogNode(buildTypstFixture(), node(), place)
         expect(result.document.flow[result.document.flow.length - 1].id).toBe('new-1')
      }
   })

   it('goes at a flow index, clamped to the flow', () => {
      const document = blankTypstDocument({ masterName: 'Page', newId: sequentialIds('blank') })
      expect(insertCatalogNode(document, node(), { kind: 'flowIndex', index: 0 }).document.flow.map(entry => entry.id))
         .toEqual(['new-1', 'blank-2'])
      expect(insertCatalogNode(document, node(), { kind: 'flowIndex', index: 99 }).document.flow.map(entry => entry.id))
         .toEqual(['blank-2', 'new-1'])
   })
})
