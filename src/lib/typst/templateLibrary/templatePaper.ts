/*
 * A Typst template's paper, as the New document dialog offers it: the paper and shape of its first page template,
 * and a new document made from it on another paper. The change goes through the page template operations, so a
 * custom size outside the range is refused as it is in the template settings, and every page template that shared
 * the template's paper moves to the new one (a page template on a paper of its own keeps it). Its items keep their
 * places in millimetres; the margins stay the template's unless they are scaled to the new paper.
 */

// -- Utils Imports --
import { isCustomPaper, pageSizeMm } from '../paperCatalog'
import { newDocumentMargins } from '../paperMargins'
import { masterShape, setMasterMargins, setMasterPage } from '../model/templateOperations'

// -- Type Imports --
import type { PageShape } from '../paperCatalog'
import type { LengthUnit } from '../../lengthUnits'
import type { TypstDocument } from '../model/types'

/** The page a template's documents print on: its first page template's paper and shape. */
export function templatePage(document: TypstDocument): PageShape {
   return masterShape(document.masters[0])
}

/** Whether two pages print the same: the same catalog paper in the same shape, or the same custom size. */
export function isSamePage(first: PageShape, second: PageShape): boolean {
   if (isCustomPaper(first.paper) || isCustomPaper(second.paper)) {
      return isCustomPaper(first.paper) && isCustomPaper(second.paper)
         && first.paper.width === second.paper.width && first.paper.height === second.paper.height
   }
   return first.paper === second.paper && first.landscape === second.landscape
}

/** `document` moved to `page`: every page template on the first one's page, with its margins scaled to the new paper
 *  (on the round values of `lengthUnit`) when `scaleMargins` is set. The document itself when `page` is the one it
 *  already prints on. */
export function withTemplatePaper(document: TypstDocument, page: PageShape, scaleMargins: boolean, lengthUnit: LengthUnit = 'mm'): TypstDocument {
   const from = templatePage(document)
   if (isSamePage(from, page)) return document
   const margins = newDocumentMargins(pageSizeMm(page), lengthUnit)
   let next = document
   for (const master of document.masters) {
      if (!isSamePage(masterShape(master), from)) continue
      next = setMasterPage(next, master.id, page).document
      if (scaleMargins) next = setMasterMargins(next, master.id, margins).document
   }
   return next
}
