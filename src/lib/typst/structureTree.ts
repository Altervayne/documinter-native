/*
 * The Structure panel's tree of a Typst document: the page templates with their items, then the main flow in
 * reading order. A template's items sit in three sections, the pages its lists print on (every page, the first
 * page, the following pages), each node once. A row is one node, stepped in under the grid, columns or placed node
 * that holds it (a grid cell is not a row of its own: its content sits right under its grid). A Repeat or a grid
 * repeating its row carries its array, which names it. Pure, so the panel only renders. A row is kept per node
 * object and handed out again while its node and its depth stand, so an edit leaves the rows of the other nodes as
 * they were.
 */

// -- Utils Imports --
import { kindOfNode, nodeTextPreview, type TypstBlockKind } from './blockKinds'
import { findCell, MASTER_SCOPES, walkMaster, walkNodes } from './model/nodeIndex'
import { isEmptyNode } from './emptyNodes'
import { loneSlotOf, placedOwnName } from './model/placedName'
import { isSlot, slotOf } from './model/slotSetting'
import { ownRepeatSource } from './model/pressScope'
import { tableSizeOf } from './press/dataLabels'

// -- Type Imports --
import type { NodeLocation } from './model/nodeIndex'
import type { DataPath, FlowNode, NodeId, PaperSize, TypstDocument } from './model/types'
import type { TableSize } from './press/dataLabels'
import type { ShowsOn } from './templateMode'

// #########
// # TYPES #
// #########

/** The small tag a row carries for a node that is not plain flow content: `noArray` for a Repeat whose array is not
 *  chosen yet. */
export type StructureTag = 'placed' | 'slot' | 'grid' | 'repeats' | 'noArray'

export interface StructureRow {
   nodeId:  NodeId
   kind:    TypstBlockKind
   /** Steps in from the row's list: 0 for a node straight in the flow or a template region. */
   depth:   number
   /** The node's text, '' when it shows none (the panel names it by its name or its kind then). */
   preview: string
   /** A slot block's label, or a placed item's name (its lone slot block's label, else its own label); '' for any
    *  other node. */
   name:    string
   /** True for a text node whose text is empty: it prints nothing yet. */
   isEmpty: boolean
   tag:     StructureTag | null
   /** True for a node edited in its own editor window (a leaf, a raw node). */
   hasEditorWindow: boolean
   /** A table's size, which names it when it shows no text; null for any other node. */
   tableSize: TableSize | null
   /** The array a Repeat or a repeated grid row prints an item of; null for any other node and a Repeat with none. */
   repeatArray: DataPath | null
}

/** The rows of one page template that print on the same pages, in the order its lists hold them: header,
 *  footer, then the page items. */
export interface StructureTemplateSection {
   showsOn: ShowsOn
   rows:    StructureRow[]
}

export interface StructureTemplate {
   masterId:  NodeId
   name:      string
   paper:     PaperSize
   landscape: boolean
   /** Every page, first page, following pages; always all three. */
   sections:  StructureTemplateSection[]
}

export interface StructureTree {
   templates: StructureTemplate[]
   flow:      StructureRow[]
}

// #############
// # CONSTANTS #
// #############

const PREVIEW_LENGTH = 60

const rowsByNode = new WeakMap<FlowNode, StructureRow>()

const outlineByNode = new WeakMap<FlowNode, OutlineEntry>()

// ###########
// # HELPERS #
// ###########

function tagOf(kind: TypstBlockKind, node: NodeLocation['node']): StructureTag | null {
   if (node.kind === 'repeat') return node.array === undefined ? 'noArray' : 'repeats'
   if (node.kind === 'grid' && node.repeat !== undefined) return 'repeats'
   if (node.kind === 'block' && node.rowBindings?.some(binding => binding.repeat !== undefined)) return 'repeats'
   if (isSlot(node) || loneSlotOf(node) !== null) return 'slot'
   if (kind === 'placed') return 'placed'
   if (kind === 'grid-row') return 'grid'
   return null
}

function rowOf(document: TypstDocument, location: NodeLocation, ignoredAncestors: number): StructureRow {
   const nesting = location.ancestors.slice(ignoredAncestors).filter(id => findCell(document, id) === null).length
   const known = rowsByNode.get(location.node)
   if (known !== undefined && known.depth === nesting) return known
   const kind = kindOfNode(location.node)
   const row: StructureRow = {
      nodeId:  location.node.id,
      kind,
      depth:   nesting,
      preview: nodeTextPreview(location.node, PREVIEW_LENGTH),
      name:    slotOf(location.node)?.label.trim() ?? placedOwnName(location.node),
      isEmpty: isEmptyNode(location.node),
      tag:     tagOf(kind, location.node),
      hasEditorWindow: location.node.kind === 'block' || location.node.kind === 'raw',
      tableSize: location.node.kind === 'block' && location.node.type === 'table' ? tableSizeOf(location.node) : null,
      repeatArray: ownRepeatSource(location.node)?.array ?? null,
   }
   rowsByNode.set(location.node, row)
   return row
}

// ##############
// # PUBLIC API #
// ##############

/** One heading of the document outline. `level` 1 is the title and the top headings. */
export interface OutlineEntry {
   nodeId: NodeId
   level:  number
   text:   string
}

/** The entry of a title or a heading, kept per node object like the rows. */
function outlineEntryOf(node: FlowNode, level: number): OutlineEntry {
   const known = outlineByNode.get(node)
   if (known !== undefined) return known
   const entry = { nodeId: node.id, level, text: nodeTextPreview(node, PREVIEW_LENGTH) }
   outlineByNode.set(node, entry)
   return entry
}

/** The title and headings of the main flow, in reading order, grids and columns included. A heading with no
 *  text yet is listed with an empty `text`. */
export function buildOutline(document: TypstDocument): OutlineEntry[] {
   const entries: OutlineEntry[] = []
   walkNodes(document.flow, { kind: 'flow' }, [], 'flow', ({ node }) => {
      if (node.kind === 'title') {
         const entry = outlineEntryOf(node, 1)
         if (entry.text !== '') entries.push(entry)
      } else if (node.kind === 'block' && (node.type === 'h2' || node.type === 'h3' || node.type === 'h4')) {
         entries.push(outlineEntryOf(node, node.type === 'h2' ? 1 : node.type === 'h3' ? 2 : 3))
      }
   })
   return entries
}

/** A row as the panel draws it: whether it can fold the blocks under it, and whether it has. */
export interface StructureLine {
   row:        StructureRow
   isFoldable: boolean
   isFolded:   boolean
}

/**
 * The rows of a list that show, each with its fold state. Only a Repeat and a grid repeating its row fold, and only
 * when something sits under them; a folded row hides every row deeper than it, up to the next row at its level or
 * above. A fold on a row inside a folded row is kept, so it comes back as it was.
 */
export function visibleStructureLines(rows: readonly StructureRow[], folded: ReadonlySet<NodeId>): StructureLine[] {
   const lines: StructureLine[] = []
   let hiddenBelow: number | null = null
   rows.forEach((row, index) => {
      if (hiddenBelow !== null) {
         if (row.depth > hiddenBelow) return
         hiddenBelow = null
      }
      const hasChildren = (rows[index + 1]?.depth ?? 0) > row.depth
      const isFoldable = hasChildren && (row.kind === 'repeat' || (row.kind === 'grid-row' && row.tag === 'repeats'))
      const isFolded = isFoldable && folded.has(row.nodeId)
      lines.push({ row, isFoldable, isFolded })
      if (isFolded) hiddenBelow = row.depth
   })
   return lines
}

export function buildStructureTree(document: TypstDocument): StructureTree {
   const templates = document.masters.map(master => {
      const sections: StructureTemplateSection[] = MASTER_SCOPES.map(pages => ({ showsOn: pages ?? 'every', rows: [] }))
      // A master's nodes carry the master id as their first ancestor.
      walkMaster(master, location => {
         const pages = location.parent.kind === 'masterRegion' ? location.parent.pages : undefined
         const section = location.ancestors.length === 1 ? sections[MASTER_SCOPES.indexOf(pages ?? null)] : sections.find(candidate =>
            candidate.rows.some(row => row.nodeId === location.ancestors[1]))
         section?.rows.push(rowOf(document, location, 1))
      })
      return { masterId: master.id, name: master.name, paper: master.paper, landscape: master.landscape === true, sections }
   })
   const flow: StructureRow[] = []
   walkNodes(document.flow, { kind: 'flow' }, [], 'flow', location => flow.push(rowOf(document, location, 0)))
   return { templates, flow }
}
