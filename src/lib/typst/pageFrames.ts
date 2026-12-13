/*
 * The page frames of the canvas: one sheet per page of the document, sized and holding its image, mounted for every
 * page whatever is drawn over it (TypstPageFrame.tsx). The canvas writes each frame's facts here after it renders, and
 * a frame reads only its own, so it renders when its page image, its template or its width changes, never for an
 * edit elsewhere or a compile that left its page as it was. The frames' elements are made once per page count, so the
 * canvas rendering does not render them.
 */

// -- Type Imports --
import type { TypstPageDescriptor } from './compilePreview'

// #########
// # TYPES #
// #########

/** What a page's frame shows: the page it holds, its template, and its widths at the canvas zoom. */
export interface PageFrameFacts {
   page:            TypstPageDescriptor
   masterId:        string
   /** The page's width at the canvas zoom, in CSS pixels; without it the page fills its column up to 760 px. */
   displayWidthPx?: number
   /** The width whose density the page's image asks at most while the page is far from view. */
   standbyWidthPx?: number
}

export interface PageFrameStore {
   /** A page's facts, the same object for as long as they hold. */
   facts:      (pageIndex: number) => PageFrameFacts | undefined
   subscribe:  (pageIndex: number, listener: () => void) => () => void
   /** Takes the facts of every page, telling only the frames whose facts changed. */
   update:     (facts: readonly PageFrameFacts[]) => void
   /** Sets what a frame's image tells once it is on screen: the page index and the hash it shows. */
   setOnShown: (handler: (pageIndex: number, hash: string) => void) => void
   noteShown:  (pageIndex: number, hash: string) => void
   /** The frames' elements, `make` called for each page index: the same list while the page count and `key` hold,
    *  so a render of the canvas hands the frames the elements they had, and they do not render. */
   elements:   <Element>(count: number, key: string, make: (pageIndex: number) => Element) => readonly Element[]
}

// ###########
// # HELPERS #
// ###########

function sameFacts(first: PageFrameFacts, second: PageFrameFacts): boolean {
   return first.masterId === second.masterId && first.displayWidthPx === second.displayWidthPx && first.standbyWidthPx === second.standbyWidthPx
      && first.page.hash === second.page.hash && first.page.widthPt === second.page.widthPt && first.page.heightPt === second.page.heightPt
}

// ###########
// # FACTORY #
// ###########

export function createPageFrameStore(): PageFrameStore {
   let shown: PageFrameFacts[] = []
   const listeners = new Map<number, Set<() => void>>()
   let onShown: (pageIndex: number, hash: string) => void = () => undefined
   let made: { count: number; key: string; elements: readonly unknown[] } | null = null

   return {
      facts:      pageIndex => shown[pageIndex],
      subscribe:  (pageIndex, listener) => {
         const pageListeners = listeners.get(pageIndex) ?? new Set()
         pageListeners.add(listener)
         listeners.set(pageIndex, pageListeners)
         return () => { pageListeners.delete(listener) }
      },
      update:     facts => {
         const changed: number[] = []
         const next = facts.map((entry, pageIndex) => {
            const previous = shown[pageIndex]
            if (previous !== undefined && sameFacts(previous, entry)) return previous
            changed.push(pageIndex)
            return entry
         })
         for (let pageIndex = next.length; pageIndex < shown.length; pageIndex += 1) changed.push(pageIndex)
         shown = next
         for (const pageIndex of changed) listeners.get(pageIndex)?.forEach(listener => listener())
      },
      setOnShown: handler => { onShown = handler },
      noteShown:  (pageIndex, hash) => onShown(pageIndex, hash),
      elements:   <Element>(count: number, key: string, make: (pageIndex: number) => Element): readonly Element[] => {
         if (made === null || made.count !== count || made.key !== key) made = { count, key, elements: Array.from({ length: count }, (_unused, pageIndex) => make(pageIndex)) }
         return made.elements as readonly Element[]
      },
   }
}
