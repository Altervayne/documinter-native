/*
 * The guides of a page template: added, moved, removed, cleared, locked and unlocked. Guides are editor-only (the
 * emitter never reads them), so every operation reports nothing touched and an undo never hands a guide back as a
 * selected node. A position is stored in millimetres to the thousandth. A locked template refuses every change but
 * the unlock. The list is dropped when it empties and the lock when it is lifted, so a template without guides is
 * stored exactly as before guides existed. Guide ids are made by the caller: an operation may run more than once and
 * must give the same result each time.
 */

// -- Utils Imports --
import { CUSTOM_PAPER_MAX_MM } from '../paperCatalog'
import { MM_PER_UNIT, roundMillimetres } from '../../lengthUnits'

// -- Type Imports --
import type { Length, NodeId, OperationResult, PageGuide, PageMaster, TypstDocument } from './types'

// #############
// # CONSTANTS #
// #############

/** Two guides of one direction closer than this are one guide: an add there changes nothing, a move there merges. */
const SAME_GUIDE_MM = 0.01

// ###########
// # HELPERS #
// ###########

function unchanged(document: TypstDocument): OperationResult {
   return { document, touched: [] }
}

/** A guide's position in millimetres; NaN for a length guides never take (em). */
export function guideMillimetres(at: Length): number {
   switch (at.unit) {
      case 'mm': return at.value
      case 'pt': return at.value * MM_PER_UNIT.pt
      case 'em': return Number.NaN
   }
}

/** The position as it is stored, or null when it is no position a guide can take. */
function storedPosition(at: Length): Length | null {
   const millimetres = guideMillimetres(at)
   if (!Number.isFinite(millimetres) || millimetres < 0 || millimetres > CUSTOM_PAPER_MAX_MM) return null
   return { unit: 'mm', value: roundMillimetres(millimetres) }
}

/** The guide of `guides` other than `exceptId` lying on `axis` at `millimetres`, if any. */
function guideAt(guides: readonly PageGuide[], axis: PageGuide['axis'], millimetres: number, exceptId: string | null): PageGuide | undefined {
   return guides.find(guide => guide.id !== exceptId && guide.axis === axis && Math.abs(guideMillimetres(guide.at) - millimetres) < SAME_GUIDE_MM)
}

/** The master to edit: present and, unless `evenLocked`, unlocked. */
function editableMaster(document: TypstDocument, masterId: NodeId, evenLocked = false): { master: PageMaster; index: number } | null {
   const index = document.masters.findIndex(master => master.id === masterId)
   if (index === -1) return null
   const master = document.masters[index]
   if (!evenLocked && master.guidesLocked === true) return null
   return { master, index }
}

function withGuides(document: TypstDocument, index: number, master: PageMaster, guides: PageGuide[]): OperationResult {
   const { guides: _previous, ...rest } = master
   const next: PageMaster = guides.length === 0 ? rest : { ...rest, guides }
   const masters = document.masters.slice()
   masters[index] = next
   return { document: { ...document, masters }, touched: [] }
}

// ##############
// # PUBLIC API #
// ##############

/** The guides of a template, none when it has no list. */
export function guidesOf(master: Pick<PageMaster, 'guides'>): readonly PageGuide[] {
   return master.guides ?? []
}

/** The guides in the order the Guides section lists them: vertical ones first, then each direction by position. */
export function guidesInListOrder(guides: readonly PageGuide[]): PageGuide[] {
   return guides.slice().sort((first, second) => (first.axis === second.axis
      ? guideMillimetres(first.at) - guideMillimetres(second.at)
      : first.axis === 'vertical' ? -1 : 1))
}

/** The guide of a template lying on `axis` at `at`, if any (within SAME_GUIDE_MM). */
export function guideLyingAt(master: Pick<PageMaster, 'guides'>, axis: PageGuide['axis'], at: Length): PageGuide | undefined {
   return guideAt(guidesOf(master), axis, guideMillimetres(at), null)
}

/** Adds a guide, last in the template's list. Refused on a locked template, for an id the template already uses and
 *  for a position off the largest paper; a guide landing on one of the same direction changes nothing. */
export function addGuide(document: TypstDocument, masterId: NodeId, guide: PageGuide): OperationResult {
   const target = editableMaster(document, masterId)
   const at = storedPosition(guide.at)
   if (target === null || at === null || guide.id.trim() === '') return unchanged(document)
   const guides = guidesOf(target.master)
   if (guides.some(existing => existing.id === guide.id)) return unchanged(document)
   if (guideAt(guides, guide.axis, at.value, null) !== undefined) return unchanged(document)
   return withGuides(document, target.index, target.master, [...guides, { id: guide.id, axis: guide.axis, at }])
}

/** Moves a guide to `at`. Refused on a locked template and off the largest paper. Landing on another guide of the
 *  same direction merges the two: the moved one goes, in the same step. */
export function moveGuide(document: TypstDocument, masterId: NodeId, guideId: string, at: Length): OperationResult {
   const target = editableMaster(document, masterId)
   const position = storedPosition(at)
   if (target === null || position === null) return unchanged(document)
   const guides = guidesOf(target.master)
   const moved = guides.find(guide => guide.id === guideId)
   if (moved === undefined) return unchanged(document)
   if (moved.at.unit === 'mm' && moved.at.value === position.value) return unchanged(document)
   if (guideAt(guides, moved.axis, position.value, guideId) !== undefined) {
      return withGuides(document, target.index, target.master, guides.filter(guide => guide.id !== guideId))
   }
   return withGuides(document, target.index, target.master, guides.map(guide => (guide.id === guideId ? { id: guide.id, axis: guide.axis, at: position } : guide)))
}

/** Removes a guide. Refused on a locked template. */
export function removeGuide(document: TypstDocument, masterId: NodeId, guideId: string): OperationResult {
   const target = editableMaster(document, masterId)
   if (target === null) return unchanged(document)
   const guides = guidesOf(target.master)
   if (!guides.some(guide => guide.id === guideId)) return unchanged(document)
   return withGuides(document, target.index, target.master, guides.filter(guide => guide.id !== guideId))
}

/** Removes every guide of a template. Refused on a locked template. */
export function clearGuides(document: TypstDocument, masterId: NodeId): OperationResult {
   const target = editableMaster(document, masterId)
   if (target === null || target.master.guides === undefined) return unchanged(document)
   return withGuides(document, target.index, target.master, [])
}

/** Locks or unlocks a template's guides; the lock is saved with the template, and dropped when lifted. */
export function setGuidesLocked(document: TypstDocument, masterId: NodeId, locked: boolean): OperationResult {
   const target = editableMaster(document, masterId, true)
   if (target === null || (target.master.guidesLocked === true) === locked) return unchanged(document)
   const { guidesLocked: _previous, ...rest } = target.master
   const masters = document.masters.slice()
   masters[target.index] = locked ? { ...rest, guidesLocked: true } : rest
   return { document: { ...document, masters }, touched: [] }
}
