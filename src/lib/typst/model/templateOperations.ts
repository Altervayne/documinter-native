/*
 * The page template edits template mode makes besides node edits: the template's own settings (name, paper,
 * orientation, margins), all through updateMaster, and which pages a template node prints on, which moves it
 * between the template's every-page, first-page and following-pages lists of the same region. Each is one undo step
 * and returns the input document when nothing changes.
 */

// -- Utils Imports --
import { findMaster, findNode, masterList, masterRegionParent } from './nodeIndex'
import { updateMaster } from './masters'
import { moveNode } from './operations'

// -- Type Imports --
import type { PageMargins } from '../../format'
import type { MasterPages, NodeId, OperationResult, PaperSize, TypstDocument } from './types'

/** The pages a template list prints on; kept apart from templateMode.ts so the model does not import the canvas. */
type ListPages = 'every' | MasterPages

// #############
// # CONSTANTS #
// #############

// A margin wider than this would leave no page to write on at any paper size the model has.
const MARGIN_MAX_MM = 100

function unchanged(document: TypstDocument): OperationResult {
   return { document, touched: [] }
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

export function setMasterPaper(document: TypstDocument, masterId: NodeId, paper: PaperSize): OperationResult {
   return updateMaster(document, masterId, { paper })
}

/** Turns a template's pages to landscape, or back to portrait (stored absent). */
export function setMasterOrientation(document: TypstDocument, masterId: NodeId, orientation: 'portrait' | 'landscape'): OperationResult {
   return updateMaster(document, masterId, { landscape: orientation === 'landscape' ? true : undefined })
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
