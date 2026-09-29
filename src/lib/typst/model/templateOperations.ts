/*
 * The page template edits template mode makes besides node edits: the template's own settings (name, paper,
 * orientation, margins), all through updateMaster, and which pages a template node prints on, which moves it
 * between the template's every-page, first-page and following-pages lists of the same region. Each is one undo step
 * and returns the input document when nothing changes.
 */

// -- Utils Imports --
import { isCustomPaper, isCustomSide } from '../paperCatalog'
import { pickPaper, turnPage } from '../paperChoice'
import { findMaster, findNode, masterList, masterRegionParent } from './nodeIndex'
import { updateMaster } from './masters'
import { moveNode } from './operations'

// -- Type Imports --
import type { PageMargins } from '../../format'
import type { Orientation, PageShape, PaperChoiceId } from '../paperCatalog'
import type { MasterPages, NodeId, OperationResult, PageMaster, TypstDocument } from './types'

/** The pages a template list prints on; kept apart from templateMode.ts so the model does not import the canvas. */
type ListPages = 'every' | MasterPages

// #############
// # CONSTANTS #
// #############

// The widest margin a template takes, on any paper.
const MARGIN_MAX_MM = 100

function unchanged(document: TypstDocument): OperationResult {
   return { document, touched: [] }
}

/** A template's paper and shape, as the orientation rule reads them. */
export function masterShape(master: Pick<PageMaster, 'paper' | 'landscape'>): PageShape {
   return { paper: master.paper, landscape: master.landscape === true }
}

// ############
// # SETTINGS #
// ############

/** Renames a page template. A blank name is refused. */
export function renameMaster(document: TypstDocument, masterId: NodeId, name: string): OperationResult {
   const trimmed = name.trim()
   if (trimmed === '') return unchanged(document)
   return updateMaster(document, masterId, { name: trimmed })
}

/** Puts a template on `page`: its paper and shape in one step. A custom paper keeps its own shape and never
 *  stores `landscape`; a custom side outside the range is refused. */
export function setMasterPage(document: TypstDocument, masterId: NodeId, page: PageShape): OperationResult {
   const master = findMaster(document, masterId)
   if (master === null) return unchanged(document)
   const { paper } = page
   if (isCustomPaper(paper) && !(isCustomSide(paper.width) && isCustomSide(paper.height))) return unchanged(document)
   const landscape = !isCustomPaper(paper) && page.landscape ? true : undefined
   const current = master.paper
   const samePaper = isCustomPaper(paper) && isCustomPaper(current)
      ? paper.width === current.width && paper.height === current.height
      : paper === current
   if (samePaper && landscape === master.landscape) return unchanged(document)
   return updateMaster(document, masterId, { paper: isCustomPaper(paper) ? { width: paper.width, height: paper.height } : paper, landscape })
}

/** Picks a paper for a template under the orientation rule (paperChoice.ts). */
export function setMasterPaper(document: TypstDocument, masterId: NodeId, id: PaperChoiceId): OperationResult {
   const master = findMaster(document, masterId)
   if (master === null) return unchanged(document)
   return setMasterPage(document, masterId, pickPaper(masterShape(master), id))
}

/** Turns a template's pages to landscape, or back to portrait (stored absent). A custom paper swaps its sides. */
export function setMasterOrientation(document: TypstDocument, masterId: NodeId, orientation: Orientation): OperationResult {
   const master = findMaster(document, masterId)
   if (master === null) return unchanged(document)
   return setMasterPage(document, masterId, turnPage(masterShape(master), orientation))
}

/** Sets one side of a template's custom paper, in millimetres. Refused on a catalog paper and out of range. */
export function setMasterCustomSide(document: TypstDocument, masterId: NodeId, side: 'width' | 'height', millimetres: number): OperationResult {
   const master = findMaster(document, masterId)
   if (master === null || !isCustomPaper(master.paper)) return unchanged(document)
   return setMasterPage(document, masterId, { paper: { ...master.paper, [side]: millimetres }, landscape: false })
}

/** Sets one or more margins, in millimetres. A margin below zero, past the maximum or not a number is refused. */
export function setMasterMargins(document: TypstDocument, masterId: NodeId, patch: Partial<PageMargins>): OperationResult {
   const master = findMaster(document, masterId)
   if (master === null) return unchanged(document)
   const values = Object.values(patch)
   if (values.some(value => value === undefined || !Number.isFinite(value) || value < 0 || value > MARGIN_MAX_MM)) return unchanged(document)
   const margins: PageMargins = { ...master.margins, ...patch }
   const { top, right, bottom, left } = master.margins
   if (margins.top === top && margins.right === right && margins.bottom === bottom && margins.left === left) return unchanged(document)
   return updateMaster(document, masterId, { margins })
}

// ############
// # SHOWS ON #
// ############

/** Moves a node a page template list holds directly to the list of the same region printing on `showsOn`, last in
 *  it (in front of what it already holds). A node of the flow or nested deeper is refused. */
export function setShowsOn(document: TypstDocument, nodeId: NodeId, showsOn: ListPages): OperationResult {
   const location = findNode(document, nodeId)
   if (location === null || location.parent.kind !== 'masterRegion') return unchanged(document)
   const { masterId, region } = location.parent
   const current = location.parent.pages ?? 'every'
   if (current === showsOn) return unchanged(document)
   const master = findMaster(document, masterId)
   if (master === null) return unchanged(document)
   const pages = showsOn === 'every' ? null : showsOn
   const length = masterList(master, region, pages)?.length ?? 0
   return moveNode(document, nodeId, masterRegionParent(masterId, region, pages), length)
}
