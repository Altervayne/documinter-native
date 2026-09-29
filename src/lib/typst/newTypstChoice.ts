/*
 * The Typst side of the New document dialog: Blank or a template, the page (paper and shape, under the orientation
 * rule of paperChoice.ts), whether a template's margins are scaled to a paper it was not made for, and the accent
 * and theme. Picking a template brings its page, accent and theme; going back to Blank keeps what was chosen so far.
 * The margins line under the paper cards reads the choice through typstMarginsNote.
 */

// -- Utils Imports --
import { isCustomPaper, isCustomSide, pageSizeMm } from './paperCatalog'
import { pickPaper, turnPage } from './paperChoice'
import { isTextRoomSmall, scaledMarginMm, textRoomMm } from './paperMargins'
import { isSamePage, templatePage } from './templateLibrary/templatePaper'

// -- Type Imports --
import type { PageMargins } from '../format'
import type { Orientation, PageShape, PaperChoiceId, PaperDimensions } from './paperCatalog'
import type { TypstTemplate } from './templateLibrary/typstTemplate'

export interface NewTypstChoice {
   /** The chosen template's id; null for Blank. */
   templateId:    string | null
   page:          PageShape
   /** A template's margins scaled to the chosen paper, set by the small-room warning's button. */
   scaledMargins: boolean
   docAccent:     string
   docTheme:      'light' | 'dark'
}

/** What the margins line says: Blank's scaled margins, a template's own on its paper, or a template on another
 *  paper (its margins scaled, or kept with the room they leave when that is small). */
export type TypstMarginsNote =
   | { kind: 'blank'; marginMm: number }
   | { kind: 'template'; margins: PageMargins }
   | { kind: 'scaled'; marginMm: number; madeFor: PageShape }
   | { kind: 'madeFor'; madeFor: PageShape; smallRoom: PaperDimensions | null }

export function blankTypstChoice(page: PageShape, docAccent: string): NewTypstChoice {
   return { templateId: null, page, scaledMargins: false, docAccent, docTheme: 'light' }
}

/** Blank (null) keeps the page, accent and theme chosen so far; a template brings its own. */
export function chooseTypstTemplate(choice: NewTypstChoice, template: TypstTemplate | null): NewTypstChoice {
   if (template === null) return { ...choice, templateId: null, scaledMargins: false }
   return {
      templateId:    template.id,
      page:          templatePage(template.typst),
      scaledMargins: false,
      docAccent:     template.docAccent,
      docTheme:      template.docTheme,
   }
}

export function pickTypstPaper(choice: NewTypstChoice, id: PaperChoiceId): NewTypstChoice {
   return { ...choice, page: pickPaper(choice.page, id) }
}

export function turnTypstPage(choice: NewTypstChoice, orientation: Orientation): NewTypstChoice {
   return { ...choice, page: turnPage(choice.page, orientation) }
}

/** Sets a side of the custom paper; refused on a catalog paper and out of range. */
export function setTypstCustomSide(choice: NewTypstChoice, side: keyof PaperDimensions, millimetres: number): NewTypstChoice {
   if (!isCustomPaper(choice.page.paper) || !isCustomSide(millimetres)) return choice
   return { ...choice, page: { paper: { ...choice.page.paper, [side]: millimetres }, landscape: false } }
}

export function typstMarginsNote(choice: NewTypstChoice, template: TypstTemplate | null): TypstMarginsNote {
   const size = pageSizeMm(choice.page)
   if (template === null) return { kind: 'blank', marginMm: scaledMarginMm(size) }
   const madeFor = templatePage(template.typst)
   if (isSamePage(madeFor, choice.page)) return { kind: 'template', margins: template.typst.masters[0].margins }
   if (choice.scaledMargins) return { kind: 'scaled', marginMm: scaledMarginMm(size), madeFor }
   const room = textRoomMm(size, template.typst.masters[0].margins)
   return { kind: 'madeFor', madeFor, smallRoom: isTextRoomSmall(room) ? room : null }
}
