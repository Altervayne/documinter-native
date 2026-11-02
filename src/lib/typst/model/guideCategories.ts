/*
 * Reading the guide categories of a document. Categories are document wide, listed in the document's order, with
 * Uncategorized always last: it is not stored as a category, only its settings are, and a guide without a category,
 * or naming one the document does not hold, belongs to it. A guide takes its category's color unless it has its own.
 */

// -- Utils Imports --
import { foldForSearch } from '../../foldForSearch'

// -- Type Imports --
import type { GuideCategory, PageGuide, TypstDocument } from './types'

// #############
// # CONSTANTS #
// #############

/** Uncategorized's color until it is given another. */
export const UNCATEGORIZED_COLOR = '#1d4ed8'

/** The colors the category picker offers, in its order. */
export const GUIDE_CATEGORY_PRESETS: readonly string[] = ['#c2410c', '#be185d', '#1d4ed8', '#0e7490', '#4d7c0f', '#6d28d9']

const GUIDE_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/

// #########
// # TYPES #
// #########

/** A category as the page, the rulers and the lists show it; `id` and `name` are null for Uncategorized. */
export interface ResolvedGuideCategory {
   id:       string | null
   name:     string | null
   color:    string
   isShown:  boolean
   isLocked: boolean
}

// ###########
// # HELPERS #
// ###########

function resolvedCategory(category: GuideCategory): ResolvedGuideCategory {
   return { id: category.id, name: category.name, color: category.color, isShown: category.hidden !== true, isLocked: category.locked === true }
}

// ##############
// # PUBLIC API #
// ##############

/** Whether `value` is a color a guide or a category stores: `#rrggbb`. */
export function isGuideColor(value: string): boolean {
   return GUIDE_COLOR_PATTERN.test(value)
}

export function guideCategoryById(document: TypstDocument, categoryId: string): GuideCategory | undefined {
   return document.guideCategories?.find(category => category.id === categoryId)
}

/** Uncategorized with its settings. */
export function uncategorizedGuideCategory(document: TypstDocument): ResolvedGuideCategory {
   const state = document.uncategorizedGuides
   return { id: null, name: null, color: state?.color ?? UNCATEGORIZED_COLOR, isShown: state?.hidden !== true, isLocked: state?.locked === true }
}

/** Every category in list order, Uncategorized last. */
export function resolvedGuideCategories(document: TypstDocument): ResolvedGuideCategory[] {
   return [...(document.guideCategories ?? []).map(resolvedCategory), uncategorizedGuideCategory(document)]
}

/** The category a guide belongs to. A new guide (`{}`) belongs to Uncategorized. */
export function guideCategoryOf(document: TypstDocument, guide: Pick<PageGuide, 'category'>): ResolvedGuideCategory {
   const category = guide.category === undefined ? undefined : guideCategoryById(document, guide.category)
   return category === undefined ? uncategorizedGuideCategory(document) : resolvedCategory(category)
}

export function guideColorOf(document: TypstDocument, guide: Pick<PageGuide, 'category' | 'color'>): string {
   return guide.color ?? guideCategoryOf(document, guide).color
}

export function isGuideShown(document: TypstDocument, guide: Pick<PageGuide, 'category'>): boolean {
   return guideCategoryOf(document, guide).isShown
}

export function isGuideLocked(document: TypstDocument, guide: Pick<PageGuide, 'category'>): boolean {
   return guideCategoryOf(document, guide).isLocked
}

/** The guides whose category is shown: the only ones drawn and snapped to. */
export function shownGuides(document: TypstDocument, guides: readonly PageGuide[]): PageGuide[] {
   return guides.filter(guide => isGuideShown(document, guide))
}

/** How many guides a category (Uncategorized for null) holds across every page template of the document. */
export function guideCountIn(document: TypstDocument, categoryId: string | null): number {
   let count = 0
   for (const master of document.masters) {
      for (const guide of master.guides ?? []) {
         if (guideCategoryOf(document, guide).id === categoryId) count++
      }
   }
   return count
}

/** What is wrong with `name` for a category other than `exceptId`: empty once trimmed, or the name of another
 *  category with accents and letter case ignored. */
export function guideCategoryNameProblem(document: TypstDocument, name: string, exceptId: string | null): 'empty' | 'duplicate' | null {
   const folded = foldForSearch(name.trim())
   if (folded === '') return 'empty'
   const isTaken = (document.guideCategories ?? []).some(category => category.id !== exceptId && foldForSearch(category.name) === folded)
   return isTaken ? 'duplicate' : null
}

/** The name a new category starts with: `pattern` ('Category {n}') with the first free number from 2. */
export function nextGuideCategoryName(document: TypstDocument, pattern: string): string {
   for (let number = 2; ; number++) {
      const name = pattern.replace('{n}', String(number))
      if (guideCategoryNameProblem(document, name, null) === null) return name
   }
}

/** The color a new category starts with: the first preset no category uses, Uncategorized included; once every
 *  preset is taken, the presets in turn. */
export function nextGuideCategoryColor(document: TypstDocument): string {
   const used = new Set(resolvedGuideCategories(document).map(category => category.color.toLowerCase()))
   const free = GUIDE_CATEGORY_PRESETS.find(color => !used.has(color))
   return free ?? GUIDE_CATEGORY_PRESETS[(document.guideCategories?.length ?? 0) % GUIDE_CATEGORY_PRESETS.length]
}
