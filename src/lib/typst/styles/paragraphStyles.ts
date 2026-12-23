/*
 * The author's paragraph styles as Typst source: one function per style, defined in the template module, that every
 * paragraph in the style is written through. A style's space goes on a block; a style with none stays a run of text, so
 * the paragraph keeps the spacing of a paragraph.
 */

// -- Utils Imports --
import { customStyleOf } from '../model/customStyles'
import { conditionIdentifier } from '../ruleEmit'
import { setTextArguments, stockSpace } from './emitStyles'
import { resolvedCustomLook } from './resolve'

// -- Type Imports --
import type { DocumintColors } from '../documintStyle'
import type { CustomStyle, TypstStyles } from '../model/types'

/** The name a style without a Latin letter or digit in its own is written under. */
const UNNAMED = 'style-text'

/** The function each custom style is written as, by style id: `style-` then its name, numbered from 2 when an earlier
 *  style or a rule's condition (`taken`) has it. */
export function paragraphStyleNames(styles: TypstStyles, taken: Iterable<string> = []): Map<string, string> {
   const used = new Set(taken)
   const names = new Map<string, string>()
   for (const style of styles.custom ?? []) {
      const slug = conditionIdentifier(`style ${style.name}`)
      const base = slug.startsWith('style-') ? slug : UNNAMED
      let name = base
      for (let number = 2; used.has(name); number++) name = `${base}-${number}`
      used.add(name)
      names.set(style.id, name)
   }
   return names
}

/** The function of one style. A set size also writes both spaces, which would otherwise move with it. */
export function paragraphStyleBinding(styles: TypstStyles, style: CustomStyle, name: string, colors: DocumintColors): string {
   const look = resolvedCustomLook({ styles }, style.look, colors)
   const text = setTextArguments(look)
   const space = stockSpace(look)
   const styled = text.length === 0 ? 'body' : `text(${text.join(', ')}, body)`
   return `#let ${name}(body) = ${space.length === 0 ? styled : `block(${space.join(', ')}, ${styled})`}`
}

/** One style's function to read, as a document with no rule of its name writes it. */
export function paragraphStyleSource(styles: TypstStyles, styleId: string, colors: DocumintColors): string {
   const style = customStyleOf(styles, styleId)
   return style === undefined ? '' : paragraphStyleBinding(styles, style, paragraphStyleNames(styles).get(styleId) ?? UNNAMED, colors)
}
