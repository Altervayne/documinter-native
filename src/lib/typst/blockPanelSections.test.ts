import { describe, expect, it } from 'vitest'

import { blockPanelSections, BLOCK_PANEL_SECTIONS, canPlaceItemAt, filledContentOf, panelLeafOf, showsDataSection, windowTargetOf } from './blockPanelSections'
import { flowDocument, imageLeaf, leaf, testMaster } from './emitTestDocuments'
import { findNode } from './model/nodeIndex'
import { compare, visibility } from './model/fixtures'
import { nameTargetOf, renameNameTarget } from './model/placedName'
import type { BlockPanelContext, BlockPanelSectionId } from './blockPanelSections'
import type { BlockNode, FlowNode, GridNode, PlacedNode, RepeatNode, TypstDocument } from './model/types'

// The Block panel's sections: one fixed order, the sections each node kind shows, the optional ones in use, the
// changed marks read off the model, Data's rule (never on a page break or a page number, always with a repeat or
// rules), filled template content, and the name the header renames.

const at = { dx: { unit: 'mm', value: 10 }, dy: { unit: 'mm', value: 10 } } as const
const plain: BlockPanelContext = { isFilled: false, hasFields: false, mode: 'template' }
const withFields: BlockPanelContext = { isFilled: false, hasFields: true, mode: 'template' }

function paragraph(extra: Partial<BlockNode> = {}): BlockNode {
   return leaf('text', 'p', { richText: [{ text: 'Claire Vasseur' }], ...extra })
}

function frame(body: FlowNode[], extra: Partial<PlacedNode> = {}): PlacedNode {
   return { kind: 'placed', id: 'box', ...at, width: { unit: 'mm', value: 80 }, body, ...extra }
}

function table(extra: Partial<BlockNode> = {}): BlockNode {
   return leaf('table', 'table', { richHeaders: [[{ text: 'Item' }], [{ text: 'Amount' }]], richRows: [[[{ text: 'Paper' }], [{ text: '4' }]]], ...extra })
}

function ids(document: TypstDocument, nodeId: string, context = plain): BlockPanelSectionId[] {
   return blockPanelSections(document, nodeId, context).map(section => section.id)
}

function section(document: TypstDocument, nodeId: string, id: BlockPanelSectionId, context = plain) {
   const found = blockPanelSections(document, nodeId, context).find(entry => entry.id === id)
   if (found === undefined) throw new Error(`no ${id} section`)
   return found
}

function footerDocument(cellBody: FlowNode): TypstDocument {
   const grid: GridNode = {
      kind: 'grid', id: 'footer', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }],
      cells: [{ id: 'left', body: [leaf('legal', 'p')] }, { id: 'right', body: [cellBody] }],
   }
   return flowDocument([leaf('flow', 'p')], { masters: [testMaster({ footer: [grid] })] })
}

describe('text typed on the page', () => {
   const content: BlockPanelContext = { isFilled: false, hasFields: false, mode: 'content' }

   it('has no Content section in content mode, and keeps it in template mode', () => {
      const document = flowDocument([paragraph(), leaf('quote', 'quote', { richText: [{ text: 'Mot' }] }), leaf('heading', 'h2', { richText: [{ text: 'Titre' }] })])
      for (const nodeId of ['text', 'quote', 'heading']) {
         expect(ids(document, nodeId, content), nodeId).not.toContain('content')
         expect(ids(document, nodeId), nodeId).toContain('content')
      }
   })

   it('keeps a callout its Content section, for its color', () => {
      const document = flowDocument([leaf('note', 'callout', { style: 'info', richText: [{ text: 'Info' }] })])
      expect(ids(document, 'note', content)).toContain('content')
   })

   it('keeps the Content section of text typed in a window: a placed item that is no slot', () => {
      const document = flowDocument([{ ...frame([leaf('inner', 'callout')]), id: 'box' }])
      expect(ids(document, 'box', content)).toContain('content')
   })
})

describe('the section order', () => {
   it('is one fixed list', () => {
      expect(BLOCK_PANEL_SECTIONS).toEqual(['content', 'slot', 'columns', 'rowsLines', 'text', 'divider', 'layout', 'shape', 'placement', 'frame', 'frameStyle', 'template', 'data', 'placedItems', 'link'])
   })

   it('gives a flow paragraph its text, slot, layout, placed items and link', () => {
      const document = flowDocument([paragraph()])
      expect(ids(document, 'text')).toEqual(['content', 'slot', 'text', 'layout', 'placedItems', 'link'])
      expect(ids(document, 'text', withFields)).toEqual(['content', 'slot', 'text', 'layout', 'data', 'placedItems', 'link'])
   })

   it('gives a quote its Content, slot, layout, placed items and link, as a paragraph', () => {
      const document = flowDocument([leaf('quote', 'quote', { richText: [{ text: 'Passage' }], richAttribution: [{ text: 'Source' }] })])
      expect(ids(document, 'quote')).toEqual(['content', 'slot', 'text', 'layout', 'placedItems', 'link'])
      expect(section(document, 'quote', 'slot').used).toBe(false)
   })

   it('gives a table its caption in Content, then its columns, rows and lines', () => {
      expect(ids(flowDocument([table()]), 'table')).toEqual(['content', 'columns', 'rowsLines', 'layout', 'placedItems', 'link'])
   })

   it('gives every leaf edited in its window no Content section', () => {
      for (const type of ['code', 'math', 'graph', 'diagram'] as const) {
         expect(ids(flowDocument([leaf('leaf', type)]), 'leaf')[0]).toBe('layout')
      }
      expect(ids(flowDocument([leaf('leaf', 'hr')]), 'leaf').slice(0, 2)).toEqual(['divider', 'layout'])
      for (const type of ['list', 'checklist'] as const) {
         expect(ids(flowDocument([leaf('leaf', type)]), 'leaf').slice(0, 2)).toEqual(['text', 'layout'])
      }
   })

   it('gives a flow image its picture, layout, placed items and link', () => {
      expect(ids(flowDocument([imageLeaf('image', 'a.png')]), 'image')).toEqual(['content', 'layout', 'placedItems', 'link'])
   })

   it('gives an image alone in a frame its fill in Frame, no Layout', () => {
      const document = flowDocument([frame([imageLeaf('image', 'a.png')]), leaf('anchor', 'p')])
      expect(ids(document, 'image')).toEqual(['content', 'frame', 'link'])
      expect(ids(document, 'box')).toEqual(['content', 'placement', 'frame', 'frameStyle'])
   })

   it('speaks for a placed item and the text block it holds alone', () => {
      const document = flowDocument([frame([paragraph()]), leaf('anchor', 'p')])
      expect(ids(document, 'box')).toEqual(['content', 'slot', 'text', 'layout', 'placement', 'frame', 'frameStyle', 'link'])
      expect(panelLeafOf(findNode(document, 'box')?.node as FlowNode)?.id).toBe('text')
   })

   it('adds Page template to a page item in template mode, after Frame style', () => {
      const document = flowDocument([leaf('flow', 'p')], { masters: [testMaster({ items: [{ ...frame([paragraph()]), align: 'top-left' }] })] })
      // The item's text is typed on the page in template mode, so no Content field shows.
      expect(ids(document, 'box')).toEqual(['slot', 'text', 'layout', 'placement', 'frame', 'frameStyle', 'template', 'link'])
      expect(ids(document, 'text')).toEqual(['slot', 'text', 'layout', 'template', 'link'])
   })

   it('gives a shape item a Shape section above Placement, and no content, slot or frame style: it holds nothing and its paint is its own', () => {
      const shape: PlacedNode = { ...frame([]), align: 'top-left', height: { unit: 'mm', value: 30 }, layer: 'background', frame: { fill: '#e8eef6' }, shape: { kind: 'star', points: 5, innerRatio: 0.45 } }
      const document = flowDocument([leaf('flow', 'p')], { masters: [testMaster({ items: [shape] })] })
      expect(ids(document, 'box')).toEqual(['shape', 'placement', 'frame', 'template'])
      expect(windowTargetOf(shape)).toBeNull()
   })

   it('gives a line item its length and angle in the Shape section and no Frame section', () => {
      const line: PlacedNode = { ...frame([]), align: 'top-left', layer: 'background', frame: { stroke: { widthPt: 1, color: '#7d8a9c' } }, shape: { kind: 'line' } }
      const document = flowDocument([leaf('flow', 'p')], { masters: [testMaster({ items: [{ ...line, height: undefined }] })] })
      expect(ids(document, 'box')).toEqual(['shape', 'placement', 'template'])
   })

   it('gives a title no text field where it is typed on the page, and its text where it is not', () => {
      const document = flowDocument([{ kind: 'title', id: 'title', richText: [{ text: 'Invoice' }] }])
      expect(ids(document, 'title', { ...plain, mode: 'content' })).not.toContain('content')
      expect(ids(document, 'title', { ...plain, mode: 'template' })).toContain('content')
   })

   it('gives a title its text and a grid its columns', () => {
      const grid: GridNode = { kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'cell', body: [leaf('in-cell', 'p')] }] }
      const document = flowDocument([{ kind: 'title', id: 'title', richText: [{ text: 'Invoice' }] }, grid])
      expect(ids(document, 'title')).toEqual(['content', 'text', 'layout', 'placedItems'])
      expect(ids(document, 'grid')).toEqual(['columns', 'placedItems'])
      expect(ids(document, 'in-cell')).toEqual(['content', 'slot', 'text', 'layout', 'frame', 'link'])
   })

   it('gives a page number in a footer cell its style and the cell alignment, never Data', () => {
      const document = footerDocument({ kind: 'pageNumber', id: 'number', style: 'pageOf' })
      expect(ids(document, 'number', withFields)).toEqual(['content', 'frame'])
   })

   it('gives a page break nothing but its anchored items', () => {
      const document = flowDocument([leaf('text', 'p'), { kind: 'break', id: 'break', break: 'page' }])
      expect(ids(document, 'break', withFields)).toEqual([])
   })

   it('shows only what filling allows on page template content outside template mode', () => {
      const document = flowDocument([leaf('flow', 'p')], { masters: [testMaster({ items: [{ ...frame([paragraph({ slot: { label: 'Recipient', placeholder: '' } })]), align: 'top-left' }] })] })
      // The slot is typed on the page, so filling shows no Content field for it.
      expect(ids(document, 'box', { isFilled: true, hasFields: true, mode: 'content' })).toEqual([])
      expect(filledContentOf(document, 'box').text?.id).toBe('text')
      const open = flowDocument([leaf('flow', 'p')], { masters: [testMaster({ items: [{ ...frame([paragraph()]), align: 'top-left' }] })] })
      // A page item's plain text is typed on the page too.
      expect(ids(open, 'box', { isFilled: true, hasFields: false, mode: 'content' })).toEqual([])
      const locked = flowDocument([leaf('flow', 'p')], { masters: [testMaster({ items: [{ ...frame([paragraph()]), align: 'top-left', lock: 'locked' }] })] })
      expect(ids(locked, 'box', { isFilled: true, hasFields: false, mode: 'content' })).toEqual([])
   })
})

describe('the optional sections', () => {
   it('are in use while they hold something', () => {
      const bare = flowDocument([frame([paragraph()]), leaf('anchor', 'p')])
      expect(section(bare, 'box', 'slot').used).toBe(false)
      expect(section(bare, 'box', 'frameStyle').used).toBe(false)
      expect(section(bare, 'box', 'link').used).toBe(false)
      expect(section(bare, 'anchor', 'placedItems').used).toBe(true)
      expect(section(bare, 'anchor', 'placedItems').changed).toBe(false)

      const filled = flowDocument([frame([paragraph({ slot: { label: 'Slot', placeholder: '' }, handle: 'terms' })], { frame: { radius: { unit: 'mm', value: 2 } } }), leaf('anchor', 'p')])
      expect(section(filled, 'box', 'slot').used).toBe(true)
      expect(section(filled, 'box', 'frameStyle').used).toBe(true)
      expect(section(filled, 'box', 'link').used).toBe(true)
   })
})

describe('the changed marks', () => {
   it('read a value the model stores', () => {
      expect(section(flowDocument([paragraph()]), 'text', 'layout').changed).toBe(false)
      expect(section(flowDocument([paragraph({ align: 'right' })]), 'text', 'layout').changed).toBe(true)
      expect(section(flowDocument([paragraph({ spaceBelowPt: 13.2 })]), 'text', 'layout').changed).toBe(true)
      expect(section(flowDocument([paragraph()]), 'text', 'text').changed).toBe(false)
      expect(section(flowDocument([paragraph({ color: 'accent' })]), 'text', 'text').changed).toBe(true)
      expect(section(flowDocument([paragraph({ keepTogether: true })]), 'text', 'layout').changed).toBe(true)
      expect(section(flowDocument([table()]), 'table', 'columns').changed).toBe(false)
      expect(section(flowDocument([table({ columnAlign: ['left', 'right'] })]), 'table', 'columns').changed).toBe(true)
      expect(section(flowDocument([table({ lines: 'all' })]), 'table', 'rowsLines').changed).toBe(true)
   })

   it('leave a placed item\'s size and offsets out', () => {
      const document = flowDocument([frame([paragraph()], { height: { unit: 'mm', value: 30 } }), leaf('anchor', 'p')])
      expect(section(document, 'box', 'placement').changed).toBe(false)
      expect(section(document, 'box', 'frame').changed).toBe(false)
      const turned = flowDocument([frame([paragraph()], { rotation: -10, layer: 'background' }), leaf('anchor', 'p')])
      expect(section(turned, 'box', 'placement').changed).toBe(true)
      expect(section(turned, 'box', 'frame').changed).toBe(true)
   })

   it('read a slot\'s overflow rule, a lock and the pages a page item shows on', () => {
      const document = flowDocument([leaf('flow', 'p')], { masters: [testMaster({ first: { items: [{ ...frame([paragraph()]), align: 'top-left', lock: 'position' }] } })] })
      expect(section(document, 'box', 'template').changed).toBe(true)
      const slot = flowDocument([paragraph({ slot: { label: 'Slot', placeholder: 'Name', overflow: 'clip' } })])
      expect(section(slot, 'text', 'slot').changed).toBe(true)
   })
})

describe('the Data section', () => {
   it('never shows for a page break or a page number', () => {
      expect(showsDataSection({ kind: 'break', id: 'break', break: 'page' }, true)).toBe(false)
      expect(showsDataSection({ kind: 'pageNumber', id: 'number', style: 'plain' }, true)).toBe(false)
   })

   it('shows on a data document, or wherever a repeat or rules exist', () => {
      const rule = { visibility: { mode: 'showWhen' as const, condition: { join: 'all' as const, terms: [{ path: 'status', operator: 'present' as const }] } } }
      expect(showsDataSection(paragraph(), true)).toBe(true)
      expect(showsDataSection(paragraph(), false)).toBe(false)
      expect(showsDataSection(paragraph({ rules: rule }), false)).toBe(true)
      expect(showsDataSection(table({ rowBindings: [{ row: 0, repeat: 'items' }] }), false)).toBe(true)
      expect(showsDataSection(frame([paragraph({ rules: rule })]), false)).toBe(true)
   })
})

describe('the header', () => {
   it('opens the window of a leaf, a raw node, and the one block a placed item holds', () => {
      expect(windowTargetOf(table())).toBe('table')
      expect(windowTargetOf({ kind: 'raw', id: 'raw', source: '' })).toBe('raw')
      expect(windowTargetOf(frame([paragraph()]))).toBe('text')
      expect(windowTargetOf(frame([imageLeaf('image', 'a.png')]))).toBe('image')
      expect(windowTargetOf(frame([table()]))).toBe('table')
      expect(windowTargetOf(frame([paragraph(), leaf('second', 'p')]))).toBeNull()
      expect(windowTargetOf({ kind: 'title', id: 'title', richText: [] })).toBeNull()
   })

   it('renames a placed item by its label, or the slot it holds alone', () => {
      expect(nameTargetOf(frame([paragraph()]))).toEqual({ kind: 'placed', nodeId: 'box', label: '' })
      expect(nameTargetOf(frame([paragraph()], { label: 'Stamp' }))).toEqual({ kind: 'placed', nodeId: 'box', label: 'Stamp' })
      expect(nameTargetOf(frame([paragraph({ slot: { label: 'Recipient', placeholder: '' } })], { label: 'Ignored' })))
         .toEqual({ kind: 'slot', nodeId: 'text', label: 'Recipient' })
      expect(nameTargetOf(paragraph({ slot: { label: 'Recipient', placeholder: '' } }))).toEqual({ kind: 'slot', nodeId: 'text', label: 'Recipient' })
      expect(nameTargetOf(paragraph())).toBeNull()
      expect(nameTargetOf({ kind: 'title', id: 'title', richText: [] })).toBeNull()
   })

   it('sets a placed label (empty clears it) and a slot label (empty refused)', () => {
      const document = flowDocument([frame([paragraph()]), leaf('anchor', 'p')])
      const target = nameTargetOf(findNode(document, 'box')?.node as FlowNode)
      if (target === null) throw new Error('no name target')
      const named = renameNameTarget(document, target, '  Stamp ').document
      expect((findNode(named, 'box')?.node as PlacedNode).label).toBe('Stamp')
      const cleared = renameNameTarget(named, { kind: 'placed', nodeId: 'box', label: 'Stamp' }, '  ').document
      expect('label' in (findNode(cleared, 'box')?.node as PlacedNode)).toBe(false)

      const slotted = flowDocument([paragraph({ slot: { label: 'Recipient', placeholder: 'Name' } })])
      const slotTarget = { kind: 'slot', nodeId: 'text', label: 'Recipient' } as const
      expect(renameNameTarget(slotted, slotTarget, '   ').touched).toEqual([])
      const renamed = renameNameTarget(slotted, slotTarget, 'Client').document
      expect((findNode(renamed, 'text')?.node as BlockNode).slot).toEqual({ label: 'Client', placeholder: 'Name' })
   })
})

describe('the Slot section inside a Repeat', () => {
   it('is not offered, as the node menu refuses it, and stays to take an existing slot off', () => {
      const document = flowDocument([
         { kind: 'repeat', id: 'cards', array: 'exhibitors', body: [paragraph(), leaf('kept', 'p', { richText: [], slot: { label: 'Name', placeholder: '' } })] },
      ])
      expect(ids(document, 'text')).not.toContain('slot')
      expect(ids(document, 'kept')).toContain('slot')
      expect(ids(flowDocument([paragraph()]), 'text')).toContain('slot')
   })
})

describe('a Repeat and a repeated grid row', () => {
   const cards: RepeatNode = { kind: 'repeat', id: 'cards', array: 'exhibitors', body: [paragraph()] }
   const papers: GridNode = { kind: 'grid', id: 'papers', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'cell', body: [] }], repeat: { array: 'papers' } }

   it('give a Repeat Columns (its copies per line), Layout (its spaces) and Data, marked changed off their defaults', () => {
      expect(ids(flowDocument([cards]), 'cards')).toEqual(['columns', 'layout', 'data', 'placedItems'])
      expect(section(flowDocument([cards]), 'cards', 'columns').changed).toBe(false)
      expect(section(flowDocument([cards]), 'cards', 'data').changed).toBe(false)
      const spaced = flowDocument([{ ...cards, columns: 2, spaceAbovePt: 11 }])
      expect(section(spaced, 'cards', 'columns').changed).toBe(true)
      expect(section(spaced, 'cards', 'layout').changed).toBe(true)
      const filtered = flowDocument([{ ...cards, itemRules: visibility('showWhen', compare('exhibitors[].hall', 'present')) }])
      expect(section(filtered, 'cards', 'data').changed).toBe(true)
   })

   it('show Data on a repeated grid row even outside a data document', () => {
      expect(showsDataSection(papers, false)).toBe(true)
      expect(ids(flowDocument([papers]), 'papers')).toContain('data')
   })
})

describe('Place an item here', () => {
   it('anchors to a node of the main flow or of a Repeat\'s template, never one in a grid cell or a container', () => {
      const inRepeat = paragraph({ id: 'in-repeat' })
      const inCell = paragraph({ id: 'in-cell' })
      const inColumns = paragraph({ id: 'in-columns' })
      const document = flowDocument([
         paragraph({ id: 'top' }),
         { kind: 'repeat', id: 'cards', array: 'items', body: [inRepeat] },
         { kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'cell', body: [inCell] }] },
         { kind: 'columns', id: 'columns', count: 2, body: [inColumns] },
      ])
      const can = (id: string): boolean => {
         const node = findNode(document, id)?.node
         return node !== undefined && canPlaceItemAt(document, node)
      }
      expect(['top', 'in-repeat', 'in-cell', 'in-columns'].map(can)).toEqual([true, true, false, false])
      expect(ids(document, 'in-repeat')).toContain('placedItems')
   })
})

describe('a property read from the data', () => {
   it('marks Data as in use on a node reading one, and shows Data even with no field declared', () => {
      const plainCallout = flowDocument([leaf('note', 'callout', { richText: [{ text: 'Offer' }] })])
      expect(ids(plainCallout, 'note')).not.toContain('data')
      const bound = flowDocument([leaf('note', 'callout', { richText: [{ text: 'Offer' }], from: { calloutColor: 'brand' } })])
      expect(section(bound, 'note', 'data').changed).toBe(true)
      expect(section(plainCallout, 'note', 'data', withFields).changed).toBe(false)
   })

   it('marks the Data of an image frame whose image reads the data, and keeps its Frame style in use for a bound fill', () => {
      const logo = leaf('logo', 'image', { asset: 'a', from: { image: 'logo' } })
      const document = flowDocument([frame([logo], { from: { fill: 'tint' } })])
      expect(section(document, 'box', 'data', withFields).changed).toBe(true)
      expect(section(document, 'box', 'frameStyle')).toMatchObject({ used: true, changed: true })
      const bare = flowDocument([frame([leaf('logo', 'image', { asset: 'a' })])])
      expect(section(bare, 'box', 'frameStyle')).toMatchObject({ used: false, changed: false })
      expect(section(bare, 'box', 'data', withFields).changed).toBe(false)
   })
})

describe('the Focused level', () => {
   const focused = (document: TypstDocument): TypstDocument => ({ ...document, density: 'focused' })

   it('hides the slot section, so a slot\'s Overflow and Placeholder are not in the panel', () => {
      const slotted = flowDocument([paragraph({ slot: { label: 'Recipient', placeholder: 'Name', overflow: 'clip' } })])
      expect(ids(slotted, 'text')).toContain('slot')
      expect(ids(focused(slotted), 'text')).not.toContain('slot')
      expect(ids(focused(flowDocument([leaf('flow', 'p')])), 'flow')).toEqual(['content', 'text', 'layout', 'placedItems', 'link'])
   })

   it('hides Placement and the page template Lock on an item', () => {
      const document = flowDocument([frame([paragraph()]), leaf('anchor', 'p')])
      expect(ids(document, 'box')).toContain('placement')
      expect(ids(focused(document), 'box')).toEqual(['content', 'text', 'layout', 'frame', 'frameStyle', 'link'])
      const template = flowDocument([leaf('flow', 'p')], { masters: [testMaster({ items: [{ ...frame([paragraph()]), align: 'top-left' }] })] })
      expect(ids(focused(template), 'box')).not.toContain('template')
   })

   it('keeps Standard and Pro as they were', () => {
      const document = flowDocument([frame([paragraph()]), leaf('anchor', 'p')])
      expect(ids({ ...document, density: 'pro' }, 'box')).toEqual(ids(document, 'box'))
   })
})
