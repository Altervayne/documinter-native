/*
 * One flow node to Typst, through the source writer, and a list of them as a flow. Leaves go through the block
 * writer; the structured nodes (grid, columns, placed) wrap their bodies, which are flows of their own, so
 * nesting has no depth limit. Every node is a node of the source map, so a grid cell's paragraph is as
 * selectable as a top-level one. A raw node's source lives in its own side file in the project layout, so an
 * unclosed bracket cannot swallow the rest of the document. A structured node's text looks reach the leaves of
 * the nodes inside it; its background is an outset block around it (inside a placed item, around its body, so
 * the placement stays the page's). A flow item of the main flow leaves a marker at its anchor, and the page rule
 * draws it on its layer, behind the text or in front of it; anywhere else it is placed in the flow at its anchor.
 * A Repeat and a repeated grid row write their template once, inside a loop over the items of their array that
 * print, bound once and tested so an empty array prints nothing and takes no room; each copy is kept whole on its
 * page and, in the preview only, labeled by its item's index in the array. A frame's fill and border and a cell's fill
 * read from the data print the template's own as their fallback (a border with none stored prints at 1 pt from the
 * data, or not at all: never `+ none`, which Typst draws as a black line).
 */

// -- Type Imports --
import type { SourceWriter } from './sourceWriter'
import type { BlockEmitContext, ImageFrameContext, QuarantinedNode } from './emitBlock'
import type {
   AssetHash, BlockNode, BreakNode, ContentsNode, DataPath, FlowNode, GridCell, GridNode, Length, NodeId, PageMaster, PlaceAlign,
   PlacedNode, PlacedStroke, RepeatNode, SlotOverflow, TitleNode, TrackSize, TypstAsset, TypstStyles,
} from './model/types'
import type { ShapePaint } from './shapeEmit'
import type { BoundProperty } from './model/propertyFrom'
import type { RepeatSource } from './model/pressScope'
import type { RepeatLoopHead, RepeatScope } from './pressEmit'
import type { PageNumberStyle } from '../format'

// -- Utils Imports --
import {
   anchorLabel, blankAnchor, blankBox, blankLine, DEFAULT_STUB_HEIGHT_EM, fillSpreads, leafRunsAt, nodeContext, styleLookOpenings,
   stubSource, templateScope, visibilityTest, writeBlankTwin, writeBlockNode, writeConditioned, writeLeafText, writeMissingImage,
   writeOmitted, writeStandIn,
} from './emitBlock'
import { blankHeightIn, nestedBandFit } from './bandFit'
import { isBlankText, isEmptyNode } from './emptyNodes'
import { FALLBACK_IMAGE_ASPECT } from './imageDimensions'
import { typstStringLiteral } from './inlineTypst'
import { typstLength, typstRgb, typstTrack, typstTrackList } from './documintStyle'
import { leafAsBlock, leafBindings } from './model/leafBlock'
import { contentAlignReach } from './model/placedContentAlign'
import { solidFill } from './model/placedPaint'
import { isImageFrame } from './model/placedOperations'
import { flowItemSideIn, type HorizontalSide } from './model/placedAnchors'
import { repeatNumbersItems } from './model/itemNumbering'
import { ownRepeatSource } from './model/pressScope'
import { copyLabel, holdsOpenTree, PRESS_IMPORT, repeatLoopHead, repeatScope, testScope } from './pressEmit'
import { rawBodyCall, rawBodyFunction, rawEvalCall } from './rawPressScope'
import { PROBE_STROKE } from './tableLinesEmit'
import { frameOpening } from './ruleEmit'
import { paintSource, scaledAlpha, shapeSource, strokeArgument, transparentized } from './shapeEmit'
import { titleWrapper } from './styles/emitStyles'
import { CONTENTS_LIST, FLOW_ITEM_MARKER, SHRINK_FIT } from './templateModule'

// #############
// # CONSTANTS #
// #############

// A node id used verbatim in a side-file path; anything else is spelled out in hex.
const PATH_SAFE_ID = /^[A-Za-z0-9-]+$/

// Typst's default space between two blocks, which no document setting changes: the space between the copies of a
// Repeat with no gap of its own and between the rows of a repeated grid row with no row gap, as between the blocks
// of the flow.
const FLOW_BLOCK_SPACING = '1.2em'

// The width of a border read from the data on a frame that stores none: the Frame style section's default.
const BOUND_BORDER_WIDTH = '1pt'

// The padding of every copy of a Repeat whose item style rules set a background, so a tinted copy's text lines up
// with the others', and the rounding of its corners, a node background's.
const COPY_INSET = '2.5mm'
const COPY_RADIUS = '2pt'

// How far the band of a tinted repeated row reaches past the grid's outer edges, into the space around the grid.
const BAND_OUTSET = '2mm'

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
   /** The document holds a table of contents, which lists the headings of the text alone. */
   listsHeadings?:  boolean
   /** The label of the copy being written, as an expression, while a repeat's template is written for the preview.
    *  A flow item's body is drawn by its page's layer, outside the copy, so its body carries the label too. */
   copyLabel?:      string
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

/** The label on a table of contents' own block. Its entries are written from the headings and carry their source
 *  spans: what the group of this label holds belongs to the table of contents alone (typst_regions.rs). */
function contentsLabel(nodeId: NodeId): string {
   return `toc-${nodeId}`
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
 *  outside any placed item: one that leaves a marker. With `copies` (a document with data), an item behind the text in
 *  a repeat's template is held by its copy and leaves none. */
export function holdsFlowItem(nodes: readonly FlowNode[], copies = false, inTemplate = false): boolean {
   return nodes.some(node => {
      switch (node.kind) {
         case 'placed':  return !(copies && inTemplate && node.layer === 'background')
         case 'columns': return holdsFlowItem(node.body, copies, inTemplate)
         case 'repeat':  return holdsFlowItem(node.body, copies, true)
         case 'grid':    return node.cells.some(cell => holdsFlowItem(cell.body, copies, inTemplate || node.repeat !== undefined))
         default:        return false
      }
   })
}

/** The color a binding of a property prints where `context` writes it, its stored color (`stored`, or none) the
 *  fallback; null without a binding that reads there. */
function boundColor(path: DataPath | undefined, stored: string | undefined, context: FlowEmitContext, property: BoundProperty): string | null {
   if (path === undefined) return null
   return context.press?.color(path, templateScope(context), stored === undefined ? null : typstRgb(stored), property) ?? null
}

/** A frame's border: the stored one, its color read from the data when bound, a stored color's alpha scaled by a
 *  shape's opacity. A bound border with none stored prints at 1 pt in the data's color, or not at all when the data
 *  gives none. */
function frameStroke(stroke: PlacedStroke | undefined, bound: string | null, opacity?: number): string | null {
   if (bound !== null && stroke !== undefined) return strokeArgument(stroke, bound)
   if (bound !== null) return `{ let paint = ${bound}; if paint == none { none } else { ${BOUND_BORDER_WIDTH} + paint } }`
   return stroke === undefined ? null : strokeArgument(stroke, typstRgb(scaledAlpha(stroke.color, opacity)))
}

/** A shape's fill and border, each color read from the data when bound and every alpha scaled by its opacity. A
 *  bound color takes the stored one unscaled as its fallback, so the opacity applies once; a stored gradient or
 *  tiling is drawn where the data gives no color. */
function shapePaint(placed: PlacedNode, context: FlowEmitContext): ShapePaint {
   const { frame, opacity } = placed
   const ownFill = frame?.fill === undefined ? null : paintSource(frame.fill, opacity)
   const boundFill = boundColor(placed.from?.fill, solidFill(frame), context, 'fill')
   const fill = boundFill === null
      ? ownFill
      : typeof frame?.fill === 'object'
         ? `{ let paint = ${boundFill}; if paint == none { ${ownFill} } else { ${transparentized('paint', opacity, false)} } }`
         : transparentized(boundFill, opacity, frame?.fill === undefined)
   const boundStroke = boundColor(placed.from?.strokeColor, frame?.stroke?.color, context, 'strokeColor')
   const strokePaint = boundStroke === null ? null : transparentized(boundStroke, opacity, frame?.stroke === undefined)
   return { fill, stroke: frameStroke(frame?.stroke, strokePaint, opacity) }
}

/** The look of a placed item's frame as box arguments, its fill and border color read from the data when bound. */
function frameStyleArguments(placed: PlacedNode, context: FlowEmitContext): string[] {
   const frame = placed.frame
   const stroke = frameStroke(frame?.stroke, boundColor(placed.from?.strokeColor, frame?.stroke?.color, context, 'strokeColor'))
   const solid = solidFill(frame)
   const fill = boundColor(placed.from?.fill, solid, context, 'fill') ?? (solid === undefined ? null : typstRgb(solid))
   const settings: string[] = []
   if (stroke !== null) settings.push(`stroke: ${stroke}`)
   if (frame?.radius !== undefined) settings.push(`radius: ${typstLength(frame.radius)}`)
   if (fill !== null) settings.push(`fill: ${fill}`)
   if (frame?.inset !== undefined) settings.push(`inset: ${typstLength(frame.inset)}`)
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
function frameOpeningOf(placed: PlacedNode, fit: FrameFit, context: FlowEmitContext): string | null {
   const style = frameStyleArguments(placed, context)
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

/** What a cell of a repeated grid row adds for its item: the fills of the item style rules, after the cell's own
 *  so they win, the name the copy label is bound to (null when the copy carries none), and whether its content
 *  is kept whole on one page. */
interface CellCopy {
   fills: readonly string[]
   label: string | null
   kept:  boolean
}

/** Whether each cell of a grid, in row-major order, spans an `auto` column, its place found past the cells that
 *  span rows into it. */
function autoColumnCells(grid: GridNode): boolean[] {
   const columnCount = grid.columns.length
   const taken = new Set<string>()
   let row = 0
   let column = 0
   const advance = (by: number): void => {
      column += by
      if (column >= columnCount) {
         column = 0
         row += 1
      }
   }
   return grid.cells.map(cell => {
      if (columnCount === 0) return false
      while (taken.has(`${row}:${column}`)) advance(1)
      const columnSpan = Math.min(cell.colSpan ?? 1, columnCount - column)
      for (let spannedRow = row; spannedRow < row + (cell.rowSpan ?? 1); spannedRow += 1) {
         for (let spannedColumn = column; spannedColumn < column + columnSpan; spannedColumn += 1) taken.add(`${spannedRow}:${spannedColumn}`)
      }
      const auto = grid.columns.slice(column, column + columnSpan).some(track => track.kind === 'auto')
      advance(columnSpan)
      return auto
   })
}

/** The context of a cell's content: an `auto` column's when the cell spans one. */
function cellContext(context: FlowEmitContext, autoColumn: boolean): FlowEmitContext {
   return autoColumn ? { ...context, autoColumn: true } : context
}

/** One grid cell, at its own alignment, its fill read from the data when bound (the stored fill, or none, the
 *  fallback; the item's background still wins). A cell holding nothing is an empty node of its own: it keeps one
 *  hidden line under its own anchor, recorded under the cell's id, so the page boxes the cell, draws its placeholder
 *  and takes a drop into it; nothing prints. A cell of a repeated row holds its content in a plain block, the box its
 *  copy label goes on (a label on a grid cell never reaches the page; a full-width block would widen an `auto`
 *  column). A kept row's blocks never break: one that does not fit moves its whole row to the next page, and one
 *  taller than a page is cut at the page's body, as a Repeat's copy is. */
function writeCell(writer: SourceWriter, cell: GridCell, verticalAlign: GridNode['verticalAlign'], context: FlowEmitContext, copy?: CellCopy): void {
   const settings: string[] = []
   if (cell.colSpan !== undefined && cell.colSpan > 1) settings.push(`colspan: ${cell.colSpan}`)
   if (cell.rowSpan !== undefined && cell.rowSpan > 1) settings.push(`rowspan: ${cell.rowSpan}`)
   const fill = boundColor(cell.from?.fill, cell.fill, context, 'fill') ?? (cell.fill === undefined ? null : typstRgb(cell.fill))
   if (fill !== null) settings.push(`fill: ${fill}`)
   if (copy !== undefined) settings.push(...copy.fills)
   const alignment = cellAlignment(cell, verticalAlign)
   if (alignment !== null) settings.push(`align: ${alignment}`)
   writer.syntax(settings.length > 0 ? `grid.cell(${settings.join(', ')})[` : '[')
   if (copy !== undefined) writer.syntax(copy.kept ? '#block(breakable: false)[' : '#block[')
   if (cell.body.length === 0) {
      const anchor = blankAnchor(context, cell.id)
      writer.node(cell.id, 'cell', target => target.syntax(`#hide[${blankLine(context, anchor)}]`), anchor === null ? {} : { anchor })
   } else {
      writeFlowSequence(writer, cell.body, context)
   }
   if (copy !== undefined) writer.syntax(copy.label === null ? ']' : `]#${copy.label}`)
   writer.syntax(']')
}

/** How a grid is written: as it is, or as a repeated row, which can print as a band (its items can take a
 *  background). */
interface GridForm {
   repeated: boolean
   band:     boolean
}

const PLAIN_GRID: GridForm = { repeated: false, band: false }

/** A grid's own arguments: its tracks, gaps and alignment. In the preview a grid with an `auto` column strokes its
 *  cells with lines nothing sees, so the page reports where that column was laid out. A repeated row with no row gap
 *  of its own keeps the flow's block spacing between its copies, as a Repeat does: a cell ends at its last baseline
 *  and starts at its first cap height, so with no gutter one copy's descenders run into the next copy's capitals.
 *  A band grid moves its gaps into the cells, half on each side, so a tinted row prints as one band reaching halfway
 *  into the space around it: text keeps the gap between columns, the outer edges move in by half of it. Its outer
 *  columns are the band's ends, laid out in the grid's negative padding (`writeRepeatedGrid`). */
function gridSettings(grid: GridNode, context: FlowEmitContext, form: GridForm = PLAIN_GRID): string[] {
   const settings = [`columns: ${form.band ? bandTrackList(grid.columns) : typstTrackList(grid.columns)}`]
   if (grid.rows !== undefined && grid.rows.length > 0) settings.push(`rows: ${typstTrackList(grid.rows)}`)
   const insets: string[] = []
   if (grid.columnGap !== undefined && form.band && grid.columnGap.value > 0) {
      settings.push('column-gutter: 0pt')
      insets.push(`x: ${typstLength(grid.columnGap)} / 2`)
   } else if (grid.columnGap !== undefined) {
      settings.push(`column-gutter: ${typstLength(grid.columnGap)}`)
   }
   if (form.band) settings.push(`inset: (${[...insets, `y: ${rowGapOf(grid)} / 2`].join(', ')})`, 'row-gutter: 0pt')
   else if (grid.rowGap !== undefined || form.repeated) settings.push(`row-gutter: ${rowGapOf(grid)}`)
   if (grid.verticalAlign !== undefined) settings.push(`align: ${grid.verticalAlign}`)
   if (drawsLineProbes(grid, context)) settings.push(`stroke: ${PROBE_STROKE}`)
   return settings
}

/** The space between the rows of a grid: its own, else the flow's block spacing. */
function rowGapOf(grid: GridNode): string {
   return grid.rowGap === undefined ? FLOW_BLOCK_SPACING : typstLength(grid.rowGap)
}

function drawsLineProbes(grid: GridNode, context: FlowEmitContext): boolean {
   return context.lineProbes === true && grid.columns.some(track => track.kind === 'auto')
}

/** A band grid's tracks: the grid's own between the band's two ends. The grid is laid out wider by both ends, so a
 *  share of its width counts the ends out and every column keeps the width it has without them. */
function bandTrackList(tracks: readonly TrackSize[]): string {
   const shares = tracks.map(track => (track.kind === 'percent' ? `${track.value}% - ${track.value}% * 2 * ${BAND_OUTSET}` : typstTrack(track)))
   return `(${[BAND_OUTSET, ...shares, BAND_OUTSET].join(', ')})`
}

/** One end of a tinted row's band: an empty cell past the grid's outer edge taking the item's background. It draws
 *  no probe line of its own, so the page reports the grid's columns alone. */
function bandEndCell(side: 'left' | 'right', fills: readonly string[], probed: boolean): string {
   const settings = ['inset: 0pt', ...(probed ? [`stroke: (${side}: none, top: none, bottom: none)`] : []), ...fills]
   return `grid.cell(${settings.join(', ')})[]`
}

/** A grid, or the blank line a grid with no cell keeps under its anchor. */
function writeGrid(writer: SourceWriter, grid: GridNode, context: FlowEmitContext, anchor: string | null): void {
   if (grid.cells.length === 0) {
      writer.syntax(`#hide[${blankLine(context, anchor)}]`)
      return
   }
   writer.syntax(`#grid(\n  ${gridSettings(grid, context).join(',\n  ')}`)
   const autoColumns = autoColumnCells(grid)
   grid.cells.forEach((cell, index) => {
      writer.syntax(',\n  ')
      writeCell(writer, cell, grid.verticalAlign, cellContext(context, autoColumns[index]))
   })
   writer.syntax(',\n)')
}

// ###########
// # REPEATS #
// ###########

/** How a Repeat or a repeated grid row writes its template once per printed item: the scope its template reads,
 *  the loop over the printed items, the context of its template (the item looks on top of the node's own), and
 *  the fills of the item style rules. */
interface ItemLoop {
   scope:    RepeatScope
   head:     RepeatLoopHead
   template: FlowEmitContext
   fills:    string[]
}

/** The loop of a node repeating over `source`: the item filter picks the printed items before they are numbered,
 *  the number is bound only when something reads it, and the index (before the filter) only when the copies are
 *  labeled or a tree printing open rows inside reads it in its markers' keys. Null without a data layer, where the
 *  template is written once, as a table's row range is. */
function itemLoop(node: RepeatNode | GridNode, source: RepeatSource, context: FlowEmitContext): ItemLoop | null {
   const press = context.press
   if (press === undefined) return null
   const scope = repeatScope(source.array, (context.repeat?.depth ?? -1) + 1)
   const visibility = source.itemRules?.visibility
   const test = visibility === undefined ? null : press.test(visibility, testScope(scope, true))
   const filter = test === null || visibility === undefined ? null : { test, mode: visibility.mode }
   const head = repeatLoopHead(scope, filter, { numbered: repeatNumbersItems(node, source), indexed: context.copyLabels === true || holdsOpenTree(node) })
   const where = testScope(scope)
   const looks = styleLookOpenings(press, source.itemRules?.styles, where, false)
   return {
      scope,
      head,
      template: { ...context, repeat: scope, looks: [...(context.looks ?? []), ...looks] },
      fills:    fillSpreads(press, source.itemRules?.styles, where),
   }
}

/** Binds the items that print once and writes what `build` writes only when there is one: an empty array prints
 *  nothing, not even the block spacing an empty grid would still take. */
function writeGuarded(writer: SourceWriter, loop: ItemLoop, build: () => void): void {
   writer.syntax(`#{\n  let ${loop.scope.printed} = ${loop.head.printed}\n  if ${loop.scope.printed}.len() > 0 [`)
   build()
   writer.syntax(']\n}')
}

/** The `for` spreading one item's cells into a grid, up to the body it binds them in. */
function loopOpening(loop: ItemLoop): string {
   return `..for ${loop.head.binding} in ${loop.scope.printed}${loop.head.numbering} {`
}

/** Writes what `build` writes inside the block of a Repeat's space above and below, or as it is without one. */
function spaced(writer: SourceWriter, repeat: RepeatNode, build: () => void): void {
   const spacing = [
      ...(repeat.spaceAbovePt === undefined ? [] : [`above: ${repeat.spaceAbovePt}pt`]),
      ...(repeat.spaceBelowPt === undefined ? [] : [`below: ${repeat.spaceBelowPt}pt`]),
   ]
   if (spacing.length > 0) writer.syntax(`#block(width: 100%, ${spacing.join(', ')})[`)
   build()
   if (spacing.length > 0) writer.syntax(']')
}

/** A Repeat over an array: its template once per printed item, each copy an unbreakable full-width block filled by
 *  the item's background, the copies in a grid of `columns` equal shares, a line of copies moving to the next page
 *  whole. Its own rules and background are the node's, tested on the document's data; its spacing and background
 *  print only with a copy. An empty template keeps its blank line once, under the Repeat's anchor. */
function writeRepeat(writer: SourceWriter, repeat: RepeatNode, source: RepeatSource, context: FlowEmitContext, fills: readonly string[], anchor: string | null): void {
   const loop = repeat.body.length === 0 ? null : itemLoop(repeat, source, context)
   if (loop === null) {
      spaced(writer, repeat, () => framed(writer, fills, () => writeBody(writer, repeat.body, context, anchor)))
      return
   }
   const columns = repeat.columns ?? 1
   const settings = ['breakable: false', 'width: 100%', ...(loop.fills.length > 0 ? [`inset: ${COPY_INSET}`, `radius: ${COPY_RADIUS}`] : []), ...loop.fills]
   const copy = context.copyLabels === true ? copyLabel(repeat.id, loop.scope.depth) : null
   const template: FlowEmitContext = copy === null ? loop.template : { ...loop.template, copyLabel: copy }
   writeGuarded(writer, loop, () => spaced(writer, repeat, () => framed(writer, fills, () => {
      writer.syntax(`#grid(\n  columns: ${columns === 1 ? '(1fr,)' : `(1fr,) * ${columns}`},\n  gutter: ${repeat.gap === undefined ? FLOW_BLOCK_SPACING : typstLength(repeat.gap)},\n`)
      writer.syntax(`  ${loopOpening(loop)}(\n    [#block(${settings.join(', ')})[`)
      writeFlowSequence(writer, repeat.body, template)
      writer.syntax(`]${copy === null ? '' : `#${copy}`}],\n  )},\n)`)
   })))
}

/** A grid whose one row prints once per printed item, its columns shared by every item. In the preview the copy
 *  label is bound once per item and set on every cell. Each row is kept on one page unless the grid lets its rows
 *  split. Each cell takes the item's background as its fill, the cells of a row meeting as one band; the band
 *  reaches halfway into the space between the rows, so neighbouring tinted rows meet, and past the grid's outer
 *  edges by an end cell on each side. The grid is laid out in a negative padding as large as that reach, which
 *  moves no text: every line sits where it sits with no band. */
function writeRepeatedGrid(writer: SourceWriter, grid: GridNode, source: RepeatSource, context: FlowEmitContext, fills: readonly string[], anchor: string | null): void {
   const loop = grid.cells.length === 0 ? null : itemLoop(grid, source, context)
   if (loop === null) {
      framed(writer, fills, () => writeGrid(writer, grid, context, anchor))
      return
   }
   const labeled = context.copyLabels === true
   const band = loop.fills.length > 0
   const probed = drawsLineProbes(grid, context)
   const copy: CellCopy = { fills: loop.fills, label: labeled ? loop.scope.copy : null, kept: grid.splitRows !== true }
   const template: FlowEmitContext = labeled ? { ...loop.template, copyLabel: loop.scope.copy } : loop.template
   writeGuarded(writer, loop, () => framed(writer, fills, () => {
      if (band) writer.syntax(`#pad(x: -${BAND_OUTSET}, y: -${rowGapOf(grid)} / 2)[`)
      writer.syntax(`#grid(\n  ${gridSettings(grid, context, { repeated: true, band }).join(',\n  ')},\n  ${loopOpening(loop)}\n`)
      if (labeled) writer.syntax(`    let ${loop.scope.copy} = ${copyLabel(grid.id, loop.scope.depth)}\n`)
      writer.syntax('    (')
      if (band) writer.syntax(`\n      ${bandEndCell('left', loop.fills, probed)},`)
      const autoColumns = autoColumnCells(grid)
      grid.cells.forEach((cell, index) => {
         writer.syntax('\n      ')
         writeCell(writer, cell, grid.verticalAlign, cellContext(template, autoColumns[index]), copy)
         writer.syntax(',')
      })
      if (band) writer.syntax(`\n      ${bandEndCell('right', loop.fills, probed)},`)
      writer.syntax('\n    )\n  },\n)')
      if (band) writer.syntax(']')
   }))
}

/** How a placed item is written: at its alignment on the page, in the flow at its anchor, held in the flow by its
 *  copy, or as the marker its page's layer draws it from (a flow item of the main flow). An item behind the text in a
 *  repeat's template is held by its copy's block, so it paints above the copy's background and under the copy's text
 *  after its anchor, where the page's layer would paint it under the background too. */
type PlacedForm = 'page' | 'flow' | 'held' | 'marker'

function placedForm(placed: PlacedNode, context: FlowEmitContext): PlacedForm {
   if (placed.align !== undefined) return 'page'
   if (context.flowItemMarkers !== true) return 'flow'
   return context.repeat !== undefined && placed.layer === 'background' ? 'held' : 'marker'
}

/** The opening of a placed item, up to its outer box. A page item sits at its alignment on the page. A flow item
 *  sits right before its anchor in a sticky block of no height, which keeps it on its anchor's page and moves
 *  nothing, at the flow position on its anchor's side. As a marker that block is what its page's layer draws it
 *  from; in the flow it is as wide as its container, so a right or centered side counts from the container's edge
 *  or center. Held by a copy in a grid cell of an `auto` column it takes its content's width instead: a full-width
 *  block there would widen the column and rewrap every row. */
function placedOpening(placed: PlacedNode, form: PlacedForm, side: HorizontalSide, context: FlowEmitContext): string {
   const offsets = `dx: ${typstLength(placed.dx)}, dy: ${typstLength(placed.dy)}`
   if (placed.align !== undefined) return `#place(${PLACE_ALIGNMENTS[placed.align]}, ${offsets})[`
   if (form === 'held' && context.autoColumn === true) return `#block(sticky: true, below: 0pt)[#place(${side}, ${offsets})[`
   if (form !== 'marker') return `#block(sticky: true, below: 0pt, width: 100%)[#place(${side}, ${offsets})[`
   const layer = placed.layer === 'background' ? ', layer: "behind"' : ''
   return `#${FLOW_ITEM_MARKER}(${side}, ${offsets}${layer})[`
}

/** A placed item's frame and its body: the content at its alignment inside the frame, its background around the
 *  content with it. A flow item inside it is placed in the flow of its body. */
function writeFramedBody(writer: SourceWriter, placed: PlacedNode, context: FlowEmitContext, fills: readonly string[]): void {
   const frame = frameOpeningOf(placed, frameFitOf(placed), context)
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
}

/** A placed item, its outer box carrying its label. Rotation turns the frame about its center and leaves its
 *  layout box where `dx` and `dy` put it. Inside, a shape item draws its shape in place of a frame and a body. A
 *  flow item of a repeat's template leaving a marker is drawn by its page's layer, outside its copy: in the preview
 *  a box carrying the copy label wraps it, so its boxes are its copy's. One held in the flow is inside its copy
 *  already. */
function writePlaced(writer: SourceWriter, placed: PlacedNode, context: FlowEmitContext, fills: readonly string[], side: HorizontalSide, label: string | null): void {
   const form = placedForm(placed, context)
   const copy = form === 'marker' ? context.copyLabel ?? null : null
   writer.syntax(placedOpening(placed, form, side, context))
   if (copy !== null) writer.syntax('#box[')
   writer.syntax('#box[')
   const rotated = placed.rotation !== undefined && placed.rotation !== 0
   if (rotated) writer.syntax(`#rotate(${placed.rotation}deg, reflow: false)[`)
   if (placed.shape !== undefined) writer.syntax(shapeSource(placed, placed.shape, shapePaint(placed, context)))
   else writeFramedBody(writer, placed, context, fills)
   if (rotated) writer.syntax(']')
   writer.syntax(label === null ? ']' : `] <${label}>`)
   if (copy !== null) writer.syntax(`]#${copy}`)
   writer.syntax(']')
   if (form === 'flow' || form === 'held') writer.syntax(']')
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

/** A table of contents: its own block, at its width and on its side, calling the list the template module binds. The
 *  title follows that side too; the entries fill the width. */
function writeContents(writer: SourceWriter, node: ContentsNode, anchor: string | null): void {
   const isNarrow = node.blockWidth !== undefined && node.blockWidth < 100
   const title = node.title === undefined ? 'auto' : node.title.trim() === '' ? 'none' : typstStringLiteral(node.title)
   const list = `#${CONTENTS_LIST}(${title}, ${node.levels ?? 3})`
   const label = anchor === null ? '' : ` <${anchor}>`
   const block = [
      'width: 100%',
      ...(node.spaceAbovePt === undefined ? [] : [`above: ${node.spaceAbovePt}pt`]),
      ...(node.spaceBelowPt === undefined ? [] : [`below: ${node.spaceBelowPt}pt`]),
   ]
   const sized = isNarrow ? `#block(width: ${node.blockWidth}%)[${list}]${label}` : list
   writer.syntax(`#block(${block.join(', ')})[${node.align === undefined ? sized : `#align(${node.align})[${sized}]`}]${isNarrow ? '' : label}`)
}

/** A raw node's source, inside the text looks its rules give it: it holds no leaf to wrap. With no source it
 *  keeps a blank box. A quarantine `stub` replaces the source in the side file only, anchored there, so the main
 *  source reads the same whether the node compiled or not. With a Press the source reads its names, and inside a
 *  template the current item as `item` (rawPressScope.ts). */
function writeRaw(
   writer:  SourceWriter,
   nodeId:  NodeId,
   source:  string,
   context: FlowEmitContext,
   anchor:  string | null,
   stub:    Extract<QuarantinedNode, { kind: 'stub' }> | null,
): void {
   if (source.trim() === '') {
      writer.syntax(blankBox(anchor, blankHeightIn(context.band, DEFAULT_STUB_HEIGHT_EM)))
      return
   }
   const looks = context.looks ?? []
   const item = context.repeat?.item ?? null
   writer.syntax(looks.join(''))
   if (context.layout === 'standalone') {
      writer.syntax(`#block(${rawEvalCall(source, context.press !== undefined, item)})`)
   } else {
      const path = rawFilePath(nodeId)
      const stubAnchor = anchorLabel(nodeId)
      const body = stub === null ? source : `${stubSource(stub.heightPt)} <${stubAnchor}>`
      writer.sideFile(path, file => {
         if (context.press !== undefined) file.owned('template', owned => owned.syntax(`${PRESS_IMPORT}\n`))
         file.node(nodeId, 'raw', raw => raw.syntax(item === null ? body : rawBodyFunction(body)), stub === null ? undefined : { anchor: stubAnchor })
      })
      writer.syntax(`#block(${item === null ? `include ${typstStringLiteral(path)}` : rawBodyCall(path, item)})`)
   }
   writer.syntax(']'.repeat(looks.length))
}

/** The title in the look of its base and its own layout. With no text and no chip it keeps one hidden line of that
 *  look. */
function writeTitle(writer: SourceWriter, title: TitleNode, context: FlowEmitContext, fills: readonly string[], anchor: string | null): void {
   const { id: nodeId, richText } = title
   const frame = fills.length > 0 ? frameOpening(fills, true) : ''
   const { open: opening, close: closing } = titleWrapper(context.styles, context.colors, frame, { ...title, justifiedAbove: context.justifiedAbove })
   if (isBlankText(richText)) {
      writeBlankTwin(writer, context, nodeId, { kind: 'body' }, opening, closing)
      writer.syntax(`#hide[${opening}${blankLine(context, anchor)}${closing}]`)
      return
   }
   writer.syntax(opening)
   writeLeafText(writer, context, nodeId, { kind: 'body' }, leafRunsAt(context, templateScope(context), richText))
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
export function writeFlowNode(writer: SourceWriter, node: FlowNode, context: FlowEmitContext, leading: string | undefined, side: HorizontalSide): boolean {
   if (node.kind === 'block') return writeLeaf(writer, node, context, leading)
   const quarantined = context.quarantine?.get(node.id)
   if (quarantined?.kind === 'omitted') return writeOmitted(writer, node.id, node.kind, quarantined.heightPt, leading)
   // A raw node's stub goes in its side file, where its source would be: the main source stays as it was.
   const rawStub = quarantined?.kind === 'stub' && node.kind === 'raw' && context.layout === 'project' ? quarantined : null
   if ((quarantined?.kind === 'stub' && rawStub === null) || quarantined?.kind === 'errorPanel') {
      return writeStandIn(writer, node.id, node.kind, quarantined, context.colors, leading)
   }
   const emitted = quarantined?.kind === 'lastGood' && quarantined.node.kind === node.kind ? quarantined.node : node
   const rules = emitted.kind === 'break' || emitted.kind === 'contents' || emitted.kind === 'pageNumber' ? undefined : emitted.rules
   const ranges = emitted.kind === 'title' ? emitted.ranges : undefined
   // A figure inside a container of a band no longer spans the band's width.
   const color = emitted.kind === 'title' ? emitted.color : undefined
   const colorPath = emitted.kind === 'title' ? emitted.from?.color : undefined
   const inner = { ...nodeContext(context, rules, ranges, color, colorPath), band: nestedBandFit(context.band) }
   const where = testScope(templateScope(context))
   const fills = fillSpreads(context.press, rules?.styles, where)
   const anchor = emitted.kind === 'placed'
      ? (context.layout === 'project' ? placedLabel(node.id) : null)
      : emitted.kind === 'contents' ? (context.layout === 'project' ? contentsLabel(node.id) : null)
      : writesBlank(emitted) ? blankAnchor(context, node.id) : null
   const measuresOverflow = emitted.kind === 'placed' && emitted.shape === undefined && anchor !== null && emitted.height !== undefined
   // A Repeat with no array yet prints nothing; the canvas shows its hairline.
   const source = ownRepeatSource(emitted)
   const repeats = source !== null && context.press !== undefined
   return writer.node(node.id, node.kind, target => writeConditioned(target, visibilityTest(context.press, rules, where), conditioned => {
      switch (emitted.kind) {
         case 'grid':
            if (source !== null) writeRepeatedGrid(conditioned, emitted, source, inner, fills, anchor)
            else framed(conditioned, fills, () => writeGrid(conditioned, emitted, inner, anchor))
            return
         case 'repeat':     if (source !== null) writeRepeat(conditioned, emitted, source, inner, fills, anchor); return
         case 'columns':
            framed(conditioned, fills, () => {
               conditioned.syntax(`#columns(${emitted.count}${emitted.gutter === undefined ? '' : `, gutter: ${typstLength(emitted.gutter)}`})[`)
               writeBody(conditioned, emitted.body, inner, anchor)
               conditioned.syntax(']')
            })
            return
         case 'placed':     writePlaced(conditioned, emitted, inner, fills, side, anchor); return
         case 'break':      writeBreak(conditioned, emitted, context); return
         case 'contents':   writeContents(conditioned, emitted, anchor); return
         case 'raw':        framed(conditioned, fills, () => writeRaw(conditioned, emitted.id, emitted.source, inner, anchor, rawStub)); return
         case 'pageNumber': conditioned.syntax(`#context { ${pageNumberExpression(emitted.style, context.pageWords)} }`); return
         case 'title':      writeTitle(conditioned, emitted, inner, fills, anchor); return
      }
   }), { leading, ...(anchor === null ? {} : { anchor }), ...(measuresOverflow ? { measuresOverflow } : {}), ...(repeats ? { repeat: true } : {}) })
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
