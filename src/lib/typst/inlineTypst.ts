/*
 * InlineContent to Typst markup. The one-way counterpart to inlineContentToMintdown: it escapes Typst's
 * markup specials and wraps each run inside-out so nested marks compose the way Typst parses them. There
 * is no reverse parser; a .typ export never re-opens here.
 */

import type { InlineContent } from '../../types'

// #############
// # CONSTANTS #
// #############

// Typst markup specials that must be backslash-escaped so authored text renders literally rather than
// triggering strong / emph / raw / math / reference / label / bracket syntax.
const TYPST_SPECIALS = /[\\#$*_`@<[\]]/g

// ###########
// # HELPERS #
// ###########

/** Escape a value for a Typst STRING literal (double-quoted): backslash, quote, and the whitespace
 *  escapes, so a code payload or an href survives intact inside `"..."`. */
export function typstStringLiteral(value: string): string {
   const escaped = value
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\r/g, '\\r')
      .replace(/\n/g, '\\n')
      .replace(/\t/g, '\\t')
   return `"${escaped}"`
}

/** Escape body text for Typst markup. Markup specials are backslash-escaped; a '\n' becomes a Typst
 *  hard line break (` \ `), matching the model's rule that a newline inside a run is a line break. */
export function escapeTypst(text: string): string {
   return text
      .split('\n')
      .map(segment => segment.replace(TYPST_SPECIALS, match => `\\${match}`))
      .join(' \\ ')
}

// ##############
// # PUBLIC API #
// ##############

/** InlineContent to Typst markup. Wraps each run inside-out: strike, underline, emph, strong, text
 *  fill, highlight, link, so the marks nest the same way inlineContentToMintdown nests its own. An
 *  absent or empty content yields an empty string. */
export function inlineContentToTypst(content: InlineContent | undefined): string {
   if (!content) return ''
   return content.map(run => {
      let inner = escapeTypst(run.text)

      if (run.strikethrough) inner = `#strike[${inner}]`
      if (run.underline)     inner = `#underline[${inner}]`
      if (run.italic)        inner = `_${inner}_`
      if (run.bold)          inner = `*${inner}*`
      if (run.color)         inner = `#text(fill: rgb(${typstStringLiteral(run.color)}))[${inner}]`
      // The run's highlight value IS its color, so it rides the `fill` param rather than being dropped.
      if (run.highlight)     inner = `#highlight(fill: rgb(${typstStringLiteral(run.highlight)}))[${inner}]`
      if (run.link !== undefined) inner = `#link(${typstStringLiteral(run.link)})[${inner}]`

      return inner
   }).join('')
}
