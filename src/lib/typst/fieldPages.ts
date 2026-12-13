/*
 * The pages whose text fields a live compile asks the compiler for. Walking where every glyph of a page lands is the
 * dearest part of a compile after the layout, and only a page someone can click or type on needs it: the pages in or
 * near view, and the caret's. Each page reports here when it comes near the view and when it leaves; a page coming
 * near whose fields the last compile did not bring asks for a compile, which brings them (the compiler serves the
 * pages it walked before from its caches, so that compile costs the new pages alone).
 */

// #########
// # STATE #
// #########

// Per page index, how many shown pages at that index are near the view (two panes can show the same page).
const nearPages = new Map<number, number>()
let walkedPages: ReadonlySet<number> = new Set()
const listeners = new Set<() => void>()
let isNotifying = false

// ###########
// # HELPERS #
// ###########

/** Tells the listeners once, after the current task's proximity changes have all come in. */
function notifyMissingFields(): void {
   if (isNotifying) return
   isNotifying = true
   queueMicrotask(() => {
      isNotifying = false
      listeners.forEach(listener => listener())
   })
}

// ##############
// # PUBLIC API #
// ##############

/** A shown page came near the view or left it. Every call with `isNear` is matched by one without. */
export function noteFieldPageNear(page: number, isNear: boolean): void {
   const count = nearPages.get(page) ?? 0
   if (!isNear) {
      if (count <= 1) nearPages.delete(page)
      else nearPages.set(page, count - 1)
      return
   }
   nearPages.set(page, count + 1)
   if (!walkedPages.has(page)) notifyMissingFields()
}

/** The pages whose fields the last merged compile carries. */
export function noteFieldPagesWalked(pages: ReadonlySet<number>): void {
   walkedPages = pages
}

/** The pages a compile asks the fields of, ascending: those near the view and the caret's. */
export function fieldPagesWanted(caretPage: number | null): number[] {
   const pages = new Set(nearPages.keys())
   if (caretPage !== null) pages.add(caretPage)
   return [...pages].sort((left, right) => left - right)
}

/** Calls `listener` when a page near the view lacks its fields. Returns the unsubscribe. */
export function onFieldPagesMissing(listener: () => void): () => void {
   listeners.add(listener)
   return () => { listeners.delete(listener) }
}

