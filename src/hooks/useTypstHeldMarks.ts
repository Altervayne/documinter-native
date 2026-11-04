/*
 * The marks the Typst page holds after an edit made on it (see heldMarks.ts): a width outline, a reorder line, a
 * catalog drop's line or filled body. They stay where they were released until the compile carrying the edit has
 * its page image on screen, then go in the same render. An insert from the Blocks panel arrives through the
 * editing seam; once its page lands, its editor window opens beside the new block, when it has one and is still
 * the selection. The hash each page shows is kept in a ref and copied into state only while a mark is held, so a
 * page image swap with nothing held renders nothing here.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useRef, useState } from 'react'

// -- Type Imports --
import type { TypstEditing, TypstPendingInsert } from '../contexts/TypstEditingContext'
import type { HeldMark, HeldMarkShape, ServedCompile } from '../lib/typst/heldMarks'
import type { NodeId, TypstDocument } from '../lib/typst/model/types'

// -- Lib Imports --
import { expiredMarks, followDocument, holdMark, isMarkReleased, msUntilNextExpiry, withMark } from '../lib/typst/heldMarks'

// #########
// # TYPES #
// #########

/** A held mark, and the insert it stands for when it comes from the catalog. */
interface CanvasHeldMark extends HeldMark {
   insert: TypstPendingInsert | null
}

/** Everything held for one document: the marks, the last insert taken over from the editing seam, the last one
 *  whose page landed (its window still to open), and the hash each page image shows, as of the last copy. */
interface HeldState {
   owner:    string
   marks:    readonly CanvasHeldMark[]
   adopted:  TypstPendingInsert | null
   finished: TypstPendingInsert | null
   shown:    ReadonlyMap<number, string>
}

/** The hash each page image shows, for one document, written on every swap. */
interface ShownHashes {
   owner:  string
   hashes: Map<number, string>
}

export interface TypstHeldMarks {
   /** The shapes held on a page. */
   shapesOn:  (page: number) => HeldMarkShape[]
   /** Holds a mark on `page` for an edit committed on `before`. */
   hold:      (key: string, page: number, shape: HeldMarkShape | null, before: TypstDocument) => void
   /** A page's image with this hash is now on screen. */
   noteShown: (page: number, hash: string) => void
   /** Whether a mark is held under this key. */
   holds:     (key: string) => boolean
}

// ###########
// # HELPERS #
// ###########

function emptyState(owner: string): HeldState {
   return { owner, marks: [], adopted: null, finished: null, shown: new Map() }
}

function sameHashes(first: ReadonlyMap<number, string>, second: ReadonlyMap<number, string>): boolean {
   if (first.size !== second.size) return false
   for (const [page, hash] of first) {
      if (second.get(page) !== hash) return false
   }
   return true
}

/** The state without `gone`, remembering the insert among them so its window opens. */
function withoutMarks(state: HeldState, gone: readonly CanvasHeldMark[]): HeldState {
   if (gone.length === 0) return state
   const insert = gone.find(mark => mark.insert !== null)?.insert ?? null
   return { ...state, marks: state.marks.filter(mark => !gone.includes(mark)), finished: insert ?? state.finished }
}

// ########
// # HOOK #
// ########

export function useTypstHeldMarks(
   documentKey: string,
   document:    TypstDocument,
   served:      ServedCompile | null,
   editing:     TypstEditing,
   regionRect:  (nodeId: NodeId) => DOMRect | null,
): TypstHeldMarks {
   const [state, setState] = useState<HeldState>(() => emptyState(documentKey))
   const shownRef = useRef<ShownHashes>({ owner: documentKey, hashes: new Map() })

   /** The shown hashes of this document, read and written outside render only. */
   const shownHashes = (): Map<number, string> => {
      if (shownRef.current.owner !== documentKey) shownRef.current = { owner: documentKey, hashes: new Map() }
      return shownRef.current.hashes
   }

   /** Copies the shown hashes into state, which re-renders only when they differ from the last copy. */
   const copyShown = (): void => {
      const copy = new Map(shownHashes())
      setState(current => (current.owner !== documentKey || sameHashes(current.shown, copy) ? current : { ...current, shown: copy }))
   }

   // Adjust-state-on-prop-change: a new tab starts empty, a new insert is taken over, every mark records the
   // documents that follow its commit, and the marks whose page landed go, all before this render paints.
   let next = state.owner === documentKey ? state : emptyState(documentKey)
   const pending = editing.pendingInsert
   if (pending !== null && pending !== next.adopted) {
      const mark = holdMark('insert', pending.page, pending.shape, pending.before, pending.startedAtMs)
      next = { ...next, adopted: pending, marks: withMark(next.marks, { ...mark, insert: pending }) }
   }
   const followed = followDocument(next.marks, document)
   if (followed !== next.marks) next = { ...next, marks: followed }
   const shown = next.shown
   next = withoutMarks(next, next.marks.filter(mark => isMarkReleased(mark, served, shown)))
   if (next !== state) setState(next)

   const finishInsert = useEffectEvent((insert: TypstPendingInsert) => {
      editing.endInsertHold(insert)
      if (!insert.opensEditor || editing.selectedId !== insert.nodeId) return
      editing.openEditor({ nodeId: insert.nodeId, anchorRect: regionRect(insert.nodeId) ?? insert.fallbackRect })
   })
   useEffect(() => {
      if (next.finished !== null) finishInsert(next.finished)
   }, [next.finished])

   // The cap: a mark whose compile never comes goes after a while all the same.
   const { marks } = next
   useEffect(() => {
      const waitMs = msUntilNextExpiry(marks, performance.now())
      if (waitMs === null) return
      const timer = window.setTimeout(() => {
         setState(current => withoutMarks(current, expiredMarks(current.marks, performance.now())))
      }, waitMs)
      return () => window.clearTimeout(timer)
   }, [marks])

   // A page whose image is already on screen when a mark starts waiting on it releases the mark as soon as the
   // compile carrying the edit keeps that hash, so the copy is taken when marks start being held. From then on,
   // every swap copies.
   const hasMarks = marks.length > 0
   const syncShown = useEffectEvent(copyShown)
   useEffect(() => {
      if (hasMarks) syncShown()
   }, [hasMarks])

   return {
      shapesOn:    page => marks.flatMap(mark => (mark.page === page && mark.shape !== null ? [mark.shape] : [])),
      hold:        (key, page, shape, before) => {
         const mark: CanvasHeldMark = { ...holdMark(key, page, shape, before, performance.now()), insert: null }
         setState(current => ({ ...current, marks: withMark(current.marks, mark) }))
      },
      holds:       key => marks.some(mark => mark.key === key),
      noteShown:   (page, hash) => {
         shownHashes().set(page, hash)
         if (hasMarks) copyShown()
      },
   }
}
