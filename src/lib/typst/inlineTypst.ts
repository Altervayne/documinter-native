/*
 * InlineContent to Typst: each run's marks as the syntax that opens and closes them, around text the source
 * writer escapes. Every mark is a function call (`#strong[...]`, never `*...*`), so marks inside a word work and
 * nest the way inlineContentToMintdown nests its own. There is no reverse parser; a .typ export never re-opens
 * here.
 */

// -- Type Imports --
import type { InlineContent, InlineRun } from '../../types'
import type { LeafRun } from './sourceWriter'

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

/** The calls opening a run's marks, outermost first: link, highlight, text fill, strong, emph, underline,
 *  strike. The run's highlight value is its color, so it rides the `fill` argument. */
function markOpenings(run: InlineRun): string[] {
   const openings: string[] = []
   if (run.link !== undefined) openings.push(`#link(${typstStringLiteral(run.link)})[`)
   if (run.highlight)          openings.push(`#highlight(fill: rgb(${typstStringLiteral(run.highlight)}))[`)
   if (run.color)              openings.push(`#text(fill: rgb(${typstStringLiteral(run.color)}))[`)
   if (run.bold)               openings.push('#strong[')
   if (run.italic)             openings.push('#emph[')
   if (run.underline)          openings.push('#underline[')
   if (run.strikethrough)      openings.push('#strike[')
   return openings
}

// ##############
// # PUBLIC API #
// ##############

/** InlineContent as leaf runs for the source writer. An absent content is no runs. */
export function inlineLeafRuns(content: InlineContent | undefined): LeafRun[] {
   return (content ?? []).map(run => {
      const openings = markOpenings(run)
      return { open: openings.join(''), text: run.text, close: ']'.repeat(openings.length) }
   })
}
