import { describe, it, expect } from 'vitest'

import { translations } from '../i18n'
import { CATALOG_ENTRIES, isInsertingEntry, isShapeCardKind, isTemplateOnlyKind } from './blockKinds'
import { besidePlace, insertCatalogNode, newCatalogNode, opensEditorOnInsert } from './catalogInsertion'
import { flowDocument, leaf, testMaster } from './emitTestDocuments'
import { buildTypstFixture, sequentialIds } from './model/fixtures'
import { findNode, masterRegionParent } from './model/nodeIndex'
import { updateLeaf } from './model/operations'
import { blankTypstDocument } from './model/blank'
import { parseTypstDocument } from './model/parse'
import { serializeTypstDocument } from './model/serialize'

import type { PlacedNode, TypstDocument } from './model/types'

const t = translations.en

describe('the node a catalog card inserts', () => {
   it('builds a node for every card that inserts into the flow, saves and reopens unchanged', () => {
      for (const entry of CATALOG_ENTRIES.filter(isInsertingEntry).filter(candidate => !isTemplateOnlyKind(candidate.kind) && !isShapeCardKind(candidate.kind))) {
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

   it('makes the Slot card an empty paragraph set as a slot, its overflow left to the frame it lands in', () => {
      const slot = newCatalogNode('slot', t, sequentialIds('slot'))
      expect(slot).toMatchObject({ kind: 'block', type: 'p', richText: [], slot: { label: 'Slot', placeholder: '' } })
      expect(slot.kind === 'block' && slot.slot?.overflow).toBeUndefined()
      const inFlow = insertCatalogNode(buildTypstFixture(), slot, { kind: 'end' })
      expect(inFlow.document.flow.at(-1)).toBe(slot)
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

   it('goes right before the block a placed item is dropped over, at the offsets from it', () => {
      const placed = newCatalogNode('placed', t, sequentialIds('item'))
      const fixture = buildTypstFixture()
      const anchorId = fixture.flow[1].id
      const dx = { unit: 'mm' as const, value: 12.5 }
      const dy = { unit: 'mm' as const, value: -3 }
      const result = insertCatalogNode(fixture, placed, { kind: 'anchored', anchorId, dx, dy })
      const location = findNode(result.document, 'item-1')!
      expect(location.parent).toEqual({ kind: 'flow' })
      expect(result.document.flow[location.index + 1].id).toBe(anchorId)
      expect(location.node).toMatchObject({ kind: 'placed', dx, dy })
      expect(insertCatalogNode(fixture, placed, { kind: 'anchored', anchorId: 'gone', dx, dy }).document.flow.at(-1)?.id).toBe('item-1')
   })

   it('goes at a flow index, clamped to the flow', () => {
      const document = blankTypstDocument({ masterName: 'Page', newId: sequentialIds('blank') })
      expect(insertCatalogNode(document, node(), { kind: 'flowIndex', index: 0 }).document.flow.map(entry => entry.id))
         .toEqual(['new-1', 'blank-2'])
      expect(insertCatalogNode(document, node(), { kind: 'flowIndex', index: 99 }).document.flow.map(entry => entry.id))
         .toEqual(['blank-2', 'new-1'])
   })
})

describe('a catalog card dropped into a grid cell or a placed item', () => {
   const cellOf = (gridId: string, cellId: string) => ({ kind: 'cell' as const, gridId, cellId })

   /** The fixture with a new grid row at the end: grid g-1, cells g-2 and g-4, each holding one empty paragraph. */
   function withEmptyRow() {
      const row = newCatalogNode('grid-row', t, sequentialIds('g'))
      return insertCatalogNode(buildTypstFixture(), row, { kind: 'end' }).document
   }

   it('lands in the cell at the index given', () => {
      const node = newCatalogNode('paragraph', t, sequentialIds('new'))
      const result = insertCatalogNode(buildTypstFixture(), node, { kind: 'body', parent: cellOf('grid', 'cell-right'), index: 0, replaces: null })
      expect(findNode(result.document, 'new-1')).toMatchObject({ parent: cellOf('grid', 'cell-right'), index: 0 })
      expect(findNode(result.document, 'cell-text')?.index).toBe(1)
   })

   it('lands in a placed item body', () => {
      const node = newCatalogNode('table', t, sequentialIds('new'))
      const result = insertCatalogNode(buildTypstFixture(), node, { kind: 'body', parent: { kind: 'body', nodeId: 'placed' }, index: 1, replaces: null })
      expect(findNode(result.document, 'new-1')).toMatchObject({ parent: { kind: 'body', nodeId: 'placed' }, index: 1 })
   })

   it('takes the place of the lone empty paragraph, as one change', () => {
      const image = newCatalogNode('image', t, sequentialIds('image'))
      const result = insertCatalogNode(withEmptyRow(), image, { kind: 'body', parent: cellOf('g-1', 'g-2'), index: 0, replaces: 'g-3' })
      expect(result.touched).toEqual(['image-1', 'g-3'])
      expect(findNode(result.document, 'g-3')).toBeNull()
      const grid = result.document.flow.at(-1)
      expect(grid?.kind === 'grid' ? grid.cells[0].body.map(entry => entry.id) : null).toEqual(['image-1'])
   })

   it('inserts beside the paragraph when it holds text by now', () => {
      const typed = updateLeaf(withEmptyRow(), 'g-3', { richText: [{ text: 'Bonjour' }] }).document
      const image = newCatalogNode('image', t, sequentialIds('image'))
      const result = insertCatalogNode(typed, image, { kind: 'body', parent: cellOf('g-1', 'g-2'), index: 0, replaces: 'g-3' })
      const grid = result.document.flow.at(-1)
      expect(grid?.kind === 'grid' ? grid.cells[0].body.map(entry => entry.id) : null).toEqual(['image-1', 'g-3'])
   })

   it('refuses a page break in a cell', () => {
      const pageBreak = newCatalogNode('page-break', t, sequentialIds('break'))
      const document = withEmptyRow()
      const result = insertCatalogNode(document, pageBreak, { kind: 'body', parent: cellOf('g-1', 'g-2'), index: 0, replaces: 'g-3' })
      expect(result.touched).toEqual([])
      expect(result.document).toBe(document)
   })
})

describe('a catalog card inserted while the page template is open', () => {
   const blank = () => blankTypstDocument({ masterName: 'Page', newId: sequentialIds('blank') })
   const at = { dx: { unit: 'mm' as const, value: 20 }, dy: { unit: 'mm' as const, value: 14 } }

   it('wraps a block in a new page item of the template, every page, position locked, 60 mm wide', () => {
      const document = blank()
      const image = newCatalogNode('image', t, sequentialIds('image'))
      const result = insertCatalogNode(document, image, { kind: 'pageItem', masterId: 'blank-1', itemId: 'logo', ...at })
      expect(result.touched).toEqual(['logo'])
      expect(result.document.masters[0].items).toEqual([{
         kind: 'placed', id: 'logo', align: 'top-left', ...at, width: { unit: 'mm', value: 60 }, lock: 'position', body: [image],
      }])
      expect(result.document.flow).toBe(document.flow)
   })

   it('makes the Placed item card the page item itself, and gives a slot a box with Warn', () => {
      const placed = newCatalogNode('placed', t, sequentialIds('stamp'))
      const withItem = insertCatalogNode(blank(), placed, { kind: 'pageItem', masterId: 'blank-1', itemId: 'unused', ...at })
      expect(withItem.touched).toEqual([placed.id])
      expect(findNode(withItem.document, 'unused')).toBeNull()

      const slot = newCatalogNode('slot', t, sequentialIds('slot'))
      const withSlot = insertCatalogNode(blank(), slot, { kind: 'pageItem', masterId: 'blank-1', itemId: 'window', ...at })
      expect(withSlot.document.masters[0].items[0]).toMatchObject({ id: 'window', height: { unit: 'mm', value: 20 }, body: [{ kind: 'block', type: 'p', richText: [], slot: { label: 'Slot', placeholder: '', overflow: 'warn' } }] })
   })

   it('puts a page number anywhere in the template: in a page item or in the footer, never in the flow', () => {
      const number = newCatalogNode('page-number', t, sequentialIds('number'))
      expect(number).toEqual({ kind: 'pageNumber', id: 'number-1', style: 'pageOf' })
      const document = blank()
      expect(insertCatalogNode(document, number, { kind: 'end' }).document).toBe(document)
      const item = insertCatalogNode(document, number, { kind: 'pageItem', masterId: 'blank-1', itemId: 'folio', ...at })
      expect(item.document.masters[0].items[0].body).toEqual([number])
      const footer = insertCatalogNode(document, number, { kind: 'body', parent: masterRegionParent('blank-1', 'footer', null), index: 0, replaces: null })
      expect(footer.document.masters[0].footer).toEqual([number])
   })

   it('refuses a page break', () => {
      const document = blank()
      const pageBreak = newCatalogNode('page-break', t, sequentialIds('break'))
      expect(insertCatalogNode(document, pageBreak, { kind: 'pageItem', masterId: 'blank-1', itemId: 'x', ...at }).document).toBe(document)
   })
})

describe('a Shapes card', () => {
   const blank = () => blankTypstDocument({ masterName: 'Page', newId: sequentialIds('blank') })
   const at = { dx: { unit: 'mm' as const, value: 20 }, dy: { unit: 'mm' as const, value: 14 } }

   it('makes a placed item behind the text that holds nothing, a line with no height', () => {
      const star = newCatalogNode('star', t, sequentialIds('star'))
      expect(star).toMatchObject({ kind: 'placed', layer: 'background', shape: { kind: 'star', points: 5, innerRatio: 0.45 }, body: [] })
      expect(star).toMatchObject({ width: { unit: 'mm', value: 30 }, height: { unit: 'mm', value: 28.5 } })
      const line = newCatalogNode('line', t, sequentialIds('line'))
      expect(line).toMatchObject({ shape: { kind: 'line' }, width: { unit: 'mm', value: 60 }, frame: { stroke: { widthPt: 1 } } })
      expect('height' in line).toBe(false)
   })

   it('lands on the page list its place names, with the lock it names', () => {
      const document = blank()
      const ellipse = newCatalogNode('ellipse', t, sequentialIds('halo'))
      const result = insertCatalogNode(document, ellipse, { kind: 'pageShape', masterId: 'blank-1', pages: 'first', ...at, lock: null })
      expect(result.touched).toEqual([ellipse.id])
      expect(result.document.masters[0].items).toEqual([])
      expect(result.document.masters[0].first?.items?.[0]).toMatchObject({ id: ellipse.id, align: 'top-left', ...at, layer: 'background', body: [] })
      expect(result.document.masters[0].first?.items?.[0].lock).toBeUndefined()
   })

   it('lands as a position locked item of the template from a click there, and never at a place that names no anchor', () => {
      const document = blank()
      const rectangle = newCatalogNode('rectangle', t, sequentialIds('band'))
      const clicked = insertCatalogNode(document, rectangle, { kind: 'pageItem', masterId: 'blank-1', itemId: 'unused', ...at })
      expect(clicked.document.masters[0].items[0]).toMatchObject({ id: rectangle.id, lock: 'position', shape: { kind: 'rectangle' } })
      for (const place of [{ kind: 'end' }, { kind: 'flowIndex', index: 0 }, { kind: 'after', nodeId: document.flow[0].id }] as const) {
         expect(insertCatalogNode(document, rectangle, place).document).toBe(document)
      }
   })

   it('lands right before the block it is anchored to, every kind, with no alignment and no lock, and reads back from a save', () => {
      const document = flowDocument([leaf('intro', 'p'), leaf('body', 'p')])
      for (const kind of ['rectangle', 'ellipse', 'line', 'polygon', 'star'] as const) {
         const shape = newCatalogNode(kind, t, sequentialIds('shape'))
         const result = insertCatalogNode(document, shape, { kind: 'anchored', anchorId: 'body', ...at })
         expect(result.touched, kind).toEqual([shape.id])
         expect(result.document.flow.map(node => node.id), kind).toEqual(['intro', shape.id, 'body'])
         expect(result.document.flow[1], kind).toEqual({ ...shape, ...at })
         const parsed = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(result.document))))
         expect(parsed.status === 'ok' ? [parsed.notices, parsed.document.flow] : parsed, kind).toEqual([[], result.document.flow])
      }
      const star = newCatalogNode('star', t, sequentialIds('star'))
      expect(insertCatalogNode(document, star, { kind: 'anchored', anchorId: 'gone', ...at }).document).toBe(document)
   })
})

describe('Insert above and Insert below', () => {
   const stamp: PlacedNode = { kind: 'placed', id: 'stamp', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [leaf('stamp-text', 'p')] }
   const guide = (): TypstDocument => flowDocument(
      [leaf('first', 'p'), stamp, leaf('second', 'p'), { kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'cell', body: [leaf('in-cell', 'p')] }] }],
      { masters: [testMaster({ header: [leaf('band', 'p'), leaf('band-2', 'p')] })] },
   )

   it('land in the node\'s own list: above the items anchored to it, or right after it', () => {
      const document = guide()
      expect(besidePlace(document, 'second', 'above')).toEqual({ kind: 'body', parent: { kind: 'flow' }, index: 1, replaces: null })
      expect(besidePlace(document, 'second', 'below')).toEqual({ kind: 'body', parent: { kind: 'flow' }, index: 3, replaces: null })
      expect(besidePlace(document, 'in-cell', 'below')).toEqual({ kind: 'body', parent: { kind: 'cell', gridId: 'grid', cellId: 'cell' }, index: 1, replaces: null })
      expect(besidePlace(document, 'gone', 'below')).toBeNull()
   })

   it('keep page template content in its band, where "after" sends it to the end of the flow', () => {
      const document = guide()
      const node = newCatalogNode('paragraph', t, sequentialIds('new'))
      const place = besidePlace(document, 'band', 'below')
      if (place === null) throw new Error('no place')
      const inserted = insertCatalogNode(document, node, place)
      expect(inserted.document.masters[0].header?.map(entry => entry.id)).toEqual(['band', node.id, 'band-2'])
      expect(inserted.document.flow).toBe(document.flow)
      const after = insertCatalogNode(document, node, { kind: 'after', nodeId: 'band' })
      expect(after.document.flow.at(-1)?.id).toBe(node.id)
   })

   it('put a block inserted above a node clear of the items anchored to it', () => {
      const document = guide()
      const node = newCatalogNode('table', t, sequentialIds('new'))
      const place = besidePlace(document, 'second', 'above')
      if (place === null) throw new Error('no place')
      const inserted = insertCatalogNode(document, node, place)
      expect(inserted.document.flow.map(entry => entry.id)).toEqual(['first', node.id, 'stamp', 'second', 'grid'])
   })
})
