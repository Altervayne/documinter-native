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
   TrackSize, TypstAsset, TypstStyles,
} from './model/types'
import type { PageNumberStyle } from '../format'

// -- Utils Imports --
import {
   fillSpreads, leafRunsAt, nodeContext, visibilityTest, writeBlockNode, writeConditioned, writeLeafText,
   writeMissingImage, writeOmitted, writeStandIn,
} from './emitBlock'
import { typstStringLiteral } from './inlineTypst'
import { typstLength, typstRgb } from './documintStyle'
import { leafAsBlock, leafBindings } from './model/leafBlock'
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

function trackSource(track: TrackSize): string {
   switch (track.kind) {
      case 'auto':    return 'auto'
      case 'fr':      return `${track.value}fr`
      case 'percent': return `${track.value}%`
      case 'length':  return typstLength(track.length)
   }
}

function trackList(tracks: readonly TrackSize[]): string {
   return `(${tracks.map(trackSource).join(', ')}${tracks.length === 1 ? ',' : ''})`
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

function writeCell(writer: SourceWriter, cell: GridCell, context: FlowEmitContext): void {
   const settings: string[] = []
   if (cell.colSpan !== undefined && cell.colSpan > 1) settings.push(`colspan: ${cell.colSpan}`)
   if (cell.rowSpan !== undefined && cell.rowSpan > 1) settings.push(`rowspan: ${cell.rowSpan}`)
   if (cell.fill !== undefined) settings.push(`fill: ${typstRgb(cell.fill)}`)
   if (cell.align !== undefined) settings.push(`align: ${cell.align}`)
   writer.syntax(settings.length > 0 ? `grid.cell(${settings.join(', ')})[` : '[')
   writeFlowSequence(writer, cell.body, context)
   writer.syntax(']')
}

function writeGrid(writer: SourceWriter, grid: GridNode, context: FlowEmitContext): void {
   const settings = [`columns: ${trackList(grid.columns)}`]
   if (grid.rows !== undefined && grid.rows.length > 0) settings.push(`rows: ${trackList(grid.rows)}`)
   if (grid.columnGap !== undefined) settings.push(`column-gutter: ${typstLength(grid.columnGap)}`)
   if (grid.rowGap !== undefined) settings.push(`row-gutter: ${typstLength(grid.rowGap)}`)
   writer.syntax(`#grid(\n  ${settings.join(',\n  ')}`)
   for (const cell of grid.cells) {
      writer.syntax(',\n  ')
      writeCell(writer, cell, context)
   }
   writer.syntax(',\n)')
}

function writePlaced(writer: SourceWriter, placed: PlacedNode, context: FlowEmitContext, fills: readonly string[]): void {
   writer.syntax(`#place(${PLACE_ALIGNMENTS[placed.align]}, dx: ${typstLength(placed.dx)}, dy: ${typstLength(placed.dy)})[`)
   const frame: string[] = []
   if (placed.width !== undefined) frame.push(`width: ${typstLength(placed.width)}`)
   if (placed.height !== undefined) frame.push(`height: ${typstLength(placed.height)}`)
   if (placed.clip) frame.push('clip: true')
   const rotated = placed.rotation !== undefined && placed.rotation !== 0
   if (rotated) writer.syntax(`#rotate(${placed.rotation}deg, reflow: true)[`)
   if (frame.length > 0) writer.syntax(`#box(${frame.join(', ')})[`)
   if (fills.length > 0) writer.syntax(frameOpening(fills, false))
   writeFlowSequence(writer, placed.body, context)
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

/** A raw node's source, inside the text looks its rules give it: it holds no leaf to wrap. */
function writeRaw(writer: SourceWriter, nodeId: NodeId, source: string, context: FlowEmitContext): void {
   if (source.trim() === '') return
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

/** The title in the look of its base, or nothing while it holds no text and no chip. */
function writeTitle(writer: SourceWriter, nodeId: NodeId, richText: InlineContent, context: FlowEmitContext, fills: readonly string[]): void {
   if (!richText.some(run => run.field !== undefined || run.text.trim() !== '')) return
   const text = context.styles.base === 'documint'
      ? `#text(size: 1.9em, weight: 700, fill: ${typstRgb(context.colors.heading)}, tracking: -0.02em)[`
      : '#text(size: 1.6em, weight: 700)['
   const frame = fills.length > 0 ? frameOpening(fills, true) : ''
   writer.syntax(`${context.styles.base === 'documint' ? '#block(below: 0.6em)[' : '#block(below: 0.8em)['}${frame}${text}`)
   writeLeafText(writer, context, nodeId, { kind: 'body' }, leafRunsAt(context, null, richText))
   writer.syntax(fills.length > 0 ? ']]]' : ']]')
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

/** One flow node, or its quarantine stand-in. `leading` is written before the node when it writes anything.
 *  Returns whether it did. */
export function writeFlowNode(writer: SourceWriter, node: FlowNode, context: FlowEmitContext, leading?: string): boolean {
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
   return writer.node(node.id, node.kind, target => writeConditioned(target, visibilityTest(context.press, rules, testScope(null)), conditioned => {
      switch (emitted.kind) {
         case 'grid':       framed(conditioned, fills, () => writeGrid(conditioned, emitted, inner)); return
         case 'columns':
            framed(conditioned, fills, () => {
               conditioned.syntax(`#columns(${emitted.count}${emitted.gutter === undefined ? '' : `, gutter: ${typstLength(emitted.gutter)}`})[`)
               writeFlowSequence(conditioned, emitted.body, inner)
               conditioned.syntax(']')
            })
            return
         case 'placed':     writePlaced(conditioned, emitted, inner, fills); return
         case 'break':      writeBreak(conditioned, emitted, context); return
         case 'raw':        framed(conditioned, fills, () => writeRaw(conditioned, emitted.id, emitted.source, inner)); return
         case 'slot':
            framed(conditioned, fills, () => writeLeafText(conditioned, inner, emitted.id, { kind: 'body' }, leafRunsAt(inner, null, emitted.richText)))
            return
         case 'pageNumber': conditioned.syntax(`#context { ${pageNumberExpression(emitted.style, context.pageWords)} }`); return
         case 'title':      writeTitle(conditioned, emitted.id, emitted.richText, inner, fills); return
      }
   }), { leading })
}

/** Nodes one after another, a blank line between each two that write anything. */
export function writeFlowSequence(writer: SourceWriter, nodes: readonly FlowNode[], context: FlowEmitContext): void {
   let written = 0
   for (const node of nodes) {
      if (writeFlowNode(writer, node, context, written > 0 ? '\n\n' : undefined)) written += 1
   }
}
