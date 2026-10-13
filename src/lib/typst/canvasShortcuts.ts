/*
 * The keys the Typst page takes for the selected node: Shift+F10 or the Menu key (its menu), Enter (Edit in window, or
 * Edit source on raw Typst), Ctrl+D (Duplicate), Alt+Up and Alt+Down (Move up, Move down). They are bound on the page
 * canvas only and follow its rules (surfaceKeys.ts): never while a text field, a menu or a window has the keys. Keys
 * are read by their character first and by their place on the keyboard where the layout types none from the Latin
 * alphabet there, so an AZERTY or a Cyrillic layout finds Ctrl+D where it sits. Framework free.
 */

// -- Utils Imports --
import { isMenuKey } from '../keyboardMenuGuard'
import { isSurfaceKeyTarget } from './surfaceKeys'

// -- Type Imports --
import type { NodeDeleteKeyEvent } from './nodeDeleteKey'

// #########
// # TYPES #
// #########

export type CanvasShortcut = 'menu' | 'edit' | 'duplicate' | 'moveUp' | 'moveDown'

/** The parts of a keydown the rules read: a DOM KeyboardEvent fits. */
export interface CanvasShortcutEvent extends NodeDeleteKeyEvent {
   code: string
}

// #############
// # CONSTANTS #
// #############

// The page's own elements that stand for a node: Enter on one of them is the node's, not a button press.
const NODE_ELEMENT_SELECTOR = '[data-region-id], [data-break-marker-id]'

// Controls whose own activation Enter is (a toolbar button, a link): the key stays theirs.
const ACTIVATOR_SELECTOR = 'button, a[href], [role="button"], summary'

// ###########
// # HELPERS #
// ###########

/** Ctrl+D: the D the layout types, or the key in D's place on a layout without Latin letters. */
function isDuplicateKey(event: CanvasShortcutEvent): boolean {
   const key = event.key.toLowerCase()
   return key === 'd' || (!/^[a-z]$/.test(key) && event.code === 'KeyD')
}

/** True when Enter aimed at `target` would activate a control of the page's chrome rather than a node. */
function isOnActivator(target: Element, surface: Element): boolean {
   if (target === surface || target.closest(NODE_ELEMENT_SELECTOR) !== null) return false
   const activator = target.closest(ACTIVATOR_SELECTOR)
   return activator !== null && surface.contains(activator)
}

// ##############
// # PUBLIC API #
// ##############

/** The canvas shortcut a keydown on `surface` is, or null. A held key opens no menu and runs no window or copy
 *  again; Alt+Up and Alt+Down repeat, as the Data panel's field keys do. Whether a menu, a popover or a modal is open
 *  is the caller's to read: the menu key is still taken then, so the webview never opens its own menu. */
export function canvasShortcutOf(event: CanvasShortcutEvent, surface: Element): CanvasShortcut | null {
   if (event.isComposing || event.defaultPrevented) return null
   if (!isSurfaceKeyTarget(event.target, surface)) return null
   if (isMenuKey(event)) return 'menu'
   const hasCommand = event.ctrlKey || event.metaKey
   if (event.key === 'Enter') {
      const isPlain = !hasCommand && !event.altKey && !event.shiftKey
      return isPlain && !event.repeat && !isOnActivator(event.target as Element, surface) ? 'edit' : null
   }
   if (hasCommand && !event.altKey && !event.shiftKey && isDuplicateKey(event)) return event.repeat ? null : 'duplicate'
   if (event.altKey && !hasCommand && !event.shiftKey) {
      if (event.key === 'ArrowUp') return 'moveUp'
      if (event.key === 'ArrowDown') return 'moveDown'
   }
   return null
}
