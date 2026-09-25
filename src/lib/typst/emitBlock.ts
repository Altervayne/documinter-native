/*
 * One leaf to Typst, through the source writer: the leaf is a node, its text fields are leaves of the source
 * map, and everything else is syntax the emitter authors. A leaf is written as the Block the block editors
 * see, its image bytes looked up from the document's asset table. Graph, diagram and marked-up image blocks
 * embed the app's own SVG render as `#image(bytes(...), format: "svg")`; a plain raster names a compiler-held
 * asset path when the asset table is on, else embeds inline. A Typst equation is display math, written to its
 * own side file in the project layout so a stray `$` or a `set page` inside it cannot reach the rest of the
 * document; a LaTeX equation stays a visible placeholder carrying its source. The quarantine stand-ins live
 * here too, since any node, leaf or not, can be held out of a compile.
 */

// -- Type Imports --
import type { Block, InlineContent, ListItem, ListMarker } from '../../types'
import type { GraphTableCatalog } from '../graphTableData'
import type { SourceWriter } from './sourceWriter'
import type { DocumintColors } from './documintStyle'
import type { ChipResolver } from './inlineTypst'
import type { ColumnAlign, DataPath, FlowNode, NodeId, TableRowBinding } from './model/types'
import type { PressEmitter, RepeatScope } from './pressEmit'

// -- Utils Imports --
import { isOrderedMarker, markerOrDefault } from '../listMarkers'
import { DEFAULT_MATH_SCALE } from '../mathScale'
import { renderGraphToSvg, LIGHT_GRAPH_THEME, DARK_GRAPH_THEME } from '../graph'
import { renderDiagramToSvg, LIGHT_DIAGRAM_THEME, DARK_DIAGRAM_THEME } from '../diagram'
import { renderImageMarkupToSvg } from '../imageMarkup'
import { imageBlockToMarkupSpec } from '../imageMarkupBlock'
import { resolveGraphSpec } from '../graphTableData'
import { CODE_LANG_TO_TYPST } from './typstLang'
import { inlineLeafRuns, typstStringLiteral } from './inlineTypst'
import { imageDataUrlDimensions } from './imageDimensions'
import { typstRgb } from './documintStyle'
import { rowNumberArray } from './model/dataPath'
import { rowBindingAt } from './model/pressScope'
import { repeatScope } from './pressEmit'

// #############
// # CONSTANTS #
// #############

// A CSS pixel is 1/96 inch and a Typst point is 1/72 inch, so a px length in pt is px * 72 / 96.
const PX_TO_PT = 0.75

// A plain raster with no readable header falls back to this aspect at the requested height, or full
// width when no height is set, so a figure never collapses to nothing.
const DEFAULT_IMAGE_WIDTH = 16
const DEFAULT_IMAGE_HEIGHT = 10

const EMPTY_TABLE_CATALOG: GraphTableCatalog = new Map()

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
const DEFAULT_STUB_HEIGHT = '2.5em'

const WARNING_SIGN = String.fromCodePoint(0x26A0)

// Characters a Typst label literal accepts: identifier characters plus `-`, `:` and `.`.
const LABEL_LITERAL = /^[\p{ID_Continue}\-:.]+$/u

// A node id used verbatim in a side-file path; anything else is spelled out in hex.
const PATH_SAFE_ID = /^[A-Za-z0-9-]+$/

// #########
// # TYPES #
// #########

export type TypstAssetMode = 'inline' | 'table'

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
   /** Absent for a document without a Press: its chips print nothing, its conditions and repeats are left out. */
   press?:        PressEmitter
}

/** A leaf's data bindings, which the Block form of a leaf leaves behind. */
export interface LeafBindings {
   showWhen?:    DataPath
   rowBindings?: readonly TableRowBinding[]
   columnAlign?: readonly ColumnAlign[]
}

/** Sizing and placement for an embedded image. `heightPt` wins over `widthPercent` when both are given (a raster
 *  with an explicit display height); `align` wraps the image in an `#align(...)`. */
interface TypstImageOptions {
   align?:        'left' | 'center' | 'right'
   widthPercent?: number
   heightPt?:     number
}

// ###########
// # HELPERS #
// ###########

/** The label a quarantine stand-in carries, so the click map still finds a box for it. The `blk-` prefix keeps it
 *  apart from user `<handle>` anchors. */
export function anchorLabel(blockId: string): string {
   return `blk-${blockId}`
}

/** How the chips of a leaf print where `scope` is the repeat in force; undefined without a data layer. */
export function chipsAt(context: BlockEmitContext, scope: RepeatScope | null): ChipResolver | undefined {
   const press = context.press
   return press === undefined ? undefined : path => press.chip(path, scope)
}

/** Writes what `build` writes inside "shown when present" for `path`: a newline or a closing bracket always
 *  follows the node, never a space, so a later `else` can never attach to it. Without a condition, or without a
 *  data layer to test it, the node is written as it is. */
export function writeConditioned(
   writer:  SourceWriter,
   context: BlockEmitContext,
   path:    DataPath | undefined,
   build:   (writer: SourceWriter) => void,
): void {
   if (path === undefined || context.press === undefined) {
      build(writer)
      return
   }
   writer.wrapped(`#if ${context.press.condition(path, null)} [`, ']', build)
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

function imageSizeArgument(options?: TypstImageOptions): string {
   if (options?.heightPt !== undefined)     return `, height: ${options.heightPt}pt`
   if (options?.widthPercent !== undefined) return `, width: ${options.widthPercent}%`
   return ''
}

function alignedImage(image: string, options?: TypstImageOptions): string {
   return options?.align ? `#align(${options.align})[${image}]` : image
}

/** An SVG string as a Typst `#image(bytes(...), format: "svg")`, sized and optionally aligned. The SVG rides a
 *  Typst string literal, so its own quotes survive intact. */
function typstImageFromSvg(svg: string, options?: TypstImageOptions): string {
   const retargeted = svg.split(SVG_SYSTEM_FONT_STACK).join(SVG_EMBED_FONT_STACK)
   return alignedImage(`#image(bytes(${typstStringLiteral(retargeted)}), format: "svg"${imageSizeArgument(options)})`, options)
}

/** An image read from a file under `path`; its format comes from the path's extension. */
function typstImageFromPath(path: string, options?: TypstImageOptions): string {
   return alignedImage(`#image(${typstStringLiteral(path)}${imageSizeArgument(options)})`, options)
}

/** A rendered figure: a file of its own when the context names one for its SVG, else embedded in the source. */
function typstFigure(svg: string, context: BlockEmitContext, options?: TypstImageOptions): string {
   const retargeted = svg.split(SVG_SYSTEM_FONT_STACK).join(SVG_EMBED_FONT_STACK)
   const path = context.figurePathFor?.(retargeted) ?? null
   return path === null ? typstImageFromSvg(retargeted, options) : typstImageFromPath(path, options)
}

/** A base64 raster in a minimal SVG whose `<image>` fills the viewBox, so a plain image embeds through the same
 *  path as the SVG-native blocks (Typst has no base64 decoder). */
function plainImageToSvg(dataUrl: string, dimensions: { width: number; height: number } | null): string {
   const width  = dimensions?.width  ?? DEFAULT_IMAGE_WIDTH
   const height = dimensions?.height ?? DEFAULT_IMAGE_HEIGHT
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
 *  width under 100%. Absent fields add no wrapper. */
function layoutWrapper(block: Block): { open: string; close: string } {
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
   return { open: openings.join(''), close: ']'.repeat(openings.length) }
}

// #########
// # LISTS #
// #########

function writeList(
   writer:  SourceWriter,
   blockId: string,
   items:   ListItem[],
   marker:  ListMarker,
   path:    readonly number[],
   chips:   ChipResolver | undefined,
): void {
   writer.syntax(isOrderedMarker(marker)
      ? `#enum(numbering: ${typstStringLiteral(ORDERED_NUMBERING[marker])}, `
      : `#list(marker: ${UNORDERED_MARKER_CONTENT[marker]}, `)
   items.forEach((item, index) => {
      const itemPath = [...path, index]
      writer.syntax(index === 0 ? '[' : ', [')
      writer.leaf(blockId, { kind: 'item', path: itemPath }, inlineLeafRuns(item.richText, chips))
      if (item.children.length > 0) {
         writer.syntax(' ')
         writeList(writer, blockId, item.children, markerOrDefault(item.childMarker), itemPath, chips)
      }
      writer.syntax(']')
   })
   writer.syntax(')')
}

/** A checklist level, marker-less: the checked or unchecked box is the marker. */
function writeChecklist(writer: SourceWriter, blockId: string, items: ListItem[], path: readonly number[], chips: ChipResolver | undefined): void {
   writer.syntax('#list(marker: [], ')
   items.forEach((item, index) => {
      const itemPath = [...path, index]
      writer.syntax(`${index === 0 ? '' : ', '}[${item.checked ? CHECKBOX_CHECKED : CHECKBOX_UNCHECKED} `)
      writer.leaf(blockId, { kind: 'item', path: itemPath }, inlineLeafRuns(item.richText, chips))
      if (item.children.length > 0) {
         writer.syntax(' ')
         writeChecklist(writer, blockId, item.children, itemPath, chips)
      }
      writer.syntax(']')
   })
   writer.syntax(')')
}

// ##########
// # TABLES #
// ##########

/** Whether a row range holds the row number of the array it repeats over, so the repeat numbers its items. */
function rangeNumbersItems(rows: readonly InlineContent[][], binding: TableRowBinding, array: DataPath): boolean {
   return rows
      .slice(binding.row, binding.row + (binding.rowCount ?? 1))
      .some(row => row.some(cell => cell.some(run => run.field !== undefined && rowNumberArray(run.field) === array)))
}

/** The opening of a bound row range, spread into the table's cells: a loop over the array, an "if present"
 *  test, or both. The cells follow as one array, which the loop joins across items. */
function boundRangeOpening(binding: TableRowBinding, scope: RepeatScope | null, numbered: boolean, press: PressEmitter): { open: string; close: string } {
   let open = '..'
   let close = ''
   if (scope !== null) {
      const names = numbered ? `(${scope.number}, ${scope.item})` : scope.item
      open += `for ${names} in rows(${typstStringLiteral(scope.array)})${numbered ? '.enumerate(start: 1)' : ''} {`
      close = '}'
   }
   if (binding.showWhen !== undefined) {
      open += `${scope === null ? '' : ' '}if ${press.condition(binding.showWhen, scope)} {`
      close = scope === null ? '}' : '} }'
   }
   return { open: `${open}(`, close: `\n  )${close}` }
}

/** One body cell: its leaf inside `[...]`. A repeated cell never breaks across pages, so an item and its detail
 *  line always print on the same page. */
function writeBodyCell(writer: SourceWriter, blockId: string, row: number, column: number, cell: InlineContent, chips: ChipResolver | undefined, repeated: boolean): void {
   writer.syntax(repeated ? 'table.cell(breakable: false)[' : '[')
   writer.leaf(blockId, { kind: 'cell', row, column, header: false }, inlineLeafRuns(cell, chips))
   writer.syntax(']')
}

/** A table: its column alignment, its header (which repeats on every page), then its body rows. A row range
 *  bound to the data is spread into the cells, once per item of its array and / or only when its value is
 *  present; its cells are written once, as the template every printed item comes from. */
function writeTable(writer: SourceWriter, block: Block, context: BlockEmitContext, bindings: LeafBindings): void {
   const headers = block.richHeaders ?? []
   const rows    = block.richRows ?? []
   const columnCount = headers.length > 0 ? headers.length : rows.reduce((max, row) => Math.max(max, row.length), 0)
   if (columnCount === 0) return
   writer.syntax(`#table(\n  columns: ${columnCount}`)
   const align = bindings.columnAlign ?? []
   if (align.some(entry => entry !== 'left')) {
      const tracks = Array.from({ length: columnCount }, (_, column) => align[column] ?? 'left')
      writer.syntax(`,\n  align: (${tracks.join(', ')}${columnCount === 1 ? ',' : ''})`)
   }
   const rootChips = chipsAt(context, null)
   if (headers.length > 0) {
      writer.syntax(',\n  table.header(')
      headers.forEach((header, column) => {
         writer.syntax(column === 0 ? '[' : ', [')
         writer.leaf(block.id, { kind: 'cell', row: 0, column, header: true }, inlineLeafRuns(header, rootChips))
         writer.syntax(']')
      })
      writer.syntax(')')
   }
   const press = context.press
   let rowIndex = 0
   while (rowIndex < rows.length) {
      const binding = press === undefined ? null : rowBindingAt(bindings.rowBindings, rowIndex)
      if (press === undefined || binding === null || binding.row !== rowIndex) {
         writer.syntax(',\n  ')
         for (let column = 0; column < columnCount; column += 1) {
            if (column > 0) writer.syntax(', ')
            writeBodyCell(writer, block.id, rowIndex, column, rows[rowIndex][column] ?? [], rootChips, false)
         }
         rowIndex += 1
         continue
      }
      const scope = binding.repeat === undefined ? null : repeatScope(binding.repeat)
      const { open, close } = boundRangeOpening(binding, scope, scope !== null && rangeNumbersItems(rows, binding, scope.array), press)
      const chips = chipsAt(context, scope)
      const end = Math.min(rows.length, binding.row + (binding.rowCount ?? 1))
      writer.syntax(`,\n  ${open}`)
      for (; rowIndex < end; rowIndex += 1) {
         for (let column = 0; column < columnCount; column += 1) {
            writer.syntax('\n    ')
            writeBodyCell(writer, block.id, rowIndex, column, rows[rowIndex][column] ?? [], chips, scope !== null)
            writer.syntax(',')
         }
      }
      writer.syntax(close)
   }
   writer.syntax(',\n)')
}

// ########
// # CORE #
// ########

/** A block's source before its layout wrapper. Writes nothing for a block with nothing to show. */
function writeCore(writer: SourceWriter, block: Block, context: BlockEmitContext, bindings: LeafBindings): void {
   const chips = chipsAt(context, null)
   switch (block.type) {
      case 'p':
         writer.leaf(block.id, { kind: 'body' }, inlineLeafRuns(block.richText, chips))
         return

      case 'h2':
      case 'h3':
      case 'h4':
         writer.syntax(block.type === 'h2' ? '= ' : block.type === 'h3' ? '== ' : '=== ')
         writer.leaf(block.id, { kind: 'body' }, inlineLeafRuns(block.richText, chips))
         writer.syntax(handleLabel(block))
         return

      case 'callout': {
         let fill:        string
         let borderColor: string
         if (block.calloutColor) {
            borderColor = typstRgb(block.calloutColor)
            // The HTML export tints a custom-colored callout at 12% over the page surface; mirrored in sRGB.
            fill = `color.mix((${typstRgb(block.calloutColor)}, 12%), (${typstRgb(context.colors.pageFill)}, 88%), space: rgb)`
         } else {
            const style = block.style ?? 'info'
            fill        = typstRgb(context.colors.callout[style].bg)
            borderColor = typstRgb(context.colors.callout[style].border)
         }
         writer.syntax(`#block(fill: ${fill}, stroke: (left: 3pt + ${borderColor}), inset: (x: 1em, y: 0.75em), radius: 6pt, width: 100%)[`)
         writer.leaf(block.id, { kind: 'body' }, inlineLeafRuns(block.richText, chips))
         writer.syntax(']')
         return
      }

      case 'code': {
         const langTag  = CODE_LANG_TO_TYPST[block.lang ?? 'windev']
         const langPart = langTag === null ? 'none' : typstStringLiteral(langTag)
         writer.syntax(`#raw(block: true, lang: ${langPart}, ${typstStringLiteral(block.code ?? '')})`)
         return
      }

      case 'list': {
         const items = block.items ?? []
         if (items.length > 0) writeList(writer, block.id, items, markerOrDefault(block.listMarker), [], chips)
         return
      }

      case 'checklist': {
         const items = block.items ?? []
         if (items.length > 0) writeChecklist(writer, block.id, items, [], chips)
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
         writer.syntax(typstFigure(renderGraphToSvg(renderSpec, graphTheme), context, { align: block.align, widthPercent: block.blockWidth ?? 100 }))
         return
      }

      case 'diagram': {
         if (!block.diagram) return
         const diagramTheme = context.docTheme === 'dark' ? DARK_DIAGRAM_THEME : LIGHT_DIAGRAM_THEME
         writer.syntax(typstFigure(renderDiagramToSvg(block.diagram, diagramTheme), context, { align: block.align, widthPercent: block.blockWidth ?? 100 }))
         return
      }

      case 'image':
         writeImage(writer, block, context)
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

function writeImage(writer: SourceWriter, block: Block, context: BlockEmitContext): void {
   const align = block.align ?? 'center'
   // A marked-up image is a self-contained SVG (base64 baked in), rendered even without a `src`.
   if (block.imageMarkup) {
      const svg = renderImageMarkupToSvg(imageBlockToMarkupSpec(block))
      writer.syntax(typstFigure(svg, context, { align, widthPercent: block.blockWidth ?? 100 }))
      return
   }
   // A .mint reopen drops the base64 pixels; there is nothing to embed.
   if (!block.src) return
   // An explicit width wins; else a display height maps to a Typst image height; else the image fills the width.
   let sizing: TypstImageOptions
   if (block.blockWidth !== undefined) {
      sizing = { align, widthPercent: block.blockWidth }
   } else if (block.imageHeight !== undefined) {
      sizing = { align, heightPt: block.imageHeight * PX_TO_PT }
   } else {
      sizing = { align, widthPercent: 100 }
   }
   const assetPath = context.assetMode === 'table' ? context.assetPathFor?.(block.src) ?? null : null
   writer.syntax(assetPath !== null
      ? typstImageFromPath(assetPath, sizing)
      : typstImageFromSvg(plainImageToSvg(block.src, imageDataUrlDimensions(block.src)), sizing))
}

// ##############
// # PUBLIC API #
// ##############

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
   const { open, close } = layoutWrapper(emitted.block)
   return writer.node(block.id, emitted.block.type, node => {
      writeConditioned(node, context, emitted.bindings.showWhen, conditioned => {
         conditioned.wrapped(open, close, core => writeCore(core, emitted.block, context, emitted.bindings))
      })
   }, { leading })
}

/** A visible box for an image leaf whose bytes are missing from the document, so it never vanishes silently. */
export function writeMissingImage(writer: SourceWriter, nodeId: NodeId, label: string, leading?: string): boolean {
   return writer.node(nodeId, 'image', node => {
      node.syntax(`#block(width: 100%, stroke: 1pt + gray, inset: 6pt, radius: 3pt)[#text(fill: gray, ${typstStringLiteral(label)})]`)
   }, { leading })
}
