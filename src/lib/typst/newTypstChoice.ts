/*
 * The Typst side of the New document dialog: Blank or a template, the page (paper and shape, under the orientation
 * rule of paperChoice.ts) and whether a template's margins are scaled to a paper it was not made for. Picking a
 * template brings its page; going back to Blank keeps the page chosen so far. A Typst document prints on paper, so
 * it has no accent or theme to choose. The margins line under the paper cards reads the choice through
 * typstMarginsNote.
 */

// -- Utils Imports --
import { isCustomPaper, isCustomSide, pageSizeMm } from './paperCatalog'
import { pickPaper, turnPage } from './paperChoice'
import { isTextRoomSmall, newDocumentMarginMm, textRoomMm } from './paperMargins'
import { savedVersionOf } from './schemas/schemaVersion'
import { isSamePage, templatePage } from './templateLibrary/templatePaper'

// -- Type Imports --
import type { PageMargins } from '../format'
import type { LengthUnit } from '../lengthUnits'
import type { SchemaRecord } from '../schemaRecord'
import type { Orientation, PageShape, PaperChoiceId, PaperDimensions } from './paperCatalog'
import type { SchemaVersion } from './schemas/schemaVersion'
import type { TypstTemplate } from './templateLibrary/typstTemplate'

export interface NewTypstChoice {
   /** The chosen template's id; null for Blank. */
   templateId:    string | null
   page:          PageShape
   /** A template's margins scaled to the chosen paper, set by the small-room warning's button. */
   scaledMargins: boolean
   /** The schema whose fields the document starts with. Kept while a template brings its own (`startingSchema`). */
   schema?:       SchemaRecord
}

/** What the margins line says: Blank's scaled margins, a template's own on its paper, or a template on another
 *  paper (its margins scaled, or kept with the room they leave when that is small). */
export type TypstMarginsNote =
   | { kind: 'blank'; marginMm: number }
   | { kind: 'template'; margins: PageMargins }
   | { kind: 'scaled'; marginMm: number; madeFor: PageShape }
   | { kind: 'madeFor'; madeFor: PageShape; smallRoom: PaperDimensions | null }

export function blankTypstChoice(page: PageShape): NewTypstChoice {
   return { templateId: null, page, scaledMargins: false }
}

/** Blank (null) keeps the page chosen so far; a template brings its own. The schema stays chosen either way. */
export function chooseTypstTemplate(choice: NewTypstChoice, template: TypstTemplate | null): NewTypstChoice {
   if (template === null) return { ...choice, templateId: null, scaledMargins: false }
   return { ...choice, templateId: template.id, page: templatePage(template.typst), scaledMargins: false }
}

/** A template with data fields brings its own schema, or none: no other can be chosen with it. */
export function templateHasFields(template: TypstTemplate | null): boolean {
   return (template?.typst.press?.fields.length ?? 0) > 0
}

/** The version the new document starts with, if any. */
export function startingSchema(choice: NewTypstChoice, template: TypstTemplate | null): SchemaVersion | null {
   return choice.schema === undefined || templateHasFields(template) ? null : savedVersionOf(choice.schema)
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

/** The margins line for `choice`; new margins land on the round values of `lengthUnit`, as the document will get. */
export function typstMarginsNote(choice: NewTypstChoice, template: TypstTemplate | null, lengthUnit: LengthUnit = 'mm'): TypstMarginsNote {
   const size = pageSizeMm(choice.page)
   if (template === null) return { kind: 'blank', marginMm: newDocumentMarginMm(size, lengthUnit) }
   const madeFor = templatePage(template.typst)
   if (isSamePage(madeFor, choice.page)) return { kind: 'template', margins: template.typst.masters[0].margins }
   if (choice.scaledMargins) return { kind: 'scaled', marginMm: newDocumentMarginMm(size, lengthUnit), madeFor }
   const room = textRoomMm(size, template.typst.masters[0].margins)
   return { kind: 'madeFor', madeFor, smallRoom: isTextRoomSmall(room) ? room : null }
}
