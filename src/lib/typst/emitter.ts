/*
 * The pure Documinter-to-Typst emitter: a document model in, a .typ source string out. One-way and
 * deterministic, mirroring the traversal of documentToMarkdown / serializeBlock. Graph, diagram and
 * image blocks embed the app's own SVG renderers' output as a Typst `#image(bytes(...), format: "svg")`,
 * so a .typ export shows the same figures the HTML / PDF export does. In the asset table mode a plain
 * raster instead names a file the compiler already holds (`#image("/assets/...")`), which keeps its bytes
 * out of a source that is rebuilt on every keystroke. A math block is bilingual: a Typst
 * equation emits native display math, while a LaTeX equation stays a visible placeholder that preserves
 * its source (no automatic, lossy LaTeX-to-Typst conversion). No DOM, no framework.
 */

import type { Block, CalloutStyle, DocMeta, ListItem, ListMarker, MetaField, Section } from '../../types'
import { DEFAULT_A4_MARGINS, type DocFormat } from '../format'
import { isOrderedMarker, markerOrDefault } from '../listMarkers'
import { DEFAULT_MATH_SCALE } from '../mathScale'
import { renderGraphToSvg, LIGHT_GRAPH_THEME, DARK_GRAPH_THEME } from '../graph'
import { renderDiagramToSvg, LIGHT_DIAGRAM_THEME, DARK_DIAGRAM_THEME } from '../diagram'
import { renderImageMarkupToSvg } from '../imageMarkup'
import { imageBlockToMarkupSpec } from '../imageMarkupBlock'
import { collectTableSources, resolveGraphSpec } from '../graphTableData'
import type { GraphTableCatalog } from '../graphTableData'
import { CODE_LANG_TO_TYPST } from './typstLang'
import { escapeTypst, inlineContentToTypst, typstStringLiteral } from './inlineTypst'
import { imageDataUrlDimensions } from './imageDimensions'

// #############
// # CONSTANTS #
// #############

const DEFAULT_ACCENT = '#2dcea8'

// A CSS pixel is 1/96 inch and a Typst point is 1/72 inch, so a px length in pt is px * 72 / 96.
// Applied when mapping a block's `imageHeight` (stored in px) to a Typst `#image` height.
const PX_TO_PT = 0.75

// A plain raster with no readable header falls back to this aspect at the requested height, or full
// width when no height is set, so a figure never collapses to nothing.
const DEFAULT_IMAGE_WIDTH = 16
const DEFAULT_IMAGE_HEIGHT = 10

// Shared empty catalog for the no-tables path, so an unlinked graph renders without allocating a Map.
const EMPTY_TABLE_CATALOG: GraphTableCatalog = new Map()

// The graph / diagram / image-markup renderers bake a system font stack into their SVG text. Typst
// rasterizes an embedded SVG through resvg, which resolves fonts against the bundled book (Inter,
// JetBrains Mono); a system family only renders via fallback, with inconsistent metrics. Retargeting the
// stack to Inter makes a figure's text render reliably and match the document body.
const SVG_SYSTEM_FONT_STACK = "system-ui, -apple-system, 'Segoe UI', sans-serif"
const SVG_EMBED_FONT_STACK  = 'Inter, sans-serif'

/** The subset of the Documinter document theme the emitter needs, matching the HTML / PDF export
 *  (lib/export.ts getColors): the page fill, body + heading text, and the four callout tints. Keeping
 *  the values identical is what makes a `.typ` export look like the same document. */
interface DocumintColors {
   pageFill:  string
   text:      string
   heading:   string
   textMuted: string
   border:    string
   callout:   Record<CalloutStyle, { bg: string; border: string }>
}

const LIGHT_COLORS: DocumintColors = {
   pageFill:  '#ffffff',
   text:      '#374151',
   heading:   '#111827',
   textMuted: '#6b7280',
   border:    '#e5e7eb',
   callout: {
      info:    { bg: '#eff6ff', border: '#2563eb' },
      valid:   { bg: '#f0fdf4', border: '#16a34a' },
      warning: { bg: '#fffbeb', border: '#d97706' },
      danger:  { bg: '#fff1f2', border: '#e11d48' },
   },
}

const DARK_COLORS: DocumintColors = {
   pageFill:  '#161b22',
   text:      '#c9d1d9',
   heading:   '#e6edf3',
   textMuted: '#8b949e',
   border:    '#30363d',
   callout: {
      info:    { bg: '#051d40', border: '#388bfd' },
      valid:   { bg: '#031a12', border: '#3fb950' },
      warning: { bg: '#2a1700', border: '#d29922' },
      danger:  { bg: '#1f0a0a', border: '#f85149' },
   },
}

/** The document colors for a theme; the light table is the default (an absent theme is light). */
function resolveColors(theme: 'light' | 'dark' | undefined): DocumintColors {
   return theme === 'dark' ? DARK_COLORS : LIGHT_COLORS
}

/** The page fill the emitted document sets for a theme, which a page shows before its image arrives. */
export function typstPageFill(theme: 'light' | 'dark'): string {
   return resolveColors(theme).pageFill
}

/** The Documint heading identity as Typst show rules, mirroring the HTML export's h2 / h3 / h4: a section
 *  (level 1) gets an accent left bar plus a bottom rule and carries its number in the text; an h3 (level 2)
 *  is a medium heading; an h4 (level 3) is a small uppercase muted label. Reads the `accent` binding the
 *  preamble declares. */
function documintHeadingRules(colors: DocumintColors): string[] {
   const heading = `rgb(${typstStringLiteral(colors.heading)})`
   const muted   = `rgb(${typstStringLiteral(colors.textMuted)})`
   const border  = `rgb(${typstStringLiteral(colors.border)})`
   // Weak `v()` spacing brackets each heading so the gap survives regardless of block-spacing defaults; a
   // heading is otherwise flush against the block that follows it. Values track the HTML export's margins.
   return [
      `#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + ${border}))[#text(size: 1.2em, weight: 600, fill: ${heading})[#it.body]]#v(1em, weak: true)]`,
      `#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: ${heading})[#it.body]]#v(0.6em, weak: true)]`,
      `#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: ${muted}, tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]`,
   ]
}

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

// Bullet / box glyphs built from code points, so the source stays ASCII while the emitted .typ carries
// the real characters.
const BULLET       = String.fromCodePoint(0x2022)   // bullet
const WHITE_BULLET = String.fromCodePoint(0x25E6)   // white bullet
const SMALL_SQUARE = String.fromCodePoint(0x25AA)   // black small square
const RIGHT_ARROW  = String.fromCodePoint(0x2192)   // rightwards arrow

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

const CHECKBOX_CHECKED   = String.fromCodePoint(0x2611)   // ballot box with check
const CHECKBOX_UNCHECKED = String.fromCodePoint(0x2610)   // ballot box

// ###########
// # OPTIONS #
// ###########

/** Presentation inputs for the emitter, all optional. They ride the same seams as docTheme / docAccent /
 *  format and shape only the preamble; the block flow is identical regardless. */
export interface TypstEmitOptions {
   format?:    DocFormat
   docTheme?:  'light' | 'dark'
   docAccent?: string
   /** The accent bar across the top of every page, the Documint document identity. Default true; a
    *  future native Typst document, which the user styles freely, can turn it off. */
   topAccentLine?: boolean
   /** Editor-only: wrap each block in a labeled Typst block (`<blk-{id}>`) so the compiled layout carries
    *  a click-map tying a rendered region back to its model block. Never set for a portable `.typ` export,
    *  which must stay clean. Default off. */
   instrument?: boolean
   /** Editor-only, read only when instrumenting: blocks held out of the flow because they fail to compile,
    *  keyed by block id, each emitted as its stand-in under its own label. */
   quarantine?: ReadonlyMap<string, QuarantinedBlock>
   /** How a plain raster image carries its bytes. 'inline' (the default) embeds them in the source, so the
    *  `.typ` stands alone; 'table' names the path `assetPathFor` gives it, for a compiler that holds the bytes. */
   assetMode?: TypstAssetMode
   /** Read in 'table' mode: the path the compiler holds an image data URL under, or null to embed it inline. */
   assetPathFor?: (dataUrl: string) => string | null
}

export type TypstAssetMode = 'inline' | 'table'

/** What stands in for a quarantined block: an empty block of its last rendered height (`heightPt`, a default
 *  height when unknown), an earlier version of the block that compiled, or a panel showing its error. */
export type QuarantinedBlock =
   | { kind: 'stub'; heightPt?: number }
   | { kind: 'lastGood'; block: Block }
   | ({ kind: 'errorPanel' } & QuarantineErrorPanel)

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

/** Render context threaded through a block traversal, supplying what the figure blocks need beyond a
 *  block's own fields: the theme a graph / diagram bakes its colors for, and the document-wide table
 *  catalog a linked graph resolves against. Absent (a bare `blockToTypst` call) means light theme and
 *  no linked tables. */
export interface BlockEmitContext {
   docTheme?: 'light' | 'dark'
   tables?:   GraphTableCatalog
   /** Editor-only: wrap each emitted block in a labeled block for the click-map (see TypstEmitOptions). */
   instrument?: boolean
   /** Editor-only: the quarantined blocks' stand-ins (see TypstEmitOptions). */
   quarantine?: ReadonlyMap<string, QuarantinedBlock>
   /** The raster image carriage and its path resolver (see TypstEmitOptions). */
   assetMode?:    TypstAssetMode
   assetPathFor?: (dataUrl: string) => string | null
}

// A stub with no known height keeps roughly one line of body text open.
const DEFAULT_STUB_HEIGHT = '2.5em'

const WARNING_SIGN = String.fromCodePoint(0x26A0)   // warning sign

/** Wrap a block's Typst in a labeled block so the compiled layout carries a group the introspection
 *  frame-walk can match back to the model block. The `blk-` prefix keeps a letter-leading, valid Typst
 *  label namespaced away from user `<handle>` anchors. Editor-only; never in a portable export. */
function instrumentedBlock(blockTypst: string, id: string): string {
   return `#block[${blockTypst}] <blk-${id}>`
}

/** One block of the instrumented flow: labeled, or swapped for its quarantine stand-in. A stub or an error
 *  panel keeps the block's label, so the click-map still yields the block's region. Empty when the block
 *  emits nothing. */
function instrumentedFlowBlock(block: Block, colors: DocumintColors, context: BlockEmitContext): string {
   const quarantined = context.quarantine?.get(block.id)
   if (quarantined?.kind === 'stub') {
      const height = quarantined.heightPt === undefined ? DEFAULT_STUB_HEIGHT : `${Number(quarantined.heightPt.toFixed(2))}pt`
      return `#block(width: 100%, height: ${height})[] <blk-${block.id}>`
   }
   if (quarantined?.kind === 'errorPanel') return `${errorPanelToTypst(quarantined, colors)} <blk-${block.id}>`
   const emitted = quarantined?.kind === 'lastGood' ? quarantined.block : block
   const serialized = blockToTypst(emitted, colors, context)
   return serialized.length === 0 ? '' : instrumentedBlock(serialized, block.id)
}

/** A quarantined block's error panel, tinted like a danger callout and as tall as its text. Each line is its
 *  own paragraph and every string rides a Typst string literal, so no compiler message can break the source. */
function errorPanelToTypst(panel: QuarantineErrorPanel, colors: DocumintColors): string {
   const accent = `rgb(${typstStringLiteral(colors.callout.danger.border)})`
   const fill   = `rgb(${typstStringLiteral(colors.callout.danger.bg)})`
   const text   = `rgb(${typstStringLiteral(colors.text)})`
   const muted  = `rgb(${typstStringLiteral(colors.textMuted)})`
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

// ####################
// # PRIVATE HELPERS #
// ####################

/** The `#set page` rule for a format: a4-portrait / a4-landscape get an A4 sheet with real mm margins
 *  (landscape flipped); the infinite canvas gets an auto-sized page with a plain margin. Both carry the
 *  theme page fill and, when `topAccentLine`, the accent bar at the very top edge (the `accent` binding
 *  the preamble declares just above this rule). */
function pageSetup(format: DocFormat | undefined, pageFill: string, topAccentLine: boolean): string {
   const kind = format?.kind ?? 'infinite'
   const fillPart = `fill: rgb(${typstStringLiteral(pageFill)})`
   const backgroundPart = topAccentLine
      ? ', background: place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))'
      : ''
   if (kind === 'infinite') {
      return `#set page(width: auto, height: auto, margin: 2cm, ${fillPart}${backgroundPart})`
   }
   const margins = format?.margins ?? DEFAULT_A4_MARGINS
   const marginExpr = `(top: ${margins.top}mm, right: ${margins.right}mm, bottom: ${margins.bottom}mm, left: ${margins.left}mm)`
   const flipped = kind === 'a4-landscape' ? ', flipped: true' : ''
   return `#set page(paper: "a4", margin: ${marginExpr}, ${fillPart}${backgroundPart}${flipped})`
}

/** A meta field as a colored line: an optional bold `label:` prefix (dropped when showLabel is false or
 *  the label is blank) then the value. 'accent' uses the preamble's accent binding, a hex its own rgb,
 *  anything else the muted default. */
function metaFieldToTypst(field: MetaField): string {
   const showLabel = field.showLabel !== false && field.label.trim() !== ''
   const labelPart = showLabel ? `*${escapeTypst(field.label)}:* ` : ''
   const line = `${labelPart}${escapeTypst(field.value)}`
   if (field.color === 'accent')                return `#text(fill: accent)[${line}]`
   if (field.color && field.color.startsWith('#')) return `#text(fill: rgb(${typstStringLiteral(field.color)}))[${line}]`
   return `#text(fill: gray)[${line}]`
}

/** A visible placeholder for a block type Typst cannot yet render, carrying a line comment and a boxed
 *  note. `preserved`, when given, is extra Typst appended inside the box so no source is lost. */
function deferredPlaceholder(kind: Block['type'], label: string, preserved?: string): string {
   const comment = `// documinter: ${kind} block - not yet exported`
   const inner = preserved !== undefined
      ? `#text(fill: gray)[${label} - not yet exported]\n  ${preserved}`
      : `#text(fill: gray)[${label} - not yet exported]`
   return `${comment}\n#block(stroke: 1pt + gray, inset: 6pt, radius: 3pt)[${inner}]`
}

/** Sizing and placement for an embedded SVG. `heightPt` wins over `widthPercent` when both are given
 *  (a raster with an explicit display height); `align` wraps the image in an `#align(...)`. */
interface TypstImageOptions {
   align?:        'left' | 'center' | 'right'
   widthPercent?: number
   heightPt?:     number
}

/** The `, height: ..` or `, width: ..` argument of an `#image` call, empty when neither is set. */
function imageSizeArgument(options?: TypstImageOptions): string {
   if (options?.heightPt !== undefined)     return `, height: ${options.heightPt}pt`
   if (options?.widthPercent !== undefined) return `, width: ${options.widthPercent}%`
   return ''
}

function alignedImage(image: string, options?: TypstImageOptions): string {
   return options?.align ? `#align(${options.align})[${image}]` : image
}

/** Embed an SVG string as a Typst `#image(bytes(...), format: "svg")`, sized and optionally aligned.
 *  The SVG rides a Typst string literal, so its own quotes survive intact. */
function typstImageFromSvg(svg: string, options?: TypstImageOptions): string {
   const retargeted = svg.split(SVG_SYSTEM_FONT_STACK).join(SVG_EMBED_FONT_STACK)
   return alignedImage(`#image(bytes(${typstStringLiteral(retargeted)}), format: "svg"${imageSizeArgument(options)})`, options)
}

/** A raster the compiler holds under `path`, sized and optionally aligned like an embedded one. Its format
 *  comes from the path's extension. */
function typstImageFromPath(path: string, options?: TypstImageOptions): string {
   return alignedImage(`#image(${typstStringLiteral(path)}${imageSizeArgument(options)})`, options)
}

/** Wrap a base64 raster in a minimal SVG whose `<image>` fills the viewBox, so a plain image embeds
 *  through the same `#image(bytes(...), format: "svg")` path as the SVG-native blocks. Dimensions are
 *  the intrinsic size when readable, else the default fallback aspect. */
function plainImageToSvg(dataUrl: string, dimensions: { width: number; height: number } | null): string {
   const width  = dimensions?.width  ?? DEFAULT_IMAGE_WIDTH
   const height = dimensions?.height ?? DEFAULT_IMAGE_HEIGHT
   return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><image href="${dataUrl}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none"/></svg>`
}

/** One list item to a Typst content cell: its inline text, then its nested sub-list (under the item's
 *  childMarker) inlined into the same cell so the nesting survives. */
function listItemToTypst(item: ListItem): string {
   let content = inlineContentToTypst(item.richText)
   if (item.children.length > 0) {
      content += ` ${listToTypst(item.children, markerOrDefault(item.childMarker))}`
   }
   return `[${content}]`
}

/** A list level to `#enum` (ordered markers) or `#list` (unordered), recursing through children. */
function listToTypst(items: ListItem[], marker: ListMarker): string {
   const cells = items.map(listItemToTypst).join(', ')
   if (isOrderedMarker(marker)) {
      return `#enum(numbering: ${typstStringLiteral(ORDERED_NUMBERING[marker])}, ${cells})`
   }
   return `#list(marker: ${UNORDERED_MARKER_CONTENT[marker]}, ${cells})`
}

/** One checklist item to a content cell: a checked / unchecked box, the inline text, then any nested
 *  sub-checklist. Rendered marker-less (the box IS the marker). */
function checklistItemToTypst(item: ListItem): string {
   const box = item.checked ? CHECKBOX_CHECKED : CHECKBOX_UNCHECKED
   let content = `${box} ${inlineContentToTypst(item.richText)}`
   if (item.children.length > 0) {
      content += ` ${checklistToTypst(item.children)}`
   }
   return `[${content}]`
}

function checklistToTypst(items: ListItem[]): string {
   const cells = items.map(checklistItemToTypst).join(', ')
   return `#list(marker: [], ${cells})`
}

// Figure blocks embed an SVG whose own `#image(width: ..)` + `#align(..)` carry the block's width and
// alignment (handled in their block cases), so the general layout wrapper only adds their spacing. Every
// other block type takes width and alignment from the wrapper.
const FIGURE_TYPES: ReadonlySet<string> = new Set(['image', 'graph', 'diagram'])

/** Wrap a block's core Typst with its layout fields: width (a `#block(width: ..)` for a non-figure), a
 *  `#align(..)` for a non-figure, and above/below spacing (a `#block(above:.., below:..)`, any block).
 *  Absent fields add no wrapper, so an untouched block emits exactly as before. Empty core stays empty. */
function applyBlockLayout(core: string, block: Block): string {
   if (core.length === 0) return ''
   let out = core

   if (!FIGURE_TYPES.has(block.type)) {
      if (block.blockWidth !== undefined && block.blockWidth < 100) {
         out = `#block(width: ${block.blockWidth}%)[${out}]`
      }
      if (block.align !== undefined) {
         out = `#align(${block.align})[${out}]`
      }
   }

   const spacingArgs: string[] = []
   if (block.spaceAbove !== undefined) spacingArgs.push(`above: ${block.spaceAbove}em`)
   if (block.spaceBelow !== undefined) spacingArgs.push(`below: ${block.spaceBelow}em`)
   if (spacingArgs.length > 0) {
      out = `#block(${spacingArgs.join(', ')})[${out}]`
   }

   return out
}

// ##############
// # PUBLIC API #
// ##############

/** One block to Typst source, in the given theme colors (the callout reads them). Self-recurses through
 *  a container's columns. Graph / diagram / image blocks embed their SVG render via `context` (theme +
 *  table catalog); a Typst math block emits native `$ ... $` display math, a LaTeX one a placeholder
 *  carrying its raw LaTeX. An absent `context` renders
 *  figures in the light theme with no linked tables. An h3/h4 handle becomes a trailing Typst label;
 *  other handles are not carried. */
export function blockToTypst(block: Block, colors: DocumintColors = LIGHT_COLORS, context?: BlockEmitContext): string {
   return applyBlockLayout(coreBlockToTypst(block, colors, context), block)
}

/** A block's core Typst, before its layout wrapper (width / align / spacing). The container case recurses
 *  through `blockToTypst`, so a nested child gets its own layout applied. */
function coreBlockToTypst(block: Block, colors: DocumintColors, context?: BlockEmitContext): string {
   switch (block.type) {
      case 'p':
         return inlineContentToTypst(block.richText)

      case 'h3': {
         const label = block.handle ? ` <${block.handle}>` : ''
         return `== ${inlineContentToTypst(block.richText)}${label}`
      }

      case 'h4': {
         const label = block.handle ? ` <${block.handle}>` : ''
         return `=== ${inlineContentToTypst(block.richText)}${label}`
      }

      case 'callout': {
         let fill:        string
         let borderColor: string
         if (block.calloutColor) {
            borderColor = `rgb(${typstStringLiteral(block.calloutColor)})`
            // The HTML export tints a custom-colored callout at 12% over the page surface; mirror it in
            // sRGB so the two exports match.
            fill = `color.mix((rgb(${typstStringLiteral(block.calloutColor)}), 12%), (rgb(${typstStringLiteral(colors.pageFill)}), 88%), space: rgb)`
         } else {
            const style = block.style ?? 'info'
            fill        = `rgb(${typstStringLiteral(colors.callout[style].bg)})`
            borderColor = `rgb(${typstStringLiteral(colors.callout[style].border)})`
         }
         const inline = inlineContentToTypst(block.richText)
         return `#block(fill: ${fill}, stroke: (left: 3pt + ${borderColor}), inset: (x: 1em, y: 0.75em), radius: 6pt, width: 100%)[${inline}]`
      }

      case 'code': {
         const langTag  = CODE_LANG_TO_TYPST[block.lang ?? 'windev']
         const langPart = langTag === null ? 'none' : typstStringLiteral(langTag)
         return `#raw(block: true, lang: ${langPart}, ${typstStringLiteral(block.code ?? '')})`
      }

      case 'list': {
         const items = block.items ?? []
         if (items.length === 0) return ''
         return listToTypst(items, markerOrDefault(block.listMarker))
      }

      case 'checklist': {
         const items = block.items ?? []
         if (items.length === 0) return ''
         return checklistToTypst(items)
      }

      case 'table': {
         const headers = block.richHeaders ?? []
         const rows    = block.richRows ?? []
         const columnCount = headers.length > 0
            ? headers.length
            : rows.reduce((max, row) => Math.max(max, row.length), 0)
         if (columnCount === 0) return ''

         const lines: string[] = [`columns: ${columnCount}`]
         if (headers.length > 0) {
            const headerCells = headers.map(header => `[${inlineContentToTypst(header)}]`).join(', ')
            lines.push(`table.header(${headerCells})`)
         }
         for (const row of rows) {
            const cells = Array.from({ length: columnCount }, (_unused, col) => `[${inlineContentToTypst(row[col] ?? [])}]`)
            lines.push(cells.join(', '))
         }
         return `#table(\n  ${lines.join(',\n  ')},\n)`
      }

      case 'hr':
         return `#line(length: 100%, stroke: 0.5pt + rgb(${typstStringLiteral(colors.border)}))`

      case 'container': {
         const ratio    = block.ratio ?? 0.5
         const leftPct  = Math.round(ratio * 100)
         const rightPct = 100 - leftPct
         // A column child is labeled individually when instrumenting, so a click inside a container still
         // resolves to the inner block (not just the container).
         const emitChild = (inner: Block): string => context?.instrument
            ? instrumentedFlowBlock(inner, colors, context)
            : blockToTypst(inner, colors, context)
         const left  = (block.left  ?? []).map(emitChild).filter(part => part.length > 0).join('\n\n')
         const right = (block.right ?? []).map(emitChild).filter(part => part.length > 0).join('\n\n')
         return `#grid(\n  columns: (${leftPct}%, ${rightPct}%),\n  column-gutter: 1em,\n  [${left}],\n  [${right}],\n)`
      }

      case 'math': {
         // A Typst equation emits its source verbatim as its own display-math paragraph: `typstMath` is
         // Typst code, not text, so it rides inside `$ ... $` unescaped. A LaTeX equation stays a visible
         // placeholder that preserves its source, so it prompts a rewrite rather than an automatic
         // (lossy) conversion.
         if (block.mathLang === 'typst') {
            const typstMath = block.typstMath ?? ''
            if (typstMath.trim() === '') return ''
            const equation = `$ ${typstMath} $`
            // The block's display scale sizes the equation's text; the default emits the equation bare.
            const scale = block.mathScale
            return scale === undefined || scale === DEFAULT_MATH_SCALE ? equation : `#text(size: ${scale}em)[${equation}]`
         }
         return deferredPlaceholder('math', 'Math block', `#raw(${typstStringLiteral(block.latex ?? '')})`)
      }

      case 'graph': {
         // Self-contained inline SVG with colors baked for the resolved theme. A linked graph bakes
         // concrete cells from the table catalog; a dangling source falls back to the snapshot in
         // `block.graph.data`, both handled by resolveGraphSpec.
         if (!block.graph) return ''
         const graphTheme = context?.docTheme === 'dark' ? DARK_GRAPH_THEME : LIGHT_GRAPH_THEME
         const { renderSpec } = resolveGraphSpec(block.graph, context?.tables ?? EMPTY_TABLE_CATALOG)
         return typstImageFromSvg(renderGraphToSvg(renderSpec, graphTheme), { align: block.align, widthPercent: block.blockWidth ?? 100 })
      }

      case 'diagram': {
         // Self-contained inline SVG, colors baked for the resolved theme.
         if (!block.diagram) return ''
         const diagramTheme = context?.docTheme === 'dark' ? DARK_DIAGRAM_THEME : LIGHT_DIAGRAM_THEME
         return typstImageFromSvg(renderDiagramToSvg(block.diagram, diagramTheme), { align: block.align, widthPercent: block.blockWidth ?? 100 })
      }

      case 'image': {
         const align = block.align ?? 'center'
         // A marked-up image is a self-contained SVG (base64 baked in). Handled BEFORE the empty-src
         // short-circuit so a src-less but annotated image still renders its ground + overlay.
         if (block.imageMarkup) {
            const svg = renderImageMarkupToSvg(imageBlockToMarkupSpec(block))
            return typstImageFromSvg(svg, { align, widthPercent: block.blockWidth ?? 100 })
         }
         // A .mint reopen drops the base64 pixels; there is nothing to embed.
         if (!block.src) return ''
         // An explicit width wins; else a display height maps to a Typst image height (px -> pt); else the
         // image fills the content width.
         let sizing: TypstImageOptions
         if (block.blockWidth !== undefined) {
            sizing = { align, widthPercent: block.blockWidth }
         } else if (block.imageHeight !== undefined) {
            sizing = { align, heightPt: block.imageHeight * PX_TO_PT }
         } else {
            sizing = { align, widthPercent: 100 }
         }
         const assetPath = context?.assetMode === 'table' ? context.assetPathFor?.(block.src) ?? null : null
         if (assetPath !== null) return typstImageFromPath(assetPath, sizing)
         return typstImageFromSvg(plainImageToSvg(block.src, imageDataUrlDimensions(block.src)), sizing)
      }

      default:
         return ''
   }
}

/** The full document to a Typst source string. Pure and deterministic. Emits a preamble (page setup,
 *  document title, accent binding, body / raw fonts, heading / link show rules, optional dark styling)
 *  then the styled title, the above-title meta fields, the below-title meta fields, and each section as
 *  a level-1 heading followed by its blocks. */
export function documentToTypst(meta: DocMeta, sections: Section[], options?: TypstEmitOptions): string {
   const accent = options?.docAccent ?? DEFAULT_ACCENT
   const colors = resolveColors(options?.docTheme)
   const topAccentLine = options?.topAccentLine !== false

   // The figure render context, built once: the theme graphs / diagrams bake for, and the document-wide
   // table catalog a linked graph resolves against (mirrors the HTML export's per-document catalog).
   const context: BlockEmitContext = {
      docTheme:   options?.docTheme,
      tables:     collectTableSources(sections.flatMap(section => section.blocks)),
      instrument:   options?.instrument,
      quarantine:   options?.quarantine,
      assetMode:    options?.assetMode,
      assetPathFor: options?.assetPathFor,
   }

   // ---- Preamble ----
   // `accent` is bound first so the page background rule can reference it. Headings take the theme
   // heading color (not the accent); links take the accent.
   const preamble: string[] = [
      `#let accent = rgb(${typstStringLiteral(accent)})`,
      pageSetup(options?.format, colors.pageFill, topAccentLine),
      `#set text(font: "Inter", fill: rgb(${typstStringLiteral(colors.text)}))`,
      `#set document(title: ${typstStringLiteral(meta.title)})`,
      ...documintHeadingRules(colors),
      '#show link: set text(fill: accent)',
      // Code and raw spans render in the document's mono family, matching the HTML / PDF export.
      '#show raw: set text(font: "JetBrains Mono")',
   ]

   // ---- Body ----
   const body: string[] = []

   const aboveFields = meta.fields.filter(field => field.position === 'above')
   const belowFields = meta.fields.filter(field => field.position !== 'above')

   for (const field of aboveFields) body.push(metaFieldToTypst(field))

   if (meta.title.trim() !== '') {
      body.push(`#block(below: 0.6em)[#text(size: 1.9em, weight: 700, fill: rgb(${typstStringLiteral(colors.heading)}), tracking: -0.02em)[${escapeTypst(meta.title)}]]`)
   }

   for (const field of belowFields) body.push(metaFieldToTypst(field))

   sections.forEach((section, sectionIndex) => {
      if (section.title.trim() !== '') {
         body.push(`= ${sectionIndex + 1}. ${escapeTypst(section.title)}`)
      }
      for (const block of section.blocks) {
         const serialized = context.instrument
            ? instrumentedFlowBlock(block, colors, context)
            : blockToTypst(block, colors, context)
         if (serialized.length > 0) body.push(serialized)
      }
   })

   return `${preamble.join('\n')}\n\n${body.join('\n\n')}\n`
}
