/*
 * One leaf to Typst, through the source writer: the leaf is a node, its text fields are leaves of the source
 * map, and everything else is syntax the emitter authors. A leaf is written as the Block the block editors
 * see, its image bytes looked up from the document's asset table. Graph, diagram and marked-up image blocks
 * embed the app's own SVG render as `#image(bytes(...), format: "svg")`; a plain raster names a compiler-held
 * asset path when the asset table is on, else embeds inline. A Typst equation is display math, written to its
 * own side file in the project layout so a stray `$` or a `set page` inside it cannot reach the rest of the
 * document; a LaTeX equation stays a visible placeholder carrying its source. An empty leaf is never written as
 * nothing: a text leaf keeps one hidden line of its style, the others a blank box, so every node keeps a box on
 * the page, in the preview and the export alike. The quarantine stand-ins live here too, since any node, leaf or
 * not, can be held out of a compile.
 *
 * Rules: a node's visibility is an `#if` around the node; its text looks wrap each of its leaves, never the
 * node, since an element's own style (a heading's color) would win over a wrapper outside it; its background is
 * an outset block, the innermost layout wrapper. A row range's visibility filters its items before they are
 * numbered, or wraps a static range's cells in an `if`; row and cell looks wrap each cell's leaf, inside the
 * node's, and their backgrounds are the cell's fill, the cell's after the row's so the cell wins. A tree range
 * (treeBinding.ts) is one range of the table too: its loop walks the lines `tree-rows` gives, its visibility tested
 * on each line with its depth before the numbering, and one column of its cells is indented by the line's depth.
 */

// -- Type Imports --
import type { Block, InlineContent, ListItem, ListMarker } from '../../types'
import type { GraphTableCatalog } from '../graphTableData'
import type { LeafField } from './sourceMap'
import type { LeafRun, SourceWriter } from './sourceWriter'
import type { DocumintColors } from './documintStyle'
import type { ChipResolver, RunRuleResolver } from './inlineTypst'
import type { LeafBindings } from './model/leafBlock'
import type { CellRules, StyleRule, TargetRules, TextRange } from './model/ruleTypes'
import type { DataPath, FlowNode, ImageFit, NodeId, TableRowBinding, TrackSize } from './model/types'
import type { PressEmitter, RepeatScope } from './pressEmit'
import type { TestScope } from './ruleEmit'
import type { BandFit } from './bandFit'
import type { LinePaint } from './tableLinesEmit'

// -- Utils Imports --
import { isOrderedMarker, markerOrDefault } from '../listMarkers'
import { DEFAULT_MATH_SCALE } from '../mathScale'
import { renderGraphToSvg, LIGHT_GRAPH_THEME, DARK_GRAPH_THEME } from '../graph'
import { renderDiagramToSvg, LIGHT_DIAGRAM_THEME, DARK_DIAGRAM_THEME } from '../diagram'
import { renderImageMarkupToSvg } from '../imageMarkup'
import { imageBlockToMarkupSpec } from '../imageMarkupBlock'
import { resolveGraphSpec } from '../graphTableData'
import { CODE_LANG_TO_TYPST } from './typstLang'
import { blankHeightIn, figureSizingIn, svgAspect } from './bandFit'
import { inlineLeafRuns, typstStringLiteral } from './inlineTypst'
import { FALLBACK_IMAGE_SIZE, imageDataUrlDimensions } from './imageDimensions'
import { typstLength, typstRgb, typstTrackList } from './documintStyle'
import { rowBindingAt, rowRepeatSource } from './model/pressScope'
import { rangeNumbersItems } from './model/itemNumbering'
import { DEFAULT_TREE_INDENT, TREE_INDENT_DEPTH_CAP, treeIndentColumn } from './model/treeBinding'
import { isEmptyLeaf } from './emptyNodes'
import { repeatLoopHead, repeatScope, testScope, treeCopyLabel, treeLoopOf } from './pressEmit'
import { fillSpread, frameOpening, hideOpening, looksOpening, shownTest } from './ruleEmit'
import { tableLinesForm } from './tableLinesEmit'

// #############
// # CONSTANTS #
// #############

// A CSS pixel is 1/96 inch and a Typst point is 1/72 inch, so a px length in pt is px * 72 / 96.
const PX_TO_PT = 0.75

const EMPTY_TABLE_CATALOG: GraphTableCatalog = new Map()

// A table column with no width of its own takes an equal share; inside a width-less placed item it fits its
// content.
const EQUAL_SHARE: TrackSize = { kind: 'fr', value: 1 }
const FIT_CONTENT: TrackSize = { kind: 'auto' }

// The graph / diagram / image-markup renderers bake a system font stack into their SVG text. Typst rasterizes an
// embedded SVG through resvg against the bundled fonts only, so the stack is retargeted to Inter.
const SVG_SYSTEM_FONT_STACK = "system-ui, -apple-system, 'Segoe UI', sans-serif"
const SVG_EMBED_FONT_STACK  = 'Inter, sans-serif'

/** Typst #enum numbering pattern per ordered marker (the counting symbol plus a trailing dot). */
const ORDERED_NUMBERING: Record<ListMarker, string> = {
   dot:           '1.',
   circle:        '1.',
   square:        '1.',
   dash:          '1.',
   arrow:         '1.',
   decimal:       '1.',
   'lower-alpha': 'a.',
   'upper-alpha': 'A.',
   'lower-roman': 'i.',
   'upper-roman': 'I.',
}

// Bullet / box glyphs built from code points, so the source stays ASCII while the emitted .typ carries the real
// characters.
const BULLET       = String.fromCodePoint(0x2022)
const WHITE_BULLET = String.fromCodePoint(0x25E6)
const SMALL_SQUARE = String.fromCodePoint(0x25AA)
const RIGHT_ARROW  = String.fromCodePoint(0x2192)

/** Typst #list `marker` content per unordered marker. */
const UNORDERED_MARKER_CONTENT: Record<ListMarker, string> = {
   dot:           `[${BULLET}]`,
   circle:        `[${WHITE_BULLET}]`,
   square:        `[${SMALL_SQUARE}]`,
   dash:          '[-]',
   arrow:         `[${RIGHT_ARROW}]`,
   decimal:       `[${BULLET}]`,
   'lower-alpha': `[${BULLET}]`,
   'upper-alpha': `[${BULLET}]`,
   'lower-roman': `[${BULLET}]`,
   'upper-roman': `[${BULLET}]`,
}

const CHECKBOX_CHECKED   = String.fromCodePoint(0x2611)
const CHECKBOX_UNCHECKED = String.fromCodePoint(0x2610)

// Figure blocks carry their width and alignment in their own `#image(width: ..)` + `#align(..)`, so the layout
// wrapper only adds their spacing.
export const FIGURE_TYPES: ReadonlySet<string> = new Set(['image', 'graph', 'diagram'])

// A stub with no known height keeps roughly one line of body text open.
export const DEFAULT_STUB_HEIGHT_EM = 2.5
const DEFAULT_STUB_HEIGHT = `${DEFAULT_STUB_HEIGHT_EM}em`

// An empty text leaf holds one hidden line of this glyph: it takes the height a one-line leaf takes, and neither
// prints nor extracts.
const HIDDEN_GLYPH = 'X'

// An empty image, graph or diagram keeps a box this tall at its width, in ems.
const EMPTY_FIGURE_HEIGHT_EM = 8

const HEADING_LEVELS: Record<'h2' | 'h3' | 'h4', number> = { h2: 1, h3: 2, h4: 3 }

const WARNING_SIGN = String.fromCodePoint(0x26A0)

// Characters a Typst label literal accepts: identifier characters plus `-`, `:` and `.`.
const LABEL_LITERAL = /^[\p{ID_Continue}\-:.]+$/u

// A node id used verbatim in a side-file path; anything else is spelled out in hex.
const PATH_SAFE_ID = /^[A-Za-z0-9-]+$/

// #########
// # TYPES #
// #########

export type TypstAssetMode = 'inline' | 'table'

/** A placed frame holding one image alone, as the image inside it sees it. `sides` are the frame's sides of a set
 *  size: both (the image fills the frame by its fit, and the frame clips), the height alone (the image fills it,
 *  its width following), or the width alone (the frame follows the image, written as anywhere else). `blank` is the
 *  box an image with no file keeps there: the fallback shape at the frame's free side. */
export interface ImageFrameContext {
   sides: 'both' | 'height' | 'width'
   blank: { width: string; height: string }
}

/** 'project' writes each Typst equation to its own side file, included from the main source (the preview and
 *  the PDF); 'standalone' writes one self-contained source (the .typ export). */
export type TypstSourceLayout = 'project' | 'standalone'

/** What stands in for a quarantined node: an empty block of its last rendered height (`heightPt`, a default
 *  height when unknown), an earlier version of the node that compiled, or a panel showing its error. An export
 *  that leaves the node out writes `omitted`: a bare empty block of the height the node took on the page, with
 *  no label, or nothing at all when that height is unknown. */
export type QuarantinedNode =
   | { kind: 'stub'; heightPt?: number }
   | { kind: 'lastGood'; node: FlowNode }
   | ({ kind: 'errorPanel' } & QuarantineErrorPanel)
   | { kind: 'omitted'; heightPt?: number }

/** The text of a quarantined block's error panel. Every string arrives localized and is printed as plain text,
 *  never read as Typst. */
export interface QuarantineErrorPanel {
   /** The title line, for example "Math error - line 3"; the warning glyph is added here. */
   header:     string
   message:    string
   hints:      readonly string[]
   /** Printed before each hint, for example "Hint: ". */
   hintPrefix: string
   /** A muted last line counting the block's further errors, null when it has only the one. */
   moreErrors: string | null
}

/** What a node needs beyond its own fields: the colors and theme it renders in, the table catalog a linked graph
 *  resolves against, the source layout, the raster carriage, the rendered figures' carriage, the quarantined
 *  nodes' stand-ins, and how chips and conditions read the data. */
export interface BlockEmitContext {
   colors:        DocumintColors
   docTheme?:     'light' | 'dark'
   tables?:       GraphTableCatalog
   layout:        TypstSourceLayout
   assetMode?:    TypstAssetMode
   assetPathFor?: (dataUrl: string) => string | null
   /** The file path a rendered figure's SVG (a graph, a diagram, a marked-up image) is written to, or null to
    *  embed it in the source. Absent embeds every figure. */
   figurePathFor?: (svg: string) => string | null
   quarantine?:   ReadonlyMap<NodeId, QuarantinedNode>
   /** Absent for a document without a Press: its chips print nothing, its rules and repeats are left out. */
   press?:        PressEmitter
   /** The `when` openings of the text looks the enclosing nodes' rules give every leaf inside them, outermost
    *  first. */
   looks?:        readonly string[]
   /** The text ranges of the node being written. */
   ranges?:       readonly TextRange[]
   /** Inside a placed item with no width: an fr track there shares out the whole region and runs off the page,
    *  so a table's fr columns are written as auto and the table fits its content. */
   fitsContent?:  boolean
   /** The preview only: tables add transparent strokes where their lines print none (tableLinesEmit.ts). */
   lineProbes?:   boolean
   /** Inside a placed frame holding one image alone. */
   imageFrame?:   ImageFrameContext
   /** Inside a header or footer band: the room its figures and blank boxes keep to (bandFit.ts). */
   band?:         BandFit
   /** Inside a grid cell of an `auto` column: a full-width block there takes all the free width of the grid and
    *  squeezes the other columns, so a blank line keeps to its one hidden glyph. */
   autoColumn?:   boolean
   /** Inside the template of a Repeat or a repeated grid row: the item its chips and rules read. */
   repeat?:       RepeatScope
   /** The preview only: each copy of a Repeat or a repeated grid row carries its copy label (pressEmit.ts
    *  copyLabel), the box the click map finds the copy by. Never set for a source that leaves the app. */
   copyLabels?:   boolean
}

/** Sizing and placement for an embedded image: each size given is written, then the fit; `align` wraps the image
 *  in an `#align(...)`. */
export interface TypstImageOptions {
   align?:         'left' | 'center' | 'right'
   widthPercent?:  number
   heightPercent?: number
   heightPt?:      number
   fit?:           ImageFit
}

// ###########
// # HELPERS #
// ###########

/** The label a quarantine stand-in carries, so the click map still finds a box for it. The `blk-` prefix keeps it
 *  apart from user `<handle>` anchors. */
export function anchorLabel(blockId: string): string {
   return `blk-${blockId}`
}

/** The repeat whose template holds what is being written, or null outside every template. */
export function templateScope(context: BlockEmitContext): RepeatScope | null {
   return context.repeat ?? null
}

/** How the chips of a leaf print where `scope` is the repeat in force; undefined without a data layer. */
export function chipsAt(context: BlockEmitContext, scope: RepeatScope | null): ChipResolver | undefined {
   const press = context.press
   return press === undefined ? undefined : path => press.chip(path, scope)
}

/** The `when` openings of the style rules that apply, in rule order, so the last one wins a look both set.
 *  `withBackground` draws a background as a highlight behind text (a chip, a text range). */
export function styleLookOpenings(press: PressEmitter | undefined, styles: readonly StyleRule[] | undefined, scope: TestScope, withBackground: boolean): string[] {
   if (press === undefined || styles === undefined) return []
   const openings: string[] = []
   for (const rule of styles) {
      const test = press.test(rule, scope)
      const opening = test === null ? null : looksOpening(test, rule.effects, withBackground)
      if (opening !== null) openings.push(opening)
   }
   return openings
}

/** The `fill` spreads of the style rules that apply and set a background, in rule order. */
export function fillSpreads(press: PressEmitter | undefined, styles: readonly StyleRule[] | undefined, scope: TestScope): string[] {
   if (press === undefined || styles === undefined) return []
   const spreads: string[] = []
   for (const rule of styles) {
      const test = rule.effects.background === undefined ? null : press.test(rule, scope)
      if (test !== null && rule.effects.background !== undefined) spreads.push(fillSpread(test, rule.effects.background))
   }
   return spreads
}

/** The expression a target prints under by its visibility, or null when it always prints. */
export function visibilityTest(press: PressEmitter | undefined, rules: TargetRules | undefined, scope: TestScope): string | null {
   const visibility = rules?.visibility
   if (press === undefined || visibility === undefined) return null
   const test = press.test(visibility, scope)
   return test === null ? null : shownTest(test, visibility.mode)
}

/** The rule openings around one run of a leaf: its text range's and, on a chip, its own. */
function runRulesAt(context: BlockEmitContext, scope: RepeatScope | null): RunRuleResolver | undefined {
   const press = context.press
   if (press === undefined) return undefined
   const where = testScope(scope)
   return run => {
      const outer: string[] = []
      const inner: string[] = []
      const owners = [
         run.range === undefined ? undefined : context.ranges?.find(range => range.id === run.range)?.rules,
         run.field === undefined ? undefined : run.rules,
      ]
      for (const rules of owners) {
         const visibility = rules?.visibility
         const test = visibility === undefined ? null : press.test(visibility, where)
         if (visibility !== undefined && test !== null) outer.push(hideOpening(test, visibility.mode))
         inner.push(...styleLookOpenings(press, rules?.styles, where, true))
      }
      return { outer, inner }
   }
}

/** Rich text as the runs of a leaf where `scope` is the repeat in force. */
export function leafRunsAt(context: BlockEmitContext, scope: RepeatScope | null, content: InlineContent | undefined): LeafRun[] {
   return inlineLeafRuns(content, chipsAt(context, scope), runRulesAt(context, scope))
}

/** One leaf inside the looks of its enclosing targets: `outer` openings, then the nodes' looks of the context,
 *  then `inner` openings (a row's and a cell's). The leaf still starts where markers are live. */
export function writeLeafText(
   writer:  SourceWriter,
   context: BlockEmitContext,
   nodeId:  NodeId,
   field:   LeafField,
   runs:    readonly LeafRun[],
   outer:   readonly string[] = [],
   inner:   readonly string[] = [],
): void {
   const openings = [...outer, ...(context.looks ?? []), ...inner]
   writer.syntax(openings.join(''))
   writer.leaf(nodeId, field, runs)
   writer.syntax(']'.repeat(openings.length))
}

/** Writes what `build` writes inside the `if` of a visibility test (null: as it is). A newline or a closing
 *  bracket always follows the node, never a space, so a later `else` can never attach to it. */
export function writeConditioned(writer: SourceWriter, test: string | null, build: (writer: SourceWriter) => void): void {
   if (test === null) {
      build(writer)
      return
   }
   writer.wrapped(`#if ${test} [`, ']', build)
}

/** The side-file path of a block's Typst equation. */
export function mathFilePath(blockId: string): string {
   const safe = PATH_SAFE_ID.test(blockId)
      ? blockId
      : Array.from(new TextEncoder().encode(blockId), byte => byte.toString(16).padStart(2, '0')).join('')
   return `/math/${safe}.typ`
}

/** ` <handle>` for a handle Typst can read as a label, else nothing. */
function handleLabel(block: Block): string {
   return block.handle !== undefined && LABEL_LITERAL.test(block.handle) ? ` <${block.handle}>` : ''
}

/** The sizing arguments of an image call, each written as `name: value`. */
function imageSettings(options?: TypstImageOptions): string[] {
   const settings: string[] = []
   if (options?.widthPercent !== undefined)  settings.push(`width: ${options.widthPercent}%`)
   if (options?.heightPercent !== undefined) settings.push(`height: ${options.heightPercent}%`)
   if (options?.heightPt !== undefined)      settings.push(`height: ${options.heightPt}pt`)
   if (options?.fit !== undefined)           settings.push(`fit: "${options.fit}"`)
   return settings
}

function imageSizeArgument(options?: TypstImageOptions): string {
   return imageSettings(options).map(setting => `, ${setting}`).join('')
}

function alignedImage(image: string, options?: TypstImageOptions): string {
   return options?.align ? `#align(${options.align})[${image}]` : image
}

/** The `image(bytes(...), format: "svg")` call of an SVG string, sized. The SVG rides a Typst string literal, so its
 *  own quotes survive intact. */
function svgImageCall(svg: string, options?: TypstImageOptions): string {
   return `image(bytes(${typstStringLiteral(svg)}), format: "svg"${imageSizeArgument(options)})`
}

/** The `image(...)` call of a file under `path`, sized; its format comes from the path's extension. */
function pathImageCall(path: string, options?: TypstImageOptions): string {
   return `image(${typstStringLiteral(path)}${imageSizeArgument(options)})`
}

/** The image call of a rendered figure: a file of its own when the context names one for its SVG, else embedded in
 *  the source. */
function figureCall(svg: string, context: BlockEmitContext, options?: TypstImageOptions): string {
   const retargeted = svg.split(SVG_SYSTEM_FONT_STACK).join(SVG_EMBED_FONT_STACK)
   const path = context.figurePathFor?.(retargeted) ?? null
   return path === null ? svgImageCall(retargeted, options) : pathImageCall(path, options)
}

/** A rendered figure, sized and optionally aligned (figureCall). */
function typstFigure(svg: string, context: BlockEmitContext, options?: TypstImageOptions): string {
   return alignedImage(`#${figureCall(svg, context, options)}`, options)
}

/** A rendered figure sized to `sizing`, held to the room of the band it is written into. */
function bandFigure(svg: string, context: BlockEmitContext, sizing: TypstImageOptions): string {
   return typstFigure(svg, context, figureSizingIn(context.band, sizing, svgAspect(svg)))
}

/** A base64 raster in a minimal SVG whose `<image>` fills the viewBox, so a plain image embeds through the same
 *  path as the SVG-native blocks (Typst has no base64 decoder). */
export function plainImageToSvg(dataUrl: string, dimensions: { width: number; height: number } | null): string {
   // A plain raster with no readable header takes the fallback shape at its requested size.
   const width  = dimensions?.width  ?? FALLBACK_IMAGE_SIZE.width
   const height = dimensions?.height ?? FALLBACK_IMAGE_SIZE.height
   return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><image href="${dataUrl}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none"/></svg>`
}

/** A visible placeholder for a block Typst cannot render: a line comment saying what it stands for, then a boxed
 *  note. `preserved` is extra Typst kept inside the box so no source is lost. */
function deferredPlaceholder(comment: string, label: string, preserved: string): string {
   return `// ${comment}\n#block(stroke: 1pt + gray, inset: 6pt, radius: 3pt)[#text(fill: gray)[${label} - not yet exported]\n  ${preserved}]`
}

/** A quarantined block's error panel, tinted like a danger callout and as tall as its text. Each line is its own
 *  paragraph and every string rides a string literal, so no compiler message can break the source. */
function errorPanelSource(panel: QuarantineErrorPanel, colors: DocumintColors): string {
   const accent = typstRgb(colors.callout.danger.border)
   const fill   = typstRgb(colors.callout.danger.bg)
   const text   = typstRgb(colors.text)
   const muted  = typstRgb(colors.textMuted)
   const line = (value: string, fillColor: string, weight = ''): string =>
      value
         .split(/\r?\n/)
         .map(segment => `text(${weight}fill: ${fillColor}, ${typstStringLiteral(segment)})`)
         .join('; linebreak(); ')
   const paragraphs = [
      line(`${WARNING_SIGN} ${panel.header}`, accent, 'weight: 600, '),
      line(panel.message, text),
      ...panel.hints.map(hint => line(`${panel.hintPrefix}${hint}`, muted)),
      ...(panel.moreErrors === null ? [] : [line(panel.moreErrors, muted)]),
   ]
   const stroke = `(left: 3pt + ${accent}, rest: 0.75pt + ${accent}.transparentize(55%))`
   const body = `set text(size: 0.8em); set par(spacing: 0.45em); ${paragraphs.join('; parbreak(); ')}`
   return `#block(width: 100%, fill: ${fill}, stroke: ${stroke}, radius: 3pt, inset: (x: 10pt, y: 8pt))[#{ ${body} }]`
}

/** The layout wrappers of a block, outermost first: above/below spacing, then (not for a figure) alignment, then a
 *  width under 100%, then the background frame its rules draw. Absent fields add no wrapper. */
function layoutWrapper(block: Block, fills: readonly string[]): { open: string; close: string } {
   const openings: string[] = []
   const spacing: string[] = []
   if (block.spaceAbove !== undefined) spacing.push(`above: ${block.spaceAbove}em`)
   if (block.spaceBelow !== undefined) spacing.push(`below: ${block.spaceBelow}em`)
   // Full width, or an auto-width block would shrink to its content and the alignment inside it would do nothing.
   if (spacing.length > 0) openings.push(`#block(width: 100%, ${spacing.join(', ')})[`)
   if (!FIGURE_TYPES.has(block.type)) {
      if (block.align !== undefined) openings.push(`#align(${block.align})[`)
      if (block.blockWidth !== undefined && block.blockWidth < 100) openings.push(`#block(width: ${block.blockWidth}%)[`)
   }
   if (fills.length > 0) openings.push(frameOpening(fills, true))
   return { open: openings.join(''), close: ']'.repeat(openings.length) }
}

// #########
// # LISTS #
// #########

/** The call a list level opens with, up to its first item. */
function listOpening(marker: ListMarker): string {
   return isOrderedMarker(marker)
      ? `#enum(numbering: ${typstStringLiteral(ORDERED_NUMBERING[marker])}, `
      : `#list(marker: ${UNORDERED_MARKER_CONTENT[marker]}, `
}

function writeList(
   writer:  SourceWriter,
   blockId: string,
   items:   ListItem[],
   marker:  ListMarker,
   path:    readonly number[],
   context: BlockEmitContext,
): void {
   writer.syntax(listOpening(marker))
   items.forEach((item, index) => {
      const itemPath = [...path, index]
      writer.syntax(index === 0 ? '[' : ', [')
      writeLeafText(writer, context, blockId, { kind: 'item', path: itemPath }, leafRunsAt(context, templateScope(context), item.richText))
      if (item.children.length > 0) {
         writer.syntax(' ')
         writeList(writer, blockId, item.children, markerOrDefault(item.childMarker), itemPath, context)
      }
      writer.syntax(']')
   })
   writer.syntax(')')
}

/** A checklist level, marker-less: the checked or unchecked box is the marker. */
function writeChecklist(writer: SourceWriter, blockId: string, items: ListItem[], path: readonly number[], context: BlockEmitContext): void {
   writer.syntax('#list(marker: [], ')
   items.forEach((item, index) => {
      const itemPath = [...path, index]
      writer.syntax(`${index === 0 ? '' : ', '}[${item.checked ? CHECKBOX_CHECKED : CHECKBOX_UNCHECKED} `)
      writeLeafText(writer, context, blockId, { kind: 'item', path: itemPath }, leafRunsAt(context, templateScope(context), item.richText))
      if (item.children.length > 0) {
         writer.syntax(' ')
         writeChecklist(writer, blockId, item.children, itemPath, context)
      }
      writer.syntax(']')
   })
   writer.syntax(')')
}

// ##########
// # TABLES #
// ##########

/** The opening of a bound row range, spread into the table's cells: a loop over the array's printed items, or
 *  an `if` around a static range, tested in the template around the table (`enclosing`). The cells follow as one
 *  array, which the loop joins across items. Null when the range is written as plain rows (static, with no
 *  visibility that applies). */
function boundRangeOpening(
   binding:   TableRowBinding,
   scope:     RepeatScope | null,
   enclosing: RepeatScope | null,
   numbered:  boolean,
   press:     PressEmitter,
   copy:      string | null,
): { open: string; close: string } | null {
   const visibility = binding.rules?.visibility
   if (scope === null) {
      const test = visibility === undefined ? null : press.test(visibility, testScope(enclosing))
      if (test === null || visibility === undefined) return null
      return { open: `..if ${shownTest(test, visibility.mode)} {(`, close: '\n  )}' }
   }
   const test = visibility === undefined ? null : press.test(visibility, testScope(scope, true))
   const head = repeatLoopHead(scope, test === null || visibility === undefined ? null : { test, mode: visibility.mode }, { numbered, indexed: false })
   if (head.prelude === undefined) return { open: `..for ${head.binding} in ${head.printed}${head.numbering} {(`, close: '\n  )}' }
   const prelude = [...head.prelude, ...(copy === null ? [] : [`let ${scope.copy} = ${copy}`])]
   return { open: `..for ${head.binding} in ${head.printed}${head.numbering} {\n${prelude.map(line => `    ${line}\n`).join('')}    (`, close: '\n  )}' }
}

/** How a tree range wraps each body cell: the `pad` opening indenting the line by its depth (the indented column
 *  only), and the copy label set on a plain block around the content (the preview only), never a full-width one. */
interface TreeCellWrap {
   indent: string | null
   copy:   string | null
}

/** One body cell: its leaf inside `[...]`, or a `table.cell` carrying its custom vertical lines and the fills of its
 *  row's and its own rules. A repeated cell never breaks across pages, so an item and its detail line always print
 *  on the same page. */
function writeBodyCell(
   writer:    SourceWriter,
   context:   BlockEmitContext,
   blockId:   string,
   position:  { row: number; column: number },
   cell:      InlineContent,
   scope:     RepeatScope | null,
   rowRules:  TargetRules | undefined,
   cellRules: CellRules | undefined,
   stroke:    string | null,
   wrap:      TreeCellWrap | null = null,
): void {
   const press = context.press
   const reads = scope ?? templateScope(context)
   const where = testScope(reads)
   const settings = [
      ...(scope === null ? [] : ['breakable: false']),
      ...(stroke === null ? [] : [`stroke: ${stroke}`]),
      ...fillSpreads(press, rowRules?.styles, where),
      ...fillSpreads(press, cellRules?.rules.styles, where),
   ]
   const visibility = cellRules?.rules.visibility
   const hideTest = visibility === undefined ? null : press?.test(visibility, where) ?? null
   const outer = hideTest === null || visibility === undefined ? [] : [hideOpening(hideTest, visibility.mode)]
   const inner = [...styleLookOpenings(press, rowRules?.styles, where, false), ...styleLookOpenings(press, cellRules?.rules.styles, where, false)]
   writer.syntax(settings.length > 0 ? `table.cell(${settings.join(', ')})[` : '[')
   const indent = wrap?.indent ?? null
   const copy = wrap?.copy ?? null
   if (copy !== null) writer.syntax('#block[')
   if (indent !== null) writer.syntax(indent)
   writeLeafText(writer, context, blockId, { kind: 'cell', row: position.row, column: position.column, header: false }, leafRunsAt(context, reads, cell), outer, inner)
   if (indent !== null) writer.syntax(']')
   if (copy !== null) writer.syntax(`]#${copy}`)
   writer.syntax(']')
}

/** The line color a table reads from the data, as the recoloring of its lines printed once for the table (read
 *  where the table sits) and of those printed with each item of its repeated rows (read there too); none without a
 *  binding that reads. */
function linePaint(bindings: LeafBindings, tableId: string, context: BlockEmitContext): LinePaint {
   const path = bindings.from?.lineColor
   const press = context.press
   if (path === undefined || press === undefined) return { table: null, item: null }
   const source = rowRepeatSource({ id: tableId, rowBindings: bindings.rowBindings }, (bindings.rowBindings ?? []).find(binding => binding.repeat !== undefined)?.row ?? -1)
   const recolor = (scope: RepeatScope | null): ((paint: string) => string) | null => {
      if (press.color(path, scope, null, 'lineColor') === null) return null
      return paint => press.color(path, scope, paint, 'lineColor') ?? paint
   }
   const tableScope = templateScope(context)
   return {
      table: recolor(tableScope),
      item:  source === null ? recolor(tableScope) : recolor(repeatScope(source.array, (context.repeat?.depth ?? -1) + 1)),
   }
}

/** A table: its column widths (equal shares by default, so it fills the width the block width wrapper gives
 *  it), its column alignment, its lines (tableLinesEmit.ts, their color read from the data when bound), its header
 *  (repeated on every page unless it is set to the first; none while it is turned off, its cells still giving the
 *  column count), then its body rows. A row
 *  range bound to the data is spread into the cells, once per printed item of its array and / or only when its
 *  visibility shows it; its cells are written once, as the template every printed item comes from. A range's inner
 *  lines are written with its cells, so they print for every item; its top and bottom lines around it, so they
 *  print once. */
function writeTable(writer: SourceWriter, block: Block, context: BlockEmitContext, bindings: LeafBindings): void {
   const headers = block.richHeaders ?? []
   const rows    = block.richRows ?? []
   const columnCount = headers.length > 0 ? headers.length : rows.reduce((max, row) => Math.max(max, row.length), 0)
   if (columnCount === 0) return
   const tracks = Array.from({ length: columnCount }, (_, column): TrackSize => {
      const track = bindings.columnWidths?.[column] ?? EQUAL_SHARE
      return context.fitsContent === true && track.kind === 'fr' ? FIT_CONTENT : track
   })
   const hasHeader = headers.length > 0 && bindings.headerRow !== false
   const lines = tableLinesForm(bindings.lines, bindings.lineEdges, columnCount, hasHeader, context.lineProbes === true, linePaint(bindings, block.id, context))
   const writeLines = (written: readonly string[], separator: string, after = ''): void => {
      for (const line of written) writer.syntax(`${separator}${line}${after}`)
   }
   writer.syntax(`#table(\n  columns: ${typstTrackList(tracks)}`)
   const align = bindings.columnAlign ?? []
   if (align.some(entry => entry !== 'left')) {
      const tracks = Array.from({ length: columnCount }, (_, column) => align[column] ?? 'left')
      writer.syntax(`,\n  align: (${tracks.join(', ')}${columnCount === 1 ? ',' : ''})`)
   }
   writer.syntax(`,\n  stroke: ${lines.stroke}`)
   writeLines(lines.topLines, ',\n  ')
   if (hasHeader) {
      writer.syntax(bindings.headerRepeat === false ? ',\n  table.header(repeat: false, ' : ',\n  table.header(')
      headers.forEach((header, column) => {
         const stroke = lines.cellStroke('header', column)
         writer.syntax(`${column === 0 ? '' : ', '}${stroke === null ? '[' : `table.cell(stroke: ${stroke})[`}`)
         writeLeafText(writer, context, block.id, { kind: 'cell', row: 0, column, header: true }, leafRunsAt(context, templateScope(context), header))
         writer.syntax(']')
      })
      writeLines(lines.headerLines, ', ')
      writer.syntax(')')
   }
   const press = context.press
   const cellRulesAt = (row: number, column: number): CellRules | undefined => press === undefined
      ? undefined
      : bindings.cellRules?.find(entry => entry.row === row && entry.column === column)
   let rowIndex = 0
   while (rowIndex < rows.length) {
      const binding = press === undefined ? null : rowBindingAt(bindings.rowBindings, rowIndex)
      const source = press === undefined ? null : rowRepeatSource({ id: block.id, rowBindings: bindings.rowBindings }, rowIndex)
      const tree = source === null ? undefined : treeLoopOf(source.array, source.nested, source.numbering)
      const scope = source === null ? null : repeatScope(source.array, (context.repeat?.depth ?? -1) + 1, tree)
      const between = scope === null ? [] : lines.betweenLines
      const copy = scope?.tree !== undefined && context.copyLabels === true ? treeCopyLabel(block.id, scope.depth) : null
      const numbered = scope !== null && (scope.tree !== undefined || between.length > 0 || (binding !== null && rangeNumbersItems(rows, binding, scope.array, bindings)))
      const opening = press === undefined || binding === null || binding.row !== rowIndex
         ? null
         : boundRangeOpening(binding, scope, templateScope(context), numbered, press, copy)
      if (opening === null) {
         writer.syntax(',\n  ')
         for (let column = 0; column < columnCount; column += 1) {
            if (column > 0) writer.syntax(', ')
            writeBodyCell(writer, context, block.id, { row: rowIndex, column }, rows[rowIndex][column] ?? [], null, binding?.rules, cellRulesAt(rowIndex, column), lines.cellStroke(rowIndex, column))
         }
         writeLines(lines.linesUnder(rowIndex), ',\n  ')
         rowIndex += 1
         continue
      }
      const end = Math.min(rows.length, (binding?.row ?? rowIndex) + (binding?.rowCount ?? 1))
      writer.syntax(`,\n  ${opening.open}`)
      // An item's separator opens its cells, from the second item on, so none prints above the first or under the last.
      // In a tree the first line printed is the top level's first; every other line follows one.
      const notFirst = scope?.tree === undefined ? `${scope?.number} > 1` : `${scope.entry}.depth > 0 or ${scope.number} > 1`
      if (scope !== null && between.length > 0) writer.syntax(`\n    ..if ${notFirst} {(${between.join(', ')},)},`)
      const indentColumn = scope?.tree === undefined || binding === null ? null : treeIndentColumn(binding, rows, columnCount)
      const indent = scope === null || indentColumn === null
         ? null
         : `#pad(left: calc.min(${scope.entry}.depth, ${TREE_INDENT_DEPTH_CAP}) * ${typstLength(binding?.indent ?? DEFAULT_TREE_INDENT)})[`
      for (; rowIndex < end; rowIndex += 1) {
         for (let column = 0; column < columnCount; column += 1) {
            writer.syntax('\n    ')
            const stroke = scope === null ? lines.cellStroke(rowIndex, column) : lines.cellStroke(rowIndex, column, true) ?? lines.itemCellStroke
            const wrap = scope?.tree === undefined ? null : { indent: column === indentColumn ? indent : null, copy: copy === null ? null : scope.copy }
            writeBodyCell(writer, context, block.id, { row: rowIndex, column }, rows[rowIndex][column] ?? [], scope, binding?.rules, cellRulesAt(rowIndex, column), stroke, wrap)
            writer.syntax(',')
         }
         if (rowIndex < end - 1) writeLines(lines.linesUnder(rowIndex, scope !== null), '\n    ', ',')
      }
      writer.syntax(opening.close)
      writeLines(lines.linesUnder(end - 1), ',\n  ')
   }
   writer.syntax(',\n)')
}

// ########
// # CORE #
// ########

/** A color tinted at 12% over the page surface, as the HTML export tints a custom-colored callout; mirrored in sRGB. */
function calloutTint(color: string, context: BlockEmitContext): string {
   return `color.mix((${color}, 12%), (${typstRgb(context.colors.pageFill)}, 88%), space: rgb)`
}

/** A callout's tinted frame, up to its body. Its color read from the data (`colorPath`) gives the border and the 12%
 *  tint, as a custom color does; its style or custom color is the fallback, border and fill alike. */
function calloutOpening(block: Block, context: BlockEmitContext, colorPath: DataPath | undefined): string {
   let fill:        string
   let borderColor: string
   if (block.calloutColor) {
      borderColor = typstRgb(block.calloutColor)
      fill = calloutTint(borderColor, context)
   } else {
      const style = block.style ?? 'info'
      fill        = typstRgb(context.colors.callout[style].bg)
      borderColor = typstRgb(context.colors.callout[style].border)
   }
   const scope = templateScope(context)
   const bound = colorPath === undefined ? null : context.press?.color(colorPath, scope, null, 'calloutColor') ?? null
   if (colorPath !== undefined && bound !== null) {
      fill = `{ let paint = ${bound}; if paint == none { ${fill} } else { ${calloutTint('paint', context)} } }`
      borderColor = context.press?.color(colorPath, scope, borderColor, 'calloutColor') ?? borderColor
   }
   return `#block(fill: ${fill}, stroke: (left: 3pt + ${borderColor}), inset: (x: 1em, y: 0.75em), radius: 6pt, width: 100%)[`
}

/** The raw call of a code block holding `code`. */
function codeRaw(block: Block, code: string): string {
   const langTag = CODE_LANG_TO_TYPST[block.lang ?? 'windev']
   return `#raw(block: true, lang: ${langTag === null ? 'none' : typstStringLiteral(langTag)}, ${typstStringLiteral(code)})`
}

/** A block's source before its layout wrapper. Writes nothing for a block with nothing to show. */
function writeCore(writer: SourceWriter, block: Block, context: BlockEmitContext, bindings: LeafBindings): void {
   const body = (): void => writeLeafText(writer, context, block.id, { kind: 'body' }, leafRunsAt(context, templateScope(context), block.richText))
   switch (block.type) {
      case 'p':
         body()
         return

      case 'h2':
      case 'h3':
      case 'h4':
         writer.syntax(block.type === 'h2' ? '= ' : block.type === 'h3' ? '== ' : '=== ')
         body()
         writer.syntax(handleLabel(block))
         return

      case 'callout':
         writer.syntax(calloutOpening(block, context, bindings.from?.calloutColor))
         body()
         writer.syntax(']')
         return

      case 'code':
         writer.syntax(withLooks(context, codeRaw(block, block.code ?? '')))
         return

      case 'list': {
         const items = block.items ?? []
         if (items.length > 0) writeList(writer, block.id, items, markerOrDefault(block.listMarker), [], context)
         return
      }

      case 'checklist': {
         const items = block.items ?? []
         if (items.length > 0) writeChecklist(writer, block.id, items, [], context)
         return
      }

      case 'table':
         writeTable(writer, block, context, bindings)
         return

      case 'hr':
         writer.syntax(`#line(length: 100%, stroke: 0.5pt + ${typstRgb(context.colors.border)})`)
         return

      case 'math':
         writeMath(writer, block, context)
         return

      case 'graph': {
         // Colors baked for the resolved theme; a linked graph bakes concrete cells from the table catalog, a
         // dangling source falls back to the snapshot in `block.graph.data`.
         if (!block.graph) return
         const graphTheme = context.docTheme === 'dark' ? DARK_GRAPH_THEME : LIGHT_GRAPH_THEME
         const { renderSpec } = resolveGraphSpec(block.graph, context.tables ?? EMPTY_TABLE_CATALOG)
         writer.syntax(bandFigure(renderGraphToSvg(renderSpec, graphTheme), context, { align: block.align, widthPercent: block.blockWidth ?? 100 }))
         return
      }

      case 'diagram': {
         if (!block.diagram) return
         const diagramTheme = context.docTheme === 'dark' ? DARK_DIAGRAM_THEME : LIGHT_DIAGRAM_THEME
         writer.syntax(bandFigure(renderDiagramToSvg(block.diagram, diagramTheme), context, { align: block.align, widthPercent: block.blockWidth ?? 100 }))
         return
      }

      case 'image':
         writeImage(writer, block, context, bindings)
         return
   }
}

/** A Typst equation as display math in a block, which keeps the equation's own rules (a `set page`) inside it.
 *  In the project layout the math lives in its own side file, its first line the equation's first line, so a
 *  compiler line in it is a line of the block's source; the standalone layout writes the same content inline. A
 *  LaTeX equation stays a placeholder that prompts a rewrite rather than a lossy conversion. */
function writeMath(writer: SourceWriter, block: Block, context: BlockEmitContext): void {
   if (block.mathLang !== 'typst') {
      writer.syntax(deferredPlaceholder('LaTeX math, not exported: its source follows as raw text', 'Math block', `#raw(${typstStringLiteral(block.latex ?? '')})`))
      return
   }
   const typstMath = block.typstMath ?? ''
   if (typstMath.trim() === '') return
   const equation = `$ ${typstMath} $`
   const scale = block.mathScale === undefined || block.mathScale === DEFAULT_MATH_SCALE ? null : block.mathScale
   if (context.layout === 'standalone') {
      writer.syntax(scale === null ? `#block[${equation}]` : `#block[#text(size: ${scale}em)[${equation}]]`)
      return
   }
   const path = mathFilePath(block.id)
   writer.sideFile(path, file => file.node(block.id, block.type, math => math.syntax(equation)))
   const include = `include ${typstStringLiteral(path)}`
   writer.syntax(scale === null ? `#block(${include})` : `#block(text(size: ${scale}em, ${include}))`)
}

/** How an image fills a placed frame with a height it is alone in: both sides by its fit, or the height alone, its
 *  width following. Null for a frame that follows the image, where it is written as anywhere else. */
function frameFillSizing(frame: ImageFrameContext | undefined, fit: ImageFit | undefined): TypstImageOptions | null {
   switch (frame?.sides) {
      case 'both':   return { widthPercent: 100, heightPercent: 100, fit: fit ?? 'cover' }
      case 'height': return { heightPercent: 100 }
      default:       return null
   }
}

/** The image an image leaf stores, as a call (no `#`, no alignment) with its sizing: a marked-up image's SVG, or its
 *  raster by the compiler's file or embedded; null for a leaf with no file. The sizing is the frame's when the
 *  image fills one, else its own, held to the room of a band. */
function storedImage(block: Block, context: BlockEmitContext, fit: ImageFit | undefined): { call: string | null; sizing: TypstImageOptions } {
   const align = block.align ?? 'center'
   const filling = frameFillSizing(context.imageFrame, fit)
   // A marked-up image is a self-contained SVG (base64 baked in), rendered even without a `src`.
   if (block.imageMarkup) {
      const svg = renderImageMarkupToSvg(imageBlockToMarkupSpec(block))
      const sizing = filling ?? figureSizingIn(context.band, { align, widthPercent: block.blockWidth ?? 100 }, svgAspect(svg))
      return { call: figureCall(svg, context, sizing), sizing }
   }
   // Filling a frame; else an explicit width wins, then a display height maps to a Typst image height, else the
   // image fills the width.
   let sizing: TypstImageOptions
   if (filling !== null) {
      sizing = filling
   } else if (block.blockWidth !== undefined) {
      sizing = { align, widthPercent: block.blockWidth }
   } else if (block.imageHeight !== undefined) {
      sizing = { align, heightPt: block.imageHeight * PX_TO_PT }
   } else {
      sizing = { align, widthPercent: 100 }
   }
   // A .mint reopen drops the base64 pixels; there is nothing to embed.
   const dimensions = block.src ? imageDataUrlDimensions(block.src) : null
   if (filling === null) {
      const shape = dimensions ?? FALLBACK_IMAGE_SIZE
      sizing = figureSizingIn(context.band, sizing, shape.height / shape.width)
   }
   if (!block.src) return { call: null, sizing }
   const assetPath = context.assetMode === 'table' ? context.assetPathFor?.(block.src) ?? null : null
   return { call: assetPath !== null ? pathImageCall(assetPath, sizing) : svgImageCall(plainImageToSvg(block.src, dimensions), sizing), sizing }
}

/** The `data-image` call of an image leaf reading its file from the data where it is written, `fallback` printing
 *  for a value naming none; null when it reads nothing there. */
function dataImageCall(context: BlockEmitContext, bindings: LeafBindings, fallback: string, sizing: TypstImageOptions): string | null {
   const path = bindings.from?.image
   return path === undefined || context.press === undefined ? null : context.press.image(path, templateScope(context), fallback, imageSettings(sizing))
}

/** Whether an image leaf reads its file from the data where it is written: it then prints whatever its own file. */
function readsImageFromData(block: Block, context: BlockEmitContext, bindings: LeafBindings): boolean {
   return block.type === 'image' && dataImageCall(context, bindings, 'none', {}) !== null
}

/** An image leaf: the file the data names, its own image the fallback (none prints nothing), sized and placed like
 *  its own image (a frame's fit stays the frame's); or its own image when it reads nothing from the data. */
function writeImage(writer: SourceWriter, block: Block, context: BlockEmitContext, bindings: LeafBindings): void {
   const { call, sizing } = storedImage(block, context, bindings.fit)
   const printed = dataImageCall(context, bindings, call ?? 'none', sizing) ?? call
   if (printed !== null) writer.syntax(alignedImage(`#${printed}`, sizing))
}

// #########
// # EMPTY #
// #########

/** `content` inside the text looks the enclosing nodes' rules give the node. */
function withLooks(context: BlockEmitContext, content: string): string {
   const looks = context.looks ?? []
   return `${looks.join('')}${content}${']'.repeat(looks.length)}`
}

/** One blank line holding `content` (the hidden glyph by default, in the text looks of the node), as wide as its
 *  container (in an `auto` grid column, as wide as its content), for an empty node to write inside a `#hide`. With
 *  an anchor it ends with the node's label, the box the click map finds; its metadata tag keeps the labeled frame
 *  alive, since `#hide` drops every frame left with nothing but hidden content. */
export function blankLine(context: BlockEmitContext, anchor: string | null, content: string = withLooks(context, HIDDEN_GLYPH)): string {
   const block = context.autoColumn === true ? '#block' : '#block(width: 100%)'
   return anchor === null ? `${block}[${content}]` : `${block}[${content}#metadata(none)] <${anchor}>`
}

/** A blank box `height` tall and `width` wide, under the anchor label when there is one. It draws nothing. */
export function blankBox(anchor: string | null, height: string = DEFAULT_STUB_HEIGHT, width = '100%'): string {
   return `#block(width: ${width}, height: ${height})[]${anchor === null ? '' : ` <${anchor}>`}`
}

/** An empty leaf: a text leaf as itself holding one hidden line, so it takes the space a one-line leaf of its
 *  style takes and prints nothing; a heading drops its outline and bookmark entry and its number, so an empty
 *  one never shows in a table of contents or moves the numbering. A figure, a table or an equation with nothing
 *  in it keeps a blank box. */
function writeEmptyCore(writer: SourceWriter, block: Block, context: BlockEmitContext, anchor: string | null): void {
   const line = blankLine(context, anchor)
   switch (block.type) {
      case 'p':
         writer.syntax(`#hide[${line}]`)
         return
      case 'h2':
      case 'h3':
      case 'h4':
         writer.syntax(`#hide[#heading(level: ${HEADING_LEVELS[block.type]}, outlined: false, bookmarked: false, numbering: none)[${line}]${handleLabel(block)}]`)
         return
      case 'callout':
         writer.syntax(`#hide[${calloutOpening(block, context, undefined)}${line}]]`)
         return
      case 'list':
         writer.syntax(`#hide[${listOpening(markerOrDefault(block.listMarker))}[${line}])]`)
         return
      case 'checklist':
         writer.syntax(`#hide[#list(marker: [], [${blankLine(context, anchor, withLooks(context, `${CHECKBOX_UNCHECKED} ${HIDDEN_GLYPH}`))}])]`)
         return
      case 'code':
         writer.syntax(`#hide[${blankLine(context, anchor, withLooks(context, codeRaw(block, HIDDEN_GLYPH)))}]`)
         return
      case 'image':
         if (context.imageFrame !== undefined) {
            writer.syntax(blankBox(anchor, context.imageFrame.blank.height, context.imageFrame.blank.width))
            return
         }
         writer.syntax(`#align(${block.align ?? 'center'})[${blankBox(anchor, blankHeightIn(context.band, EMPTY_FIGURE_HEIGHT_EM), `${block.blockWidth ?? 100}%`)}]`)
         return
      case 'graph':
      case 'diagram':
         writer.syntax(`#align(${block.align ?? 'center'})[${blankBox(anchor, blankHeightIn(context.band, EMPTY_FIGURE_HEIGHT_EM), `${block.blockWidth ?? 100}%`)}]`)
         return
      default:
         writer.syntax(blankBox(anchor, blankHeightIn(context.band, DEFAULT_STUB_HEIGHT_EM)))
   }
}

// ##############
// # PUBLIC API #
// ##############

/** The label an empty node's blank line or box carries, for the click map: in the project layout only, so an
 *  exported source names nothing of the app. */
export function blankAnchor(context: BlockEmitContext, nodeId: NodeId): string | null {
   return context.layout === 'project' ? anchorLabel(nodeId) : null
}

/** A quarantined node's stub or error panel, under the node's id, ending with its anchor label since a stub
 *  draws nothing a glyph walk could find. `leading` is written before it. */
export function writeStandIn(
   writer:      SourceWriter,
   nodeId:      NodeId,
   kind:        string,
   quarantined: Extract<QuarantinedNode, { kind: 'stub' | 'errorPanel' }>,
   colors:      DocumintColors,
   leading?:    string,
): boolean {
   const anchor = anchorLabel(nodeId)
   const standIn = quarantined.kind === 'stub'
      ? `#block(width: 100%, height: ${quarantined.heightPt === undefined ? DEFAULT_STUB_HEIGHT : `${Number(quarantined.heightPt.toFixed(2))}pt`})[]`
      : errorPanelSource(quarantined, colors)
   return writer.node(nodeId, kind, node => node.syntax(`${standIn} <${anchor}>`), { leading, anchor })
}

/** A node an export leaves out: an empty block holding its height on the page, or nothing when the height is
 *  unknown. It carries no label, so the exported source names nothing of the app. */
export function writeOmitted(writer: SourceWriter, nodeId: NodeId, kind: string, heightPt: number | undefined, leading?: string): boolean {
   if (heightPt === undefined) return false
   return writer.node(nodeId, kind, node => {
      node.syntax(`#block(width: 100%, height: ${Number(heightPt.toFixed(2))}pt)[]`)
   }, { leading })
}

/** The context of the nodes inside a node, and of its own leaves: its text looks added to the inherited ones,
 *  and its text ranges. */
export function nodeContext<Context extends BlockEmitContext>(context: Context, rules: TargetRules | undefined, ranges: readonly TextRange[] | undefined): Context {
   const looks = styleLookOpenings(context.press, rules?.styles, testScope(templateScope(context)), false)
   return { ...context, looks: [...(context.looks ?? []), ...looks], ranges }
}

/** One block as a node, or its quarantine stand-in under its id. A last good stand-in is written from
 *  `lastGood`, the Block form of the node's last good version, with that version's data bindings. `leading`
 *  is written before the node when it writes anything. Returns whether it did. */
export function writeBlockNode(
   writer:    SourceWriter,
   block:     Block,
   context:   BlockEmitContext,
   leading?:  string,
   lastGood?: { block: Block; bindings: LeafBindings },
   bindings:  LeafBindings = {},
): boolean {
   const quarantined = context.quarantine?.get(block.id)
   if (quarantined?.kind === 'omitted') return writeOmitted(writer, block.id, block.type, quarantined.heightPt, leading)
   if (quarantined?.kind === 'stub' || quarantined?.kind === 'errorPanel') {
      return writeStandIn(writer, block.id, block.type, quarantined, context.colors, leading)
   }
   const emitted = quarantined?.kind === 'lastGood' && lastGood !== undefined ? lastGood : { block, bindings }
   const rules = emitted.bindings.rules
   // An image filling a frame with a height takes no spacing: there is nothing around it to space it from.
   const fills = context.imageFrame !== undefined && context.imageFrame.sides !== 'width'
   const spaced = fills ? { ...emitted.block, spaceAbove: undefined, spaceBelow: undefined } : emitted.block
   const where = testScope(templateScope(context))
   const { open, close } = layoutWrapper(spaced, fillSpreads(context.press, rules?.styles, where))
   const inner = nodeContext(context, rules, emitted.bindings.ranges)
   const isEmpty = !readsImageFromData(emitted.block, context, emitted.bindings) && isEmptyLeaf(emitted.block, Boolean(emitted.block.src))
   const anchor = isEmpty ? blankAnchor(context, block.id) : null
   // A table printing a tree is marked in the node table as a Repeat is: its lines carry copy labels in the preview.
   const repeats = !isEmpty && context.press !== undefined && emitted.block.type === 'table' && printsTree(emitted.bindings)
   return writer.node(block.id, emitted.block.type, node => {
      writeConditioned(node, visibilityTest(context.press, rules, where), conditioned => {
         conditioned.wrapped(open, close, core => {
            if (isEmpty) writeEmptyCore(core, emitted.block, inner, anchor)
            else writeCore(core, emitted.block, inner, emitted.bindings)
         })
      })
   }, { leading, ...(anchor === null ? {} : { anchor }), ...(repeats ? { repeat: true } : {}) })
}

/** Whether a table's bindings hold a tree range. */
function printsTree(bindings: LeafBindings): boolean {
   return (bindings.rowBindings ?? []).some(binding => binding.repeat !== undefined && treeLoopOf(binding.repeat, binding.nested, binding.numbering) !== undefined)
}

/** A visible box for an image leaf whose bytes are missing from the document, so it never vanishes silently. */
export function writeMissingImage(writer: SourceWriter, nodeId: NodeId, label: string, leading?: string): boolean {
   return writer.node(nodeId, 'image', node => {
      node.syntax(`#block(width: 100%, stroke: 1pt + gray, inset: 6pt, radius: 3pt)[#text(fill: gray, ${typstStringLiteral(label)})]`)
   }, { leading })
}
