/*
 * A new, blank Typst document: one page master on the paper chosen at creation, margins scaled to that paper (on the
 * round values of the unit lengths show in), stock Typst styles, and a flow holding one empty paragraph. No paper
 * given is A4 portrait.
 */

// -- Utils Imports --
import { pageSizeMm } from '../paperCatalog'
import { newDocumentMargins } from '../paperMargins'

// -- Type Imports --
import type { PageShape } from '../paperCatalog'
import type { LengthUnit } from '../../lengthUnits'
import type { NodeId, PageMaster, TypstDocument } from './types'

export interface BlankTypstOptions {
   /** The paper and shape picked at creation; absent = A4 portrait. */
   page?:      PageShape
   /** The master's name, already localized. */
   masterName: string
   newId:      () => NodeId
   /** The unit lengths show in, whose round values the margins land on; absent = millimetres. */
   lengthUnit?: LengthUnit
}

const DEFAULT_PAGE: PageShape = { paper: 'a4', landscape: false }

export function blankTypstDocument({ page = DEFAULT_PAGE, masterName, newId, lengthUnit = 'mm' }: BlankTypstOptions): TypstDocument {
   const paper = typeof page.paper === 'string' ? page.paper : { width: page.paper.width, height: page.paper.height }
   const master: PageMaster = {
      id:      newId(),
      name:    masterName,
      paper,
      margins: newDocumentMargins(pageSizeMm(page), lengthUnit),
      items:   [],
   }
   if (typeof paper === 'string' && page.landscape) master.landscape = true
   return {
      styles:  { base: 'plain' },
      masters: [master],
      flow:    [
         { kind: 'block', id: newId(), type: 'p', richText: [] },
      ],
      assets:  {},
   }
}
