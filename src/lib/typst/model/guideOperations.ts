/*
 * The guides of a page template: added, moved, removed, cleared, recolored and moved to another category. Guides are
 * editor-only (the emitter never reads them), so every operation reports nothing touched and an undo never hands a
 * guide back as a selected node. A length position is stored in millimetres to the thousandth; a percent of the paper
 * stays a percent. A guide of a locked category takes no change, and no guide is added to one. The list is dropped
 * when it empties, so a template without guides is stored exactly as before guides existed. Guide ids are made by
 * the caller: an operation may run more than once and must give the same result each time.
 */

// -- Utils Imports --
import { CUSTOM_PAPER_MAX_MM, pageSizeMm } from '../paperCatalog'
import { MM_PER_UNIT, roundMillimetres } from '../../lengthUnits'
import { guideCategoryById, isGuideColor, isGuideLocked } from './guideCategories'
import { addGuideCategory } from './guideCategoryOperations'
import { masterShape } from './templateOperations'

// -- Type Imports --
import type { PaperDimensions } from '../paperCatalog'
import type { GuideCategory, GuidePosition, NodeId, OperationResult, PageGuide, PageMaster, TypstDocument } from './types'

// #############
// # CONSTANTS #
// #############

/** Two guides of one direction closer than this are one guide: an add there changes nothing, a move there merges. */
const SAME_GUIDE_MM = 0.01

// A percent is kept to four decimals: a ten-thousandth of a 5000 mm paper is half a micrometre.
const PERCENT_DECIMALS = 10_000

// ###########
// # HELPERS #
// ###########

function unchanged(document: TypstDocument): OperationResult {
   return { document, touched: [] }
}

function roundPercent(percent: number): number {
   return Math.round(percent * PERCENT_DECIMALS) / PERCENT_DECIMALS
}

/** The position as it is stored, or null when it is no position a guide can take: a length in millimetres from zero
 *  to the largest paper side, or a percent from 0 to 100. */
function storedPosition(at: GuidePosition): GuidePosition | null {
   if (at.unit === 'percent') {
      return Number.isFinite(at.value) && at.value >= 0 && at.value <= 100 ? { unit: 'percent', value: roundPercent(at.value) } : null
   }
   const millimetres = at.unit === 'pt' ? at.value * MM_PER_UNIT.pt : at.value
   if (!Number.isFinite(millimetres) || millimetres < 0 || millimetres > CUSTOM_PAPER_MAX_MM) return null
   return { unit: 'mm', value: roundMillimetres(millimetres) }
}

/** The guide of `guides` other than `exceptId` lying on `axis` at `millimetres` of `paper`, if any. */
function guideAt(guides: readonly PageGuide[], axis: PageGuide['axis'], millimetres: number, paper: PaperDimensions, exceptId: string | null): PageGuide | undefined {
   return guides.find(guide => guide.id !== exceptId && guide.axis === axis && Math.abs(guideMillimetres(guide, paper) - millimetres) < SAME_GUIDE_MM)
}

function masterAt(document: TypstDocument, masterId: NodeId): { master: PageMaster; index: number } | null {
   const index = document.masters.findIndex(master => master.id === masterId)
   return index === -1 ? null : { master: document.masters[index], index }
}

function withGuides(document: TypstDocument, index: number, master: PageMaster, guides: PageGuide[]): OperationResult {
   const { guides: _previous, ...rest } = master
   const next: PageMaster = guides.length === 0 ? rest : { ...rest, guides }
   const masters = document.masters.slice()
   masters[index] = next
   return { document: { ...document, masters }, touched: [] }
}

/** Replaces one guide of a template by `update`'s result. Refused for an unknown template or guide and for a guide
 *  of a locked category. */
function updateGuide(document: TypstDocument, masterId: NodeId, guideId: string, update: (guide: PageGuide) => PageGuide): OperationResult {
   const target = masterAt(document, masterId)
   const guide = target === null ? undefined : guidesOf(target.master).find(candidate => candidate.id === guideId)
   if (target === null || guide === undefined || isGuideLocked(document, guide)) return unchanged(document)
   const next = update(guide)
   if (next === guide) return unchanged(document)
   return withGuides(document, target.index, target.master, guidesOf(target.master).map(candidate => (candidate.id === guideId ? next : candidate)))
}

/** A guide as it is stored: fixed key order, its category and color only when set. */
function storedGuide(guide: PageGuide, at: GuidePosition): PageGuide {
   const stored: PageGuide = { id: guide.id, axis: guide.axis, at }
   if (guide.category !== undefined) stored.category = guide.category
   if (guide.color !== undefined) stored.color = guide.color.toLowerCase()
   return stored
}

// ##############
// # PUBLIC API #
// ##############

/** The paper a template prints on, in millimetres, which a percent guide is a percent of. */
export function masterPaperMm(master: Pick<PageMaster, 'paper' | 'landscape'>): PaperDimensions {
   return pageSizeMm(masterShape(master))
}

/** A guide's position in millimetres from the paper's left or top edge: a percent is of the paper's width for a
 *  vertical guide and of its height for a horizontal one. */
export function guideMillimetres(guide: Pick<PageGuide, 'axis' | 'at'>, paper: PaperDimensions): number {
   switch (guide.at.unit) {
      case 'mm':      return guide.at.value
      case 'pt':      return guide.at.value * MM_PER_UNIT.pt
      case 'percent': return guide.at.value / 100 * (guide.axis === 'vertical' ? paper.width : paper.height)
   }
}

/** The position `millimetres` from the edge, as a length in millimetres to the thousandth or as a percent of the
 *  paper side the axis measures, to four decimals. */
export function guidePositionIn(unit: 'mm' | 'percent', millimetres: number, axis: PageGuide['axis'], paper: PaperDimensions): GuidePosition {
   if (unit === 'mm') return { unit: 'mm', value: roundMillimetres(millimetres) }
   const side = axis === 'vertical' ? paper.width : paper.height
   return { unit: 'percent', value: side > 0 ? roundPercent(millimetres / side * 100) : 0 }
}

/** The kind of position a guide keeps when it is dragged or nudged: a percent stays a percent, a length is kept in
 *  millimetres. */
export function guidePositionUnit(at: GuidePosition): 'mm' | 'percent' {
   return at.unit === 'percent' ? 'percent' : 'mm'
}

/** The guides of a template, none when it has no list. */
export function guidesOf(master: Pick<PageMaster, 'guides'>): readonly PageGuide[] {
   return master.guides ?? []
}

/** The guides in the order the Guides section lists them: vertical ones first, then each direction by position on
 *  `paper`. */
export function guidesInListOrder(guides: readonly PageGuide[], paper: PaperDimensions): PageGuide[] {
   return guides.slice().sort((first, second) => (first.axis === second.axis
      ? guideMillimetres(first, paper) - guideMillimetres(second, paper)
      : first.axis === 'vertical' ? -1 : 1))
}

/** The guide of a template lying on `axis` at `at`, if any (within SAME_GUIDE_MM on the template's paper). */
export function guideLyingAt(master: Pick<PageMaster, 'guides' | 'paper' | 'landscape'>, axis: PageGuide['axis'], at: GuidePosition): PageGuide | undefined {
   const paper = masterPaperMm(master)
   return guideAt(guidesOf(master), axis, guideMillimetres({ axis, at }, paper), paper, null)
}

/** Adds a guide, last in the template's list. Refused for an id the template already uses, a position off the
 *  largest paper or past 100 %, a category the document does not hold or that is locked, and a color that is not
 *  `#rrggbb`; a guide landing on one of the same direction changes nothing, whatever the units. */
export function addGuide(document: TypstDocument, masterId: NodeId, guide: PageGuide): OperationResult {
   const target = masterAt(document, masterId)
   const at = storedPosition(guide.at)
   if (target === null || at === null || guide.id.trim() === '') return unchanged(document)
   if (guide.category !== undefined && guideCategoryById(document, guide.category) === undefined) return unchanged(document)
   if (isGuideLocked(document, guide) || (guide.color !== undefined && !isGuideColor(guide.color))) return unchanged(document)
   const guides = guidesOf(target.master)
   if (guides.some(existing => existing.id === guide.id)) return unchanged(document)
   const paper = masterPaperMm(target.master)
   if (guideAt(guides, guide.axis, guideMillimetres({ axis: guide.axis, at }, paper), paper, null) !== undefined) return unchanged(document)
   return withGuides(document, target.index, target.master, [...guides, storedGuide(guide, at)])
}

/** Moves a guide to `at`, stored in the unit given. Refused for a guide of a locked category and a position off the
 *  largest paper or past 100 %. Landing on another guide of the same direction merges the two: the moved one goes,
 *  in the same step. */
export function moveGuide(document: TypstDocument, masterId: NodeId, guideId: string, at: GuidePosition): OperationResult {
   const target = masterAt(document, masterId)
   const position = storedPosition(at)
   if (target === null || position === null) return unchanged(document)
   const guides = guidesOf(target.master)
   const moved = guides.find(guide => guide.id === guideId)
   if (moved === undefined || isGuideLocked(document, moved)) return unchanged(document)
   if (moved.at.unit === position.unit && moved.at.value === position.value) return unchanged(document)
   const paper = masterPaperMm(target.master)
   if (guideAt(guides, moved.axis, guideMillimetres({ axis: moved.axis, at: position }, paper), paper, guideId) !== undefined) {
      return withGuides(document, target.index, target.master, guides.filter(guide => guide.id !== guideId))
   }
   return withGuides(document, target.index, target.master, guides.map(guide => (guide.id === guideId ? storedGuide(guide, position) : guide)))
}

/** Removes a guide. Refused for a guide of a locked category. */
export function removeGuide(document: TypstDocument, masterId: NodeId, guideId: string): OperationResult {
   const target = masterAt(document, masterId)
   if (target === null) return unchanged(document)
   const guides = guidesOf(target.master)
   const removed = guides.find(guide => guide.id === guideId)
   if (removed === undefined || isGuideLocked(document, removed)) return unchanged(document)
   return withGuides(document, target.index, target.master, guides.filter(guide => guide.id !== guideId))
}

/** Removes every guide of a template but those of locked categories. */
export function clearGuides(document: TypstDocument, masterId: NodeId): OperationResult {
   const target = masterAt(document, masterId)
   if (target === null) return unchanged(document)
   const guides = guidesOf(target.master)
   const kept = guides.filter(guide => isGuideLocked(document, guide))
   return kept.length === guides.length ? unchanged(document) : withGuides(document, target.index, target.master, kept)
}

/** Gives a guide its own color (`#rrggbb`), or back its category's for null. Refused for a guide of a locked
 *  category. */
export function setGuideColor(document: TypstDocument, masterId: NodeId, guideId: string, color: string | null): OperationResult {
   if (color !== null && !isGuideColor(color)) return unchanged(document)
   const next = color?.toLowerCase()
   return updateGuide(document, masterId, guideId, guide => {
      if (guide.color === next) return guide
      const { color: _previous, ...rest } = guide
      return storedGuide(next === undefined ? rest : { ...rest, color: next }, guide.at)
   })
}

/** Moves a guide to a category of the document, or to Uncategorized for null; its own color is kept. Refused when
 *  the guide's category or the one it goes to is locked, and for a category the document does not hold. */
export function setGuideCategory(document: TypstDocument, masterId: NodeId, guideId: string, categoryId: string | null): OperationResult {
   if (categoryId !== null && guideCategoryById(document, categoryId) === undefined) return unchanged(document)
   const destination = categoryId === null ? {} : { category: categoryId }
   if (isGuideLocked(document, destination)) return unchanged(document)
   return updateGuide(document, masterId, guideId, guide => {
      if ((guide.category ?? null) === categoryId) return guide
      const { category: _previous, ...rest } = guide
      return storedGuide({ ...rest, ...destination }, guide.at)
   })
}

/** Adds a category and a guide in it, as one change: refused whole when either is refused, so a refused guide never
 *  leaves an empty category behind. */
export function addGuideInNewCategory(document: TypstDocument, masterId: NodeId, category: GuideCategory, guide: PageGuide): OperationResult {
   const withCategory = addGuideCategory(document, category)
   if (withCategory.document === document) return unchanged(document)
   const added = addGuide(withCategory.document, masterId, { ...guide, category: category.id })
   return added.document === withCategory.document ? unchanged(document) : added
}
