/*
 * Where a new guide goes and what the New guide window opens on. A new guide goes to the category the tab's last guide
 * went to, while the document still holds it and it is not locked; otherwise to Uncategorized. The window opens on the
 * template it was asked for, the document's first when none is named or the named one is gone. Without a pressed
 * point (the ruler corner, the View menu) it opens on a vertical guide at the paper's center.
 */

// -- Utils Imports --
import { guideCategoryById, guideCategoryOf, uncategorizedGuideCategory } from './model/guideCategories'

// -- Type Imports --
import type { ResolvedGuideCategory } from './model/guideCategories'
import type { GuidePosition, NodeId, PageGuide, PageMaster, TypstDocument } from './model/types'

// #########
// # TYPES #
// #########

/** The New guide window, asked for: the guide it opens on, told apart from an earlier ask by `serial`. */
export interface NewGuideRequest {
   axis:     PageGuide['axis']
   at:       GuidePosition
   /** The template of the page under the pointer, or of the page in view; null for the document's first. */
   masterId: NodeId | null
   serial:   number
}

export type NewGuideAsk = Omit<NewGuideRequest, 'serial'>

/** What the window opens on: the template, the guide and the category it goes to. */
export interface NewGuideDefaults {
   master:   PageMaster
   axis:     PageGuide['axis']
   at:       GuidePosition
   category: ResolvedGuideCategory
}

// ##############
// # PUBLIC API #
// ##############

/** A vertical guide at 50 % of the paper's width, on the template `masterId`. */
export function newGuideAtCenter(masterId: NodeId | null): NewGuideAsk {
   return { axis: 'vertical', at: { unit: 'percent', value: 50 }, masterId }
}

/** The category a new guide goes to: `lastCategory` while the document holds it unlocked, else Uncategorized (which
 *  may itself be locked: the caller refuses the guide then). */
export function newGuideCategory(document: TypstDocument, lastCategory: string | null): ResolvedGuideCategory {
   const last = lastCategory === null ? undefined : guideCategoryById(document, lastCategory)
   return last === undefined || last.locked === true ? uncategorizedGuideCategory(document) : guideCategoryOf(document, { category: last.id })
}

/** The guide category a new guide is stored with: none for Uncategorized. */
export function categoryField(category: Pick<ResolvedGuideCategory, 'id'>): Pick<PageGuide, 'category'> {
   return category.id === null ? {} : { category: category.id }
}

export function defaultNewGuide(document: TypstDocument, ask: NewGuideAsk, lastCategory: string | null): NewGuideDefaults {
   const master = document.masters.find(candidate => candidate.id === ask.masterId) ?? document.masters[0]
   return { master, axis: ask.axis, at: ask.at, category: newGuideCategory(document, lastCategory) }
}
