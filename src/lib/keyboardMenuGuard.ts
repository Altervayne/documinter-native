/*
 * Shift+F10 and the Menu key open a surface's own menu from the keyboard. The webview raises a `contextmenu` event
 * of its own for those keys, at the focused element (on Windows the Menu key's comes with its release), which a
 * right-click handler would take for a click at the element's corner and open a second menu there. A surface that
 * opens its menu on the keydown arms a guard, and the guard takes the one `contextmenu` the keys raise. It lapses
 * shortly after the key is released, or after a long hold, so a later right-click is never swallowed.
 */

// #############
// # CONSTANTS #
// #############

// How long after the key's release its `contextmenu` may still arrive.
const RELEASE_GRACE_MS = 500

// A guard whose key is never seen released (the window lost focus) lapses after this long.
const LONGEST_HOLD_MS = 10_000

// #########
// # TYPES #
// #########

/** The parts of a key event the rules read: a DOM or React KeyboardEvent fits. */
export interface MenuKeyEvent {
   key:      string
   code:     string
   shiftKey: boolean
   ctrlKey:  boolean
   altKey:   boolean
   metaKey:  boolean
}

export interface KeyboardMenuGuard {
   /** The menu key went down: the next `contextmenu` is the keys'. */
   arm:     (now: number) => void
   /** The menu key came up: its `contextmenu` may still follow, for a short while. */
   release: (now: number) => void
   /** Whether a `contextmenu` arriving now is the keys' (it is taken once). */
   takes:   (now: number) => boolean
}

// ##############
// # PUBLIC API #
// ##############

/** Shift+F10, or the Menu key (with or without Shift), with no other modifier. */
export function isMenuKey(event: MenuKeyEvent): boolean {
   if (event.ctrlKey || event.altKey || event.metaKey) return false
   if (event.key === 'ContextMenu' || event.code === 'ContextMenu') return true
   return event.shiftKey && (event.key === 'F10' || event.code === 'F10')
}

/** The release of either menu key, whatever was let go first. */
export function isMenuKeyRelease(event: Pick<MenuKeyEvent, 'key' | 'code'>): boolean {
   return event.key === 'F10' || event.code === 'F10' || event.key === 'ContextMenu' || event.code === 'ContextMenu'
}

export function createKeyboardMenuGuard(): KeyboardMenuGuard {
   let armedAt: number | null = null
   let releasedAt: number | null = null
   return {
      arm: now => {
         armedAt = now
         releasedAt = null
      },
      release: now => {
         if (armedAt !== null && releasedAt === null) releasedAt = now
      },
      takes: now => {
         if (armedAt === null) return false
         const isLapsed = (releasedAt !== null && now - releasedAt > RELEASE_GRACE_MS) || now - armedAt > LONGEST_HOLD_MS
         armedAt = null
         releasedAt = null
         return !isLapsed
      },
   }
}
