/*
 * What a raw node's source reads of a document's Press: every name the Press helpers define (the `data` binding,
 * `value-at`, which are always written, and the helpers the document's chips use), and inside the template of a
 * Repeat or a repeated grid row the current item as `item`. The project layout imports /press.typ at the head of
 * the raw side file; inside a template the side file defines a function of the item, which the main source calls
 * with it, since `include` takes no arguments. The source stays in its own file either way, so its diagnostics
 * still point there. The standalone layout gives `eval` the same names through `scope:`, bound once after the
 * helpers.
 */

// -- Utils Imports --
import { typstStringLiteral } from './inlineTypst'

// #############
// # CONSTANTS #
// #############

/** The binding of the standalone layout holding every Press name, which each raw block's `eval` takes. */
export const RAW_SCOPE = 'raw-scope'

/** The function a raw side file inside a template defines, called with the current item. */
export const RAW_BODY = 'raw-body'

/** The name a raw source reads the current item under. */
export const RAW_ITEM = 'item'

// A top-level binding of the helpers, at the start of its line.
const TOP_LEVEL_LET = /^#let ([A-Za-z_][A-Za-z0-9_-]*)/gm

// ##############
// # PUBLIC API #
// ##############

/** The standalone binding of every name `helpers` defines at its top level, in order, each line ending with a
 *  newline. */
export function rawScopeBinding(helpers: string): string {
   const names = [...new Set(Array.from(helpers.matchAll(TOP_LEVEL_LET), match => match[1]))]
   return `// The names a raw Typst block reads.\n#let ${RAW_SCOPE} = (\n${names.map(name => `  ${name}: ${name},\n`).join('')})\n`
}

/** The `eval` of a raw source in the standalone layout: with the Press names when the document has a Press, and
 *  the current item when `item` names the binding of the repeat in force. */
export function rawEvalCall(source: string, hasPress: boolean, item: string | null): string {
   const scope = !hasPress ? '' : item === null ? `, scope: ${RAW_SCOPE}` : `, scope: ${RAW_SCOPE} + (${RAW_ITEM}: ${item})`
   return `eval(${typstStringLiteral(source)}, mode: "markup"${scope})`
}

/** The text of a raw side file inside a template around `body` (the source or its stub): a function of the item.
 *  The whole of it is the node's, so an unclosed delimiter of the source, reported on the opening bracket, stays
 *  on the node; it opens on the source's own first line, so the node's lines are the source's. */
export function rawBodyFunction(body: string): string {
   return `#let ${RAW_BODY}(${RAW_ITEM}) = [${body}\n]`
}

/** What the main source writes for a raw side file at `path` inside a template: the call of its function with the
 *  item bound as `item`. */
export function rawBodyCall(path: string, item: string): string {
   return `{ import ${typstStringLiteral(path)}: ${RAW_BODY}; ${RAW_BODY}(${item}) }`
}
