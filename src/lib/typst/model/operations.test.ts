import { describe, it, expect } from 'vitest'
import { buildTypstFixture, PNG_KEY, sequentialIds } from './fixtures'
import { collectSubtreeIds, findCell, findMaster, findNode, walkDocument } from './nodeIndex'
import { addAsset, duplicateNode, insertNodes, moveNode, moveNodeStep, removeNodes, updateLeaf, updateNode } from './operations'
import { serializeTypstDocument } from './serialize'
import type { BlockNode, FlowNode, TypstDocument } from './types'

function paragraph(id: string, text = 'x'): BlockNode {
   return { kind: 'block', id, type: 'p', richText: [{ text }] }
}

function flowIds(document: TypstDocument): string[] {
   return document.flow.map(node => node.id)
}

function allIds(document: TypstDocument): string[] {
   const ids = document.masters.map(master => master.id)
   walkDocument(document, location => ids.push(location.node.id), location => ids.push(location.cell.id))
   return ids
}

// ###########
// # LOOKUPS #
// ###########

describe('findNode', () => {
   it('finds a top-level node with its parent and index', () => {
      const location = findNode(buildTypstFixture(), 'paragraph')
      expect(location?.parent).toEqual({ kind: 'flow' })
      expect(location?.index).toBe(2)
      expect(location?.ancestors).toEqual([])
      expect(location?.region).toBe('flow')
   })

   it('finds a node in a grid cell with its parent path', () => {
      const location = findNode(buildTypstFixture(), 'cell-text')
      expect(location?.parent).toEqual({ kind: 'cell', gridId: 'grid', cellId: 'cell-right' })
      expect(location?.ancestors).toEqual(['grid', 'cell-right'])
   })

   it('finds nodes inside masters, scoped regions included', () => {
      const document = buildTypstFixture()
      const pageNumber = findNode(document, 'header-page-number')
      expect(pageNumber?.region).toBe('header')
      expect(pageNumber?.ancestors).toEqual(['master-main', 'header-grid', 'header-cell-right'])
      expect(findNode(document, 'wide-first-header')?.parent).toEqual({ kind: 'masterRegion', masterId: 'master-wide', region: 'header', pages: 'first' })
      expect(findNode(document, 'stamp')?.region).toBe('items')
   })

   it('finds cells and masters, and returns null for an unknown id', () => {
      const document = buildTypstFixture()
      expect(findCell(document, 'cell-left')?.gridId).toBe('grid')
      expect(findMaster(document, 'master-wide')?.name).toBe('Wide')
      expect(findNode(document, 'nope')).toBeNull()
   })

   it('caches the index per document object', () => {
      const document = buildTypstFixture()
      expect(findNode(document, 'raw')).toBe(findNode(document, 'raw'))
   })
})

// ##########
// # UPDATE #
// ##########

describe('updateLeaf', () => {
   it('patches a leaf, touches its id and shares untouched subtrees', () => {
      const document = buildTypstFixture()
      const result = updateLeaf(document, 'cell-text', { richText: [{ text: 'Changed' }] })
      expect(result.touched).toEqual(['cell-text'])
      expect(findNode(result.document, 'cell-text')?.node).toMatchObject({ richText: [{ text: 'Changed' }] })
      expect(result.document.masters).toBe(document.masters)
      expect(result.document.flow[5]).toBe(document.flow[5])
      expect(document.flow[3]).not.toBe(result.document.flow[3])
      expect(findNode(document, 'cell-text')?.node).toMatchObject({ richText: [{ text: 'Droite' }] })
   })

   it('accepts a function patch computed from the current leaf', () => {
      const result = updateLeaf(buildTypstFixture(), 'paragraph', leaf => ({ richText: [...(leaf.richText ?? []), { text: '!' }] }))
      expect((findNode(result.document, 'paragraph')?.node as BlockNode).richText?.at(-1)).toEqual({ text: '!' })
   })

   it('patches a leaf inside a master region', () => {
      const result = updateLeaf(buildTypstFixture(), 'header-text', { align: 'center' })
      expect(findNode(result.document, 'header-text')?.node).toMatchObject({ align: 'center' })
   })

   it('returns the same document when nothing changes', () => {
      const document = buildTypstFixture()
      const leaf = findNode(document, 'paragraph')?.node as BlockNode
      const result = updateLeaf(document, 'paragraph', { richText: leaf.richText, type: 'p' })
      expect(result.document).toBe(document)
      expect(result.touched).toEqual([])
      expect(updateLeaf(document, 'paragraph', () => ({})).document).toBe(document)
   })

   it('refuses an unknown id, a non-leaf node and an id change', () => {
      const document = buildTypstFixture()
      expect(updateLeaf(document, 'nope', { align: 'left' }).document).toBe(document)
      expect(updateLeaf(document, 'grid', { align: 'left' }).document).toBe(document)
      expect(updateLeaf(document, 'paragraph', { id: 'other' } as never).document).toBe(document)
   })
})

describe('updateNode', () => {
   it('patches a structural node of the named kind', () => {
      const result = updateNode(buildTypstFixture(), 'grid', 'grid', { columnGap: { unit: 'pt', value: 12 } })
      expect(result.touched).toEqual(['grid'])
      expect(findNode(result.document, 'grid')?.node).toMatchObject({ columnGap: { unit: 'pt', value: 12 } })
   })

   it('refuses a kind mismatch and returns the same document for a no-op', () => {
      const document = buildTypstFixture()
      expect(updateNode(document, 'grid', 'columns', { count: 3 }).document).toBe(document)
      expect(updateNode(document, 'columns', 'columns', { count: 2 }).document).toBe(document)
   })

   it('checks a break master switch against the masters', () => {
      const document = buildTypstFixture()
      expect(updateNode(document, 'break', 'break', { master: 'master-main' }).touched).toEqual(['break'])
      expect(updateNode(document, 'break', 'break', { master: 'no-such-master' }).document).toBe(document)
   })

   it('checks replaced cells like an insert', () => {
      const document = buildTypstFixture()
      const reused = updateNode(document, 'grid', 'grid', {
         cells: [{ id: 'cell-left', body: [paragraph('cell-text')] }],
      })
      expect(reused.touched).toEqual(['grid'])
      expect(findNode(reused.document, 'cell-image')).toBeNull()
      const clashing = updateNode(document, 'grid', 'grid', { cells: [{ id: 'cell-left', body: [paragraph('paragraph')] }] })
      expect(clashing.document).toBe(document)
      const misplaced = updateNode(document, 'grid', 'grid', {
         cells: [{ id: 'cell-left', body: [{ kind: 'pageNumber', id: 'number', style: 'plain' }] }],
      })
      expect(misplaced.document).toBe(document)
   })
})

// ##########
// # INSERT #
// ##########

describe('insertNodes', () => {
   it('inserts into the flow at an index', () => {
      const result = insertNodes(buildTypstFixture(), { kind: 'flow' }, 1, [paragraph('new-a'), paragraph('new-b')])
      expect(result.touched).toEqual(['new-a', 'new-b'])
      expect(flowIds(result.document).slice(0, 4)).toEqual(['title', 'new-a', 'new-b', 'heading'])
   })

   it('inserts into a cell, a body and a master region', () => {
      let document = buildTypstFixture()
      document = insertNodes(document, { kind: 'cell', gridId: 'grid', cellId: 'cell-left' }, 1, [paragraph('in-cell')]).document
      document = insertNodes(document, { kind: 'body', nodeId: 'placed' }, 0, [paragraph('in-placed')]).document
      document = insertNodes(document, { kind: 'masterRegion', masterId: 'master-main', region: 'footer' }, 1, [paragraph('in-footer')]).document
      expect(findNode(document, 'in-cell')?.parent).toEqual({ kind: 'cell', gridId: 'grid', cellId: 'cell-left' })
      expect(findNode(document, 'in-placed')?.index).toBe(0)
      expect(findNode(document, 'in-footer')?.region).toBe('footer')
   })

   it('creates an absent region on first insert', () => {
      const document = buildTypstFixture()
      const parent = { kind: 'masterRegion', masterId: 'master-main', region: 'footer', pages: 'first' } as const
      const result = insertNodes(document, parent, 0, [paragraph('first-footer')])
      expect(result.document.masters[0].first?.footer?.map(node => node.id)).toEqual(['first-footer'])
      expect(result.document.masters[1]).toBe(document.masters[1])
   })

   it('allows a page number anywhere in the page templates, page items included, nowhere in the flow', () => {
      const document = buildTypstFixture()
      const number: FlowNode = { kind: 'pageNumber', id: 'number', style: 'slash' }
      expect(insertNodes(document, { kind: 'cell', gridId: 'header-grid', cellId: 'header-cell-left' }, 0, [number]).touched).toEqual(['number'])
      expect(insertNodes(document, { kind: 'masterRegion', masterId: 'master-main', region: 'footer' }, 0, [number]).touched).toEqual(['number'])
      expect(insertNodes(document, { kind: 'body', nodeId: 'stamp' }, 0, [number]).touched).toEqual(['number'])
      expect(insertNodes(document, { kind: 'flow' }, 0, [number]).document).toBe(document)
      expect(insertNodes(document, { kind: 'body', nodeId: 'placed' }, 0, [number]).document).toBe(document)
   })

   it('allows a break at the top of the flow only, naming an existing master', () => {
      const document = buildTypstFixture()
      const pageBreak: FlowNode = { kind: 'break', id: 'break-new', break: 'page' }
      expect(insertNodes(document, { kind: 'flow' }, 2, [pageBreak]).touched).toEqual(['break-new'])
      expect(insertNodes(document, { kind: 'cell', gridId: 'grid', cellId: 'cell-left' }, 0, [pageBreak]).document).toBe(document)
      const nested: FlowNode = { kind: 'columns', id: 'wrapper', count: 1, body: [pageBreak] }
      expect(insertNodes(document, { kind: 'flow' }, 0, [nested]).document).toBe(document)
      expect(insertNodes(document, { kind: 'flow' }, 0, [{ ...pageBreak, master: 'ghost' }]).document).toBe(document)
   })

   it('allows placed nodes only in master items', () => {
      const document = buildTypstFixture()
      const items = { kind: 'masterRegion', masterId: 'master-main', region: 'items' } as const
      expect(insertNodes(document, items, 0, [paragraph('loose')]).document).toBe(document)
      const placed: FlowNode = { kind: 'placed', id: 'logo', align: 'bottom', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [] }
      expect(insertNodes(document, items, 1, [placed]).touched).toEqual(['logo'])
   })

   it('refuses reused ids, bad indexes, unknown parents and an empty list', () => {
      const document = buildTypstFixture()
      expect(insertNodes(document, { kind: 'flow' }, 0, [paragraph('paragraph')]).document).toBe(document)
      expect(insertNodes(document, { kind: 'flow' }, 0, [paragraph('twin'), paragraph('twin')]).document).toBe(document)
      expect(insertNodes(document, { kind: 'flow' }, 0, [paragraph('cell-left')]).document).toBe(document)
      expect(insertNodes(document, { kind: 'flow' }, 0, [paragraph('master-wide')]).document).toBe(document)
      expect(insertNodes(document, { kind: 'flow' }, 99, [paragraph('late')]).document).toBe(document)
      expect(insertNodes(document, { kind: 'flow' }, -1, [paragraph('early')]).document).toBe(document)
      expect(insertNodes(document, { kind: 'body', nodeId: 'grid' }, 0, [paragraph('wrong')]).document).toBe(document)
      expect(insertNodes(document, { kind: 'cell', gridId: 'grid', cellId: 'nope' }, 0, [paragraph('lost')]).document).toBe(document)
      expect(insertNodes(document, { kind: 'flow' }, 0, []).document).toBe(document)
   })
})

// ##########
// # REMOVE #
// ##########

describe('removeNodes', () => {
   it('removes nodes with their subtrees and reports the removed roots', () => {
      const document = buildTypstFixture()
      const result = removeNodes(document, ['grid', 'cell-text', 'raw', 'nope'])
      expect(result.touched).toEqual(['grid', 'raw'])
      expect(findNode(result.document, 'grid')).toBeNull()
      expect(findNode(result.document, 'cell-image')).toBeNull()
      expect(findCell(result.document, 'cell-left')).toBeNull()
      expect(flowIds(result.document)).not.toContain('raw')
   })

   it('removes from master regions', () => {
      const result = removeNodes(buildTypstFixture(), ['header-page-number', 'stamp'])
      expect(result.document.masters[0].items).toEqual([])
      expect(findNode(result.document, 'header-page-number')).toBeNull()
   })

   it('returns the same document when no id exists', () => {
      const document = buildTypstFixture()
      expect(removeNodes(document, ['nope']).document).toBe(document)
      expect(removeNodes(document, []).touched).toEqual([])
   })
})

// ########
// # MOVE #
// ########

describe('moveNode', () => {
   it('moves within one list, the index counted after removal', () => {
      const result = moveNode(buildTypstFixture(), 'title', { kind: 'flow' }, 2)
      expect(result.touched).toEqual(['title'])
      expect(flowIds(result.document).slice(0, 3)).toEqual(['heading', 'paragraph', 'title'])
   })

   it('moves across parents, into a cell and out to a master region', () => {
      let document = buildTypstFixture()
      document = moveNode(document, 'paragraph', { kind: 'cell', gridId: 'grid', cellId: 'cell-left' }, 0).document
      expect(findNode(document, 'paragraph')?.ancestors).toEqual(['grid', 'cell-left'])
      document = moveNode(document, 'stamp', { kind: 'masterRegion', masterId: 'master-wide', region: 'items', pages: 'following' }, 0).document
      expect(findNode(document, 'stamp')?.parent).toEqual({ kind: 'masterRegion', masterId: 'master-wide', region: 'items', pages: 'following' })
      expect(findNode(document, 'stamp-text')?.ancestors).toEqual(['master-wide', 'stamp'])
   })

   it('refuses a bare move of a placed item between the page and the flow, which changes its fields', () => {
      const document = buildTypstFixture()
      expect(moveNode(document, 'placed', { kind: 'masterRegion', masterId: 'master-wide', region: 'items' }, 0).document).toBe(document)
      expect(moveNode(document, 'stamp', { kind: 'flow' }, 0).document).toBe(document)
   })

   it('returns the same document for a move onto its own position', () => {
      const document = buildTypstFixture()
      expect(moveNode(document, 'raw', { kind: 'flow' }, 8).document).toBe(document)
   })

   it('refuses a move into its own subtree', () => {
      const document = buildTypstFixture()
      expect(moveNode(document, 'grid', { kind: 'cell', gridId: 'grid', cellId: 'cell-left' }, 0).document).toBe(document)
      const nested = insertNodes(document, { kind: 'cell', gridId: 'grid', cellId: 'cell-left' }, 0, [
         { kind: 'columns', id: 'inner', count: 1, body: [] },
      ]).document
      expect(moveNode(nested, 'grid', { kind: 'body', nodeId: 'inner' }, 0).document).toBe(nested)
   })

   it('refuses a move that breaks a placement rule or lands out of range', () => {
      const document = buildTypstFixture()
      expect(moveNode(document, 'break', { kind: 'cell', gridId: 'grid', cellId: 'cell-left' }, 0).document).toBe(document)
      expect(moveNode(document, 'header-page-number', { kind: 'flow' }, 0).document).toBe(document)
      expect(moveNode(document, 'paragraph', { kind: 'masterRegion', masterId: 'master-main', region: 'items' }, 0).document).toBe(document)
      expect(moveNode(document, 'paragraph', { kind: 'flow' }, 10).document).toBe(document)
   })
})

// #############
// # DUPLICATE #
// #############

describe('duplicateNode', () => {
   it('inserts a deep copy right after the original with fresh ids everywhere', () => {
      const document = buildTypstFixture()
      const result = duplicateNode(document, 'grid', sequentialIds('copy'))
      const copyId = result.touched[0]
      expect(flowIds(result.document).slice(3, 5)).toEqual(['grid', copyId])
      const copy = findNode(result.document, copyId)?.node
      expect(copy?.kind).toBe('grid')
      const copyIds = collectSubtreeIds([copy as FlowNode])
      expect(copyIds.every(id => id.startsWith('copy-'))).toBe(true)
      const ids = allIds(result.document)
      expect(new Set(ids).size).toBe(ids.length)
   })

   it('shares asset keys and refreshes list item ids', () => {
      let result = duplicateNode(buildTypstFixture(), 'cell-image', sequentialIds('copy'))
      expect(findNode(result.document, result.touched[0])?.node).toMatchObject({ asset: PNG_KEY })
      expect(Object.keys(result.document.assets)).toEqual([PNG_KEY])
      result = duplicateNode(buildTypstFixture(), 'columns-list', sequentialIds('copy'))
      const list = findNode(result.document, result.touched[0])?.node as BlockNode
      expect(list.items?.[0].id).toMatch(/^copy-/)
      expect(list.items?.[0].children[0].id).toMatch(/^copy-/)
   })

   it('refuses a generator that reuses an id, and an unknown id', () => {
      const document = buildTypstFixture()
      expect(duplicateNode(document, 'paragraph', () => 'raw').document).toBe(document)
      expect(duplicateNode(document, 'nope', sequentialIds('copy')).document).toBe(document)
   })
})

// ##########
// # ASSETS #
// ##########

describe('an image removed from the flow', () => {
   it('keeps its bytes in memory for undo, and leaves them out of the saved file', () => {
      const document = buildTypstFixture()
      const removed = removeNodes(document, ['cell-image'])
      expect(removed.document.assets[PNG_KEY]).toBe(document.assets[PNG_KEY])
      // The undo snapshot is the document before the removal; putting it back needs no bytes from anywhere.
      expect(findNode(document, 'cell-image')?.node).toMatchObject({ asset: PNG_KEY })
      expect(serializeTypstDocument(removed.document).assets).toEqual({})
      expect(Object.keys(serializeTypstDocument(document).assets)).toEqual([PNG_KEY])
   })
})

describe('addAsset', () => {
   it('adds a new asset and keeps the first bytes for a known hash', () => {
      const document = buildTypstFixture()
      const key = '0123456789abcdef0123456789abcdef'
      const added = addAsset(document, key, { src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' })
      expect(added.document.assets[key]).toBeDefined()
      expect(added.touched).toEqual([])
      expect(addAsset(document, PNG_KEY, { src: 'data:other' }).document).toBe(document)
   })
})

// ##################
// # ANCHORED ITEMS #
// ##################

function item(id: string): FlowNode {
   return { kind: 'placed', id, dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [paragraph(`${id}-text`)] }
}

function heading(id: string): FlowNode {
   return { kind: 'block', id, type: 'h2', richText: [{ text: id }] }
}

function flowDocument(flow: FlowNode[]): TypstDocument {
   return { ...buildTypstFixture(), flow }
}

describe('anchored items travel with their node', () => {
   // a, [seal] totals, b: the seal is anchored to the totals.
   const invoice = (): TypstDocument => flowDocument([paragraph('a'), item('seal'), paragraph('totals'), paragraph('b')])

   it('moves with its node in one step, landing before another node\'s items', () => {
      const document = invoice()
      const moved = moveNode(document, 'totals', { kind: 'flow' }, 0)
      expect(flowIds(moved.document)).toEqual(['seal', 'totals', 'a', 'b'])
      expect(moved.touched).toEqual(['totals', 'seal'])
      const withOther = flowDocument([paragraph('a'), item('mark'), paragraph('b'), item('seal'), paragraph('totals')])
      expect(flowIds(moveNode(withOther, 'totals', { kind: 'flow' }, 2).document)).toEqual(['a', 'seal', 'totals', 'mark', 'b'])
   })

   it('steps up and down past a neighbor and its items', () => {
      const document = flowDocument([item('mark'), paragraph('a'), item('seal'), paragraph('totals'), paragraph('b')])
      expect(flowIds(moveNodeStep(document, 'totals', 'up').document)).toEqual(['seal', 'totals', 'mark', 'a', 'b'])
      expect(flowIds(moveNodeStep(document, 'totals', 'down').document)).toEqual(['mark', 'a', 'b', 'seal', 'totals'])
      expect(flowIds(moveNodeStep(document, 'a', 'down').document)).toEqual(['seal', 'totals', 'mark', 'a', 'b'])
      expect(moveNodeStep(document, 'b', 'down').document).toBe(document)
      expect(moveNodeStep(flowDocument([item('seal'), paragraph('a')]), 'a', 'up').document.flow.map(node => node.id)).toEqual(['seal', 'a'])
      expect(flowIds(moveNodeStep(document, 'seal', 'up').document)).toEqual(['mark', 'seal', 'a', 'totals', 'b'])
   })

   it('duplicates with its node, the node\'s copy touched first', () => {
      const result = duplicateNode(invoice(), 'totals', sequentialIds('copy'))
      expect(flowIds(result.document)).toEqual(['a', 'seal', 'totals', 'copy-2', 'copy-1', 'b'])
      expect(result.touched).toEqual(['copy-1', 'copy-2'])
   })

   it('is deleted with its node in one step, named as carried', () => {
      const result = removeNodes(invoice(), ['totals'])
      expect(flowIds(result.document)).toEqual(['a', 'b'])
      expect(result.touched).toEqual(['totals', 'seal'])
      expect(result.carried).toEqual(['seal'])
      expect(removeNodes(invoice(), ['totals', 'seal']).carried).toEqual([])
   })

   it('belongs to the node after a heading, and to nothing before a page break', () => {
      const document = flowDocument([paragraph('a'), item('seal'), heading('title'), paragraph('body'), item('loose'), { kind: 'break', id: 'cut', break: 'page' }, paragraph('b')])
      expect(removeNodes(document, ['body']).carried).toEqual(['seal'])
      expect(removeNodes(document, ['title']).carried).toEqual([])
      expect(removeNodes(document, ['b']).carried).toEqual([])
   })

   it('moves alone when it is moved itself, re-anchoring by position', () => {
      const moved = moveNode(invoice(), 'seal', { kind: 'flow' }, 2)
      expect(flowIds(moved.document)).toEqual(['a', 'totals', 'seal', 'b'])
      expect(moved.touched).toEqual(['seal'])
   })
})

describe('the main flow never opens with a page break', () => {
   const pageBreak: FlowNode = { kind: 'break', id: 'cut', break: 'page' }

   it('refuses to insert or move a break first, or to move away what a break follows', () => {
      const document = flowDocument([paragraph('a'), pageBreak, paragraph('b')])
      expect(insertNodes(document, { kind: 'flow' }, 0, [{ ...pageBreak, id: 'other' }]).document).toBe(document)
      expect(moveNode(document, 'cut', { kind: 'flow' }, 0).document).toBe(document)
      expect(moveNode(document, 'a', { kind: 'flow' }, 2).document).toBe(document)
   })

   it('takes an exposed break along when the node before it is deleted', () => {
      const result = removeNodes(flowDocument([paragraph('a'), pageBreak, paragraph('b')]), ['a'])
      expect(flowIds(result.document)).toEqual(['b'])
      expect(result.touched).toEqual(['a', 'cut'])
      expect(result.carried).toEqual([])
   })
})

describe('a placed item\'s body', () => {
   it('takes any flow node, and never a page break', () => {
      const parent = { kind: 'body', nodeId: 'placed' } as const
      const nodes: FlowNode[] = [
         { kind: 'block', id: 'body-image', type: 'image', asset: PNG_KEY },
         { kind: 'block', id: 'body-table', type: 'table', richHeaders: [[{ text: 'H' }]], richRows: [[[{ text: 'x' }]]] },
         { kind: 'block', id: 'body-callout', type: 'callout', richText: [{ text: 'Note' }] },
         { kind: 'grid', id: 'body-grid', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'body-cell', body: [] }] },
         { kind: 'placed', id: 'body-placed', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [] },
         { kind: 'block', id: 'body-slot', type: 'p', richText: [], slot: { label: 'Slot', placeholder: '' } },
         { kind: 'raw', id: 'body-raw', source: '#lorem(3)' },
      ]
      let document = buildTypstFixture()
      for (const node of nodes) document = insertNodes(document, parent, 0, [node]).document
      const body = findNode(document, 'placed')?.node
      expect(body?.kind === 'placed' && body.body.map(node => node.id)).toEqual([...nodes.map(node => node.id).reverse(), 'placed-text'])
      expect(insertNodes(document, parent, 0, [{ kind: 'break', id: 'inner-cut', break: 'page' }]).document).toBe(document)
   })
})
