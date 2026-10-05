import { describe, it, expect } from 'vitest'

import { buildOutline, buildStructureTree } from './structureTree'
import { buildTypstFixture, FRENCH_TITLE, sequentialIds } from './model/fixtures'
import { blankTypstDocument } from './model/blank'
import { nodeHome } from './nodeHome'

describe('the Structure tree of a Typst document', () => {
   it('lists the page templates with their items in three sections, nested under their grid or placed node', () => {
      const { templates } = buildStructureTree(buildTypstFixture())
      expect(templates.map(template => [template.name, template.paper, template.landscape])).toEqual([['Main', 'a4', false], ['Wide', 'a4', true]])
      expect(templates[0].sections.map(section => section.showsOn)).toEqual(['every', 'first', 'following'])
      expect(templates[0].sections[0].rows.map(row => [row.nodeId, row.depth, row.tag])).toEqual([
         ['header-grid', 0, 'grid'],
         ['header-text', 1, null],
         ['header-page-number', 1, null],
         ['footer-text', 0, null],
         ['stamp', 0, 'placed'],
         ['stamp-text', 1, null],
      ])
      expect(templates[0].sections[1].rows).toEqual([])
      expect(templates[0].sections[2].rows.map(row => [row.nodeId, row.depth])).toEqual([['folio', 0], ['folio-number', 1]])
      expect(templates[1].sections.map(section => section.rows.map(row => row.nodeId))).toEqual([[], ['wide-first-header'], []])
   })

   it('lists the flow in reading order, grid cells folded into their grid', () => {
      const { flow } = buildStructureTree(buildTypstFixture())
      expect(flow.map(row => [row.nodeId, row.kind, row.depth])).toEqual([
         ['title', 'title', 0],
         ['heading', 'heading', 0],
         ['paragraph', 'paragraph', 0],
         ['grid', 'grid-row', 0],
         ['cell-image', 'image', 1],
         ['cell-text', 'paragraph', 1],
         ['columns', 'columns', 0],
         ['columns-list', 'list', 1],
         ['placed', 'placed', 0],
         ['placed-text', 'paragraph', 1],
         ['break', 'page-break', 0],
         ['table', 'table', 0],
         ['raw', 'raw', 0],
         ['slot', 'paragraph', 0],
      ])
   })

   it('labels a row with its text and marks the empty text rows and the editable ones', () => {
      const { flow } = buildStructureTree(buildTypstFixture())
      const row = (id: string) => flow.find(candidate => candidate.nodeId === id)!
      expect(row('title').preview).toBe(FRENCH_TITLE)
      expect(row('paragraph').preview).toBe('Bonjour monde')
      expect(row('columns-list').preview).toBe('A')
      expect(row('raw').preview).toBe('#lorem(5)')
      expect(row('slot')).toMatchObject({ preview: '', name: 'Client', isEmpty: true, tag: 'slot', hasEditorWindow: true })
      expect(row('paragraph')).toMatchObject({ name: '', tag: null })
      expect(row('grid')).toMatchObject({ preview: '', isEmpty: false, hasEditorWindow: false })
      expect(row('table').hasEditorWindow).toBe(true)
      expect(row('raw').hasEditorWindow).toBe(true)

      const blank = buildStructureTree(blankTypstDocument({ masterName: 'Page', newId: sequentialIds('blank') }))
      expect(blank.flow.map(entry => [entry.kind, entry.isEmpty])).toEqual([['paragraph', true]])
   })
})

describe('the outline of a Typst document', () => {
   it('lists the title and the headings with their levels', () => {
      const document = buildTypstFixture()
      document.flow.push({ kind: 'block', id: 'sub', type: 'h3', richText: [{ text: 'Sous-partie' }] })
      document.flow.push({ kind: 'block', id: 'empty-heading', type: 'h4', richText: [] })
      expect(buildOutline(document)).toEqual([
         { nodeId: 'title', level: 1, text: FRENCH_TITLE },
         { nodeId: 'heading', level: 1, text: 'Section' },
         { nodeId: 'sub', level: 2, text: 'Sous-partie' },
         { nodeId: 'empty-heading', level: 3, text: '' },
      ])
   })

   it('leaves out an empty title', () => {
      expect(buildOutline(blankTypstDocument({ masterName: 'Page', newId: sequentialIds('blank') }))).toEqual([])
   })
})

describe('a slot in the Structure tree', () => {
   it('names a page item holding one slot block by the slot label, both tagged Slot, and the item a frame again once the setting goes', () => {
      const document = buildTypstFixture()
      const stamp = document.masters[0].items[0]
      const stampText = stamp.body[0]
      if (stampText.kind !== 'block') throw new Error('the stamp holds a paragraph')
      stamp.body = [{ ...stampText, richText: [], slot: { label: 'Recipient address', placeholder: '' } }]
      const rowsOf = (tree: ReturnType<typeof buildStructureTree>) => tree.templates[0].sections[0].rows.filter(row => row.nodeId.startsWith('stamp'))
      expect(rowsOf(buildStructureTree(document)).map(row => [row.nodeId, row.kind, row.name, row.tag])).toEqual([
         ['stamp', 'placed', 'Recipient address', 'slot'],
         ['stamp-text', 'paragraph', 'Recipient address', 'slot'],
      ])
      stamp.body = [stampText]
      expect(rowsOf(buildStructureTree(document)).map(row => [row.name, row.tag])).toEqual([['', 'placed'], ['', null]])
   })
})

describe('a labelled placed item in the Structure tree', () => {
   it('names the row by its label, in the flow and on a page template, and by its slot label while its lone block is a slot', () => {
      const document = buildTypstFixture()
      const stamp = document.masters[0].items[0]
      stamp.label = 'Stamp'
      const flowItem = document.flow.find(node => node.id === 'placed')
      if (flowItem?.kind !== 'placed') throw new Error('the fixture has a flow item')
      flowItem.label = 'Margin note'
      const tree = buildStructureTree(document)
      expect(tree.templates[0].sections[0].rows.find(row => row.nodeId === 'stamp')?.name).toBe('Stamp')
      expect(tree.flow.find(row => row.nodeId === 'placed')).toMatchObject({ name: 'Margin note', tag: 'placed' })
      const stampText = stamp.body[0]
      if (stampText.kind !== 'block') throw new Error('the stamp holds a paragraph')
      stamp.body = [{ ...stampText, slot: { label: 'Recipient address', placeholder: '' } }]
      expect(buildStructureTree(document).templates[0].sections[0].rows.find(row => row.nodeId === 'stamp')?.name).toBe('Recipient address')
   })
})

describe('where a node lives', () => {
   it('tells the flow, a grid cell and a page template apart', () => {
      const document = buildTypstFixture()
      expect(nodeHome(document, 'paragraph')).toEqual({ kind: 'flow' })
      expect(nodeHome(document, 'placed-text')).toEqual({ kind: 'flow' })
      expect(nodeHome(document, 'cell-text')).toEqual({ kind: 'cell' })
      expect(nodeHome(document, 'header-text')).toEqual({ kind: 'template', masterName: 'Main' })
      expect(nodeHome(document, 'wide-first-header')).toEqual({ kind: 'template', masterName: 'Wide' })
      expect(nodeHome(document, 'missing')).toBeNull()
   })
})
