/*
 * The Documint look in Typst: the document theme colors, the page setup, and the preamble (accent binding, body
 * and raw fonts, heading identity, level-1-only section numbering). The values match the HTML / PDF export
 * (lib/export.ts getColors), which is what makes a Typst render look like the same document.
 */

// -- Type Imports --
import type { CalloutStyle } from '../../types'

// -- Utils Imports --
import { DEFAULT_A4_MARGINS, type DocFormat } from '../format'
import { typstStringLiteral } from './inlineTypst'

// #############
// # CONSTANTS #
// #############

export const DEFAULT_ACCENT = '#2dcea8'

/** The margin on every side of an infinite-canvas page, which is as wide as its content. */
export const INFINITE_PAGE_MARGIN_CM = 2

/** The body text size: Typst's default, which the preamble keeps. An `em` in the emitted layout is this long. */
export const BODY_TEXT_SIZE_PT = 11

/** The subset of the Documint document theme the emitter needs: the page fill, body and heading text, and the
 *  four callout tints. */
export interface DocumintColors {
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

/** The `#set page` rule for a format: A4 sheets with real mm margins (landscape flipped), or an auto-sized page
 *  with a plain margin for the infinite canvas. Both carry the theme page fill and, when `topAccentLine`, the
 *  accent bar across the top edge (the `accent` binding the preamble declares first). */
function pageSetup(format: DocFormat | undefined, pageFill: string, topAccentLine: boolean): string {
   const kind = format?.kind ?? 'infinite'
   const fillPart = `fill: ${typstRgb(pageFill)}`
   const backgroundPart = topAccentLine
      ? ', background: place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))'
      : ''
   if (kind === 'infinite') {
      return `#set page(width: auto, height: auto, margin: ${INFINITE_PAGE_MARGIN_CM}cm, ${fillPart}${backgroundPart})`
   }
   const margins = format?.margins ?? DEFAULT_A4_MARGINS
   const marginExpr = `(top: ${margins.top}mm, right: ${margins.right}mm, bottom: ${margins.bottom}mm, left: ${margins.left}mm)`
   const flipped = kind === 'a4-landscape' ? ', flipped: true' : ''
   return `#set page(paper: "a4", margin: ${marginExpr}, ${fillPart}${backgroundPart}${flipped})`
}

/** The Documint heading identity, mirroring the HTML export's h2 / h3 / h4: a section (level 1) gets an accent
 *  left bar, a bottom rule and its number; an h3 (level 2) is a medium heading; an h4 (level 3) a small
 *  uppercase muted label. Only level 1 is numbered: the numbering returns none deeper down, and only the level-1
 *  rule prints the counter, since each rule prints the body alone. */
function headingRules(colors: DocumintColors): string[] {
   const heading = typstRgb(colors.heading)
   const muted   = typstRgb(colors.textMuted)
   const border  = typstRgb(colors.border)
   // Weak `v()` spacing brackets each heading so the gap survives regardless of block-spacing defaults; a
   // heading is otherwise flush against the block that follows it. Values track the HTML export's margins.
   return [
      '#set heading(numbering: (..nums) => if nums.pos().len() == 1 { numbering("1.", ..nums) })',
      `#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + ${border}))[#text(size: 1.2em, weight: 600, fill: ${heading})[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]`,
      `#show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: ${heading})[#it.body]]#v(0.6em, weak: true)]`,
      `#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[#text(size: 0.72em, weight: 600, fill: ${muted}, tracking: 0.08em)[#upper(it.body)]]#v(0.4em, weak: true)]`,
   ]
}

export interface PreambleOptions {
   title:         string
   format?:       DocFormat
   colors:        DocumintColors
   accent:        string
   topAccentLine: boolean
}

/** The preamble lines: the accent binding first (the page background reads it), the page, body text, document
 *  title, headings, links in the accent, and code in the document's mono family. */
export function documintPreamble({ title, format, colors, accent, topAccentLine }: PreambleOptions): string[] {
   return [
      `#let accent = ${typstRgb(accent)}`,
      pageSetup(format, colors.pageFill, topAccentLine),
      `#set text(font: "Inter", fill: ${typstRgb(colors.text)})`,
      `#set document(title: ${typstStringLiteral(title)})`,
      ...headingRules(colors),
      '#show link: set text(fill: accent)',
      '#show raw: set text(font: "JetBrains Mono")',
   ]
}
