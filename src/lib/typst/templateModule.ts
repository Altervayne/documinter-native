/*
 * The template module of a Typst document: the accent binding, the table line colors, the paragraph styles, and the helpers the page
 * template and the flow call (the accent bar, the shrink-to-fit frame of a slot, the marker a flow item leaves at
 * its anchor and the page layer drawing it). The project layout writes it to its
 * own file, which the main source and every master side file import: an included file never sees the main source's
 * bindings. The standalone layout writes the same lines at the head of its preamble. An accent read from the data calls
 * the Press helpers, so they are imported here, or written first. Only what the document uses is written.
 */

// -- Utils Imports --
import { typstStringLiteral } from './inlineTypst'
import { styleColorSource, typstRgb } from './documintStyle'

// #############
// # CONSTANTS #
// #############

/** The side file of the project layout holding the accent binding and the template helpers. */
export const TEMPLATE_FILE = '/template.typ'

/** The line importing the template module into a file of the project layout. */
export const TEMPLATE_IMPORT = `#import ${typstStringLiteral(TEMPLATE_FILE)}: *`

/** The name of the function a table of contents is written through (styles/emitStyles.ts `contentsBinding`). */
export const CONTENTS_LIST = 'contents-list'

/** The name the accent bar is bound to, a piece of content the page background prints. */
export const ACCENT_BAR = 'accent-bar'

/** The name of the helper fitting a slot's text to its frame. */
export const SHRINK_FIT = 'shrink-fit'

/** The name of the helper a flow item of the main flow is written through: a marker at its anchor. */
export const FLOW_ITEM_MARKER = 'flow-item-marker'

/** The statement a page rule's background ends with: the flow items of the page behind the text. */
export const FLOW_ITEMS_BEHIND = 'flow-items("behind")'

/** The statement a page rule's foreground ends with: the flow items of the page in front of the text. */
export const FLOW_ITEMS_FRONT = 'flow-items("front")'

/** The color of a table's rules: the text color mixed 20% into the page fill. */
export const TABLE_RULE = 'table-rule'

/** The color of a table's header rule: the text color. */
export const TABLE_INK = 'table-ink'

const ACCENT_BAR_BINDING = `#let ${ACCENT_BAR} = place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))`

// Written as a raw string: the Typst below is the helper's text, verbatim.
const SHRINK_FIT_BINDING = String.raw`// The body in a box of the given size, at the largest text size down to minimum at which it fits; the box clips
// what still runs past it at the minimum. Named arguments beyond the inset style the box (stroke, fill, radius).
#let shrink-fit(width, height, body, minimum: 8pt, inset: 0pt, ..frame) = context {
  // measure() stops at the last baseline; the last line's descenders hang below it, so they count too.
  let depth(size) = measure(text(size: size, bottom-edge: "descender")[g]).height - measure(text(size: size)[g]).height
  let fits(size) = measure(block(width: width, inset: inset, text(size: size, body))).height + depth(size) <= height
  let size = text.size
  if size > minimum and not fits(size) {
    let low = minimum
    let high = size
    for _ in range(6) {
      let middle = (low + high) / 2
      if fits(middle) { low = middle } else { high = middle }
    }
    size = low
  }
  box(width: width, height: height, inset: inset, clip: true, ..frame, text(size: size, body))
}`

// Written as a raw string: the Typst below is the helpers' text, verbatim.
const FLOW_ITEM_BINDINGS = String.raw`// Typst paints in the order it lays out, so an item placed in the flow lies under the text after it. A flow item
// leaves only a marker at its anchor, sticky and of no height: the item, the width and alignment of the container
// it sits in, and its layer. The page draws it on that layer from the marker's position.
#let flow-item-marker(side, dx: 0pt, dy: 0pt, layer: "front", body) = block(sticky: true, below: 0pt, layout(size => [#metadata((layer: layer, width: size.width, align: align.alignment, side: side, dx: dx, dy: dy, body: body)) <flow-item>]))
// The flow items of this page on one layer, each in a block as wide as its container at its marker. A page region
// is laid out centered, so the container's alignment is set again.
#let flow-items(layer) = context {
  let page = here().page()
  for marker in query(<flow-item>) {
    let at = marker.location().position()
    let item = marker.value
    if at.page == page and item.layer == layer {
      place(top + left, dx: at.x, dy: at.y, block(width: item.width, { set align(item.align); place(item.side, dx: item.dx, dy: item.dy, item.body) }))
    }
  }
}`

// #########
// # TYPES #
// #########

/** Which template helpers a document calls, and the text and page colors its table lines mix from (null: the
 *  document prints no table line). */
export interface TemplateUses {
   accentBar:  boolean
   shrinkFit:  boolean
   flowItems:  boolean
   tableLines: { text: string; pageFill: string } | null
   /** The functions of the paragraph styles in use (styles/paragraphStyles.ts). */
   paragraphStyles: readonly string[]
   /** The function of the tables of contents, null for a document with none. */
   contentsList: string | null
}

// ##############
// # PUBLIC API #
// ##############

/** The template module's lines: the binding of `accent` (a Typst color) first, the table line colors, the paragraph styles, then
 *  each helper the document uses. */
export function templateModuleLines(accent: string, uses: TemplateUses): string[] {
   const lines = uses.tableLines
   return [
      `#let accent = ${accent}`,
      ...(lines === null ? [] : [
         `#let ${TABLE_RULE} = color.mix((${styleColorSource(lines.text)}, 20%), (${typstRgb(lines.pageFill)}, 80%), space: rgb)`,
         `#let ${TABLE_INK} = ${styleColorSource(lines.text)}`,
      ]),
      ...uses.paragraphStyles,
      ...(uses.contentsList === null ? [] : [uses.contentsList]),
      ...(uses.accentBar ? [ACCENT_BAR_BINDING] : []),
      ...(uses.shrinkFit ? [SHRINK_FIT_BINDING] : []),
      ...(uses.flowItems ? [FLOW_ITEM_BINDINGS] : []),
   ]
}
