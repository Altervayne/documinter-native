import { describe, expect, it } from 'vitest'

import { flowDocument, leaf, testMaster } from '../emitTestDocuments'
import { buildRepeatFixture, buildTypstFixture, GIF_DATA_URL, PNG_DATA_URL, PNG_KEY, sequentialIds } from '../model/fixtures'
import { collectSubtreeIds, findNode, walkDocument } from '../model/nodeIndex'
import { parseTypstDocument } from '../model/parse'
import { serializeTypstDocument } from '../model/serialize'
import { MAX_CUSTOM_STYLES } from '../model/styleFields'
import { buildNodesPayload, parseNodesText, serializeNodesPayload, verifyPayloadAssets } from './payload'
import { declareMissingFields, unknownFieldsIn } from './fields'
import { pasteNodes, pasteRefusal, representativeKind } from './paste'
import type { InsertionPlace } from '../catalogInsertion'
import type { CustomStyle, FlowNode, LeafBlock, NodeId, PlacedNode, TypstDocument } from '../model/types'
import type { VerifiedNodesPayload } from './payload'

// A payload landing in a document: through the clipboard's own text, so a paste sees what a real one would.

async function copy(document: TypstDocument, nodeId: NodeId): Promise<VerifiedNodesPayload> {
   const payload = buildNodesPayload(document, nodeId)
   if (payload === null) throw new Error(`no node ${nodeId}`)
   const result = parseNodesText(serializeNodesPayload(payload))
   if (result.status !== 'ok') throw new Error(`refused: ${JSON.stringify(result)}`)
   return verifyPayloadAssets(result.payload)
}

function allIds(document: TypstDocument): NodeId[] {
   const ids: NodeId[] = []
   walkDocument(document, ({ node }) => ids.push(node.id), ({ cell }) => ids.push(cell.id))
   return ids
}

function flowIds(document: TypstDocument): NodeId[] {
   return document.flow.map(node => node.id)
}

const after = (nodeId: NodeId): InsertionPlace => ({ kind: 'after', nodeId })

const placed = (id: string, extra: Partial<PlacedNode> = {}): PlacedNode => ({
   kind: 'placed', id, dx: { unit: 'mm', value: 3 }, dy: { unit: 'mm', value: 4 }, body: [leaf(`${id}-text`, 'p')], ...extra,
})

function paragraphs(...ids: string[]): FlowNode[] {
   return ids.map(id => leaf(id, 'p', { richText: [{ text: id }] }))
}

// #######
// # IDS #
// #######

describe('the ids of a paste', () => {
   it('are all fresh: nodes, cells and list items, the original left where it is', async () => {
      const document = buildTypstFixture()
      const before = new Set(allIds(document))
      const grid = pasteNodes(document, await copy(document, 'grid'), after('grid'), sequentialIds('new'))
      const pastedGrid = collectSubtreeIds([findNode(grid.document, grid.touched[0])!.node])
      expect(pastedGrid).toHaveLength(5)
      expect(pastedGrid.every(pastedId => pastedId.startsWith('new-') && !before.has(pastedId))).toBe(true)
      expect(new Set(allIds(grid.document)).size).toBe(allIds(grid.document).length)

      const columns = pasteNodes(document, await copy(document, 'columns'), after('columns'), sequentialIds('new'))
      const list = (findNode(columns.document, columns.touched[0])!.node as { body: { items: { id: string; children: { id: string }[] }[] }[] }).body[0]
      expect(list.items[0].id).toMatch(/^new-/)
      expect(list.items[0].children[0].id).toMatch(/^new-/)
      expect(list.items[0].id).not.toBe('list-a')
   })

   it('are the same on the two runs of a commit that draws them from one list', async () => {
      const document = buildTypstFixture()
      const payload = await copy(document, 'grid')
      const list: NodeId[] = []
      const run = () => {
         let issued = 0
         return pasteNodes(document, payload, after('grid'), () => {
            if (list.length <= issued) list.push(`id-${list.length}`)
            return list[issued++]
         })
      }
      expect(run()).toEqual(run())
   })

   it('never collide when a copy is pasted twice, the original gone', async () => {
      const document = buildTypstFixture()
      const payload = await copy(document, 'grid')
      const newId = sequentialIds('new')
      const first = pasteNodes(document, payload, after('paragraph'), newId)
      const second = pasteNodes(first.document, payload, after('paragraph'), newId)
      expect(second.touched).not.toEqual(first.touched)
      expect(new Set(allIds(second.document)).size).toBe(allIds(second.document).length)
      expect(flowIds(second.document).slice(2, 5)).toEqual(['paragraph', second.touched[0], first.touched[0]])
   })

   it('give a quote a fresh id and keep its passage, its source and its slot setting', async () => {
      const quote = leaf('quote', 'quote', {
         richText:        [{ text: 'Passage', italic: true }],
         richAttribution: [{ text: 'Author' }],
         slot:            { label: 'Testimonial', placeholder: 'Quote', sourcePlaceholder: 'Customer' },
      })
      const document = flowDocument([quote])
      const pasted = pasteNodes(document, await copy(document, 'quote'), after('quote'), sequentialIds('new'))
      expect(pasted.touched).toEqual(['new-1'])
      expect(findNode(pasted.document, 'new-1')!.node).toEqual({ ...quote, id: 'new-1' })
      expect(findNode(pasted.document, 'quote')!.node).toBe(quote)
   })
})

// ############
// # LANDINGS #
// ############

describe('where a paste lands', () => {
   const document = flowDocument([...paragraphs('a', 'b'), placed('stamp'), leaf('anchor', 'p'), { kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'cell', body: paragraphs('in-cell') }] }, ...paragraphs('c')])

   it('is right after the selected node, in its own list', async () => {
      const payload = await copy(document, 'a')
      const inFlow = pasteNodes(document, payload, after('b'), sequentialIds('n'))
      expect(flowIds(inFlow.document)).toEqual(['a', 'b', 'n-1', 'stamp', 'anchor', 'grid', 'c'])
      const inCell = pasteNodes(document, payload, after('in-cell'), sequentialIds('n'))
      expect(findNode(inCell.document, 'n-1')?.parent).toEqual({ kind: 'cell', gridId: 'grid', cellId: 'cell' })
   })

   it('is after a container, never inside it', async () => {
      const result = pasteNodes(document, await copy(document, 'a'), after('grid'), sequentialIds('n'))
      expect(flowIds(result.document)).toEqual(['a', 'b', 'stamp', 'anchor', 'grid', 'n-1', 'c'])
   })

   it('selects the pasted node, not the items that came with it', async () => {
      const withItems = flowDocument([placed('badge'), leaf('target', 'p'), leaf('end', 'p')])
      const result = pasteNodes(withItems, await copy(withItems, 'target'), after('end'), sequentialIds('n'))
      expect(result.touched).toHaveLength(2)
      expect(findNode(result.document, result.selected!)?.node.kind).toBe('block')
      expect(flowIds(result.document)).toEqual(['badge', 'target', 'end', 'n-1', 'n-3'])
      expect(result.selected).toBe('n-3')
   })

   it('is the end of the main flow with nothing selected, or an index of it', async () => {
      const payload = await copy(document, 'a')
      expect(flowIds(pasteNodes(document, payload, { kind: 'end' }, sequentialIds('n')).document).at(-1)).toBe('n-1')
      expect(flowIds(pasteNodes(document, payload, { kind: 'flowIndex', index: 1 }, sequentialIds('n')).document)[1]).toBe('n-1')
      expect(flowIds(pasteNodes(document, payload, { kind: 'flowIndex', index: 99 }, sequentialIds('n')).document).at(-1)).toBe('n-1')
   })

   it('is an index of the list a body place names', async () => {
      const place: InsertionPlace = { kind: 'body', parent: { kind: 'cell', gridId: 'grid', cellId: 'cell' }, index: 0, replaces: null }
      const result = pasteNodes(document, await copy(document, 'a'), place, sequentialIds('n'))
      expect(findNode(result.document, 'n-1')?.index).toBe(0)
   })

   it('is the start of the anchored run of a node, for a placed item', async () => {
      const result = pasteNodes(document, await copy(document, 'stamp'), after('anchor'), sequentialIds('n'))
      expect(flowIds(result.document)).toEqual(['a', 'b', 'n-1', 'stamp', 'anchor', 'grid', 'c'])
      const second = pasteNodes(document, await copy(document, 'stamp'), after('b'), sequentialIds('n'))
      expect(flowIds(second.document).slice(0, 4)).toEqual(['a', 'n-1', 'b', 'stamp'])
   })

   it('is right after a placed item that a placed item is pasted on, sharing its anchor', async () => {
      const result = pasteNodes(document, await copy(document, 'stamp'), after('stamp'), sequentialIds('n'))
      expect(flowIds(result.document)).toEqual(['a', 'b', 'stamp', 'n-1', 'anchor', 'grid', 'c'])
   })

   it('is after the anchor of a placed item that a node is pasted on, so the items after keep theirs', async () => {
      const result = pasteNodes(document, await copy(document, 'a'), after('stamp'), sequentialIds('n'))
      expect(flowIds(result.document)).toEqual(['a', 'b', 'stamp', 'anchor', 'n-1', 'grid', 'c'])
   })

   it('is after the top-level node holding a container that refuses a page break', async () => {
      const withBreak = flowDocument([...paragraphs('a'), { kind: 'columns', id: 'wrapper', count: 2, body: paragraphs('inner') }, ...paragraphs('z'), { kind: 'break', id: 'cut', break: 'page' }])
      const result = pasteNodes(withBreak, await copy(withBreak, 'cut'), after('inner'), sequentialIds('n'))
      expect(flowIds(result.document)).toEqual(['a', 'wrapper', 'n-1', 'z', 'cut'])
   })

   it('is nowhere for a node that is gone', async () => {
      const result = pasteNodes(document, await copy(document, 'a'), after('ghost'), sequentialIds('n'))
      expect(result.document).toBe(document)
      expect(result.touched).toEqual([])
      expect(result.selected).toBeNull()
   })

   it('is before the node a placed item is anchored to, at the offsets of a drop', async () => {
      const place: InsertionPlace = { kind: 'anchored', anchorId: 'c', dx: { unit: 'mm', value: 7 }, dy: { unit: 'mm', value: 8 } }
      const result = pasteNodes(document, await copy(document, 'a'), place, sequentialIds('n'))
      expect(flowIds(result.document).slice(-2)).toEqual(['n-1', 'c'])
   })
})

describe('where a paste is allowed', () => {
   const document = buildTypstFixture()
   const template = { kind: 'template', masterId: 'master-main' } as const
   const headerList = { kind: 'masterRegion', masterId: 'master-main', region: 'footer' } as const

   it('is the main flow in content mode, and nowhere in a template', async () => {
      const payload = await copy(document, 'paragraph')
      expect(pasteNodes(document, payload, after('footer-text'), sequentialIds('n')).touched).toEqual([])
      expect(pasteNodes(document, payload, { kind: 'body', parent: headerList, index: 0, replaces: null }, sequentialIds('n')).touched).toEqual([])
      expect(pasteNodes(document, payload, after('paragraph'), sequentialIds('n')).touched).toEqual(['n-1'])
   })

   it('is the edited template in template mode, and nowhere in the flow or another template', async () => {
      const payload = await copy(document, 'paragraph')
      const options = { target: template }
      expect(pasteNodes(document, payload, after('footer-text'), sequentialIds('n'), options).touched).toEqual(['n-1'])
      expect(pasteNodes(document, payload, after('paragraph'), sequentialIds('n'), options).touched).toEqual([])
      expect(pasteNodes(document, payload, after('wide-first-header'), sequentialIds('n'), options).touched).toEqual([])
      expect(pasteNodes(document, payload, { kind: 'end' }, sequentialIds('n'), options).touched).toEqual([])
   })

   it('puts a placed item after a page item in the items, keeping its alignment', async () => {
      const result = pasteNodes(document, await copy(document, 'stamp'), after('stamp'), sequentialIds('n'), { target: template })
      expect(result.document.masters[0].items.map(item => item.id)).toEqual(['stamp', 'n-1'])
      expect(findNode(result.document, 'n-1')?.node).toMatchObject({ align: 'top-right', lock: 'position', layer: 'background' })
   })

   it('refuses a node among the page items, which hold placed items only', async () => {
      const result = pasteNodes(document, await copy(document, 'paragraph'), after('stamp'), sequentialIds('n'), { target: template })
      expect(result.touched).toEqual([])
   })

   it('never puts a node into a shape item, which holds nothing, and lands beside it instead', async () => {
      const band: PlacedNode = {
         kind: 'placed', id: 'band', align: 'top-left', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, width: { unit: 'mm', value: 210 },
         height: { unit: 'mm', value: 30 }, layer: 'background', frame: { fill: '#1f3a5f' }, shape: { kind: 'rectangle' }, body: [],
      }
      const decorated = { ...document, masters: [{ ...document.masters[0], items: [...document.masters[0].items, band] }, ...document.masters.slice(1)] }
      const payload = await copy(document, 'paragraph')
      const into = pasteNodes(decorated, payload, { kind: 'body', parent: { kind: 'body', nodeId: 'band' }, index: 0, replaces: null }, sequentialIds('n'), { target: template })
      expect(into.touched).toEqual([])
      expect(pasteRefusal(decorated, payload, { kind: 'body', parent: { kind: 'body', nodeId: 'band' }, index: 0, replaces: null }, { target: template })).toBe('other')
      const beside = pasteNodes(decorated, await copy(document, 'stamp'), after('band'), sequentialIds('n'), { target: template })
      expect(beside.touched).toEqual(['n-1'])
      expect(findNode(beside.document, 'band')?.node).toMatchObject({ body: [] })
   })
})

describe('a page background paste', () => {
   const document = buildTypstFixture()
   const place = (itemId: string): InsertionPlace => ({ kind: 'pageItem', masterId: 'master-main', itemId, dx: { unit: 'mm', value: 12 }, dy: { unit: 'mm', value: 34 } })
   const options = { target: { kind: 'template', masterId: 'master-main' } } as const

   it('wraps a node in a new page item at the offsets', async () => {
      const result = pasteNodes(document, await copy(document, 'paragraph'), place('wrapper'), sequentialIds('n'), options)
      expect(result.selected).toBe('wrapper')
      expect(result.document.masters[0].items.at(-1)).toMatchObject({
         id: 'wrapper', align: 'top-left', lock: 'position', dx: { unit: 'mm', value: 12 }, dy: { unit: 'mm', value: 34 },
         width: { unit: 'mm', value: 60 }, body: [{ kind: 'block', id: 'n-1' }],
      })
   })

   it('lands a placed item as a page item at the offsets', async () => {
      const result = pasteNodes(document, await copy(document, 'placed'), place('unused'), sequentialIds('n'), options)
      expect(result.document.masters[0].items.at(-1)).toMatchObject({
         id: 'n-1', align: 'top-left', lock: 'position', dx: { unit: 'mm', value: 12 }, dy: { unit: 'mm', value: 34 },
      })
   })

   it('keeps the placed items that came with a node, in its page item', async () => {
      const withItem = flowDocument([placed('badge'), leaf('target', 'p')], { masters: [testMaster()] })
      const result = pasteNodes(withItem, await copy(withItem, 'target'), { kind: 'pageItem', masterId: 'master', itemId: 'wrapper', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 } }, sequentialIds('n'), { target: { kind: 'template', masterId: 'master' } })
      const item = result.document.masters[0].items[0]
      expect(item.body.map(node => node.kind)).toEqual(['placed', 'block'])
      expect(item.body[0]).not.toHaveProperty('align')
   })

   it('refuses a page break, a Repeat and the main flow\'s content mode', async () => {
      expect(pasteNodes(document, await copy(document, 'break'), place('w'), sequentialIds('n'), options).touched).toEqual([])
      const repeats = buildRepeatFixture()
      const repeatPlace: InsertionPlace = { kind: 'pageItem', masterId: 'master', itemId: 'w', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 } }
      expect(pasteNodes(repeats, await copy(repeats, 'cards'), repeatPlace, sequentialIds('n'), { target: { kind: 'template', masterId: 'master' } }).touched).toEqual([])
      expect(pasteNodes(document, await copy(document, 'paragraph'), place('w'), sequentialIds('n')).touched).toEqual([])
   })
})

// ##########
// # PLACED #
// ##########

describe('a placed item changing place', () => {
   const document = buildTypstFixture()

   it('loses its alignment and lock pasted into the flow, keeping the rest', async () => {
      const result = pasteNodes(document, await copy(document, 'stamp'), after('paragraph'), sequentialIds('n'))
      const item = findNode(result.document, 'n-1')?.node as PlacedNode
      expect(item).not.toHaveProperty('align')
      expect(item).not.toHaveProperty('lock')
      expect(item).toMatchObject({ layer: 'background', frame: { fill: '#fff4f2' } })
   })

   it('loses a lock held lower down too', async () => {
      const lockedInside = flowDocument([placed('outer', { lock: 'position', body: [placed('inner', { lock: 'locked' })] }), leaf('after', 'p')])
      const payload = await copy(lockedInside, 'outer')
      const intoFlow = pasteNodes(lockedInside, payload, { kind: 'end' }, sequentialIds('n'))
      expect(JSON.stringify(findNode(intoFlow.document, 'n-1')?.node)).not.toContain('"lock"')
   })

   it('keeps its lock pasted into a header, and has no alignment there', async () => {
      const result = pasteNodes(document, await copy(document, 'stamp'), after('header-grid'), sequentialIds('n'), { target: { kind: 'template', masterId: 'master-main' } })
      expect(findNode(result.document, 'n-1')?.node).toMatchObject({ lock: 'position' })
      expect(findNode(result.document, 'n-1')?.node).not.toHaveProperty('align')
   })

   it('gains the top left and a position lock coming from the flow into a template\'s items', async () => {
      const result = pasteNodes(document, await copy(document, 'placed'), after('stamp'), sequentialIds('n'), { target: { kind: 'template', masterId: 'master-main' } })
      expect(findNode(result.document, 'n-1')?.node).toMatchObject({ align: 'top-left', lock: 'position' })
   })
})

// ###########
// # PRUNING #
// ###########

describe('item chips and bindings', () => {
   const document = buildRepeatFixture()

   it('are pruned and counted pasted out of a Repeat\'s template', async () => {
      const result = pasteNodes(document, await copy(document, 'card-name'), after('paid'), sequentialIds('n'))
      expect(result.pruned).toBe(1)
      expect(findNode(result.document, 'n-1')?.node).toMatchObject({ richText: [] })
   })

   it('are pruned at any depth, the chips that read the root staying', async () => {
      const result = pasteNodes(document, await copy(document, 'card-columns'), after('paid'), sequentialIds('n'))
      expect(result.pruned).toBe(1)
      const text = JSON.stringify(findNode(result.document, 'n-1')?.node)
      expect(text).toContain('client.name')
      expect(text).not.toContain('items[].amount')
   })

   it('are kept pasted into a template over the same array, and with a Repeat that carries them', async () => {
      const inside = pasteNodes(document, await copy(document, 'card-name'), after('card-name'), sequentialIds('n'))
      expect(inside.pruned).toBeUndefined()
      expect(JSON.stringify(findNode(inside.document, 'n-1')?.node)).toContain('items[].description')
      const whole = pasteNodes(document, await copy(document, 'cards'), after('cards'), sequentialIds('n'))
      expect(whole.pruned).toBeUndefined()
   })

   it('leave a binding\'s stored value when its path cannot be read where the node lands', async () => {
      const bound = flowDocument([
         { kind: 'repeat', id: 'cards', array: 'items', body: [placed('framed', { frame: { fill: '#112233' }, from: { fill: 'items[].color' } })] },
         leaf('plain', 'p'),
      ])
      const result = pasteNodes(bound, await copy(bound, 'framed'), after('plain'), sequentialIds('n'))
      expect(result.prunedBindings).toBe(1)
      expect(findNode(result.document, 'n-1')?.node).toMatchObject({ frame: { fill: '#112233' } })
      expect(findNode(result.document, 'n-1')?.node).not.toHaveProperty('from')
   })
})

// ########
// # DATA #
// ########

describe('fields the document does not declare', () => {
   const source = buildRepeatFixture()
   const target = (): TypstDocument => flowDocument(paragraphs('start'))

   it('are kept, counted once each, and named for the author', async () => {
      const result = pasteNodes(target(), await copy(source, 'items-table'), after('start'), sequentialIds('n'))
      expect(result.touched).toEqual(['n-1'])
      expect(result.unknownFields).toEqual(['items', 'items[].description', 'items[].amount', 'total'])
      expect(JSON.stringify(findNode(result.document, 'n-1')?.node)).toContain('items[].description')
   })

   it('count the visibility rules that read one, which may hide the block', async () => {
      const result = pasteNodes(target(), await copy(source, 'paid'), after('start'), sequentialIds('n'))
      expect(result.unknownFields).toEqual(['payment.date', 'payment'])
      expect(result.unknownRules).toBe(1)
   })

   it('count nothing in a document that declares them', async () => {
      const result = pasteNodes(source, await copy(source, 'items-table'), after('paid'), sequentialIds('n'))
      expect(result.unknownFields).toEqual([])
      expect(result.unknownRules).toBe(0)
   })

   it('count only what is missing from a Press that declares part of it', async () => {
      const partial: TypstDocument = { ...target(), press: { fields: [{ key: 'client', type: 'object', fields: [{ key: 'name', type: 'string' }] }], samples: [] } }
      const result = pasteNodes(partial, await copy(source, 'bill-to'), after('start'), sequentialIds('n'))
      expect(result.unknownFields).toEqual(['client.city'])
   })

   it('leave a document that saves as a file that opens, a chip-only paste included', async () => {
      const result = pasteNodes(target(), await copy(source, 'bill-to'), after('start'), sequentialIds('n'))
      const file = JSON.parse(JSON.stringify(serializeTypstDocument(result.document)))
      expect(file.version).toBe(2)
      expect(parseTypstDocument(file).status).toBe('ok')
   })

   it('are declared by one more step, without sample values, leaving declared fields as they are', async () => {
      const payload = await copy(source, 'items-table')
      const pasted = pasteNodes(target(), payload, after('start'), sequentialIds('n'))
      const declared = declareMissingFields(pasted.document, payload.fields)
      expect(declared.document.press?.fields).toEqual(payload.fields)
      expect(declared.document.press?.samples).toEqual([])
      expect(unknownFieldsIn([findNode(declared.document, 'n-1')!.node], declared.document.press).paths).toEqual([])
      expect(declareMissingFields(declared.document, payload.fields).document).toBe(declared.document)
   })

   it('are declared into a Press that has the object but not every child, and a clash is left alone', async () => {
      const payload = await copy(source, 'bill-to')
      const partial: TypstDocument = {
         ...target(),
         press: { fields: [{ key: 'client', type: 'object', fields: [{ key: 'name', type: 'number', label: 'Mine' }] }], samples: [], activeSample: undefined },
      }
      const declared = declareMissingFields(partial, payload.fields)
      expect(declared.document.press?.fields).toEqual([{ key: 'client', type: 'object', fields: [{ key: 'name', type: 'number', label: 'Mine' }, { key: 'city', type: 'string' }] }])
   })
})

// ###########
// # MASTERS #
// ###########

describe('a page break that switches template', () => {
   const source = buildTypstFixture()

   it('keeps the switch inside the document that has the template', async () => {
      const result = pasteNodes(source, await copy(source, 'break'), after('heading'), sequentialIds('n'))
      expect(findNode(result.document, 'n-1')?.node).toMatchObject({ kind: 'break', master: 'master-wide' })
      expect(result.droppedMasters).toEqual([])
   })

   it('loses the switch in a document without it, and names the template', async () => {
      const result = pasteNodes(flowDocument(paragraphs('a', 'b')), await copy(source, 'break'), after('a'), sequentialIds('n'))
      expect(findNode(result.document, 'n-1')?.node).toEqual({ kind: 'break', id: 'n-1', break: 'page' })
      expect(result.droppedMasters).toEqual(['Wide'])
   })

   it('never opens the document, and lands among the blocks', async () => {
      const payload = await copy(source, 'break')
      expect(pasteNodes(source, payload, { kind: 'flowIndex', index: 0 }, sequentialIds('n')).touched).toEqual([])
      expect(pasteNodes(source, payload, { kind: 'flowIndex', index: 2 }, sequentialIds('n')).touched).toEqual(['n-1'])
   })
})

// ##########
// # ASSETS #
// ##########

describe('the images of a paste', () => {
   const source = buildTypstFixture()

   it('join the document in the same result', async () => {
      const target = flowDocument(paragraphs('a'))
      const result = pasteNodes(target, await copy(source, 'grid'), after('a'), sequentialIds('n'))
      expect(result.document.assets).toEqual({ [PNG_KEY]: { src: PNG_DATA_URL, widthPx: 1, heightPx: 1 } })
      expect(Object.keys(target.assets)).toEqual([])
   })

   it('keep the first bytes under a hash', async () => {
      const target: TypstDocument = { ...flowDocument(paragraphs('a')), assets: { [PNG_KEY]: { src: GIF_DATA_URL } } }
      const result = pasteNodes(target, await copy(source, 'grid'), after('a'), sequentialIds('n'))
      expect(result.document.assets[PNG_KEY].src).toBe(GIF_DATA_URL)
   })

   it('are not added by a paste that does not land', async () => {
      const target = flowDocument(paragraphs('a'))
      const result = pasteNodes(target, await copy(source, 'grid'), after('ghost'), sequentialIds('n'))
      expect(result.document).toBe(target)
   })

   it('are re-hashed first: the key a paste adds is the hash of the bytes', async () => {
      const lie = 'e'.repeat(32)
      const lying: TypstDocument = { ...flowDocument([leaf('picture', 'image', { asset: lie })]), assets: { [lie]: { src: PNG_DATA_URL } } }
      const result = pasteNodes(flowDocument(paragraphs('a')), await copy(lying, 'picture'), after('a'), sequentialIds('n'))
      expect(Object.keys(result.document.assets)).toEqual([PNG_KEY])
      expect(findNode(result.document, 'n-1')?.node).toMatchObject({ asset: PNG_KEY })
   })
})

// ############
// # REFUSALS #
// ############

describe('pasteRefusal', () => {
   const repeats = buildRepeatFixture()
   const template = { target: { kind: 'template', masterId: 'master' } } as const

   it('is null where the paste lands', async () => {
      expect(pasteRefusal(repeats, await copy(repeats, 'paid'), after('paid'))).toBeNull()
      expect(pasteRefusal(repeats, await copy(repeats, 'card-name'), after('card-name'))).toBeNull()
   })

   it('is top-level only for a page break among the blocks of a container', async () => {
      const document = flowDocument([...paragraphs('a'), { kind: 'columns', id: 'wrapper', count: 2, body: paragraphs('inner') }, { kind: 'break', id: 'cut', break: 'page' }])
      const place: InsertionPlace = { kind: 'body', parent: { kind: 'body', nodeId: 'wrapper' }, index: 1, replaces: null }
      expect(pasteRefusal(document, await copy(document, 'cut'), place)).toBe('topLevelOnly')
   })

   it('is inside a Repeat for what a template cannot hold', async () => {
      const place: InsertionPlace = { kind: 'body', parent: { kind: 'body', nodeId: 'cards' }, index: 1, replaces: null }
      expect(pasteRefusal(repeats, await copy(repeats, 'cards'), place)).toBe('insideRepeat')
      expect(pasteRefusal(repeats, await copy(repeats, 'title'), place)).toBe('insideRepeat')
   })

   it('is only in templates for a page number in the flow', async () => {
      const document = buildTypstFixture()
      expect(pasteRefusal(document, await copy(document, 'header-page-number'), after('paragraph'))).toBe('onlyInTemplates')
      expect(pasteRefusal(document, await copy(document, 'header-page-number'), after('header-text'), { target: { kind: 'template', masterId: 'master-main' } })).toBeNull()
   })

   it('is not in templates for a page break or a Repeat in a template', async () => {
      const document = buildRepeatFixture()
      const withFooter: TypstDocument = { ...document, masters: [{ ...document.masters[0], footer: [leaf('foot', 'p')] }] }
      const footer: InsertionPlace = { kind: 'body', parent: { kind: 'masterRegion', masterId: 'master', region: 'footer' }, index: 1, replaces: null }
      const payload = await copy(withFooter, 'cards')
      expect(pasteRefusal(withFooter, payload, footer, template)).toBe('notInTemplates')
      const broken = flowDocument([leaf('a', 'p'), { kind: 'break', id: 'cut', break: 'page' }, leaf('b', 'p')], { masters: [{ ...testMaster(), footer: [leaf('foot', 'p')] }] })
      expect(pasteRefusal(broken, await copy(broken, 'cut'), footer, template)).toBe('notInTemplates')
   })

   it('is other for a node that is gone and for a list the mode does not allow', async () => {
      expect(pasteRefusal(repeats, await copy(repeats, 'paid'), after('ghost'))).toBe('other')
      expect(pasteRefusal(repeats, await copy(repeats, 'paid'), { kind: 'end' }, template)).toBe('other')
   })
})

describe('representativeKind', () => {
   it('is the kind of card a page background drops for the payload', async () => {
      const document = buildRepeatFixture()
      const withItem = flowDocument([placed('badge'), leaf('target', 'p')])
      expect(representativeKind(await copy(withItem, 'badge'))).toBe('placed')
      expect(representativeKind(await copy(withItem, 'target'))).toBe('placed')
      expect(representativeKind(await copy(document, 'cards'))).toBe('repeat')
      expect(representativeKind(await copy(document, 'papers'))).toBe('repeat')
      expect(representativeKind(await copy(document, 'paid'))).toBe('paragraph')
      expect(representativeKind(await copy(buildTypstFixture(), 'break'))).toBe('page-break')
   })
})

// ####################
// # PARAGRAPH STYLES #
// ####################

describe('a pasted paragraph in a style of its own', () => {
   const LEGAL = { id: 'legal', name: 'Legal note', look: { sizePt: 8 } }
   const source = flowDocument([leaf('source', 'p', { styleId: 'legal' }), leaf('bare', 'p')], {
      styles: { base: 'plain', custom: [LEGAL, { id: 'unused', name: 'Unused', look: {} }] },
   })
   const pasteInto = async (custom: CustomStyle[] | undefined, nodeId = 'source') => {
      const document = flowDocument(paragraphs('here'), { styles: { base: 'documint', ...(custom === undefined ? {} : { custom }) } })
      const { document: next } = pasteNodes(document, await copy(source, nodeId), after('here'), sequentialIds('new'))
      return { custom: next.styles.custom, styleId: (next.flow[1] as LeafBlock).styleId }
   }

   it('brings its style along, under a fresh id, and none it does not use', async () => {
      const { custom, styleId } = await pasteInto(undefined)
      expect(custom).toEqual([{ ...LEGAL, id: styleId }])
      expect(styleId).toMatch(/^new-/)
      expect(await pasteInto(undefined, 'bare')).toEqual({ custom: undefined, styleId: undefined })
   })

   it('joins the style of the same name, which keeps its look', async () => {
      const own = [{ id: 'mine', name: 'LEGAL NOTE', look: { sizePt: 12 } }]
      expect(await pasteInto(own)).toEqual({ custom: own, styleId: 'mine' })
   })

   it('joins its own style renamed since the copy', async () => {
      const renamed = [{ ...LEGAL, name: 'Small print' }]
      expect(await pasteInto(renamed)).toEqual({ custom: renamed, styleId: 'legal' })
   })

   it('lands in Body where the list of styles is full', async () => {
      const full = Array.from({ length: MAX_CUSTOM_STYLES }, (_, index) => ({ id: `s${index}`, name: `Style ${index}`, look: {} }))
      expect(await pasteInto(full)).toEqual({ custom: full, styleId: undefined })
   })
})
