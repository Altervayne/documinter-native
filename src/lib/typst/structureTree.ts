/*
 * The Structure panel's tree of a Typst document: the page templates with their items, then the main flow in
 * reading order. A row is one node, stepped in under the grid, columns or placed node that holds it (a grid
 * cell is not a row of its own: its content sits right under its grid). Pure, so the panel only renders.
 */

// -- Utils Imports --
import { kindOfNode, nodeTextPreview, type TypstBlockKind } from './blockKinds'
import { findCell, walkMaster, walkNodes } from './model/nodeIndex'

// -- Type Imports --
import type { NodeLocation } from './model/nodeIndex'
import type { NodeId, TypstDocument } from './model/types'

// #########
// # TYPES #
// #########

/** The small tag a row carries for a node that is not plain flow content. */
export type StructureTag = 'placed' | 'slot' | 'grid' | 'repeats'

export interface StructureRow {
   nodeId:  NodeId
   kind:    TypstBlockKind
   /** Steps in from the row's list: 0 for a node straight in the flow or a template region. */
   depth:   number
   /** The node's text, '' when it shows none (the panel names it by its kind then). */
   preview: string
   /** True for a text node whose text is empty: it prints nothing yet. */
   isEmpty: boolean
   tag:     StructureTag | null
   /** True for a node edited in its own editor window (a leaf, a raw node). */
   hasEditorWindow: boolean
}

export interface StructureTemplate {
   masterId: NodeId
   name:     string
   rows:     StructureRow[]
}

export interface StructureTree {
   templates: StructureTemplate[]
   flow:      StructureRow[]
}

// #############
// # CONSTANTS #
// #############

const PREVIEW_LENGTH = 60

const TEXT_KINDS: ReadonlySet<TypstBlockKind> = new Set(['paragraph', 'heading', 'callout', 'title', 'slot'])

// ###########
// # HELPERS #
// ###########

function tagOf(kind: TypstBlockKind, node: NodeLocation['node']): StructureTag | null {
   if (node.kind === 'block' && node.rowBindings?.some(binding => binding.repeat !== undefined)) return 'repeats'
   if (kind === 'placed') return 'placed'
   if (kind === 'slot') return 'slot'
   if (kind === 'grid-row') return 'grid'
   return null
}

function rowOf(document: TypstDocument, location: NodeLocation, ignoredAncestors: number): StructureRow {
   const kind = kindOfNode(location.node)
   const preview = nodeTextPreview(location.node, PREVIEW_LENGTH)
   const nesting = location.ancestors.slice(ignoredAncestors).filter(id => findCell(document, id) === null).length
   return {
      nodeId:  location.node.id,
      kind,
      depth:   nesting,
      preview,
      isEmpty: TEXT_KINDS.has(kind) && preview === '',
      tag:     tagOf(kind, location.node),
      hasEditorWindow: location.node.kind === 'block' || location.node.kind === 'raw',
   }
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

/** The title and headings of the main flow, in reading order, grids and columns included. A heading with no
 *  text yet is listed with an empty `text`. */
export function buildOutline(document: TypstDocument): OutlineEntry[] {
   const entries: OutlineEntry[] = []
   walkNodes(document.flow, { kind: 'flow' }, [], 'flow', ({ node }) => {
      if (node.kind === 'title') {
         const text = nodeTextPreview(node, PREVIEW_LENGTH)
         if (text !== '') entries.push({ nodeId: node.id, level: 1, text })
      } else if (node.kind === 'block' && (node.type === 'h2' || node.type === 'h3' || node.type === 'h4')) {
         entries.push({ nodeId: node.id, level: node.type === 'h2' ? 1 : node.type === 'h3' ? 2 : 3, text: nodeTextPreview(node, PREVIEW_LENGTH) })
      }
   })
   return entries
}

export function buildStructureTree(document: TypstDocument): StructureTree {
   const templates = document.masters.map(master => {
      const rows: StructureRow[] = []
      // A master's nodes carry the master id as their first ancestor.
      walkMaster(master, location => rows.push(rowOf(document, location, 1)))
      return { masterId: master.id, name: master.name, rows }
   })
   const flow: StructureRow[] = []
   walkNodes(document.flow, { kind: 'flow' }, [], 'flow', location => flow.push(rowOf(document, location, 0)))
   return { templates, flow }
}
