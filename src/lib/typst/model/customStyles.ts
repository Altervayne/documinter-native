/*
 * Reading the paragraph styles the author made: found by id, counted by use, and named. A name is unique in the
 * document with accents and letter case ignored, so a list never shows the same name twice.
 */

// -- Utils Imports --
import { foldForSearch } from '../../foldForSearch'
import { walkDocument, walkNodes } from './nodeIndex'
import { MAX_STYLE_NAME_LENGTH } from './styleFields'

// -- Type Imports --
import type { CustomStyle, FlowNode, TypstDocument, TypstStyles } from './types'

/** The style of a paragraph naming `styleId`, undefined for none or for one the document does not hold. */
export function customStyleOf(styles: TypstStyles | undefined, styleId: string | undefined): CustomStyle | undefined {
   return styleId === undefined ? undefined : styles?.custom?.find(style => style.id === styleId)
}

export function customStyleNamed(styles: TypstStyles, name: string): CustomStyle | undefined {
   const folded = foldForSearch(name.trim())
   return styles.custom?.find(style => foldForSearch(style.name) === folded)
}

/** `name` trimmed and cut to the longest a style takes, with the first free number from 2 when a style other than
 *  `exceptId` has it. */
export function freeStyleName(styles: TypstStyles, name: string, exceptId: string | null = null): string {
   const others: TypstStyles = { ...styles, custom: styles.custom?.filter(style => style.id !== exceptId) }
   const base = name.trim().slice(0, MAX_STYLE_NAME_LENGTH).trim()
   let free = base
   for (let number = 2; customStyleNamed(others, free) !== undefined; number++) {
      const suffix = ` ${number}`
      free = `${base.slice(0, MAX_STYLE_NAME_LENGTH - suffix.length).trimEnd()}${suffix}`
   }
   return free
}

/** How many paragraphs print in a style, the page templates' included. */
export function customStyleUses(document: TypstDocument, styleId: string): number {
   let count = 0
   walkDocument(document, ({ node }) => {
      if (node.kind === 'block' && node.styleId === styleId) count += 1
   })
   return count
}

/** The ids of the custom styles the paragraphs of `nodes` name, at any depth. */
export function customStyleIdsIn(nodes: readonly FlowNode[]): Set<string> {
   const ids = new Set<string>()
   walkNodes(nodes, { kind: 'flow' }, [], 'flow', ({ node }) => {
      if (node.kind === 'block' && node.styleId !== undefined) ids.add(node.styleId)
   })
   return ids
}
