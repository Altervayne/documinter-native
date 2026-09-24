/*
 * Decides when a pane's page images load. Pages in or near the scroll viewport load at once; the others load
 * one at a time when the main thread is idle and no page in view is loading, so scrolling rarely meets a
 * stale page and the native renderer never works on an off-screen page while a visible one waits.
 */

// #############
// # CONSTANTS #
// #############

// "Near" reaches one viewport height above and below the visible part of the scroll container.
const NEAR_ROOT_MARGIN = '100% 0px'

// An idle load still runs after this long on a main thread that never goes idle.
const IDLE_TIMEOUT_MS = 1000

// The wait before an idle load where requestIdleCallback is missing.
const IDLE_FALLBACK_DELAY_MS = 200

// #########
// # TYPES #
// #########

/** Loads one page image. Settles once the image is shown or given up on; never rejects. */
type PageLoad = () => Promise<void>

export interface PageLoadScheduler {
   /** Measures proximity against this scroll container from now on. */
   attach:     (root: Element) => void
   detach:     () => void
   /** Reports whether `element` is in or near the viewport, now and on every change. Returns an unwatch. */
   watch:      (element: Element, onProximityChange: (isNear: boolean) => void) => () => void
   /** Runs a load for a page in or near view at once. */
   loadNow:    (load: PageLoad) => void
   /** Queues a load for an off-screen page until the main thread and the page loads in view are idle.
    *  Returns a cancel for a load that has not started. */
   loadAtIdle: (load: PageLoad) => () => void
}

// #############
// # SCHEDULER #
// #############

export function createPageLoadScheduler(): PageLoadScheduler {
   const watchers = new Map<Element, (isNear: boolean) => void>()
   const idleQueue: PageLoad[] = []
   let observer: IntersectionObserver | null = null
   let activeNearLoads = 0
   let isIdleLoadRunning = false
   let cancelIdleWait: (() => void) | null = null

   const hasObserver = typeof IntersectionObserver !== 'undefined'

   function scheduleIdleLoad(): void {
      if (cancelIdleWait !== null || isIdleLoadRunning || idleQueue.length === 0) return
      cancelIdleWait = whenIdle(runIdleLoad)
   }

   function runIdleLoad(): void {
      cancelIdleWait = null
      // A load in view that finishes schedules the next idle load itself.
      if (activeNearLoads > 0) return
      const load = idleQueue.shift()
      if (load === undefined) return
      isIdleLoadRunning = true
      void load().finally(() => {
         isIdleLoadRunning = false
         scheduleIdleLoad()
      })
   }

   return {
      attach(root) {
         observer?.disconnect()
         if (!hasObserver) return
         observer = new IntersectionObserver(entries => {
            for (const entry of entries) watchers.get(entry.target)?.(entry.isIntersecting)
         }, { root, rootMargin: NEAR_ROOT_MARGIN })
         for (const element of watchers.keys()) observer.observe(element)
      },

      detach() {
         observer?.disconnect()
         observer = null
         cancelIdleWait?.()
         cancelIdleWait = null
      },

      watch(element, onProximityChange) {
         watchers.set(element, onProximityChange)
         // Without an observer there is no way to tell, so every page counts as near.
         if (hasObserver) observer?.observe(element)
         else onProximityChange(true)
         return () => {
            watchers.delete(element)
            observer?.unobserve(element)
         }
      },

      loadNow(load) {
         activeNearLoads += 1
         void load().finally(() => {
            activeNearLoads -= 1
            scheduleIdleLoad()
         })
      },

      loadAtIdle(load) {
         idleQueue.push(load)
         scheduleIdleLoad()
         return () => {
            const index = idleQueue.indexOf(load)
            if (index !== -1) idleQueue.splice(index, 1)
         }
      },
   }
}

// ###########
// # HELPERS #
// ###########

/** Runs `callback` once the main thread is idle. Returns a cancel. */
function whenIdle(callback: () => void): () => void {
   if (typeof requestIdleCallback === 'function') {
      const handle = requestIdleCallback(callback, { timeout: IDLE_TIMEOUT_MS })
      return () => cancelIdleCallback(handle)
   }
   const handle = setTimeout(callback, IDLE_FALLBACK_DELAY_MS)
   return () => clearTimeout(handle)
}
