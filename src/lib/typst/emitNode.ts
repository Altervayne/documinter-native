/*
 * One flow node to Typst, through the source writer, and a list of them as a flow. Leaves go through the block
 * writer; the structured nodes (grid, columns, placed) wrap their bodies, which are flows of their own, so
 * nesting has no depth limit. Every node is a node of the source map, so a grid cell's paragraph is as
 * selectable as a top-level one. A raw node's source lives in its own side file in the project layout, so an
 * unclosed bracket cannot swallow the rest of the document. A structured node's text looks reach the leaves of
 * the nodes inside it; its background is an outset block around it (inside a placed item, around its body, so
 * the placement stays the page's).
 */

// -- Type Imports --
import type { InlineContent } from '../../types'
import type { SourceWriter } from './sourceWriter'
import type { BlockEmitContext } from './emitBlock'
import type {
   AssetHash, BlockNode, BreakNode, FlowNode, GridCell, GridNode, NodeId, PageMaster, PlaceAlign, PlacedNode,
   TypstAsset, TypstStyles,
} from './model/types'
import type { PageNumberStyle } from '../format'

// -- Utils Imports --
import {
   blankAnchor, blankBox, blankLine, fillSpreads, leafRunsAt, nodeContext, visibilityTest, writeBlockNode,
   writeConditioned, writeLeafText, writeMissingImage, writeOmitted, writeStandIn,
} from './emitBlock'
import { isBlankText, isEmptyNode } from './emptyNodes'
import { typstStringLiteral } from './inlineTypst'
import { typstLength, typstRgb, typstTrackList } from './documintStyle'
import { leafAsBlock, leafBindings } from './model/leafBlock'
import { flowItemSideIn, type HorizontalSide } from './model/placedAnchors'
import { testScope } from './pressEmit'
import { frameOpening } from './ruleEmit'

// #############
// # CONSTANTS #
// #############

// A node id used verbatim in a side-file path; anything else is spelled out in hex.
const PATH_SAFE_ID = /^[A-Za-z0-9-]+$/

const PLACE_ALIGNMENTS: Record<PlaceAlign, string> = {
   'top-left':     'top + left',
   'top':          'top + center',
   'top-right':    'top + right',
   'left':         'horizon + left',
   'center':       'horizon + center',
   'right':        'horizon + right',
   'bottom-left':  'bottom + left',
   'bottom':       'bottom + center',
   'bottom-right': 'bottom + right',
}

// #########
// # TYPES #
// #########

/** The words a page number prints, localized. */
export interface PageNumberWords {
   page: string
   of:   string
}

/** What a flow node needs beyond the block context: the document's asset table, styles and masters (a page
 *  break switches to one), the page-number words, the missing-image wording, and how a master's page setup is
 *  written (the document emitter owns it). */
export interface FlowEmitContext extends BlockEmitContext {
   assets:          Readonly<Record<AssetHash, TypstAsset>>
   styles:          TypstStyles
   masters:         readonly PageMaster[]
   pageWords:       PageNumberWords
   missingImage:    string
   writePageSetup:  (writer: SourceWriter, master: PageMaster) => void
}

// ###########
// # HELPERS #
// ###########

/** The side-file path of a raw node's source. */
export function rawFilePath(nodeId: NodeId): string {
   const safe = PATH_SAFE_ID.test(nodeId)
      ? nodeId
      : Array.from(new TextEncoder().encode(nodeId), byte => byte.toString(16).padStart(2, '0')).join('')
   return `/raw/${safe}.typ`
}

/** The Typst expression printing a page number in a style: a string built from the page counter. */
function pageNumberExpression(style: PageNumberStyle, words: PageNumberWords): string {
   const current = 'str(counter(page).get().first())'
   const total   = 'str(counter(page).final().first())'
   const page    = typstStringLiteral(`${words.page} `)
   switch (style) {
      case 'plain':  return current
      case 'page':   return `${page} + ${current}`
      case 'slash':  return `${current} + " / " + ${total}`
      case 'pageOf': return `${page} + ${current} + ${typstStringLiteral(` ${words.of} `)} + ${total}`
      case 'dashes': return `"- " + ${current} + " -"`
   }
}

// #########
// # NODES #
// #########

function writeLeaf(writer: SourceWriter, leaf: BlockNode, context: FlowEmitContext, leading: string | undefined): boolean {
   if (leaf.type === 'image' && leaf.asset !== undefined && !Object.hasOwn(context.assets, leaf.asset)) {
      return writeMissingImage(writer, leaf.id, context.missingImage, leading)
   }
   const quarantined = context.quarantine?.get(leaf.id)
   const lastGood = quarantined?.kind === 'lastGood' && quarantined.node.kind === 'block'
      ? { block: leafAsBlock(quarantined.node, context.assets), bindings: leafBindings(quarantined.node) }
      : undefined
   return writeBlockNode(writer, leafAsBlock(leaf, context.assets), context, leading, lastGood, leafBindings(leaf))
}

/** A body's nodes, or the blank line an empty body keeps, under the anchor of the node holding it. */
function writeBody(writer: SourceWriter, body: readonly FlowNode[], context: FlowEmitContext, anchor: string | null): void {
   if (body.length === 0) writer.syntax(`#hide[${blankLine(context, anchor)}]`)
   else writeFlowSequence(writer, body, context)
}

function writeCell(writer: SourceWriter, cell: GridCell, context: FlowEmitContext, anchor: string | null): void {
   const settings: string[] = []
   if (cell.colSpan !== undefined && cell.colSpan > 1) settings.push(`colspan: ${cell.colSpan}`)
   if (cell.rowSpan !== undefined && cell.rowSpan > 1) settings.push(`rowspan: ${cell.rowSpan}`)
   if (cell.fill !== undefined) settings.push(`fill: ${typstRgb(cell.fill)}`)
   if (cell.align !== undefined) settings.push(`align: ${cell.align}`)
   writer.syntax(settings.length > 0 ? `grid.cell(${settings.join(', ')})[` : '[')
   writeBody(writer, cell.body, context, anchor)
   writer.syntax(']')
}

/** A grid, or the blank line a grid with no cell keeps. An empty cell keeps a blank line under the grid's
 *  anchor. */
function writeGrid(writer: SourceWriter, grid: GridNode, context: FlowEmitContext, anchor: string | null): void {
   if (grid.cells.length === 0) {
      writer.syntax(`#hide[${blankLine(context, anchor)}]`)
      return
   }
   const settings = [`columns: ${typstTrackList(grid.columns)}`]
   if (grid.rows !== undefined && grid.rows.length > 0) settings.push(`rows: ${typstTrackList(grid.rows)}`)
   if (grid.columnGap !== undefined) settings.push(`column-gutter: ${typstLength(grid.columnGap)}`)
   if (grid.rowGap !== undefined) settings.push(`row-gutter: ${typstLength(grid.rowGap)}`)
   writer.syntax(`#grid(\n  ${settings.join(',\n  ')}`)
   for (const cell of grid.cells) {
      writer.syntax(',\n  ')
      writeCell(writer, cell, context, anchor)
   }
   writer.syntax(',\n)')
}

/** A placed item: a page item at its alignment on the page, a flow item at the flow position on its anchor's
 *  side. */
function writePlaced(writer: SourceWriter, placed: PlacedNode, context: FlowEmitContext, fills: readonly string[], side: HorizontalSide, anchor: string | null): void {
   const alignment = placed.align === undefined ? side : PLACE_ALIGNMENTS[placed.align]
   writer.syntax(`#place(${alignment}, dx: ${typstLength(placed.dx)}, dy: ${typstLength(placed.dy)})[`)
   const frame: string[] = []
   if (placed.width !== undefined) frame.push(`width: ${typstLength(placed.width)}`)
   if (placed.height !== undefined) frame.push(`height: ${typstLength(placed.height)}`)
   if (placed.clip) frame.push('clip: true')
   const rotated = placed.rotation !== undefined && placed.rotation !== 0
   if (rotated) writer.syntax(`#rotate(${placed.rotation}deg, reflow: true)[`)
   if (frame.length > 0) writer.syntax(`#box(${frame.join(', ')})[`)
   if (fills.length > 0) writer.syntax(frameOpening(fills, false))
   writeBody(writer, placed.body, { ...context, fitsContent: placed.width === undefined }, anchor)
   if (fills.length > 0) writer.syntax(']')
   if (frame.length > 0) writer.syntax(']')
   if (rotated) writer.syntax(']')
   writer.syntax(']')
}

/** A page break, or a switch to another master from the next page on: a page setup rule starts a new page
 *  run by itself, and writes nothing onto an empty page. */
function writeBreak(writer: SourceWriter, node: BreakNode, context: FlowEmitContext): void {
   const master = node.master === undefined ? undefined : context.masters.find(candidate => candidate.id === node.master)
   if (master !== undefined) {
      context.writePageSetup(writer, master)
      return
   }
   writer.syntax(node.break === 'page' ? '#pagebreak()' : '#colbreak()')
}

/** A raw node's source, inside the text looks its rules give it: it holds no leaf to wrap. With no source it
 *  keeps a blank box. */
function writeRaw(writer: SourceWriter, nodeId: NodeId, source: string, context: FlowEmitContext, anchor: string | null): void {
   if (source.trim() === '') {
      writer.syntax(blankBox(anchor))
      return
   }
   const looks = context.looks ?? []
   writer.syntax(looks.join(''))
   if (context.layout === 'standalone') {
      writer.syntax(`#block(eval(${typstStringLiteral(source)}, mode: "markup"))`)
   } else {
      const path = rawFilePath(nodeId)
      writer.sideFile(path, file => file.node(nodeId, 'raw', raw => raw.syntax(source)))
      writer.syntax(`#block(include ${typstStringLiteral(path)})`)
   }
   writer.syntax(']'.repeat(looks.length))
}

/** The title in the look of its base. With no text and no chip it keeps one hidden line of that look. */
function writeTitle(writer: SourceWriter, nodeId: NodeId, richText: InlineContent, context: FlowEmitContext, fills: readonly string[], anchor: string | null): void {
   const text = context.styles.base === 'documint'
      ? `#text(size: 1.9em, weight: 700, fill: ${typstRgb(context.colors.heading)}, tracking: -0.02em)[`
      : '#text(size: 1.6em, weight: 700)['
   const frame = fills.length > 0 ? frameOpening(fills, true) : ''
   const opening = `${context.styles.base === 'documint' ? '#block(below: 0.6em)[' : '#block(below: 0.8em)['}${frame}${text}`
   const closing = fills.length > 0 ? ']]]' : ']]'
   if (isBlankText(richText)) {
      writer.syntax(`#hide[${opening}${blankLine(context, anchor)}${closing}]`)
      return
   }
   writer.syntax(opening)
   writeLeafText(writer, context, nodeId, { kind: 'body' }, leafRunsAt(context, null, richText))
   writer.syntax(closing)
}

/** A slot's text, or one hidden line while it holds no text and no chip. */
function writeSlot(writer: SourceWriter, nodeId: NodeId, richText: InlineContent, context: FlowEmitContext, anchor: string | null): void {
   if (isBlankText(richText)) writer.syntax(`#hide[${blankLine(context, anchor)}]`)
   else writeLeafText(writer, context, nodeId, { kind: 'body' }, leafRunsAt(context, null, richText))
}

/** Whether a structured node writes a blank line or box of its own: an empty node, or a grid with an empty
 *  cell. */
function writesBlank(node: FlowNode): boolean {
   return isEmptyNode(node) || (node.kind === 'grid' && node.cells.some(cell => cell.body.length === 0))
}

/** Writes what `build` writes inside the outset block of a node's background, or as it is without one. */
function framed(writer: SourceWriter, fills: readonly string[], build: () => void): void {
   if (fills.length > 0) writer.syntax(frameOpening(fills, true))
   build()
   if (fills.length > 0) writer.syntax(']')
}

// ##############
// # PUBLIC API #
// ##############

/** One flow node, or its quarantine stand-in. `leading` is written before the node when it writes anything;
 *  `side` is a flow placed item's anchor side. Returns whether it did. */
function writeFlowNode(writer: SourceWriter, node: FlowNode, context: FlowEmitContext, leading: string | undefined, side: HorizontalSide): boolean {
   if (node.kind === 'block') return writeLeaf(writer, node, context, leading)
   const quarantined = context.quarantine?.get(node.id)
   if (quarantined?.kind === 'omitted') return writeOmitted(writer, node.id, node.kind, quarantined.heightPt, leading)
   if (quarantined?.kind === 'stub' || quarantined?.kind === 'errorPanel') {
      return writeStandIn(writer, node.id, node.kind, quarantined, context.colors, leading)
   }
   const emitted = quarantined?.kind === 'lastGood' && quarantined.node.kind === node.kind ? quarantined.node : node
   const rules = emitted.kind === 'break' || emitted.kind === 'pageNumber' ? undefined : emitted.rules
   const ranges = emitted.kind === 'slot' || emitted.kind === 'title' ? emitted.ranges : undefined
   const inner = nodeContext(context, rules, ranges)
   const fills = fillSpreads(context.press, rules?.styles, testScope(null))
   const anchor = writesBlank(emitted) ? blankAnchor(context, node.id) : null
   return writer.node(node.id, node.kind, target => writeConditioned(target, visibilityTest(context.press, rules, testScope(null)), conditioned => {
      switch (emitted.kind) {
         case 'grid':       framed(conditioned, fills, () => writeGrid(conditioned, emitted, inner, anchor)); return
         case 'columns':
            framed(conditioned, fills, () => {
               conditioned.syntax(`#columns(${emitted.count}${emitted.gutter === undefined ? '' : `, gutter: ${typstLength(emitted.gutter)}`})[`)
               writeBody(conditioned, emitted.body, inner, anchor)
               conditioned.syntax(']')
            })
            return
         case 'placed':     writePlaced(conditioned, emitted, inner, fills, side, anchor); return
         case 'break':      writeBreak(conditioned, emitted, context); return
         case 'raw':        framed(conditioned, fills, () => writeRaw(conditioned, emitted.id, emitted.source, inner, anchor)); return
         case 'slot':       framed(conditioned, fills, () => writeSlot(conditioned, emitted.id, emitted.richText, inner, anchor)); return
         case 'pageNumber': conditioned.syntax(`#context { ${pageNumberExpression(emitted.style, context.pageWords)} }`); return
         case 'title':      writeTitle(conditioned, emitted.id, emitted.richText, inner, fills, anchor); return
      }
   }), anchor === null ? { leading } : { leading, anchor })
}

/** Nodes one after another, a blank line between each two that write anything, `firstLeading` before the
 *  first. */
export function writeFlowSequence(writer: SourceWriter, nodes: readonly FlowNode[], context: FlowEmitContext, firstLeading?: string): void {
   let written = 0
   nodes.forEach((node, index) => {
      const side = node.kind === 'placed' ? flowItemSideIn(nodes, index) : 'left'
      if (writeFlowNode(writer, node, context, written > 0 ? '\n\n' : firstLeading, side)) written += 1
   })
}
