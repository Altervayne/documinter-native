/*
 * A new, blank Typst document: one A4 page master shaped by the page format chosen at creation, stock Typst
 * styles, and a flow holding an empty title and one empty paragraph. A Typst document is always paged, so an
 * infinite format falls back to A4 portrait with the default margins.
 */

// -- Utils Imports --
import { DEFAULT_A4_MARGINS } from '../../format'

// -- Type Imports --
import type { DocFormat } from '../../format'
import type { NodeId, PageMaster, TypstDocument } from './types'

export interface BlankTypstOptions {
   /** The page format picked at creation; absent or infinite = A4 portrait. */
   format?:    DocFormat
   /** The master's name, already localized. */
   masterName: string
   newId:      () => NodeId
}

export function blankTypstDocument({ format, masterName, newId }: BlankTypstOptions): TypstDocument {
   const isPaged = format !== undefined && format.kind !== 'infinite'
   const master: PageMaster = {
      id:      newId(),
      name:    masterName,
      paper:   'a4',
      margins: { ...(isPaged ? format.margins ?? DEFAULT_A4_MARGINS : DEFAULT_A4_MARGINS) },
      items:   [],
   }
   if (format?.kind === 'a4-landscape') master.landscape = true
   return {
      styles:  { base: 'plain' },
      masters: [master],
      flow:    [
         { kind: 'title', id: newId(), richText: [] },
         { kind: 'block', id: newId(), type: 'p', richText: [] },
      ],
      assets:  {},
   }
}
