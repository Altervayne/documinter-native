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
import type { BlankMarker, LeafRun, SourceWriter } from './sourceWriter'
import type { DocumintColors } from './documintStyle'
import type { FigureCaption } from './captionEmit'
import type { ChipResolver, RunRuleResolver } from './inlineTypst'
import type { LeafBindings } from './model/leafBlock'
import { JUSTIFIABLE_LEAF_TYPES } from './model/leafBlock'
import type { CellRules, StyleRule, TargetRules, TextRange, VisibilityMode } from './model/ruleTypes'
import type { DataPath, FlowNode, ImageFit, LeafType, NodeId, StyleColor, TableRowBinding, TrackSize, TypstStyles } from './model/types'
import type { PressEmitter, RepeatScope, TreeLoop } from './pressEmit'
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
import { blankHeightIn, captionedBandFit, figureSizingIn, svgAspect } from './bandFit'
import { captionedImage, captionedTable, captionTextOf, pictureSizing } from './captionEmit'
import { inlineLeafRuns, typstStringLiteral } from './inlineTypst'
import { FALLBACK_IMAGE_SIZE, imageDataUrlDimensions } from './imageDimensions'
import { svgDrawingText } from '../imageData'
import { styleColorSource, typstLength, typstRgb, typstTrackList } from './documintStyle'
import { customStyleOf } from './model/customStyles'
import { rowBindingAt, rowRepeatSource } from './model/pressScope'
import { rangeNumbersItems } from './model/itemNumbering'
import { DEFAULT_TREE_INDENT, holdsOnlyNumbering, TREE_INDENT_DEPTH_CAP, treeIndentColumn, treeKeepsOf } from './model/treeBinding'
import { isBlankText, isEmptyLeaf } from './emptyNodes'
import { dataColorOpening, repeatLoopHead, repeatScope, testScope, treeCopyLabel, treeLoopOf, treeOpenKey } from './pressEmit'
import { fillSpread, frameOpening, hideOpening, looksOpening, shownTest } from './ruleEmit'
import { dividerSource } from './styles/divider'
import { keptSpaceOf, resolvedStyle, styleSpaceOf } from './styles/resolve'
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

// A tree keeping its runs adds a column of no width before the model's own (its column indexes do not move): each
// of its cells spans a kept run, or one row. Never stroked, or a table drawing every line draws its left edge twice.
const KEEP_TRACK: TrackSize = { kind: 'length', length: { unit: 'pt', value: 0 } }
const KEEP_CELL = 'table.cell(stroke: none)[]'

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

// The placeholder a chip is stored as: a pasted chip that lost its field prints nothing.
const OBJECT_REPLACEMENT_CHARACTER = '\uFFFC'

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
   /** Body or the raw preamble can justify the text, so a leaf with its own side turns justification off. */
   justifiedAbove?: boolean
   /** The document's styles. Absent = none set. */
   styles?:       TypstStyles
   /** The function each custom paragraph style is written as, by style id. */
   paragraphStyles?: ReadonlyMap<string, string>
   /** Inside what the page template prints on every page: a caption there takes no number. */
   repeatsOnPages?: boolean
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

/** The caret marker of an empty field in the preview: the hidden glyph in a box that clips it, so the field has a
 *  line in the field's look and draws nothing. In the flow it is placed, taking no room, inside `opening` and
 *  `closing` (the look of a field written hidden); `inline`, after text on its line (a checklist's box), it sits on
 *  the baseline in a box of no size. */
export function blankMarker(inline: boolean, opening = '', closing = ''): BlankMarker {
   return inline
      ? { open: '#box(width: 0pt, height: 0pt, clip: true)[#place(bottom + left)[', glyph: HIDDEN_GLYPH, close: ']]' }
      : { open: `#place(block(width: 100%, height: 0pt, clip: true)[${opening}#box(width: 0pt)[`, glyph: HIDDEN_GLYPH, close: `]${closing}])` }
}

/** True when the runs of a leaf print nothing: no chip, and no text but whitespace. */
function isBlankRuns(runs: readonly LeafRun[]): boolean {
   return runs.every(run => run.atom === undefined && run.text.replaceAll(OBJECT_REPLACEMENT_CHARACTER, '').trim() === '')
}

/** One leaf inside the looks of its enclosing targets: `outer` openings, then the nodes' looks of the context,
 *  then `inner` openings (a row's and a cell's). The leaf still starts where markers are live. A leaf printing
 *  nothing takes the preview's caret marker, `inline` after text on its line. */
export function writeLeafText(
   writer:  SourceWriter,
   context: BlockEmitContext,
   nodeId:  NodeId,
   field:   LeafField,
   runs:    readonly LeafRun[],
   outer:   readonly string[] = [],
   inner:   readonly string[] = [],
   inline:  boolean = false,
): void {
   const openings = [...outer, ...(context.looks ?? []), ...inner]
   writer.syntax(openings.join(''))
   writer.leaf(nodeId, field, runs, context.lineProbes === true && isBlankRuns(runs) ? blankMarker(inline) : undefined)
   writer.syntax(']'.repeat(openings.length))
}

/** The preview's caret marker of the first field of an empty node, written beside its hidden line: `opening` and
 *  `closing` give the glyph the field's look. */
export function writeBlankTwin(writer: SourceWriter, context: BlockEmitContext, nodeId: NodeId, field: LeafField, opening: string, closing: string): void {
   if (context.lineProbes !== true) return
   const looks = context.looks ?? []
   writer.leaf(nodeId, field, [], blankMarker(false, `${opening}${looks.join('')}`, `${']'.repeat(looks.length)}${closing}`))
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

/** The caption an image or a table prints, null for none. */
function figureCaption(block: Block, context: BlockEmitContext): FigureCaption | null {
   const text = captionTextOf(block)
   if (text === null) return null
   return { text, isNumbered: context.repeatsOnPages !== true && context.styles?.captionNumbers !== false, looks: context.looks ?? [] }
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

/** The justification a block sets for its own lines, undefined for the inherited one. An own side turns it off only
 *  under something that can turn it on. */
function ownJustify(block: Block, bindings: LeafBindings, justifiedAbove: boolean): boolean | undefined {
   if (bindings.justify === true) return true
   return justifiedAbove && block.align !== undefined && JUSTIFIABLE_LEAF_TYPES.has(block.type) ? false : undefined
}

/** The layout wrappers of a block, outermost first: above/below spacing, then (not for a figure) alignment with its
 *  justification, then a width under 100%, then the background frame its rules draw. Absent fields add no wrapper. A
 *  heading is sticky only inside its own blocks, so with `sticky` the outermost block written here is sticky too. Any
 *  block written here hides the space the leaf's style sets, so it takes it over for the sides the leaf leaves. A
 *  leaf kept with the next or on one page (`keeps`) always gets the outer block, which carries the keep. A divider
 *  with a look of its own is centered unless it says otherwise. */
function layoutWrapper(
   block: Block, space: LeafBindings, justify: boolean | undefined, fills: readonly string[], sticky: boolean, styles: TypstStyles | undefined,
   keeps: boolean,
): { open: string; close: string } {
   const openings: string[] = []
   const spacing: string[] = []
   const isNarrow = !FIGURE_TYPES.has(block.type) && block.blockWidth !== undefined && block.blockWidth < 100
   const isWrapped = space.spaceAbovePt !== undefined || space.spaceBelowPt !== undefined || isNarrow || fills.length > 0
   const keptNext = keeps && block.keepWithNext === true
   const keptWhole = keeps && block.keepTogether === true
   const isKept = keptNext || keptWhole
   const custom = customStyleOf(styles, space.styleId)?.look
   const inherited = isKept ? keptSpaceOf(styles, block.type as LeafType, custom) : isWrapped ? styleSpaceOf(styles, block.type, custom) : {}
   const above = space.spaceAbovePt ?? inherited.spaceAbovePt
   const below = space.spaceBelowPt ?? inherited.spaceBelowPt
   if (above !== undefined) spacing.push(`above: ${above}pt`)
   if (below !== undefined) spacing.push(`below: ${below}pt`)
   // Full width, or an auto-width block would shrink to its content and the alignment inside it would do nothing.
   if (spacing.length > 0 || isKept) openings.push(`#block(${['width: 100%', ...spacing].join(', ')})[`)
   if (!FIGURE_TYPES.has(block.type)) {
      // Justified lines still end on the left, whatever the container aligns.
      const side = block.align ?? (space.divider !== undefined ? 'center' : justify === true ? 'left' : undefined)
      // A justified Body leaves headings ragged by a rule on headings, which only another such rule overrides.
      const target = sticky && justify === true && styles?.text?.justify === true ? '#show heading: set' : '#set'
      const setting = justify === undefined ? '' : `${target} par(justify: ${justify})\n`
      if (side !== undefined) openings.push(`#align(${side})[${setting}`)
      if (isNarrow) openings.push(`#block(width: ${block.blockWidth}%)[`)
   }
   if (fills.length > 0) openings.push(frameOpening(fills, true))
   const held = [...(sticky || keptNext ? ['sticky: true'] : []), ...(keptWhole ? ['breakable: false'] : [])]
   const outermost = held.length === 0 ? -1 : openings.findIndex(opening => opening.startsWith('#block('))
   if (outermost >= 0) openings[outermost] = openings[outermost].replace('#block(', `#block(${held.join(', ')}, `)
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
      writeLeafText(writer, context, blockId, { kind: 'item', path: itemPath }, leafRunsAt(context, templateScope(context), item.richText), [], [], true)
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

/** The keep test of a repeated range's items, written on the item being filtered: its items filter and its
 *  visibility, each that applies where the range repeats; both joined into one test that shows the items they both
 *  print. Null when neither applies. */
function rangeKeepTest(binding: TableRowBinding, scope: RepeatScope, press: PressEmitter): { test: string; mode: VisibilityMode } | null {
   const where = testScope(scope, true)
   const parts = [binding.filter, binding.rules?.visibility].flatMap(visibility => {
      const test = visibility === undefined ? null : press.test(visibility, where)
      return test === null || visibility === undefined ? [] : [{ test, mode: visibility.mode }]
   })
   if (parts.length < 2) return parts[0] ?? null
   return { test: parts.map(part => shownTest(part.test, part.mode)).join(' and '), mode: 'showWhen' }
}

/** The opening of a bound row range, spread into the table's cells: a loop over the array's printed items, or
 *  an `if` around a static range, tested in the template around the table (`enclosing`). The cells follow as one
 *  array, which the loop joins across items. Null when the range is written as plain rows (static, with no
 *  visibility that applies). A tree's loop binds `prelude` after its own lines; with `cells` it binds the line's
 *  cells under that name instead of opening the array (its close is the table writer's), and `anyPrinted` tells
 *  whether the tree prints any line. */
function boundRangeOpening(
   binding:   TableRowBinding,
   scope:     RepeatScope | null,
   enclosing: RepeatScope | null,
   numbered:  boolean,
   press:     PressEmitter,
   extra:     { prelude: readonly string[]; cells: string | null },
): { open: string; close: string; anyPrinted?: string } | null {
   const visibility = binding.rules?.visibility
   if (scope === null) {
      const test = visibility === undefined ? null : press.test(visibility, testScope(enclosing))
      if (test === null || visibility === undefined) return null
      return { open: `..if ${shownTest(test, visibility.mode)} {(`, close: '\n  )}' }
   }
   const head = repeatLoopHead(scope, rangeKeepTest(binding, scope, press), { numbered, indexed: false })
   if (head.prelude === undefined) return { open: `..for ${head.binding} in ${head.printed}${head.numbering} {(`, close: '\n  )}' }
   const prelude = [...head.prelude, ...extra.prelude]
   const array = extra.cells === null ? '(' : `let ${extra.cells} = (`
   return {
      open:  `..for ${head.binding} in ${head.printed}${head.numbering} {\n${prelude.map(line => `    ${line}\n`).join('')}    ${array}`,
      close: '\n  )}',
      ...(head.anyPrinted === undefined ? {} : { anyPrinted: head.anyPrinted }),
   }
}

/** How a tree range wraps each body cell: the `pad` opening indenting the line by its depth (the indented column
 *  only), the copy label set on a plain block around the content (the preview only), never a full-width one, and the
 *  `open-cell` opening printing an open row's cell in full or as a repeat (with open rows only). */
interface TreeCellWrap {
   indent: string | null
   copy:   string | null
   open?:  string | null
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
   range:     TableRowBinding | null,
   cellRules: CellRules | undefined,
   stroke:    string | null,
   wrap:      TreeCellWrap | null = null,
): void {
   const press = context.press
   const reads = scope ?? templateScope(context)
   const where = testScope(reads)
   const rowRules = range?.rules
   const settings = [
      ...(scope === null ? [] : ['breakable: false']),
      ...(stroke === null ? [] : [`stroke: ${stroke}`]),
      ...fillSpreads(press, rowRules?.styles, where),
      ...fillSpreads(press, cellRules?.rules.styles, where),
   ]
   const visibility = cellRules?.rules.visibility
   const hideTest = visibility === undefined ? null : press?.test(visibility, where) ?? null
   const outer = hideTest === null || visibility === undefined ? [] : [hideOpening(hideTest, visibility.mode)]
   // The rows' own color, then the item's over it, go before the row's rules, so a rule that applies wins.
   const rowColor = range?.color === undefined ? [] : [`#text(fill: ${styleColorSource(range.color)})[`]
   const dataColor = dataColorOpening(press, range?.from?.color, reads)
   const inner = [...rowColor, ...(dataColor === null ? [] : [dataColor]), ...styleLookOpenings(press, rowRules?.styles, where, false), ...styleLookOpenings(press, cellRules?.rules.styles, where, false)]
   writer.syntax(settings.length > 0 ? `table.cell(${settings.join(', ')})[` : '[')
   const indent = wrap?.indent ?? null
   const copy = wrap?.copy ?? null
   const open = wrap?.open ?? null
   if (copy !== null) writer.syntax('#block[')
   if (open !== null) writer.syntax(open)
   if (indent !== null) writer.syntax(indent)
   writeLeafText(writer, context, blockId, { kind: 'cell', row: position.row, column: position.column, header: false }, leafRunsAt(context, reads, cell), outer, inner)
   if (indent !== null) writer.syntax(']')
   if (open !== null) writer.syntax(']')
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

/** Whether a binding is a tree range that keeps its runs, which gives its table the keep column. */
function keepsTreeRuns(binding: TableRowBinding): boolean {
   return binding.repeat !== undefined && treeLoopOf(binding.repeat, binding.nested, binding.numbering) !== undefined && treeKeepsOf(binding).withFirstChild
}

/** The empty header of no height ending every open row at `level` and below, across `columns` columns. */
function closingHeader(level: number, columns: number): string {
   return `table.header(level: ${level}, table.cell(colspan: ${columns}, inset: 0pt, stroke: none)[])`
}

/** A cell's stroke dropping its top, for the row after a closing header (its line and the one above would draw
 *  twice): `top` is `top: none` or the spread of a stroke binding, `alone` what the cell takes with no stroke of its
 *  own. */
function withoutTop(stroke: string | null, top: string, alone: string): string {
   if (stroke === null) return alone
   return stroke.startsWith('(') ? `(${top}, ${stroke.slice(1)}` : `(${top}, rest: ${stroke})`
}

/** One range of a table's rows as the table writer writes it: its binding, the repeat it walks (null for a static
 *  range or a plain row), where it ends, its copy label, and its loop opening (null for rows written plain). */
interface TableRange {
   binding:  TableRowBinding | null
   scope:    RepeatScope | null
   end:      number
   copy:     string | null
   opening:  { open: string; close: string; anyPrinted?: string } | null
}

function tableColumns(block: Block): number {
   const headers = block.richHeaders ?? []
   return headers.length > 0 ? headers.length : (block.richRows ?? []).reduce((max, row) => Math.max(max, row.length), 0)
}

function tableTracks(block: Block, context: BlockEmitContext, bindings: LeafBindings): TrackSize[] {
   return Array.from({ length: tableColumns(block) }, (_, column): TrackSize => {
      const track = bindings.columnWidths?.[column] ?? EQUAL_SHARE
      return context.fitsContent === true && track.kind === 'fr' ? FIT_CONTENT : track
   })
}

/** A table: its column widths (equal shares by default, so it fills the width the block width wrapper gives
 *  it), its column alignment, its lines (tableLinesEmit.ts, their color read from the data when bound), its header
 *  (repeated on every page unless it is set to the first; none while it is turned off, its cells still giving the
 *  column count), then its body rows. A row
 *  range bound to the data is spread into the cells, once per printed item of its array and / or only when its
 *  visibility shows it; its cells are written once, as the template every printed item comes from. A range's inner
 *  lines are written with its cells, so they print for every item; its top and bottom lines around it, so they
 *  print once.
 *
 *  A tree range keeping its runs (`keeps.withFirstChild`) writes the keep column first, a column of no width whose
 *  cells span each kept run unbroken; a plain row right after the tree is kept with its last line by the same span.
 *  A tree printing open rows (`keeps.repeatOpen`) binds each line's cells once and writes them as a subheader
 *  (`table.header(level: depth + 2)`) for an open row, as plain rows otherwise, after the empty closing header ending
 *  the open rows a line is not under; a span never crosses a header. */
function writeTable(writer: SourceWriter, block: Block, context: BlockEmitContext, bindings: LeafBindings): void {
   const headers = block.richHeaders ?? []
   const rows    = block.richRows ?? []
   const columnCount = tableColumns(block)
   if (columnCount === 0) return
   const press = context.press
   const keepColumn = press !== undefined && (bindings.rowBindings ?? []).some(keepsTreeRuns)
   const lead = keepColumn ? 1 : 0
   const tracks = tableTracks(block, context, bindings)
   const hasHeader = headers.length > 0 && bindings.headerRow !== false
   const lines = tableLinesForm(bindings.lines, bindings.lineEdges, columnCount, hasHeader, context.lineProbes === true, linePaint(bindings, block.id, context), lead)
   const writeLines = (written: readonly string[], separator: string, after = ''): void => {
      for (const line of written) writer.syntax(`${separator}${line}${after}`)
   }
   writer.syntax(`#table(\n  columns: ${typstTrackList(keepColumn ? [KEEP_TRACK, ...tracks] : tracks)}`)
   const align = bindings.columnAlign ?? []
   if (align.some(entry => entry !== 'left')) {
      const tracks = [...(keepColumn ? ['left'] : []), ...Array.from({ length: columnCount }, (_, column) => align[column] ?? 'left')]
      writer.syntax(`,\n  align: (${tracks.join(', ')}${tracks.length === 1 ? ',' : ''})`)
   }
   writer.syntax(`,\n  stroke: ${lines.stroke}`)
   writeLines(lines.topLines, ',\n  ')
   if (hasHeader) {
      writer.syntax(bindings.headerRepeat === false ? ',\n  table.header(repeat: false, ' : ',\n  table.header(')
      if (keepColumn) writer.syntax(`${KEEP_CELL}, `)
      headers.forEach((header, column) => {
         const stroke = lines.cellStroke('header', column)
         writer.syntax(`${column === 0 ? '' : ', '}${stroke === null ? '[' : `table.cell(stroke: ${stroke})[`}`)
         writeLeafText(writer, context, block.id, { kind: 'cell', row: 0, column, header: true }, leafRunsAt(context, templateScope(context), header))
         writer.syntax(']')
      })
      writeLines(lines.headerLines, ', ')
      writer.syntax(')')
   }
   const cellRulesAt = (row: number, column: number): CellRules | undefined => press === undefined
      ? undefined
      : bindings.cellRules?.find(entry => entry.row === row && entry.column === column)
   // Each range is worked out once: a tree keeping its runs looks at the row after it, to keep it with its last line.
   const ranges = new Map<number, TableRange>()
   const rangeAt = (rowIndex: number): TableRange => {
      const known = ranges.get(rowIndex)
      if (known !== undefined) return known
      const binding = press === undefined ? null : rowBindingAt(bindings.rowBindings, rowIndex)
      const source = press === undefined ? null : rowRepeatSource({ id: block.id, rowBindings: bindings.rowBindings }, rowIndex)
      const end = Math.min(rows.length, (binding?.row ?? rowIndex) + (binding?.rowCount ?? 1))
      const found = source === null ? undefined : treeLoopOf(source.array, source.nested, source.numbering)
      const keeps = found === undefined || binding === null ? null : treeKeepsOf(binding)
      const tree: TreeLoop | undefined = found === undefined || keeps === null ? undefined : {
         ...found,
         ...(keeps.repeatOpen ? { open: true } : {}),
         ...(keeps.withFirstChild ? { keep: true, height: end - rowIndex, keepLast: end < rows.length && rangeAt(end).opening === null } : {}),
      }
      const scope = source === null ? null : repeatScope(source.array, (context.repeat?.depth ?? -1) + 1, tree)
      const copy = scope?.tree !== undefined && context.copyLabels === true ? treeCopyLabel(block.id, scope.depth) : null
      const numbered = scope !== null && (scope.tree !== undefined || lines.betweenLines.length > 0 || (binding !== null && rangeNumbersItems(rows, binding, scope.array, bindings)))
      const opens = scope !== null && tree?.open === true
      const prelude = scope === null ? [] : [
         ...(copy === null ? [] : [`let ${scope.copy} = ${copy}`]),
         ...(opens ? [
            `let ${scope.openKey} = ${treeOpenKey(block.id, scope.depth)}`,
            `let ${scope.topStroke} = if ${scope.entry}.close == none { (:) } else { (top: none) }`,
         ] : []),
      ]
      const opening = press === undefined || binding === null || binding.row !== rowIndex
         ? null
         : boundRangeOpening(binding, scope, templateScope(context), numbered, press, { prelude, cells: opens ? scope.cells : null })
      const range: TableRange = { binding, scope, end, copy, opening }
      ranges.set(rowIndex, range)
      return range
   }
   // The plain row a tree's last run keeps (it writes a keep cell only when the tree prints no line), and the row the
   // open rows of a tree end before.
   let keptRow: { row: number; anyPrinted: string } | null = null
   let closedBefore: number | null = null
   let rowIndex = 0
   while (rowIndex < rows.length) {
      const { binding, scope, end, copy, opening } = rangeAt(rowIndex)
      const afterClose = closedBefore === rowIndex
      if (afterClose) writer.syntax(`,\n  ${closingHeader(2, columnCount + lead)}`)
      if (opening === null) {
         writer.syntax(',\n  ')
         if (keepColumn) writer.syntax(keptRow?.row === rowIndex ? `..if ${keptRow.anyPrinted} {()} else {(${KEEP_CELL},)}, ` : `${KEEP_CELL}, `)
         for (let column = 0; column < columnCount; column += 1) {
            if (column > 0) writer.syntax(', ')
            const stroke = lines.cellStroke(rowIndex, column)
            writeBodyCell(writer, context, block.id, { row: rowIndex, column }, rows[rowIndex][column] ?? [], null, binding, cellRulesAt(rowIndex, column), afterClose ? withoutTop(stroke, 'top: none', '(top: none)') : stroke)
         }
         writeLines(lines.linesUnder(rowIndex), ',\n  ')
         rowIndex += 1
         continue
      }
      const tree = scope?.tree
      const opens = scope !== null && tree?.open === true
      const keeps = scope !== null && tree?.keep === true
      const start = rowIndex
      writer.syntax(`,\n  ${opening.open}`)
      // An item's separator opens its cells, from the second item on, so none prints above the first or under the last.
      // In a tree the first line printed is the top level's first; every other line follows one.
      const notFirst = tree === undefined ? `${scope?.number} > 1` : `${scope?.entry}.depth > 0 or ${scope?.number} > 1`
      const separator = scope !== null && lines.betweenLines.length > 0 ? `\n    ..if ${notFirst} {(${lines.betweenLines.join(', ')},)},` : ''
      if (!opens) writer.syntax(separator)
      if (!opens && keeps) writer.syntax(`\n    ..tree-keep(${scope.entry}),`)
      const indentColumn = tree === undefined || binding === null ? null : treeIndentColumn(binding, rows, columnCount)
      const indent = scope === null || indentColumn === null
         ? null
         : `#pad(left: calc.min(${scope.entry}.depth, ${TREE_INDENT_DEPTH_CAP}) * ${typstLength(binding?.indent ?? DEFAULT_TREE_INDENT)})[`
      let cellNumber = 0
      for (; rowIndex < end; rowIndex += 1) {
         if (keepColumn && !keeps) writer.syntax(`\n    ${KEEP_CELL},`)
         for (let column = 0; column < columnCount; column += 1) {
            writer.syntax('\n    ')
            const cell = rows[rowIndex][column] ?? []
            const itemStroke = scope === null ? lines.cellStroke(rowIndex, column) : lines.cellStroke(rowIndex, column, true) ?? lines.itemCellStroke
            const stroke = opens ? withoutTop(itemStroke, `..${scope.topStroke}`, scope.topStroke) : itemStroke
            // An open row prints again the cells naming its line (the indented one, the numbering), never its values.
            const repeats = column === indentColumn || (opens && holdsOnlyNumbering(cell, scope.array))
            const open = opens ? `#open-cell(${scope.entry}, ${scope.openKey} + ${typstStringLiteral(`/${cellNumber}`)}${repeats ? '' : ', repeat: none'})[` : null
            const wrap = tree === undefined ? null : { indent: column === indentColumn ? indent : null, copy: copy === null ? null : scope?.copy ?? null, open }
            writeBodyCell(writer, context, block.id, { row: rowIndex, column }, cell, scope, binding, cellRulesAt(rowIndex, column), stroke, wrap)
            writer.syntax(',')
            cellNumber += 1
         }
         if (rowIndex < end - 1) writeLines(lines.linesUnder(rowIndex, scope !== null), '\n    ', ',')
      }
      if (opens) {
         const height = end - start
         const keepHeader = height === 1 ? KEEP_CELL : `table.cell(rowspan: ${height}, stroke: none)[]`
         const header = keeps ? `${keepHeader}, ..${scope.cells}` : `..${scope.cells}`
         const body = keeps ? `tree-keep(${scope.entry}) + ${scope.cells}` : scope.cells
         writer.syntax(`\n    )\n    (${separator}\n    ..tree-close(${scope.entry}, ${columnCount + lead}),`)
         writer.syntax(`\n    ..if ${scope.entry}.open {(table.header(level: ${scope.entry}.depth + 2, ${header}),)} else {${body}},`)
      }
      writer.syntax(opening.close)
      writeLines(lines.linesUnder(end - 1), ',\n  ')
      if (keeps && tree?.keepLast === true && opening.anyPrinted !== undefined) keptRow = { row: end, anyPrinted: opening.anyPrinted }
      if (opens) closedBefore = keeps && tree?.keepLast === true ? end + 1 : end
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

      case 'quote':
         writeQuote(writer, block, context, body)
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

      case 'table': {
         const caption = figureCaption(block, context)
         if (caption === null) {
            writeTable(writer, block, context, bindings)
            return
         }
         const { open, close } = captionedTable(caption, tableTracks(block, context, bindings).some(track => track.kind === 'fr'))
         writer.wrapped(open, close, table => writeTable(table, block, context, bindings))
         return
      }

      case 'hr':
         writer.syntax(dividerSource(bindings.divider, context.colors))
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

/** A quote as the stock call, its look left to the document's quote rule: the source as the attribution when it
 *  prints anything, the passage as the body. A blank passage under a source keeps one hidden line, so the quote
 *  still takes the height of its first line. */
function writeQuote(writer: SourceWriter, block: Block, context: BlockEmitContext, body: () => void): void {
   writer.syntax('#quote(block: true')
   if (!isBlankText(block.richAttribution)) {
      writer.syntax(', attribution: [')
      writeLeafText(writer, context, block.id, { kind: 'attribution' }, leafRunsAt(context, templateScope(context), block.richAttribution))
      writer.syntax(']')
   }
   writer.syntax(')[')
   body()
   if (isBlankText(block.richText)) writer.syntax(`#hide[${withLooks(context, HIDDEN_GLYPH)}]`)
   writer.syntax(']')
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
 *  file by the compiler's path, else embedded (an SVG drawing as its own text, a raster wrapped in an SVG); null for a
 *  leaf with no file. The sizing is the frame's when the image fills one, else its own, held to the room of a band;
 *  a captioned image's call fills the block it is given. */
function storedImage(block: Block, context: BlockEmitContext, fit: ImageFit | undefined, isCaptioned: boolean): { call: string | null; sizing: TypstImageOptions } {
   const align = block.align ?? 'center'
   const filling = frameFillSizing(context.imageFrame, fit)
   const callSizing = (sizing: TypstImageOptions): TypstImageOptions => (isCaptioned ? pictureSizing(sizing) : sizing)
   // A marked-up image is a self-contained SVG (base64 baked in), rendered even without a `src`.
   if (block.imageMarkup) {
      const svg = renderImageMarkupToSvg(imageBlockToMarkupSpec(block))
      // The size the author set (a width, else a display height) stays on show; an unsized image fills the width.
      const set: TypstImageOptions = block.blockWidth === undefined && block.imageHeight !== undefined
         ? { align, heightPt: block.imageHeight * PX_TO_PT }
         : { align, widthPercent: block.blockWidth ?? 100 }
      const sizing = filling ?? figureSizingIn(context.band, set, svgAspect(svg))
      return { call: figureCall(svg, context, callSizing(sizing)), sizing }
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
   if (assetPath !== null) return { call: pathImageCall(assetPath, callSizing(sizing)), sizing }
   return { call: svgImageCall(svgDrawingText(block.src) ?? plainImageToSvg(block.src, dimensions), callSizing(sizing)), sizing }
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
   const caption = figureCaption(block, context)
   const room = caption === null || context.band === undefined ? context : { ...context, band: captionedBandFit(context.band, resolvedStyle({ styles: context.styles ?? { base: 'plain' } }, 'caption')) }
   const { call, sizing } = storedImage(block, room, bindings.fit, caption !== null)
   const inner = caption === null ? sizing : pictureSizing(sizing)
   const printed = dataImageCall(context, bindings, call ?? 'none', inner) ?? call
   if (printed === null) return
   writer.syntax(alignedImage(caption === null ? `#${printed}` : captionedImage(printed, caption, sizing, call === null), sizing))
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
   const body: LeafField = { kind: 'body' }
   const firstItem: LeafField = { kind: 'item', path: [0] }
   const hasItem = (block.items ?? []).length > 0
   switch (block.type) {
      case 'p':
         writeBlankTwin(writer, context, block.id, body, '', '')
         writer.syntax(`#hide[${line}]`)
         return
      case 'h2':
      case 'h3':
      case 'h4': {
         const heading = `#heading(level: ${HEADING_LEVELS[block.type]}, outlined: false, bookmarked: false, numbering: none)[`
         writeBlankTwin(writer, context, block.id, body, heading, ']')
         writer.syntax(`#hide[${heading}${line}]${handleLabel(block)}]`)
         return
      }
      case 'callout':
         writeBlankTwin(writer, context, block.id, body, calloutOpening(block, context, undefined), ']')
         writer.syntax(`#hide[${calloutOpening(block, context, undefined)}${line}]]`)
         return
      case 'quote':
         writeBlankTwin(writer, context, block.id, body, '#quote(block: true)[', ']')
         writer.syntax(`#hide[#quote(block: true)[${line}]]`)
         return
      case 'list':
         if (hasItem) writeBlankTwin(writer, context, block.id, firstItem, `${listOpening(markerOrDefault(block.listMarker))}[`, '])')
         writer.syntax(`#hide[${listOpening(markerOrDefault(block.listMarker))}[${line}])]`)
         return
      case 'checklist':
         if (hasItem) writeBlankTwin(writer, context, block.id, firstItem, `#list(marker: [], [${CHECKBOX_UNCHECKED} `, '])')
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
   const standIn = quarantined.kind === 'stub' ? stubSource(quarantined.heightPt) : errorPanelSource(quarantined, colors)
   return writer.node(nodeId, kind, node => node.syntax(`${standIn} <${anchor}>`), { leading, anchor })
}

/** A quarantine stub: an empty block of a node's last rendered height, or of the default height when unknown. */
export function stubSource(heightPt: number | undefined): string {
   return `#block(width: 100%, height: ${heightPt === undefined ? DEFAULT_STUB_HEIGHT : `${Number(heightPt.toFixed(2))}pt`})[]`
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
export function nodeContext<Context extends BlockEmitContext>(
   context: Context, rules: TargetRules | undefined, ranges: readonly TextRange[] | undefined, color?: StyleColor, colorPath?: DataPath,
): Context {
   // The node's own color, then the data's over it, go before its rules, so a rule that applies wins.
   const own = color === undefined ? [] : [`#text(fill: ${styleColorSource(color)})[`]
   const dataColor = dataColorOpening(context.press, colorPath, templateScope(context))
   const looks = styleLookOpenings(context.press, rules?.styles, testScope(templateScope(context)), false)
   return { ...context, looks: [...(context.looks ?? []), ...own, ...(dataColor === null ? [] : [dataColor]), ...looks], ranges }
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
   const where = testScope(templateScope(context))
   const sticky = Object.hasOwn(HEADING_LEVELS, emitted.block.type)
   const justify = ownJustify(emitted.block, emitted.bindings, context.justifiedAbove === true)
   const captionBelow = captionTextOf(emitted.block) === null ? undefined : context.styles?.named?.caption?.spaceBelowPt
   const space = emitted.bindings.spaceBelowPt === undefined && captionBelow !== undefined ? { ...emitted.bindings, spaceBelowPt: captionBelow } : emitted.bindings
   const { open, close } = layoutWrapper(emitted.block, fills ? {} : space, justify, fillSpreads(context.press, rules?.styles, where), sticky, context.styles, !fills)
   const inner = nodeContext(context, rules, emitted.bindings.ranges, emitted.bindings.color, emitted.bindings.from?.color)
   const isEmpty = !readsImageFromData(emitted.block, context, emitted.bindings) && isEmptyLeaf(emitted.block, Boolean(emitted.block.src))
   const anchor = isEmpty ? blankAnchor(context, block.id) : null
   // A table printing a tree is marked in the node table as a Repeat is: its lines carry copy labels in the preview.
   const repeats = !isEmpty && context.press !== undefined && emitted.block.type === 'table' && printsTree(emitted.bindings)
   // The style goes inside the layout and outside the text looks: a container's rule and the paragraph's own color win
   // over it, and an empty paragraph holds its line at the style's size.
   const styled = emitted.bindings.styleId === undefined ? undefined : context.paragraphStyles?.get(emitted.bindings.styleId)
   return writer.node(block.id, emitted.block.type, node => {
      writeConditioned(node, visibilityTest(context.press, rules, where), conditioned => {
         conditioned.wrapped(styled === undefined ? open : `${open}#${styled}[`, styled === undefined ? close : `]${close}`, core => {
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
