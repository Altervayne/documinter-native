/*
 * The fixed parts of a Typst document's look: the document theme colors, which mirror the HTML / PDF export
 * (lib/export.ts getColors), the bundled fonts, and a master's page geometry. What the styles set is resolved in
 * styles/resolve.ts and written in styles/emitStyles.ts.
 */

// -- Type Imports --
import type { CalloutStyle } from '../../types'
import type { Length, PageMaster, StyleColor, TrackSize } from './model/types'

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

/** A style's color as a Typst expression: the accent by the name the template module binds it to. */
export function styleColorSource(color: StyleColor): string {
   return color === 'accent' ? 'accent' : typstRgb(color)
}

// ############
// # GEOMETRY #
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
