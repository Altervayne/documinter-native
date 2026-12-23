/*
 * The words on the drag puck's pill: the kind of what is dragged, then what tells it apart. A text block shows the
 * start of its text, cut on a word; an empty one says so; a table or a grid row counts its columns; an image shows
 * its alt text or its caption. A catalog card, a page break, a divider and a page number show their kind alone. The
 * preview is the document's own text, never translated.
 */

// -- Type Imports --
import type { T } from '../i18n'
import type { CatalogBlockKind, TypstBlockKind } from './blockKinds'
import type { FlowNode } from './model/types'
import type { ShapePreset } from './shapePresets'

// -- Utils Imports --
import { blockKindLabel, kindOfNode, nodeTextPreview } from './blockKinds'
import { isEmptyNode } from './emptyNodes'
import { tableColumnCount } from './model/bindingOperations'

// #########
// # TYPES #
// #########

export interface DragPuckLabel {
   kind:     TypstBlockKind
   /** The kind as the catalog names it. */
   kindText: string
   /** What follows the kind on the pill, from its dash on ("- 5 columns"); '' for the kind alone. */
   detail:   string
   /** The whole label, as read aloud. */
   text:     string
}

// #############
// # CONSTANTS #
// #############

// A preview longer than this is cut, back to its last space unless that leaves less than the minimum.
const PREVIEW_LENGTH = 28
const PREVIEW_WORD_CUT_MIN = 16

// Kinds whose pill shows the kind alone: nothing else tells two of them apart.
const KIND_ONLY: ReadonlySet<TypstBlockKind> = new Set(['contents', 'page-break', 'divider', 'page-number'])

// ###########
// # HELPERS #
// ###########

function labelOf(kind: TypstBlockKind, kindText: string, text: string): DragPuckLabel {
   const detail = text.startsWith(kindText) ? text.slice(kindText.length).trim() : text
   return { kind, kindText, detail, text }
}

function kindAlone(kind: TypstBlockKind, t: T): DragPuckLabel {
   const kindText = blockKindLabel(kind, t)
   return labelOf(kind, kindText, kindText)
}

function withPreview(kind: TypstBlockKind, preview: string, t: T): DragPuckLabel {
   const kindText = blockKindLabel(kind, t)
   return labelOf(kind, kindText, t.typstDragPuckPreview.replace('{kind}', () => kindText).replace('{preview}', () => preview))
}

function withColumns(kind: TypstBlockKind, count: number, t: T): DragPuckLabel {
   const kindText = blockKindLabel(kind, t)
   const template = count === 1 ? t.typstDragPuckOneColumn : t.typstDragPuckColumns.replace('{count}', String(count))
   return labelOf(kind, kindText, template.replace('{kind}', () => kindText))
}

function empty(kind: TypstBlockKind, t: T): DragPuckLabel {
   const kindText = blockKindLabel(kind, t)
   return labelOf(kind, kindText, t.typstEmptyNodePlain.replace('{kind}', () => kindText))
}

// ##############
// # PUBLIC API #
// ##############

/** A text cut for the pill: whitespace folded; past the length, cut back to the last space (unless that leaves too
 *  little), trailing punctuation dropped and "..." added. */
export function puckPreview(text: string): string {
   const folded = text.replace(/\s+/g, ' ').trim()
   if (folded.length <= PREVIEW_LENGTH) return folded
   let cut = folded.slice(0, PREVIEW_LENGTH)
   const lastSpace = cut.lastIndexOf(' ')
   if (lastSpace >= PREVIEW_WORD_CUT_MIN) cut = cut.slice(0, lastSpace)
   return `${cut.replace(/[\s.,;:!?-]+$/, '')}...`
}

/** The pill of a node moved on the page. */
export function nodePuckLabel(node: FlowNode, t: T): DragPuckLabel {
   const kind = kindOfNode(node)
   if (KIND_ONLY.has(kind)) return kindAlone(kind, t)
   if (node.kind === 'grid') return withColumns(kind, Math.max(1, node.columns.length), t)
   if (node.kind === 'block' && node.type === 'table') {
      const count = tableColumnCount(node)
      return count > 0 ? withColumns(kind, count, t) : empty(kind, t)
   }
   if (node.kind === 'block' && node.type === 'image') {
      const described = puckPreview(node.alt ?? '') || puckPreview(node.caption ?? '')
      return described === '' ? kindAlone(kind, t) : withPreview(kind, described, t)
   }
   if (isEmptyNode(node)) return empty(kind, t)
   const preview = puckPreview(nodeTextPreview(node, Infinity))
   return preview === '' ? kindAlone(kind, t) : withPreview(kind, preview, t)
}

/** The pill of a library tile: the preset's name, tagged with the kind its item reads as. */
export function presetPuckLabel(preset: ShapePreset, name: string): DragPuckLabel {
   return labelOf(preset.shape.kind, name, name)
}

/** The pill of a catalog card: the kind alone, since the block it makes holds nothing yet. */
export function cardPuckLabel(kind: CatalogBlockKind, t: T): DragPuckLabel {
   return kindAlone(kind, t)
}
