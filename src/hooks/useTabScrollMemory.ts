/*
 * The scroll of each open tab's panes, kept for the session so a tab comes back where it was left: after a plain tab
 * switch, and after the Main menu, which unmounts the workspace rather than hiding it. Scroll only: the Documint
 * caret and the selection are not kept (a Typst selection already lives in App). Never saved, never an undo step; a
 * closed tab's scroll goes with it.
 *
 * A pane takes part by carrying `data-scroll-memory="<name>"` on its scrolling element. Its offsets are recorded on
 * every scroll and put back after the first layout of the tab. Content can still be arriving then (a Typst compile,
 * a pagination pass), so the restore re-applies as the pane's content changes, until the user scrolls, clicks or
 * types in it, or a short window ends. Observers drive it, never animation frames.
 */

// -- React Imports --
import { useEffect, useLayoutEffect, useRef } from 'react'

export const SCROLL_MEMORY_ATTRIBUTE = 'data-scroll-memory'

/** How long a restore keeps re-applying while the pane's content arrives. */
export const RESTORE_WINDOW_MS = 2000

const USER_INPUT_EVENTS = ['wheel', 'pointerdown', 'keydown', 'touchstart'] as const

interface ScrollOffset {
   top:  number
   left: number
}

/** Tab key -> pane name -> offsets. */
type TabScrolls = Map<string, Map<string, ScrollOffset>>

/** Puts a pane back at its offsets, then keeps it there while its content grows, until the user takes over or the
 *  window ends. Returns the stop. A restore already running on the same pane stops first. */
function restoreScroll(element: HTMLElement, offset: ScrollOffset, restoring: Map<Element, () => void>): () => void {
   restoring.get(element)?.()

   function apply(): void {
      if (Math.abs(element.scrollTop - offset.top) > 0.5) element.scrollTop = offset.top
      if (Math.abs(element.scrollLeft - offset.left) > 0.5) element.scrollLeft = offset.left
   }

   const mutations = new MutationObserver(apply)
   mutations.observe(element, { childList: true, subtree: true, attributes: true })
   const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply)
   sizes?.observe(element)
   for (const child of element.children) sizes?.observe(child)
   const timer = setTimeout(stop, RESTORE_WINDOW_MS)

   function stop(): void {
      mutations.disconnect()
      sizes?.disconnect()
      clearTimeout(timer)
      for (const eventName of USER_INPUT_EVENTS) element.removeEventListener(eventName, stop)
      if (restoring.get(element) === stop) restoring.delete(element)
   }

   for (const eventName of USER_INPUT_EVENTS) element.addEventListener(eventName, stop, { passive: true })
   restoring.set(element, stop)
   apply()
   return stop
}

export function useTabScrollMemory(activeTabKey: string | null, openTabKeys: readonly string[], workspaceShown: boolean): void {
   const memory = useRef<TabScrolls>(new Map())
   // The tab the scroll listener records into: set at the same layout step that restores, so a scroll from the
   // previous tab's content never lands on the next one's offsets after they were put back.
   const recordingTabKey = useRef<string | null>(null)
   // The panes a restore is still holding: their own scroll events are not the user's and are not recorded.
   const restoring = useRef(new Map<Element, () => void>())

   useEffect(() => {
      function handleScroll(event: Event): void {
         const target = event.target
         if (!(target instanceof HTMLElement)) return
         const name = target.getAttribute(SCROLL_MEMORY_ATTRIBUTE)
         const tabKey = recordingTabKey.current
         if (name === null || tabKey === null || restoring.current.has(target)) return
         const panes = memory.current.get(tabKey) ?? new Map<string, ScrollOffset>()
         panes.set(name, { top: target.scrollTop, left: target.scrollLeft })
         memory.current.set(tabKey, panes)
      }
      // Scroll does not bubble; the capture phase sees every pane's.
      document.addEventListener('scroll', handleScroll, true)
      return () => document.removeEventListener('scroll', handleScroll, true)
   }, [])

   useLayoutEffect(() => {
      recordingTabKey.current = workspaceShown ? activeTabKey : null
      if (!workspaceShown || activeTabKey === null) return
      const saved = memory.current.get(activeTabKey)
      if (saved === undefined) return
      const stops: (() => void)[] = []
      for (const element of document.querySelectorAll<HTMLElement>(`[${SCROLL_MEMORY_ATTRIBUTE}]`)) {
         const offset = saved.get(element.getAttribute(SCROLL_MEMORY_ATTRIBUTE) ?? '')
         if (offset !== undefined) stops.push(restoreScroll(element, offset, restoring.current))
      }
      return () => { for (const stop of stops) stop() }
   }, [activeTabKey, workspaceShown])

   useEffect(() => {
      for (const tabKey of [...memory.current.keys()]) {
         if (!openTabKeys.includes(tabKey)) memory.current.delete(tabKey)
      }
   }, [openTabKeys])
}
