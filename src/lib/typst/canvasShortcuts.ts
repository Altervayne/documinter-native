/*
 * The keys the Typst page takes for the selected node: Shift+F10 or the Menu key (its menu), Enter (Edit in window, or
 * Edit source on raw Typst), Ctrl+D (Duplicate), Ctrl+X, Ctrl+C and Ctrl+V (Cut, Copy, Paste), Alt+Up and Alt+Down (Move up, Move down),
 * Ctrl+Up and Ctrl+Down or the brackets (Bring forward, Send back), and the same with Shift (To front, To back), and P
 * (the pen). They are bound on the page canvas only and follow its rules (surfaceKeys.ts): never while a text field,
 * a menu or a window has the keys. Keys
 * are read by their character first and by their place on the keyboard where the layout types none from the Latin
 * alphabet there, so an AZERTY or a Cyrillic layout finds Ctrl+D where it sits. Framework free.
 */

// -- Utils Imports --
import { isMenuKey } from '../keyboardMenuGuard'
import { isTypingTarget } from '../typingTarget'
import { isSurfaceKeyTarget } from './surfaceKeys'

// -- Type Imports --
import type { NodeDeleteKeyEvent } from './nodeDeleteKey'

// #########
// # TYPES #
// #########

export type CanvasShortcut =
   | 'menu' | 'edit' | 'duplicate' | 'cut' | 'copy' | 'paste' | 'moveUp' | 'moveDown'
   | 'bringForward' | 'sendBackward' | 'bringToFront' | 'sendToBack' | 'pen'

/** The shortcuts that change a page item's stacking order. */
export type StackShortcut = Extract<CanvasShortcut, 'bringForward' | 'sendBackward' | 'bringToFront' | 'sendToBack'>

/** The shortcuts that move nodes through the clipboard. */
export type ClipboardShortcut = Extract<CanvasShortcut, 'cut' | 'copy' | 'paste'>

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

/** Ctrl+<letter>: the letter the layout types, or the key in its place on a layout without Latin letters. */
function isLetterKey(event: CanvasShortcutEvent, letter: string, code: string): boolean {
   const key = event.key.toLowerCase()
   return key === letter || (!/^[a-z]$/.test(key) && event.code === code)
}

/** The stacking shortcut Ctrl or Command with an arrow or a bracket is, Shift taking it to the end of the order. The
 *  brackets are read by their character, shifted or not, and Alt is left free: AltGr is how most layouts type them. */
function stackShortcutOf(event: CanvasShortcutEvent): StackShortcut | null {
   const ends = event.shiftKey
   if (event.key === 'ArrowUp' && !event.altKey) return ends ? 'bringToFront' : 'bringForward'
   if (event.key === 'ArrowDown' && !event.altKey) return ends ? 'sendToBack' : 'sendBackward'
   if (event.key === ']' || event.key === '}') return ends ? 'bringToFront' : 'bringForward'
   if (event.key === '[' || event.key === '{') return ends ? 'sendToBack' : 'sendBackward'
   return null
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

export function isClipboardShortcut(shortcut: CanvasShortcut | null): shortcut is ClipboardShortcut {
   return shortcut === 'cut' || shortcut === 'copy' || shortcut === 'paste'
}

/** The canvas shortcut a keydown on `surface` is, or null. A held key opens no menu and runs no window, copy or paste
 *  again; Alt+Up and Alt+Down repeat, as the Data panel's field keys do. Whether a menu, a popover or a modal is open
 *  is the caller's to read: the menu key is still taken then, so the webview never opens its own menu. */
export function canvasShortcutOf(event: CanvasShortcutEvent, surface: Element): CanvasShortcut | null {
   if (event.isComposing || event.defaultPrevented) return null
   if (!isSurfaceKeyTarget(event.target, surface)) return null
   if (isMenuKey(event)) return 'menu'
   const hasCommand = event.ctrlKey || event.metaKey
   // A plain letter with no modifier, so it stands down wherever the press could be typing.
   if (!hasCommand && !event.altKey && !event.shiftKey && isLetterKey(event, 'p', 'KeyP')) {
      return event.repeat || isTypingTarget(event.target) ? null : 'pen'
   }
   if (event.key === 'Enter') {
      const isPlain = !hasCommand && !event.altKey && !event.shiftKey
      return isPlain && !event.repeat && !isOnActivator(event.target as Element, surface) ? 'edit' : null
   }
   if (hasCommand && !event.altKey && !event.shiftKey) {
      if (isLetterKey(event, 'd', 'KeyD')) return event.repeat ? null : 'duplicate'
      if (isLetterKey(event, 'x', 'KeyX')) return event.repeat ? null : 'cut'
      if (isLetterKey(event, 'c', 'KeyC')) return event.repeat ? null : 'copy'
      if (isLetterKey(event, 'v', 'KeyV')) return event.repeat ? null : 'paste'
   }
   if (event.altKey && !hasCommand && !event.shiftKey) {
      if (event.key === 'ArrowUp') return 'moveUp'
      if (event.key === 'ArrowDown') return 'moveDown'
   }
   if (hasCommand) return stackShortcutOf(event)
   return null
}
