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
   AssetHash, BlockNode, BreakNode, FlowNode, GridCell, GridNode, NodeId, PageMaster, PlaceAlign, PlacedFrame, PlacedNode,
   SlotNode, TypstAsset, TypstStyles,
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
import { SHRINK_FIT } from './templateModule'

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

/** How a placed item's frame treats a body taller than it: printed past it, clipped, or shrunk to fit. */
export type FrameFit = 'overflow' | 'clip' | 'shrink'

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

/** A node id as one segment of a side-file path: verbatim when path-safe, else spelled out in hex. */
export function pathSegmentOf(nodeId: NodeId): string {
   return PATH_SAFE_ID.test(nodeId)
      ? nodeId
      : Array.from(new TextEncoder().encode(nodeId), byte => byte.toString(16).padStart(2, '0')).join('')
}

/** The side-file path of a raw node's source. */
export function rawFilePath(nodeId: NodeId): string {
   return `/raw/${pathSegmentOf(nodeId)}.typ`
}

/** The label on a placed item's outer box: the box the click map and the lift find the item by. */
export function placedLabel(nodeId: NodeId): string {
   return `place-${nodeId}`
}

/** The overflow rule of the first slot whose nearest placed ancestor is the item holding `body`, or undefined. */
export function slotOverflowIn(body: readonly FlowNode[]): SlotNode['overflow'] {
   for (const node of body) {
      let found: SlotNode['overflow']
      if (node.kind === 'slot') found = node.overflow
      else if (node.kind === 'grid') found = node.cells.map(cell => slotOverflowIn(cell.body)).find(rule => rule !== undefined)
      else if (node.kind === 'columns') found = slotOverflowIn(node.body)
      if (found !== undefined) return found
   }
   return undefined
}

/** How a placed item's frame treats a body taller than it. A slot's overflow rule governs the frame of its nearest
 *  placed ancestor once that frame has a height; Shrink needs the width too, and clips without it. Otherwise the
 *  item's own clip switch decides. */
export function frameFitOf(placed: PlacedNode): FrameFit {
   const rule = placed.height === undefined ? undefined : slotOverflowIn(placed.body)
   if (rule === 'shrink') return placed.width === undefined ? 'clip' : 'shrink'
   if (rule === 'clip') return 'clip'
   if (rule === 'warn') return 'overflow'
   return placed.clip ? 'clip' : 'overflow'
}

/** Whether any placed item among `nodes`, at any depth, shrinks its text to fit its frame. */
export function usesShrinkFit(nodes: readonly FlowNode[]): boolean {
   return nodes.some(node => {
      switch (node.kind) {
         case 'placed':  return frameFitOf(node) === 'shrink' || usesShrinkFit(node.body)
         case 'columns': return usesShrinkFit(node.body)
         case 'grid':    return node.cells.some(cell => usesShrinkFit(cell.body))
         default:        return false
      }
   })
}

/** The look of a placed item's frame as box arguments. */
function frameStyleArguments(frame: PlacedFrame | undefined): string[] {
   if (frame === undefined) return []
   const settings: string[] = []
   if (frame.stroke !== undefined) settings.push(`stroke: ${frame.stroke.widthPt}pt + ${typstRgb(frame.stroke.color)}`)
   if (frame.radius !== undefined) settings.push(`radius: ${typstLength(frame.radius)}`)
   if (frame.fill !== undefined) settings.push(`fill: ${typstRgb(frame.fill)}`)
   if (frame.inset !== undefined) settings.push(`inset: ${typstLength(frame.inset)}`)
   return settings
}

/** The opening of a placed item's sized frame, or null for an item with no size, clip or look: a box, or the
 *  shrink helper taking the size first. */
function frameOpeningOf(placed: PlacedNode, fit: FrameFit): string | null {
   const style = frameStyleArguments(placed.frame)
   if (fit === 'shrink' && placed.width !== undefined && placed.height !== undefined) {
      return `#${SHRINK_FIT}(${[typstLength(placed.width), typstLength(placed.height), ...style].join(', ')})[`
   }
   const settings: string[] = []
   if (placed.width !== undefined) settings.push(`width: ${typstLength(placed.width)}`)
   if (placed.height !== undefined) settings.push(`height: ${typstLength(placed.height)}`)
   if (fit === 'clip') settings.push('clip: true')
   settings.push(...style)
   return settings.length === 0 ? null : `#box(${settings.join(', ')})[`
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

/** One grid cell. A cell's own alignment replaces the grid's, so it carries the grid's vertical alignment too. A
 *  cell holding nothing is an empty node of its own: it keeps one hidden line under its own anchor, recorded under
 *  the cell's id, so the page boxes the cell, draws its placeholder and takes a drop into it; nothing prints. */
function writeCell(writer: SourceWriter, cell: GridCell, verticalAlign: GridNode['verticalAlign'], context: FlowEmitContext): void {
   const settings: string[] = []
   if (cell.colSpan !== undefined && cell.colSpan > 1) settings.push(`colspan: ${cell.colSpan}`)
   if (cell.rowSpan !== undefined && cell.rowSpan > 1) settings.push(`rowspan: ${cell.rowSpan}`)
   if (cell.fill !== undefined) settings.push(`fill: ${typstRgb(cell.fill)}`)
   if (cell.align !== undefined) settings.push(`align: ${cell.align}${verticalAlign === undefined ? '' : ` + ${verticalAlign}`}`)
   writer.syntax(settings.length > 0 ? `grid.cell(${settings.join(', ')})[` : '[')
   if (cell.body.length === 0) {
      const anchor = blankAnchor(context, cell.id)
      writer.node(cell.id, 'cell', target => target.syntax(`#hide[${blankLine(context, anchor)}]`), anchor === null ? {} : { anchor })
   } else {
      writeFlowSequence(writer, cell.body, context)
   }
   writer.syntax(']')
}

/** A grid, or the blank line a grid with no cell keeps under its anchor. */
function writeGrid(writer: SourceWriter, grid: GridNode, context: FlowEmitContext, anchor: string | null): void {
   if (grid.cells.length === 0) {
      writer.syntax(`#hide[${blankLine(context, anchor)}]`)
      return
   }
   const settings = [`columns: ${typstTrackList(grid.columns)}`]
   if (grid.rows !== undefined && grid.rows.length > 0) settings.push(`rows: ${typstTrackList(grid.rows)}`)
   if (grid.columnGap !== undefined) settings.push(`column-gutter: ${typstLength(grid.columnGap)}`)
   if (grid.rowGap !== undefined) settings.push(`row-gutter: ${typstLength(grid.rowGap)}`)
   if (grid.verticalAlign !== undefined) settings.push(`align: ${grid.verticalAlign}`)
   writer.syntax(`#grid(\n  ${settings.join(',\n  ')}`)
   for (const cell of grid.cells) {
      writer.syntax(',\n  ')
      writeCell(writer, cell, grid.verticalAlign, context)
   }
   writer.syntax(',\n)')
}

/** A placed item, its outer box carrying its label. A page item sits at its alignment on the page. A flow item is a
 *  sticky block of no height right before its anchor, which keeps it on its anchor's page and moves nothing, and it
 *  sits at the flow position on its anchor's side. Rotation turns the frame about its center and leaves its layout
 *  box where `dx` and `dy` put it. */
function writePlaced(writer: SourceWriter, placed: PlacedNode, context: FlowEmitContext, fills: readonly string[], side: HorizontalSide, label: string | null): void {
   const offsets = `dx: ${typstLength(placed.dx)}, dy: ${typstLength(placed.dy)}`
   const onPage = placed.align !== undefined
   writer.syntax(placed.align === undefined
      ? `#block(sticky: true, below: 0pt)[#place(${side}, ${offsets})[`
      : `#place(${PLACE_ALIGNMENTS[placed.align]}, ${offsets})[`)
   writer.syntax('#box[')
   const rotated = placed.rotation !== undefined && placed.rotation !== 0
   if (rotated) writer.syntax(`#rotate(${placed.rotation}deg, reflow: false)[`)
   const frame = frameOpeningOf(placed, frameFitOf(placed))
   if (frame !== null) writer.syntax(frame)
   if (fills.length > 0) writer.syntax(frameOpening(fills, false))
   writeBody(writer, placed.body, { ...context, fitsContent: placed.width === undefined }, null)
   if (fills.length > 0) writer.syntax(']')
   if (frame !== null) writer.syntax(']')
   if (rotated) writer.syntax(']')
   writer.syntax(label === null ? ']]' : `] <${label}>]`)
   if (!onPage) writer.syntax(']')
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

/** Whether a structured node writes a blank line or box of its own: an empty node, but a grid only with no cell
 *  (an empty cell writes its own). */
function writesBlank(node: FlowNode): boolean {
   return node.kind === 'grid' ? node.cells.length === 0 : isEmptyNode(node)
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
   const anchor = emitted.kind === 'placed'
      ? (context.layout === 'project' ? placedLabel(node.id) : null)
      : writesBlank(emitted) ? blankAnchor(context, node.id) : null
   const measuresOverflow = emitted.kind === 'placed' && anchor !== null && emitted.height !== undefined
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
   }), { leading, ...(anchor === null ? {} : { anchor }), ...(measuresOverflow ? { measuresOverflow } : {}) })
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
