/*
 * The guide categories of a document: added, renamed, recolored, shown or hidden, locked or unlocked, and deleted.
 * Uncategorized (a null category id) takes every setting but the name and is never deleted. Categories are
 * editor-only, so every operation reports nothing touched. The list is dropped when it empties and Uncategorized's
 * settings when they are all back to their defaults, so a document without categories stores as one that never had
 * any. A deleted category's guides move to Uncategorized and keep their own colors.
 */

// -- Utils Imports --
import { guideCategoryById, guideCategoryNameProblem, isGuideColor, UNCATEGORIZED_COLOR } from './guideCategories'

// -- Type Imports --
import type { GuideCategory, GuideCategoryState, OperationResult, PageGuide, TypstDocument } from './types'

// ###########
// # HELPERS #
// ###########

/** A change to one category's settings, which returns the settings themselves when nothing changes. */
type SettingsUpdate = <State extends GuideCategoryState>(state: State) => State

function unchanged(document: TypstDocument): OperationResult {
   return { document, touched: [] }
}

/** A category as it is stored: fixed key order, the color in lower case, the flags only when set. */
function storedCategory(category: GuideCategory): GuideCategory {
   const stored: GuideCategory = { id: category.id, name: category.name.trim(), color: category.color.toLowerCase() }
   if (category.hidden === true) stored.hidden = true
   if (category.locked === true) stored.locked = true
   return stored
}

function withCategories(document: TypstDocument, categories: GuideCategory[]): TypstDocument {
   const { guideCategories: _previous, ...rest } = document
   return categories.length === 0 ? rest : { ...rest, guideCategories: categories }
}

/** The document with Uncategorized's settings, its default color left out and the settings dropped when empty. */
function withUncategorized(document: TypstDocument, state: GuideCategoryState): TypstDocument {
   const { uncategorizedGuides: _previous, ...rest } = document
   const stored: GuideCategoryState = {}
   if (state.color !== undefined && state.color.toLowerCase() !== UNCATEGORIZED_COLOR) stored.color = state.color.toLowerCase()
   if (state.hidden === true) stored.hidden = true
   if (state.locked === true) stored.locked = true
   return Object.keys(stored).length === 0 ? rest : { ...rest, uncategorizedGuides: stored }
}

function withFlag<State extends GuideCategoryState>(state: State, key: 'hidden' | 'locked', isOn: boolean): State {
   if ((state[key] === true) === isOn) return state
   const { [key]: _previous, ...rest } = state
   return (isOn ? { ...rest, [key]: true } : rest) as State
}

function updateCategory(document: TypstDocument, categoryId: string, update: (category: GuideCategory) => GuideCategory): OperationResult {
   const categories = document.guideCategories ?? []
   const index = categories.findIndex(category => category.id === categoryId)
   if (index === -1) return unchanged(document)
   const next = update(categories[index])
   if (next === categories[index]) return unchanged(document)
   const list = categories.slice()
   list[index] = storedCategory(next)
   return { document: withCategories(document, list), touched: [] }
}

/** Runs `update` on the settings of a category, or of Uncategorized for null. */
function updateSettings(document: TypstDocument, categoryId: string | null, update: SettingsUpdate): OperationResult {
   if (categoryId !== null) return updateCategory(document, categoryId, update)
   const before = document.uncategorizedGuides ?? {}
   const next = update(before)
   return next === before ? unchanged(document) : { document: withUncategorized(document, next), touched: [] }
}

function withoutCategory(guide: PageGuide): PageGuide {
   const { category: _moved, ...rest } = guide
   return rest
}

// ##############
// # PUBLIC API #
// ##############

/** Adds a category, last in the list. Refused for an empty or used id, an empty or taken name and a color that is
 *  not `#rrggbb`. */
export function addGuideCategory(document: TypstDocument, category: GuideCategory): OperationResult {
   if (category.id.trim() === '' || guideCategoryById(document, category.id) !== undefined) return unchanged(document)
   if (guideCategoryNameProblem(document, category.name, null) !== null || !isGuideColor(category.color)) return unchanged(document)
   return { document: withCategories(document, [...(document.guideCategories ?? []), storedCategory(category)]), touched: [] }
}

/** Renames a category, trimmed. Refused for an empty name or one another category has. */
export function renameGuideCategory(document: TypstDocument, categoryId: string, name: string): OperationResult {
   if (guideCategoryNameProblem(document, name, categoryId) !== null) return unchanged(document)
   const trimmed = name.trim()
   return updateCategory(document, categoryId, category => (category.name === trimmed ? category : { ...category, name: trimmed }))
}

/** Sets a category's color, or Uncategorized's for null; Uncategorized back on its default color stores none. */
export function setGuideCategoryColor(document: TypstDocument, categoryId: string | null, color: string): OperationResult {
   if (!isGuideColor(color)) return unchanged(document)
   const next = color.toLowerCase()
   return updateSettings(document, categoryId, state => ((state.color ?? UNCATEGORIZED_COLOR).toLowerCase() === next ? state : { ...state, color: next }))
}

/** Shows or hides the guides of a category, or of Uncategorized for null: hidden guides are neither drawn nor
 *  snapped to. */
export function setGuideCategoryShown(document: TypstDocument, categoryId: string | null, shown: boolean): OperationResult {
   return updateSettings(document, categoryId, state => withFlag(state, 'hidden', !shown))
}

export function setGuideCategoryLocked(document: TypstDocument, categoryId: string | null, locked: boolean): OperationResult {
   return updateSettings(document, categoryId, state => withFlag(state, 'locked', locked))
}

/** Deletes a category: its guides on every page template move to Uncategorized, each keeping its own color.
 *  Refused while the category is locked. */
export function deleteGuideCategory(document: TypstDocument, categoryId: string): OperationResult {
   const category = guideCategoryById(document, categoryId)
   if (category === undefined || category.locked === true) return unchanged(document)
   const masters = document.masters.map(master => {
      if (master.guides === undefined || !master.guides.some(guide => guide.category === categoryId)) return master
      return { ...master, guides: master.guides.map(guide => (guide.category === categoryId ? withoutCategory(guide) : guide)) }
   })
   const categories = (document.guideCategories ?? []).filter(candidate => candidate.id !== categoryId)
   return { document: withCategories({ ...document, masters }, categories), touched: [] }
}
