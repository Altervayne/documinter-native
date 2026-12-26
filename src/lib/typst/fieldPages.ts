/*
 * The pages whose text fields a live compile asks the compiler for. Walking where every glyph of a page lands is the
 * dearest part of a compile after the layout, and only a page someone can click or type on needs it: the pages in or
 * near view, and the caret's. Each page reports here when it comes near the view and when it leaves; a page coming
 * near whose fields the last compile did not bring asks for a compile, which brings them (the compiler serves the
 * pages it walked before from its caches, so that compile costs the new pages alone). A key that crosses to a field
 * on a page not walked asks for that page the same way, before the page comes near.
 *
 * The record is kept per document tab, as page indexes name the pages of one document only. Two panes on one
 * document share its record and its preview session, so their pages near the view add up and either pane's compile
 * brings the fields of both; a pane on another document never hides a missing page of this one.
 *
 * The record also names the page an input method's composition is open on, which that page's image swap waits out.
 */

// #########
// # TYPES #
// #########

/** What one document tab's pages ask for. */
interface DocumentFieldPages {
   /** Per page index, how many shown pages at that index are near the view (two panes can show the same page). */
   near:     Map<number, number>
   walked:   ReadonlySet<number>
   /** The page of the field the caret crossed to last, kept until the next crossing. */
   crossing: number | null
}

// #########
// # STATE #
// #########

const documents = new Map<string, DocumentFieldPages>()
const listeners = new Set<(documentKey: string) => void>()
const pendingNotices = new Set<string>()
// The page a composition is open on, per document, and who waits for it to end.
const compositions = new Map<string, number>()
const compositionWaiters = new Map<string, Set<() => void>>()

// ###########
// # HELPERS #
// ###########

function recordOf(documentKey: string): DocumentFieldPages {
   let record = documents.get(documentKey)
   if (record === undefined) {
      record = { near: new Map(), walked: new Set(), crossing: null }
      documents.set(documentKey, record)
   }
   return record
}

/** Drops a record that holds nothing a compile would ask for. */
function forgetIdle(documentKey: string): void {
   const record = documents.get(documentKey)
   if (record !== undefined && record.near.size === 0 && record.crossing === null) documents.delete(documentKey)
}

/** Tells the listeners once per document, after the current task's proximity changes have all come in. */
function notifyMissingFields(documentKey: string): void {
   if (pendingNotices.has(documentKey)) return
   pendingNotices.add(documentKey)
   queueMicrotask(() => {
      pendingNotices.delete(documentKey)
      listeners.forEach(listener => listener(documentKey))
   })
}

// ##############
// # PUBLIC API #
// ##############

/** A shown page of a document came near the view or left it. Every call with `isNear` is matched by one without. */
export function noteFieldPageNear(documentKey: string, page: number, isNear: boolean): void {
   const record = recordOf(documentKey)
   const count = record.near.get(page) ?? 0
   if (!isNear) {
      if (count <= 1) record.near.delete(page)
      else record.near.set(page, count - 1)
      forgetIdle(documentKey)
      return
   }
   record.near.set(page, count + 1)
   if (!record.walked.has(page)) notifyMissingFields(documentKey)
}

/** The pages whose fields the last merged compile of a document carries. */
export function noteFieldPagesWalked(documentKey: string, pages: ReadonlySet<number>): void {
   recordOf(documentKey).walked = pages
}

/** The caret crossed to a field printed on `page` (null: on a page already walked): a compile asks for its fields
 *  from now on, and one is asked for now when the last compile did not walk it. */
export function noteCrossingPage(documentKey: string, page: number | null): void {
   const record = recordOf(documentKey)
   record.crossing = page
   if (page !== null && !record.walked.has(page)) notifyMissingFields(documentKey)
   forgetIdle(documentKey)
}

/** The pages a compile of a document asks the fields of, ascending: those near the view, the caret's and the
 *  crossed-to field's. */
export function fieldPagesWanted(documentKey: string, caretPage: number | null): number[] {
   const record = documents.get(documentKey)
   const pages = new Set(record?.near.keys() ?? [])
   if (caretPage !== null) pages.add(caretPage)
   if (record?.crossing !== undefined && record.crossing !== null) pages.add(record.crossing)
   return [...pages].sort((left, right) => left - right)
}

/** Calls `listener` with the document's key when a page of that document near the view lacks its fields. Returns
 *  the unsubscribe. */
export function onFieldPagesMissing(listener: (documentKey: string) => void): () => void {
   listeners.add(listener)
   return () => { listeners.delete(listener) }
}

/** A composition opened on `page` of a document, or ended (null): the swap of that page's image is held until then. */
export function noteComposition(documentKey: string, page: number | null): void {
   if (page !== null) {
      compositions.set(documentKey, page)
      return
   }
   compositions.delete(documentKey)
   const waiters = compositionWaiters.get(documentKey)
   compositionWaiters.delete(documentKey)
   waiters?.forEach(waiter => waiter())
}

/** Whether a composition is open on a page of any document. */
export function isComposing(): boolean {
   return compositions.size > 0
}

export function isComposingOnPage(documentKey: string, page: number): boolean {
   return compositions.get(documentKey) === page
}

/** Calls `waiter` once when the document's composition ends. Returns the cancel. */
export function afterComposition(documentKey: string, waiter: () => void): () => void {
   const waiters = compositionWaiters.get(documentKey) ?? new Set()
   waiters.add(waiter)
   compositionWaiters.set(documentKey, waiters)
   return () => { waiters.delete(waiter) }
}
