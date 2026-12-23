/*
 * InlineContent to Typst: each run's marks as the syntax that opens and closes them, around text the source
 * writer escapes. Every mark is a function call (`#strong[...]`, never `*...*`), so marks inside a word work and
 * nest the way inlineContentToMintdown nests its own. A bound field is the call printing its value, inside the
 * run's marks. The rules of a run (a chip's own, its text range's) wrap it too: visibility outside the marks,
 * looks inside them, so a rule's color beats the run's own. There is no reverse parser; a .typ export never
 * re-opens here.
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
 *  strike. The run's highlight value is its color, so it rides the `fill` argument; a text color may name the
 *  document's accent. */
function markOpenings(run: InlineRun): string[] {
   const openings: string[] = []
   if (run.link !== undefined) openings.push(`#link(${typstStringLiteral(run.link)})[`)
   if (run.highlight)          openings.push(`#highlight(fill: rgb(${typstStringLiteral(run.highlight)}))[`)
   if (run.color)              openings.push(`#text(fill: ${run.color === 'accent' ? 'accent' : `rgb(${typstStringLiteral(run.color)})`})[`)
   if (run.bold)               openings.push('#strong[')
   if (run.italic)             openings.push('#emph[')
   if (run.underline)          openings.push('#underline[')
   if (run.strikethrough)      openings.push('#strike[')
   return openings
}

// ##############
// # PUBLIC API #
// ##############

/** The expression printing a bound field's value where a leaf sits, or null when it prints nothing there. */
export type ChipResolver = (path: string) => string | null

/** The rule openings around one run, outermost first: `outer` (visibility) outside its marks, `inner` (looks)
 *  inside them. Each opening ends with `[` and closes with one `]`. */
export interface RunWrappers {
   outer: readonly string[]
   inner: readonly string[]
}

export type RunRuleResolver = (run: InlineRun) => RunWrappers

/** InlineContent as leaf runs for the source writer. An absent content is no runs. A bound field becomes the
 *  expression `chips` gives it inside its marks; without a resolver (no data layer) it prints nothing. */
export function inlineLeafRuns(content: InlineContent | undefined, chips?: ChipResolver, rules?: RunRuleResolver): LeafRun[] {
   return (content ?? []).map(run => {
      const wrappers = rules?.(run)
      const openings = [...(wrappers?.outer ?? []), ...markOpenings(run), ...(wrappers?.inner ?? [])]
      const leafRun: LeafRun = { open: openings.join(''), text: run.text, close: ']'.repeat(openings.length) }
      if (run.field !== undefined) leafRun.atom = chips?.(run.field) ?? null
      return leafRun
   })
}
