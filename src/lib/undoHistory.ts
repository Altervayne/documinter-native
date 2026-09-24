/*
 * Per-tab undo/redo over a document's undoable slice: a pure reducer plus its snapshot type. No clock of
 * its own (the caller passes the time and tuning constants). A snapshot holds references to the
 * immutable model, never a deep clone, so successive snapshots share every untouched subtree. History is
 * session-only and lives outside OpenDocument, so it never reaches autosave or serialization.
 */

// -- Type Imports --
import type { DocMeta, DocumentChrome } from '../types'
import type { NodeId } from './typst/model/types'

// #########
// # TYPES #
// #########

/** The undoable slice of one document: the fields the binder persists, nothing tab-local. A Typst document
 *  snapshot holds its own asset table, so undoing an image delete brings the bytes back with it. */
export type DocSnapshot = DocumentChrome & {
   meta:      DocMeta
   docTheme:  'light' | 'dark'
   docAccent: string
}

/** One step of history: the slice to restore, and the Typst node ids the edit it undoes touched, so the
 *  node can be handed back selected. */
export interface HistoryEntry {
   snapshot: DocSnapshot
   touched:  readonly NodeId[]
}

/**
 * One tab's history. `undo` holds prior entries oldest-first (the last element is the state to restore
 * next); `redo` holds entries undone away, ready to re-apply. `lastKind` / `lastEditAt` drive coalescing
 * so a burst of same-kind edits collapses into one entry.
 */
export interface UndoHistory {
   undo:       HistoryEntry[]
   redo:       HistoryEntry[]
   lastKind:   string | null
   lastEditAt: number
}

/** How one edit is recorded. `coalesce: false` always opens a new entry and closes the coalescing window
 *  behind it, so a structural edit never merges into the typing around it. */
export interface RecordOptions {
   coalesce?: boolean
   touched?:  readonly NodeId[]
}

/** What an undo or redo restores, and the node ids to hand back selected. */
export interface HistoryStep {
   history:  UndoHistory
   snapshot: DocSnapshot
   touched:  readonly NodeId[]
}

// #############
// # CONSTANTS #
// #############

/** Consecutive same-kind edits closer than this merge into one history entry, so a slider drag or a
 *  rapid repeat does not spawn dozens of steps. */
export const COALESCE_MS = 500

/** Upper bound on undo entries per tab; oldest drop first, bounding memory (base64 images are the heavy
 *  payload, and dropping the oldest snapshot releases what it uniquely retained). */
export const HISTORY_DEPTH_CAP = 50

// #############
// # REDUCER   #
// #############

/** A fresh, empty history for a new or opened tab. */
export function emptyHistory(): UndoHistory {
   return { undo: [], redo: [], lastKind: null, lastEditAt: 0 }
}

export function canUndo(history: UndoHistory): boolean {
   return history.undo.length > 0
}

export function canRedo(history: UndoHistory): boolean {
   return history.redo.length > 0
}

function mergedTouched(first: readonly NodeId[], second: readonly NodeId[]): NodeId[] {
   return [...new Set([...first, ...second])]
}

/**
 * Fold a committed edit into the history: push the pre-edit slice onto the undo stack and drop any
 * redo (a new edit invalidates the redo branch). When the edit is the same kind as the last and lands
 * within the coalescing window, the existing top is kept as the single restore point and only the
 * window slides, so a burst of like edits stays one entry.
 */
export function recordEdit(
   history:    UndoHistory,
   before:     DocSnapshot,
   kind:       string,
   now:        number,
   coalesceMs: number,
   depthCap:   number,
   options:    RecordOptions = {},
): UndoHistory {
   const touched = options.touched ?? []
   const canCoalesce = options.coalesce !== false
   const coalesce =
      canCoalesce &&
      history.undo.length > 0 &&
      kind === history.lastKind &&
      now - history.lastEditAt <= coalesceMs
   if (coalesce) {
      const undo = [...history.undo]
      const top = undo[undo.length - 1]
      undo[undo.length - 1] = { ...top, touched: mergedTouched(top.touched, touched) }
      return { ...history, undo, redo: [], lastEditAt: now }
   }
   const undo = [...history.undo, { snapshot: before, touched }]
   while (undo.length > depthCap) undo.shift()
   return canCoalesce
      ? { undo, redo: [], lastKind: kind, lastEditAt: now }
      : { undo, redo: [], lastKind: null, lastEditAt: 0 }
}

/**
 * Step back one entry: pop the last undo entry as the state to restore, and stash `current` on the
 * redo stack (carrying the same touched ids) so it can be re-applied. Returns null when there is nothing
 * to undo. Coalescing is reset so the next edit starts a fresh entry rather than merging across the undo.
 */
export function applyUndo(history: UndoHistory, current: DocSnapshot): HistoryStep | null {
   if (history.undo.length === 0) return null
   const undo = [...history.undo]
   const entry = undo.pop()!
   return {
      history:  { undo, redo: [...history.redo, { snapshot: current, touched: entry.touched }], lastKind: null, lastEditAt: 0 },
      snapshot: entry.snapshot,
      touched:  entry.touched,
   }
}

/**
 * Step forward one entry: pop the last redo entry as the state to restore, and push `current` back
 * onto the undo stack (respecting the depth cap). Returns null when there is nothing to redo.
 */
export function applyRedo(history: UndoHistory, current: DocSnapshot, depthCap: number): HistoryStep | null {
   if (history.redo.length === 0) return null
   const redo = [...history.redo]
   const entry = redo.pop()!
   const undo = [...history.undo, { snapshot: current, touched: entry.touched }]
   while (undo.length > depthCap) undo.shift()
   return {
      history:  { undo, redo, lastKind: null, lastEditAt: 0 },
      snapshot: entry.snapshot,
      touched:  entry.touched,
   }
}
