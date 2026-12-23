import { describe, it, expect, vi } from 'vitest'

import { CATALOG_ENTRIES, isInsertingEntry, isShapeCardKind, isTemplateOnlyKind, kindOfNode } from './blockKinds'
import { newCatalogNode } from './catalogInsertion'
import { emitTypstDocument, projectEmitOptions, typstDocumentSource } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import { isEmptyNode } from './emptyNodes'
import { walkDocument } from './model/nodeIndex'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { nodeTable } from './sourceMap'
import { bundleFiles } from './sourceWriter'
import { translations, type T } from '../i18n'
import type { BlockNode, FlowNode, NodeId, TypstDocument } from './model/types'

// The empty-node pass test, first half: no node and no empty grid cell ever compiles to a zero-size box. Three
// documents are written to a checked-in folder that the native suite (typst_empty_nodes_tests.rs) compiles with the
// app's own compile and region walk: every catalog kind as a card inserts it, every catalog kind with its content
// cleared (plus the title, every heading level, grid cells, columns and placed items with nothing in them, a grid
// whose cells all hold nothing, and a placed item sized by its empty content), and the cleared document's twin
// with one line of text in each text leaf. A marker paragraph follows every node, so the native suite can hold the
// cleared layout to the filled one line for line. Each folder holds the preview bundle, its node table and the ids
// that must get a box. Run with UPDATE_PRESS_GATE=1 to write the folder again after a deliberate change.

const EMPTY_NODES_FOLDER = new URL('empty-nodes/', GATE_FOLDER)

const t = translations.en as T

const encoder = new TextEncoder()

// One line of text with an ascender and a descender, the height any one-line leaf takes.
const ONE_LINE = 'Hg'

// A page break draws nothing by design: the canvas marks it at the page end instead of boxing it. A Repeat as the
// card inserts it has no array yet and prints nothing either: the canvas gives it the hidden block's hairline. A
// Shapes card makes a page item of a page template, never a flow node.
const INSERTED_KINDS = CATALOG_ENTRIES.filter(isInsertingEntry).map(entry => entry.kind)
   .filter(kind => kind !== 'page-break' && kind !== 'repeat' && !isTemplateOnlyKind(kind) && !isShapeCardKind(kind))

// ###########
// # HELPERS #
// ###########

function idCounter(prefix: string): () => NodeId {
   let count = 0
   return () => {
      count += 1
      return `${prefix}${count}`
   }
}

/** Every node followed by a marker paragraph, "Mark 1", "Mark 2" and so on. */
function withMarkers(nodes: readonly FlowNode[]): FlowNode[] {
   return nodes.flatMap((node, index) => [node, leaf(`mark-${index + 1}`, 'p', { richText: [{ text: `Mark ${index + 1}` }] })])
}

function clearedLeaf(node: BlockNode): BlockNode {
   switch (node.type) {
      case 'list':
      case 'checklist': return { ...node, items: (node.items ?? []).map(item => ({ ...item, richText: [], children: [] })) }
      case 'code':      return { ...node, code: '' }
      case 'math':      return { ...node, typstMath: '', latex: '' }
      case 'image': {
         const { asset: _asset, imageMarkup: _imageMarkup, ...rest } = node
         return rest
      }
      case 'table':     return { ...node, richHeaders: (node.richHeaders ?? []).map(() => []), richRows: (node.richRows ?? []).map(row => row.map(() => [])) }
      case 'graph': {
         const { graph: _graph, ...rest } = node
         return rest
      }
      case 'diagram': {
         const { diagram: _diagram, ...rest } = node
         return rest
      }
      case 'hr':        return node
      default:          return { ...node, richText: [] }
   }
}

/** A node with its content cleared, as an author deleting everything in it leaves it. */
function cleared(node: FlowNode): FlowNode {
   switch (node.kind) {
      case 'block':   return clearedLeaf(node)
      case 'grid':    return { ...node, cells: node.cells.map(cell => ({ ...cell, body: cell.body.map(cleared) })) }
      case 'columns':
      case 'placed':  return { ...node, body: node.body.map(cleared) }
      case 'raw':     return { ...node, source: '' }
      case 'title':   return { ...node, richText: [] }
      default:        return node
   }
}

/** The node with one line of text in each empty text leaf; the rest as it is. */
function filled(node: FlowNode): FlowNode {
   switch (node.kind) {
      case 'block':
         if (!isEmptyNode(node)) return node
         switch (node.type) {
            case 'p':
            case 'h2':
            case 'h3':
            case 'h4':
            case 'callout':
            case 'quote':     return { ...node, richText: [{ text: ONE_LINE }] }
            case 'list':
            case 'checklist': return { ...node, items: [{ id: `${node.id}-item`, richText: [{ text: ONE_LINE }], children: [] }] }
            case 'code':      return { ...node, code: ONE_LINE }
            default:          return node
         }
      case 'grid':    return { ...node, cells: node.cells.map(cell => ({ ...cell, body: cell.body.map(filled) })) }
      case 'columns':
      case 'placed':  return { ...node, body: node.body.map(filled) }
      case 'title':   return { ...node, richText: [{ text: ONE_LINE }] }
      default:        return node
   }
}

function insertedDocument(): TypstDocument {
   const newId = idCounter('inserted-')
   return flowDocument(withMarkers(INSERTED_KINDS.map(kind => newCatalogNode(kind, t, newId))))
}

function clearedNodes(): FlowNode[] {
   const newId = idCounter('cleared-')
   // A table of contents holds nothing of its own, and is as tall as the headings the twin fills.
   const inserted = INSERTED_KINDS.filter(kind => kind !== 'contents').map(kind => cleared(newCatalogNode(kind, t, newId)))
   const emptyParagraph = (): BlockNode => leaf(newId(), 'p', { richText: [] })
   const zero = { unit: 'mm', value: 0 } as const
   return [
      { kind: 'title', id: newId(), richText: [] },
      leaf(newId(), 'h3', { richText: [] }),
      leaf(newId(), 'h4', { richText: [] }),
      ...inserted,
      { kind: 'grid', id: newId(), columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }], cells: [{ id: newId(), body: [] }, { id: newId(), body: [emptyParagraph()] }] },
      { kind: 'grid', id: newId(), columns: [{ kind: 'fr', value: 1 }], cells: [] },
      { kind: 'columns', id: newId(), count: 2, body: [] },
      { kind: 'placed', id: newId(), dx: zero, dy: zero, width: { unit: 'mm', value: 60 }, body: [] },
      { kind: 'placed', id: newId(), dx: zero, dy: zero, body: [emptyParagraph()] },
      { kind: 'grid', id: newId(), columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }], cells: [{ id: newId(), body: [] }, { id: newId(), body: [] }] },
      { kind: 'placed', id: newId(), dx: zero, dy: zero, body: [] },
   ]
}

/** Every node of a document with the kind it reads as, and every grid cell holding nothing, in document order. */
function expectedBoxes(document: TypstDocument): { id: NodeId; kind: string }[] {
   const boxes: { id: NodeId; kind: string }[] = []
   walkDocument(document, ({ node, region }) => {
      if (region === 'flow') boxes.push({ id: node.id, kind: kindOfNode(node) })
   }, ({ cell, region }) => {
      if (region === 'flow' && cell.body.length === 0) boxes.push({ id: cell.id, kind: 'cell' })
   })
   return boxes
}

function json(value: unknown): Uint8Array {
   return encoder.encode(`${JSON.stringify(value, null, 2)}\n`)
}

/** The preview bundle of a document under `bundle/`, its node table, and the nodes that must get a box. */
function previewFolder(document: TypstDocument, withBoxes: boolean): Map<string, Uint8Array> {
   const bundle = emitTypstDocument(document, TEST_ENVELOPE, projectEmitOptions(() => null))
   const files = new Map<string, Uint8Array>(bundleFiles(bundle).map(file => [`bundle${file.path}`, encoder.encode(file.text)]))
   files.set('nodes.json', json(nodeTable(bundle.sourceMap)))
   if (withBoxes) files.set('expected.json', json(expectedBoxes(document)))
   return files
}

// #########
// # TESTS #
// #########

describe('the empty-node pass test', () => {
   // The catalog's default list items and diagram nodes take random ids; fixed ones keep the golden stable.
   vi.spyOn(crypto, 'randomUUID').mockImplementation(idCounter('00000000-0000-4000-8000-') as () => `${string}-${string}-${string}-${string}-${string}`)

   const inserted = insertedDocument()
   const clearedDocument = flowDocument(withMarkers(clearedNodes()))
   const filledDocument = { ...clearedDocument, flow: clearedDocument.flow.map(filled) }

   it('clears every inserted kind to an empty node, and fills every empty text leaf of the twin', () => {
      const flowNodes = clearedDocument.flow.filter(node => !node.id.startsWith('mark-'))
      expect(flowNodes.filter(node => !isEmptyNode(node)).map(kindOfNode).sort()).toEqual(['columns', 'divider', 'grid-row', 'grid-row', 'placed', 'placed', 'table'])
      const leftEmpty: string[] = []
      walkDocument(filledDocument, ({ node }) => {
         if (isEmptyNode(node) && node.kind !== 'block' && node.kind !== 'raw') leftEmpty.push(kindOfNode(node))
         if (node.kind === 'block' && isEmptyNode(node) && ['p', 'h2', 'h3', 'h4', 'callout', 'quote', 'list', 'checklist', 'code'].includes(node.type)) leftEmpty.push(node.type)
      })
      expect(leftEmpty.sort()).toEqual(['columns', 'grid-row', 'grid-row', 'placed', 'placed'])
   })

   it('writes the inserted, cleared and filled documents to the checked-in golden folder', () => {
      expectGolden(new URL('inserted/', EMPTY_NODES_FOLDER), previewFolder(inserted, true))
      const clearedFiles = previewFolder(clearedDocument, true)
      clearedFiles.set('standalone.typ', encoder.encode(typstDocumentSource(clearedDocument, TEST_ENVELOPE)))
      expectGolden(new URL('cleared/', EMPTY_NODES_FOLDER), clearedFiles)
      expectGolden(new URL('filled/', EMPTY_NODES_FOLDER), previewFolder(filledDocument, false))
   })

   it('gives every empty node and every empty grid cell an anchor label in the preview and none in the export', () => {
      const bundle = emitTypstDocument(clearedDocument, TEST_ENVELOPE, projectEmitOptions(() => null))
      const anchored = new Set(bundle.sourceMap.nodes.flatMap(span => span.anchor === undefined ? [] : [span.nodeId]))
      walkDocument(clearedDocument, ({ node }) => {
         // A grid holding cells is boxed through them.
         const isBoxedThroughCells = node.kind === 'grid' && node.cells.length > 0
         if (isEmptyNode(node) && !isBoxedThroughCells) expect(anchored.has(node.id), `${kindOfNode(node)} ${node.id}`).toBe(true)
      }, ({ cell }) => {
         if (cell.body.length === 0) expect(anchored.has(cell.id), `cell ${cell.id}`).toBe(true)
      })
      expect(typstDocumentSource(clearedDocument, TEST_ENVELOPE)).not.toMatch(/<blk-|<place-|metadata\(none\)/)
   })
})
