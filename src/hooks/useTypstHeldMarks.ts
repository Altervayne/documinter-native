/*
 * The marks the Typst page holds after an edit made on it (see heldMarks.ts): a width outline, a reorder line, a
 * catalog drop's line or filled body. They stay where they were released until the compile carrying the edit has
 * its page image on screen, then go in the same render. An insert from the Blocks panel arrives through the
 * editing seam; once its page lands, its editor window opens beside the new block, when it has one and is still
 * the selection.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useState } from 'react'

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
 *  whose page landed (its window still to open), and the hash each page image shows. */
interface HeldState {
   owner:    string
   marks:    readonly CanvasHeldMark[]
   adopted:  TypstPendingInsert | null
   finished: TypstPendingInsert | null
   shown:    ReadonlyMap<number, string>
}

export interface TypstHeldMarks {
   /** The shapes held on a page. */
   shapesOn:  (page: number) => HeldMarkShape[]
   /** The reorder lines held over the canvas. */
   screenLines: Extract<HeldMarkShape, { kind: 'screenLine' }>[]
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

   return {
      shapesOn:    page => marks.flatMap(mark => (mark.page === page && mark.shape !== null && mark.shape.kind !== 'screenLine' ? [mark.shape] : [])),
      screenLines: marks.flatMap(mark => (mark.shape?.kind === 'screenLine' ? [mark.shape] : [])),
      hold:        (key, page, shape, before) => {
         const mark: CanvasHeldMark = { ...holdMark(key, page, shape, before, performance.now()), insert: null }
         setState(current => ({ ...current, marks: withMark(current.marks, mark) }))
      },
      holds:       key => marks.some(mark => mark.key === key),
      noteShown:   (page, hash) => {
         setState(current => (current.shown.get(page) === hash ? current : { ...current, shown: new Map(current.shown).set(page, hash) }))
      },
   }
}
