/*
 * One flow node to Typst, through the source writer, and a list of them as a flow. Leaves go through the block
 * writer; the structured nodes (grid, columns, placed) wrap their bodies, which are flows of their own, so
 * nesting has no depth limit. Every node is a node of the source map, so a grid cell's paragraph is as
 * selectable as a top-level one. A raw node's source lives in its own side file in the project layout, so an
 * unclosed bracket cannot swallow the rest of the document. A structured node's text looks reach the leaves of
 * the nodes inside it; its background is an outset block around it (inside a placed item, around its body, so
 * the placement stays the page's). A flow item of the main flow leaves a marker at its anchor, and the page rule
 * draws it on its layer, behind the text or in front of it; anywhere else it is placed in the flow at its anchor.
 */

// -- Type Imports --
import type { InlineContent } from '../../types'
import type { SourceWriter } from './sourceWriter'
import type { BlockEmitContext, ImageFrameContext } from './emitBlock'
import type {
   AssetHash, BlockNode, BreakNode, FlowNode, GridCell, GridNode, Length, NodeId, PageMaster, PlaceAlign, PlacedFrame,
   PlacedNode, SlotOverflow, TypstAsset, TypstStyles,
} from './model/types'
import type { PageNumberStyle } from '../format'

// -- Utils Imports --
import {
   blankAnchor, blankBox, blankLine, DEFAULT_STUB_HEIGHT_EM, fillSpreads, leafRunsAt, nodeContext, visibilityTest, writeBlockNode,
   writeConditioned, writeLeafText, writeMissingImage, writeOmitted, writeStandIn,
} from './emitBlock'
import { blankHeightIn, nestedBandFit } from './bandFit'
import { isBlankText, isEmptyNode } from './emptyNodes'
import { FALLBACK_IMAGE_ASPECT } from './imageDimensions'
import { typstStringLiteral } from './inlineTypst'
import { typstLength, typstRgb, typstTrackList } from './documintStyle'
import { leafAsBlock, leafBindings } from './model/leafBlock'
import { contentAlignReach } from './model/placedContentAlign'
import { isImageFrame } from './model/placedOperations'
import { flowItemSideIn, type HorizontalSide } from './model/placedAnchors'
import { testScope } from './pressEmit'
import { PROBE_STROKE } from './tableLinesEmit'
import { frameOpening } from './ruleEmit'
import { FLOW_ITEM_MARKER, SHRINK_FIT } from './templateModule'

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
   /** A flow item in this list leaves a marker at its anchor for its page's layer to draw: the main flow, outside
    *  any placed item. */
   flowItemMarkers?: boolean
   /** Every page rule draws the flow items of its page: the document holds one that leaves a marker. */
   pageFlowItems?:  boolean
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

/** The overflow rule of the first slot block whose nearest placed ancestor is the item holding `body`, or
 *  undefined. */
export function slotOverflowIn(body: readonly FlowNode[]): SlotOverflow | undefined {
   for (const node of body) {
      let found: SlotOverflow | undefined
      if (node.kind === 'block') found = node.slot?.overflow
      else if (node.kind === 'grid') found = node.cells.map(cell => slotOverflowIn(cell.body)).find(rule => rule !== undefined)
      else if (node.kind === 'columns' || node.kind === 'repeat') found = slotOverflowIn(node.body)
      if (found !== undefined) return found
   }
   return undefined
}

/** How a placed item's frame treats a body taller than it. A slot block's overflow rule governs the frame of its
 *  nearest placed ancestor once that frame has a height; Shrink needs the width too, and clips without it. Otherwise
 *  the item's own clip switch decides. */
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
         case 'columns':
         case 'repeat':  return usesShrinkFit(node.body)
         case 'grid':    return node.cells.some(cell => usesShrinkFit(cell.body))
         default:        return false
      }
   })
}

/** Whether a flow item sits among the nodes of the main flow, in a grid cell, columns or a Repeat at any depth,
 *  outside any placed item: one that leaves a marker. */
export function holdsFlowItem(nodes: readonly FlowNode[]): boolean {
   return nodes.some(node => {
      switch (node.kind) {
         case 'placed':  return true
         case 'columns':
         case 'repeat':  return holdsFlowItem(node.body)
         case 'grid':    return node.cells.some(cell => holdsFlowItem(cell.body))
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

/** A side of a frame less its padding on both ends, times `factor`, as a Typst length expression. */
function innerSide(side: Length, inset: Length | undefined, factor: number): string {
   const inner = inset === undefined ? typstLength(side) : `(${typstLength(side)} - 2 * ${typstLength(inset)})`
   return `${inner} * ${Number(factor.toFixed(4))}`
}

/** Where a placed item's content sits in its frame as a Typst alignment, or null where it sits at the top left: the
 *  vertical part only in a frame with a height. An image frame's picture is placed by its fit. */
function contentAlignment(placed: PlacedNode): string | null {
   const reach = contentAlignReach(placed)
   if (reach === 'none' || placed.contentAlign === undefined) return null
   const { horizontal, vertical } = placed.contentAlign
   const parts = [...(horizontal === 'left' ? [] : [horizontal]), ...(reach === 'both' && vertical !== 'top' ? [vertical] : [])]
   return parts.length === 0 ? null : parts.join(' + ')
}

/** What the image of a placed item holding one image alone sees of its frame; undefined for any other item, and for
 *  an image frame with no size. */
export function imageFrameOf(placed: PlacedNode): ImageFrameContext | undefined {
   if (!isImageFrame(placed)) return undefined
   const inset = placed.frame?.inset
   if (placed.height !== undefined) {
      return placed.width !== undefined
         ? { sides: 'both', blank: { width: '100%', height: '100%' } }
         : { sides: 'height', blank: { width: innerSide(placed.height, inset, FALLBACK_IMAGE_ASPECT), height: '100%' } }
   }
   if (placed.width === undefined) return undefined
   return { sides: 'width', blank: { width: '100%', height: innerSide(placed.width, inset, 1 / FALLBACK_IMAGE_ASPECT) } }
}

/** The opening of a placed item's sized frame, or null for an item with no size, clip or look: a box, or the
 *  shrink helper taking the size first. A frame an image fills on both sides clips it, so a cropped picture and
 *  the item's box end at the frame. */
function frameOpeningOf(placed: PlacedNode, fit: FrameFit): string | null {
   const style = frameStyleArguments(placed.frame)
   if (fit === 'shrink' && placed.width !== undefined && placed.height !== undefined) {
      return `#${SHRINK_FIT}(${[typstLength(placed.width), typstLength(placed.height), ...style].join(', ')})[`
   }
   const settings: string[] = []
   if (placed.width !== undefined) settings.push(`width: ${typstLength(placed.width)}`)
   if (placed.height !== undefined) settings.push(`height: ${typstLength(placed.height)}`)
   if (fit === 'clip' || imageFrameOf(placed)?.sides === 'both') settings.push('clip: true')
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

/** A cell's own alignment, or null when it has none. It replaces the grid's, so a cell aligned only across carries
 *  the grid row's vertical alignment too; a vertical that is the top under a row at the top writes nothing. */
function cellAlignment(cell: GridCell, rowVertical: GridNode['verticalAlign']): string | null {
   if (cell.align === undefined && cell.verticalAlign === undefined) return null
   const vertical = cell.verticalAlign ?? rowVertical
   const parts = [
      ...(cell.align === undefined ? [] : [cell.align]),
      ...(vertical === undefined || (vertical === 'top' && rowVertical === undefined) ? [] : [vertical]),
   ]
   return parts.length === 0 ? null : parts.join(' + ')
}

/** One grid cell, at its own alignment. A cell holding nothing is an empty node of its own: it keeps one hidden
 *  line under its own anchor, recorded under the cell's id, so the page boxes the cell, draws its placeholder and
 *  takes a drop into it; nothing prints. */
function writeCell(writer: SourceWriter, cell: GridCell, verticalAlign: GridNode['verticalAlign'], context: FlowEmitContext): void {
   const settings: string[] = []
   if (cell.colSpan !== undefined && cell.colSpan > 1) settings.push(`colspan: ${cell.colSpan}`)
   if (cell.rowSpan !== undefined && cell.rowSpan > 1) settings.push(`rowspan: ${cell.rowSpan}`)
   if (cell.fill !== undefined) settings.push(`fill: ${typstRgb(cell.fill)}`)
   const alignment = cellAlignment(cell, verticalAlign)
   if (alignment !== null) settings.push(`align: ${alignment}`)
   writer.syntax(settings.length > 0 ? `grid.cell(${settings.join(', ')})[` : '[')
   if (cell.body.length === 0) {
      const anchor = blankAnchor(context, cell.id)
      writer.node(cell.id, 'cell', target => target.syntax(`#hide[${blankLine(context, anchor)}]`), anchor === null ? {} : { anchor })
   } else {
      writeFlowSequence(writer, cell.body, context)
   }
   writer.syntax(']')
}

/** A grid, or the blank line a grid with no cell keeps under its anchor. In the preview a grid with an `auto`
 *  column strokes its cells with lines nothing sees, so the page reports where that column was laid out. */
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
   if (context.lineProbes === true && grid.columns.some(track => track.kind === 'auto')) settings.push(`stroke: ${PROBE_STROKE}`)
   writer.syntax(`#grid(\n  ${settings.join(',\n  ')}`)
   for (const cell of grid.cells) {
      writer.syntax(',\n  ')
      writeCell(writer, cell, grid.verticalAlign, context)
   }
   writer.syntax(',\n)')
}

/** The opening of a placed item, up to its outer box. A page item sits at its alignment on the page. A flow item
 *  sits right before its anchor in a sticky block of no height, which keeps it on its anchor's page and moves
 *  nothing, at the flow position on its anchor's side. In the main flow that block is the marker its page's layer
 *  draws it from; elsewhere it is as wide as its container, so a right or centered side counts from the
 *  container's edge or center. */
function placedOpening(placed: PlacedNode, context: FlowEmitContext, side: HorizontalSide): string {
   const offsets = `dx: ${typstLength(placed.dx)}, dy: ${typstLength(placed.dy)}`
   if (placed.align !== undefined) return `#place(${PLACE_ALIGNMENTS[placed.align]}, ${offsets})[`
   if (context.flowItemMarkers !== true) return `#block(sticky: true, below: 0pt, width: 100%)[#place(${side}, ${offsets})[`
   const layer = placed.layer === 'background' ? ', layer: "behind"' : ''
   return `#${FLOW_ITEM_MARKER}(${side}, ${offsets}${layer})[`
}

/** A placed item, its outer box carrying its label. Rotation turns the frame about its center and leaves its
 *  layout box where `dx` and `dy` put it. Its content sits at its alignment inside the frame, its background
 *  around the content with it. A flow item inside it is placed in the flow of its body. */
function writePlaced(writer: SourceWriter, placed: PlacedNode, context: FlowEmitContext, fills: readonly string[], side: HorizontalSide, label: string | null): void {
   const inFlowBlock = placed.align === undefined && context.flowItemMarkers !== true
   writer.syntax(placedOpening(placed, context, side))
   writer.syntax('#box[')
   const rotated = placed.rotation !== undefined && placed.rotation !== 0
   if (rotated) writer.syntax(`#rotate(${placed.rotation}deg, reflow: false)[`)
   const frame = frameOpeningOf(placed, frameFitOf(placed))
   if (frame !== null) writer.syntax(frame)
   const alignment = contentAlignment(placed)
   if (alignment !== null) writer.syntax(`#align(${alignment})[`)
   if (fills.length > 0) writer.syntax(frameOpening(fills, false))
   const imageFrame = imageFrameOf(placed)
   const bodyContext: FlowEmitContext = { ...context, flowItemMarkers: false, fitsContent: placed.width === undefined, ...(imageFrame === undefined ? {} : { imageFrame }) }
   writeBody(writer, placed.body, bodyContext, null)
   if (fills.length > 0) writer.syntax(']')
   if (alignment !== null) writer.syntax(']')
   if (frame !== null) writer.syntax(']')
   if (rotated) writer.syntax(']')
   writer.syntax(label === null ? ']]' : `] <${label}>]`)
   if (inFlowBlock) writer.syntax(']')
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
      writer.syntax(blankBox(anchor, blankHeightIn(context.band, DEFAULT_STUB_HEIGHT_EM)))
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
   // TODO: write a Repeat as its loop over the array's printed items; until then it prints nothing.
   if (node.kind === 'repeat') return false
   const quarantined = context.quarantine?.get(node.id)
   if (quarantined?.kind === 'omitted') return writeOmitted(writer, node.id, node.kind, quarantined.heightPt, leading)
   if (quarantined?.kind === 'stub' || quarantined?.kind === 'errorPanel') {
      return writeStandIn(writer, node.id, node.kind, quarantined, context.colors, leading)
   }
   const emitted = quarantined?.kind === 'lastGood' && quarantined.node.kind === node.kind ? quarantined.node : node
   const rules = emitted.kind === 'break' || emitted.kind === 'pageNumber' ? undefined : emitted.rules
   const ranges = emitted.kind === 'title' ? emitted.ranges : undefined
   // A figure inside a container of a band no longer spans the band's width.
   const inner = { ...nodeContext(context, rules, ranges), band: nestedBandFit(context.band) }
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
