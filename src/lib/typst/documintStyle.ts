/*
 * The look of a Typst document: the document theme colors, a master's page geometry, and the preamble (body and
 * raw fonts, heading identity, level-1-only section numbering). The `documint` base mirrors the HTML / PDF export
 * (lib/export.ts getColors), which is what makes a promoted document look like the same document; the `plain`
 * base keeps stock Typst headings and adds only the theme colors and the bundled fonts. A document holding a quote
 * gets the quote rule in either base, and only then, so a document without one keeps its preamble byte for byte.
 */

// -- Type Imports --
import type { CalloutStyle } from '../../types'
import type { Length, PageMaster, TrackSize, TypstStyles } from './model/types'

// -- Utils Imports --
import { typstStringLiteral } from './inlineTypst'
import { isCustomPaper, PAPER_CATALOG, pageOrientation, pageSizeMm, shapeOf } from './paperCatalog'

// #############
// # CONSTANTS #
// #############

/** The bundled text face, which every document is set in unless its styles name another. */
export const BODY_FONT = 'Inter'

/** The bundled face raw text and code are set in. */
export const MONO_FONT = 'JetBrains Mono'

/** The body text size: Typst's default, which the preamble keeps. An `em` in the emitted layout is this long. */
export const BODY_TEXT_SIZE_PT = 11

/** The subset of the Documint document theme the emitter needs: the page fill, body and heading text, a quote's
 *  source line, and the four callout tints. */
export interface DocumintColors {
   pageFill:    string
   text:        string
   heading:     string
   textMuted:   string
   quoteSource: string
   border:      string
   callout:     Record<CalloutStyle, { bg: string; border: string }>
}

const LIGHT_COLORS: DocumintColors = {
   pageFill:    '#ffffff',
   text:        '#374151',
   heading:     '#111827',
   textMuted:   '#6b7280',
   quoteSource: '#5b6b73',
   border:      '#e5e7eb',
   callout: {
      info:    { bg: '#eff6ff', border: '#2563eb' },
      valid:   { bg: '#f0fdf4', border: '#16a34a' },
      warning: { bg: '#fffbeb', border: '#d97706' },
      danger:  { bg: '#fff1f2', border: '#e11d48' },
   },
}

const DARK_COLORS: DocumintColors = {
   pageFill:    '#161b22',
   text:        '#c9d1d9',
   heading:     '#e6edf3',
   textMuted:   '#8b949e',
   quoteSource: '#8b949e',
   border:      '#30363d',
   callout: {
      info:    { bg: '#051d40', border: '#388bfd' },
      valid:   { bg: '#031a12', border: '#3fb950' },
      warning: { bg: '#2a1700', border: '#d29922' },
      danger:  { bg: '#1f0a0a', border: '#f85149' },
   },
}

// ##########
// # COLORS #
// ##########

/** The document colors for a theme; an absent theme is light. */
export function resolveColors(theme: 'light' | 'dark' | undefined): DocumintColors {
   return theme === 'dark' ? DARK_COLORS : LIGHT_COLORS
}

/** The page fill the emitted document sets for a theme, which a page shows before its image arrives. */
export function typstPageFill(theme: 'light' | 'dark'): string {
   return resolveColors(theme).pageFill
}

/** A hex color as a Typst `rgb(...)` call. */
export function typstRgb(hex: string): string {
   return `rgb(${typstStringLiteral(hex)})`
}

// ############
// # PREAMBLE #
// ############

/** A model length as Typst source. */
export function typstLength(length: Length): string {
   return `${length.value}${length.unit}`
}

export function typstTrack(track: TrackSize): string {
   switch (track.kind) {
      case 'auto':    return 'auto'
      case 'fr':      return `${track.value}fr`
      case 'percent': return `${track.value}%`
      case 'length':  return typstLength(track.length)
   }
}

/** Grid or table tracks as a Typst array; a single track keeps its trailing comma. */
export function typstTrackList(tracks: readonly TrackSize[]): string {
   return `(${tracks.map(typstTrack).join(', ')}${tracks.length === 1 ? ',' : ''})`
}

/** A master's paper as `#set page` arguments: its size, and whether Typst turns it. A Typst paper goes by its
 *  name, flipped when the page's shape is not the one Typst draws it in (a landscape A4 or C5, an upright slide);
 *  DL and a custom paper go by their width and height as the page prints. */
function paperArguments(master: PageMaster): { size: string; flipped: boolean } {
   const page = { paper: master.paper, landscape: master.landscape === true }
   const entry = isCustomPaper(master.paper) ? null : PAPER_CATALOG[master.paper]
   if (entry === null || entry.typstName === null) {
      const { width, height } = pageSizeMm(page)
      return { size: `width: ${width}mm, height: ${height}mm`, flipped: false }
   }
   const typstShape = shapeOf(entry.typstTurned ? { width: entry.height, height: entry.width } : entry)
   return { size: `paper: ${typstStringLiteral(entry.typstName)}`, flipped: pageOrientation(page) !== typstShape }
}

/** A master's page geometry as `#set page` arguments: its paper, real mm margins and the theme page fill. */
export function pageGeometryArguments(master: PageMaster, pageFill: string): string {
   const { top, right, bottom, left } = master.margins
   const margin = `margin: (top: ${top}mm, right: ${right}mm, bottom: ${bottom}mm, left: ${left}mm)`
   const { size, flipped } = paperArguments(master)
   return `${size}, ${margin}, fill: ${typstRgb(pageFill)}${flipped ? ', flipped: true' : ''}`
}

/** The level-1-only numbering: the numbering returns none below level 1. */
const LEVEL_ONE_NUMBERING = '#set heading(numbering: (..nums) => if nums.pos().len() == 1 { numbering("1.", ..nums) })'

/** The Documint heading identity, mirroring the HTML export's h2 / h3 / h4: a level-1 heading gets an accent
 *  left bar, a bottom rule and its number when numbering is on; a level-2 heading is a medium heading; a level-3
 *  heading a small uppercase muted label. Each rule prints the body alone, so the level-1 rule prints the
 *  counter itself. */
function documintHeadingRules(colors: DocumintColors): string[] {
   const heading = typstRgb(colors.heading)
   const muted   = typstRgb(colors.textMuted)
   const border  = typstRgb(colors.border)
   // Weak `v()` spacing brackets each heading so the gap survives regardless of block-spacing defaults; a
   // heading is otherwise flush against the block that follows it. Values track the HTML export's margins.
   return [
      `#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + ${border}))[#text(size: 1.2em, weight: 600, fill: ${heading})[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]`,
      `#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: ${heading})[#it.body]]#v(0.6em, weak: true)]`,
      `#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: ${muted}, tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]`,
   ]
}

/** The block quote look: the passage padded on both sides and set in italic through `emph`, so an italic run inside
 *  it prints upright; the source below it, end-aligned, upright, smaller and muted, after an em dash. The source
 *  line prints only when the source measures wider than nothing, so a data field that resolves to nothing leaves no
 *  lone dash; a cited source (a label, from raw Typst) is never measured, since a citation cannot be laid out alone.
 *  The source's block sits inside `align` because a block of auto width shrinks to its content and could not reach
 *  the end; its `above` sets the gap without changing the paragraph spacing inside the passage. The rule places the
 *  fields' own content, so each keeps the spans that map it to its text. */
function quoteRule(colors: DocumintColors): string {
   const line = `align(end, block(above: 0.4em, text(size: 0.85em, fill: ${typstRgb(colors.quoteSource)})[---~#source]))`
   const source = 'let cited = type(it.attribution) == label; let source = if cited { cite(it.attribution, form: "prose") } else { it.attribution }'
   return `#show quote.where(block: true): it => pad(x: 1.5em, { emph(it.body); ${source}; if source != none { context if cited or measure(source).width > 0pt { ${line} } } })`
}

/** The body text rule: the bundled Inter face (the compiler holds no other text face) in the theme text color,
 *  with the styles' own font, size, color and language on top. */
function textRule(styles: TypstStyles, colors: DocumintColors): string {
   const text = styles.text
   const settings = [
      `font: ${typstStringLiteral(text?.font ?? BODY_FONT)}`,
      `fill: ${typstRgb(text?.color ?? colors.text)}`,
   ]
   if (text?.sizePt !== undefined) settings.push(`size: ${text.sizePt}pt`)
   if (text?.lang !== undefined) settings.push(`lang: ${typstStringLiteral(text.lang)}`)
   return `#set text(${settings.join(', ')})`
}

export interface PreambleOptions {
   title:    string
   styles:   TypstStyles
   colors:   DocumintColors
   hasQuote: boolean
}

/** The preamble lines before the page setup, after the template module that binds the accent: body text,
 *  document title, heading numbering and identity, the quote look when the document holds a quote, links in the
 *  accent, and code in the mono family. */
export function documentPreamble({ title, styles, colors, hasQuote }: PreambleOptions): string[] {
   const numbering = styles.headingNumbering === 'documint-sections' ? [LEVEL_ONE_NUMBERING] : []
   return [
      textRule(styles, colors),
      `#set document(title: ${typstStringLiteral(title)})`,
      ...numbering,
      ...(styles.base === 'documint' ? documintHeadingRules(colors) : []),
      ...(hasQuote ? [quoteRule(colors)] : []),
      '#show link: set text(fill: accent)',
      `#show raw: set text(font: ${typstStringLiteral(MONO_FONT)})`,
   ]
}
