/*
 * The keys the Typst page takes for the selected node: Shift+F10 or the Menu key (its menu), Enter (typing into a text
 * block, else Edit in window or Edit source), Ctrl+D (Duplicate), Ctrl+X, Ctrl+C and Ctrl+V (Cut, Copy, Paste), Alt+Up
 * and Alt+Down (Move up, Move down), Ctrl+Up and Ctrl+Down or the brackets (Bring forward, Send back), with Shift (To
 * front, To back), P (the pen), and a plain key's text, which starts typing into a text block. They are bound on the
 * page canvas only and stand down by its rules (surfaceKeys.ts). Letters are read by their character, else by their
 * place where the layout types no Latin letter there, so AZERTY or Cyrillic finds Ctrl+D where it sits. From the
 * page's own text input only the menu keys are taken; Ctrl+B and Ctrl+I there toggle bold and italic, Ctrl+K opens the
 * link editor. Framework free.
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

/** Marks the page's own text input: its keys are the typing layer's, and the app's undo keys run the document's
 *  history from it instead of the input's own. */
export const PAGE_TEXT_INPUT_ATTRIBUTE = 'data-typst-text-input'

const HISTORY_INPUT_TYPES: ReadonlySet<string> = new Set(['historyUndo', 'historyRedo'])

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

/** The text a plain key types on `surface`, or null: one character with no Ctrl or Command (AltGr, which reads as Ctrl
 *  and Alt together, included), pressed once, aimed at the surface or a node on it. */
export function typedTextOf(event: CanvasShortcutEvent, surface: Element): string | null {
   if (event.isComposing || event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey !== event.altKey) return null
   if ([...event.key].length !== 1 || !isSurfaceKeyTarget(event.target, surface)) return null
   return isOnActivator(event.target as Element, surface) ? null : event.key
}

/** The mark Ctrl or Command with B or I toggles in text typed on the page, or null. Ctrl with Alt is AltGr, which
 *  types a character on many layouts, so it toggles nothing; Shift is left free. */
export function textMarkKeyOf(event: CanvasShortcutEvent): 'bold' | 'italic' | null {
   if (event.isComposing || event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return null
   if (isLetterKey(event, 'b', 'KeyB')) return 'bold'
   if (isLetterKey(event, 'i', 'KeyI')) return 'italic'
   return null
}

/** Ctrl or Command with K: the link editor of text typed on the page. Ctrl with Alt is AltGr and Shift is the Documint
 *  editor's Markdown toggle, so neither opens it. */
export function isTextLinkKey(event: CanvasShortcutEvent): boolean {
   if (event.isComposing || event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return false
   return isLetterKey(event, 'k', 'KeyK')
}

/** True for the page's own text input, or an element inside it. */
export function isPageTextInput(target: EventTarget | null): boolean {
   return target instanceof Element && target.closest(`[${PAGE_TEXT_INPUT_ATTRIBUTE}]`) !== null
}

/** True for an input event that would run an input's own undo or redo history. */
export function isHistoryInput(event: { inputType: string }): boolean {
   return HISTORY_INPUT_TYPES.has(event.inputType)
}

/** The canvas shortcut a keydown on `surface` is, or null. A held key opens no menu and runs no window, copy or paste
 *  again; Alt+Up and Alt+Down repeat, as the Data panel's field keys do. Whether a menu, a popover or a modal is open
 *  is the caller's to read: the menu key is still taken then, so the webview never opens its own menu. */
export function canvasShortcutOf(event: CanvasShortcutEvent, surface: Element): CanvasShortcut | null {
   if (event.isComposing || event.defaultPrevented) return null
   // The page's text input takes every key for the text but the menu's.
   const isFromPageInput = isPageTextInput(event.target) && surface.contains(event.target as Element)
   if (!isSurfaceKeyTarget(event.target, surface) && !isFromPageInput) return null
   if (isMenuKey(event)) return 'menu'
   if (isFromPageInput) return null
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
