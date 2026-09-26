/*
 * Chrome that keeps its place after an edit is committed from the page: the outline a width drag ends on, the
 * line a reorder or a catalog drop lands on, the body a drop fills. It stays exactly where it was released until
 * the page that carries the edit is on screen, so nothing is seen going back to its old place in between.
 *
 * A compile serves one document, and every edit makes a new document object, so a compile carries the edit once
 * it served a document that appeared at or after the commit. The documents are recorded as they appear, not
 * compared to the one before the commit: a compile of an older document still in flight at the commit must not
 * release the mark. Then the page's new image has to have decoded. A failed compile of such a document drops the
 * mark at once (its error strip explains), an undo back to the document before the commit drops it too, and a
 * cap covers a result that never comes.
 */

// -- Type Imports --
import type { TypstDocument } from './model/types'
import type { PageRect } from './pageContentArea'
import type { LiftedPixels } from './pageLift'

// #########
// # TYPES #
// #########

/** A horizontal line on a page, in page points. */
export interface PageLine {
   x:     number
   y:     number
   width: number
}

/** What a held mark draws: an insertion line; a cell outlined with the line in it; a body filled as the drop
 *  target; an outline (a width, a placed frame, turned by `rotation` degrees about its center); a placed item's
 *  lifted pixels where it was released (its layer at `layer`, turned by `rotation` degrees about `pivot`, over the
 *  page without it); or the reorder line, which spans the canvas column in viewport pixels. */
export type HeldMarkShape =
   | { kind: 'line';    line: PageLine }
   | { kind: 'cell';    box: PageRect; line: PageLine }
   | { kind: 'fill';    box: PageRect }
   | { kind: 'outline'; box: PageRect; rotation?: number }
   | { kind: 'lifted';  pixels: LiftedPixels; layer: PageRect; rotation: number; pivot: { x: number; y: number } }
   | { kind: 'screenLine'; top: number; left: number; width: number }

export interface HeldMark {
   /** One mark per key: a new mark under the same key replaces the old one. */
   key:         string
   /** The page whose image has to land before the mark goes. */
   page:        number
   /** Null for a hold that draws nothing and only waits for the page. */
   shape:       HeldMarkShape | null
   /** The document the edit was committed on. */
   before:      TypstDocument
   /** The documents seen since the commit, oldest first; every one of them carries the edit. */
   since:       readonly TypstDocument[]
   startedAtMs: number
}

/** The newest settled compile, as far as a held mark needs it. */
export interface ServedCompile {
   document:   TypstDocument
   ok:         boolean
   /** Each page's image hash, by page index. */
   pageHashes: readonly string[]
}

// #############
// # CONSTANTS #
// #############

/** How long a mark holds at most, for a compile result that never comes. */
export const HELD_MARK_CAP_MS = 2000

// ##############
// # PUBLIC API #
// ##############

/** A mark held from now, for an edit committed on `before`. The document the commit made is recorded as soon as
 *  the holder sees it. */
export function holdMark(key: string, page: number, shape: HeldMarkShape | null, before: TypstDocument, startedAtMs: number): HeldMark {
   return { key, page, shape, before, since: [], startedAtMs }
}

/** Adds a mark, replacing the one held under its key. */
export function withMark<Mark extends HeldMark>(marks: readonly Mark[], mark: Mark): readonly Mark[] {
   return [...marks.filter(held => held.key !== mark.key), mark]
}

/**
 * The marks after `document` became the current document: each records it once. A mark whose document is back to
 * the one before its commit (an undo) is dropped. Returns `marks` itself when nothing changed, so a holder can
 * tell whether to store anything.
 */
export function followDocument<Mark extends HeldMark>(marks: readonly Mark[], document: TypstDocument): readonly Mark[] {
   let changed = false
   const next: Mark[] = []
   for (const mark of marks) {
      if (document === mark.before) {
         if (mark.since.length > 0) {
            changed = true
            continue
         }
         next.push(mark)
         continue
      }
      if (mark.since.includes(document)) {
         next.push(mark)
         continue
      }
      changed = true
      next.push({ ...mark, since: [...mark.since, document] })
   }
   return changed ? next : marks
}

/** True once the mark can go: a compile of a document that carries the edit failed, or it succeeded and the
 *  mark's page shows that compile's image (or that page no longer exists). */
export function isMarkReleased(mark: HeldMark, served: ServedCompile | null, shownHashes: ReadonlyMap<number, string>): boolean {
   if (served === null || !mark.since.includes(served.document)) return false
   if (!served.ok) return true
   const hash = served.pageHashes[mark.page]
   return hash === undefined || shownHashes.get(mark.page) === hash
}

/** The marks past the cap at `nowMs`. */
export function expiredMarks<Mark extends HeldMark>(marks: readonly Mark[], nowMs: number): Mark[] {
   return marks.filter(mark => nowMs - mark.startedAtMs >= HELD_MARK_CAP_MS)
}

/** Milliseconds until the next mark reaches the cap, or null with no mark held. */
export function msUntilNextExpiry(marks: readonly HeldMark[], nowMs: number): number | null {
   if (marks.length === 0) return null
   const soonest = Math.min(...marks.map(mark => mark.startedAtMs + HELD_MARK_CAP_MS))
   return Math.max(0, soonest - nowMs)
}
