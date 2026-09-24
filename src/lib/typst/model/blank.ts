/*
 * A new, blank Typst document: one page master shaped by the page format chosen at creation, stock Typst
 * styles, and a flow holding an empty title and one empty paragraph. An infinite page becomes a page that
 * grows to its content, the Typst form of the infinite canvas.
 */

// -- Utils Imports --
import { DEFAULT_A4_MARGINS } from '../../format'
import { TYPST_DOCUMENT_VERSION } from './types'

// -- Type Imports --
import type { DocFormat } from '../../format'
import type { NodeId, PageMaster, TypstDocument } from './types'

export interface BlankTypstOptions {
   /** The page format picked at creation; absent = the infinite canvas. */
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
      paper:   isPaged ? 'a4' : 'auto',
      margins: { ...(format?.margins ?? DEFAULT_A4_MARGINS) },
      items:   [],
   }
   if (format?.kind === 'a4-landscape') master.landscape = true
   return {
      version: TYPST_DOCUMENT_VERSION,
      styles:  { base: 'plain' },
      masters: [master],
      flow:    [
         { kind: 'title', id: newId(), text: '' },
         { kind: 'block', id: newId(), type: 'p', richText: [] },
      ],
      assets:  {},
   }
}
