/*
 * Per-tab undo/redo over a document's undoable slice: a pure reducer plus its snapshot type. The reducer takes any
 * immutable snapshot, a document's by default. No clock of its own (the caller passes the time and tuning
 * constants). A snapshot holds references to the immutable model, never a deep clone, so successive snapshots
 * share every untouched subtree. History is session-only and lives outside OpenDocument, so it never reaches
 * autosave or serialization.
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
 *  node can be handed back selected. `caret` is view state the caller wants back with the slice (where the
 *  text caret stood); the reducer never reads it. */
export interface HistoryEntry<Snapshot = DocSnapshot> {
   snapshot: Snapshot
   touched:  readonly NodeId[]
   caret?:   unknown
}

/**
 * One tab's history. `undo` holds prior entries oldest-first (the last element is the state to restore
 * next); `redo` holds entries undone away, ready to re-apply. `lastKind` / `lastEditAt` drive coalescing
 * so a burst of same-kind edits collapses into one entry.
 */
export interface UndoHistory<Snapshot = DocSnapshot> {
   undo:       HistoryEntry<Snapshot>[]
   redo:       HistoryEntry<Snapshot>[]
   lastKind:   string | null
   lastEditAt: number
}

/** How one edit is recorded. `coalesce: false` always opens a new entry and closes the coalescing window
 *  behind it, so a structural edit never merges into the typing around it. */
export interface RecordOptions {
   coalesce?: boolean
   /** Opens a new entry, like `coalesce: false`, but leaves the window open: the next like edit merges into this
    *  entry. The first letter of a typed word is one. */
   opensStep?: boolean
   touched?:  readonly NodeId[]
   /** The view state to hand back when this edit is undone; a coalesced edit keeps the first one's. */
   caret?:    unknown
}

/** What an undo or redo restores, the node ids to hand back selected and the view state recorded with the step. */
export interface HistoryStep<Snapshot = DocSnapshot> {
   history:  UndoHistory<Snapshot>
   snapshot: Snapshot
   touched:  readonly NodeId[]
   caret?:   unknown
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

/** The depth of a Typst tab, where one word is one step. */
export const TYPST_HISTORY_DEPTH_CAP = 200

/** The window typing in a Typst text field coalesces within; a pause past it closes the step. */
export const TYPST_TEXT_COALESCE_MS = 1000

/** The coalescing window and depth cap of one edit: a Typst tab keeps 200 steps and gives typed text a window of
 *  its own; a Documint tab and every other Typst edit keep the base tuning. */
export function historyLimitsOf(isTypst: boolean, isTypedText: boolean): { coalesceMs: number; depthCap: number } {
   return {
      coalesceMs: isTypst && isTypedText ? TYPST_TEXT_COALESCE_MS : COALESCE_MS,
      depthCap:   isTypst ? TYPST_HISTORY_DEPTH_CAP : HISTORY_DEPTH_CAP,
   }
}

// #############
// # REDUCER   #
// #############

/** A fresh, empty history for a new or opened tab. */
export function emptyHistory<Snapshot = DocSnapshot>(): UndoHistory<Snapshot> {
   return { undo: [], redo: [], lastKind: null, lastEditAt: 0 }
}

export function canUndo(history: UndoHistory<unknown>): boolean {
   return history.undo.length > 0
}

export function canRedo(history: UndoHistory<unknown>): boolean {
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
export function recordEdit<Snapshot = DocSnapshot>(
   history:    UndoHistory<Snapshot>,
   before:     Snapshot,
   kind:       string,
   now:        number,
   coalesceMs: number,
   depthCap:   number,
   options:    RecordOptions = {},
): UndoHistory<Snapshot> {
   const touched = options.touched ?? []
   const canCoalesce = options.coalesce !== false
   const coalesce =
      canCoalesce &&
      options.opensStep !== true &&
      history.undo.length > 0 &&
      kind === history.lastKind &&
      now - history.lastEditAt <= coalesceMs
   if (coalesce) {
      const undo = [...history.undo]
      const top = undo[undo.length - 1]
      undo[undo.length - 1] = { ...top, touched: mergedTouched(top.touched, touched) }
      return { ...history, undo, redo: [], lastEditAt: now }
   }
   const undo = [...history.undo, entryOf(before, touched, options.caret)]
   while (undo.length > depthCap) undo.shift()
   return canCoalesce
      ? { undo, redo: [], lastKind: kind, lastEditAt: now }
      : { undo, redo: [], lastKind: null, lastEditAt: 0 }
}

/** An entry holding `caret` only when there is one, so an entry without view state stays as it was. */
function entryOf<Snapshot>(snapshot: Snapshot, touched: readonly NodeId[], caret: unknown): HistoryEntry<Snapshot> {
   return caret === undefined ? { snapshot, touched } : { snapshot, touched, caret }
}

/**
 * Step back one entry: pop the last undo entry as the state to restore, and stash `current` on the
 * redo stack (carrying the same touched ids, and `currentCaret`, the view state to bring back on redo) so it can
 * be re-applied. Returns null when there is nothing to undo. Coalescing is reset so the next edit starts a fresh
 * entry rather than merging across the undo.
 */
export function applyUndo<Snapshot = DocSnapshot>(history: UndoHistory<Snapshot>, current: Snapshot, currentCaret?: unknown): HistoryStep<Snapshot> | null {
   if (history.undo.length === 0) return null
   const undo = [...history.undo]
   const entry = undo.pop()!
   return {
      history:  { undo, redo: [...history.redo, entryOf(current, entry.touched, currentCaret)], lastKind: null, lastEditAt: 0 },
      snapshot: entry.snapshot,
      touched:  entry.touched,
      caret:    entry.caret,
   }
}

/**
 * Step forward one entry: pop the last redo entry as the state to restore, and push `current` back
 * onto the undo stack (respecting the depth cap). Returns null when there is nothing to redo.
 */
export function applyRedo<Snapshot = DocSnapshot>(history: UndoHistory<Snapshot>, current: Snapshot, depthCap: number, currentCaret?: unknown): HistoryStep<Snapshot> | null {
   if (history.redo.length === 0) return null
   const redo = [...history.redo]
   const entry = redo.pop()!
   const undo = [...history.undo, entryOf(current, entry.touched, currentCaret)]
   while (undo.length > depthCap) undo.shift()
   return {
      history:  { undo, redo, lastKind: null, lastEditAt: 0 },
      snapshot: entry.snapshot,
      touched:  entry.touched,
      caret:    entry.caret,
   }
}
