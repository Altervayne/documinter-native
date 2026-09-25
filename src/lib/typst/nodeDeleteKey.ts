/*
 * When Delete or Backspace removes the selected Typst node. The key is bound on the surface that selects nodes
 * (the page canvas, the Structure panel), never on the whole window, and it still stands down whenever the press
 * could be typing or belongs to something open over the surface: a text field, a menu, a list, a modal. Framework
 * free, so the rules are tested on plain DOM.
 */

// -- Type Imports --
import type { NodeId } from './model/types'

// #############
// # CONSTANTS #
// #############

const DELETE_KEYS: ReadonlySet<string> = new Set(['Delete', 'Backspace'])

const TEXT_ENTRY_TAGS: ReadonlySet<string> = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

// Roles that take the keyboard for themselves: text entry, menus, lists and pickers, and modal dialogs.
const KEYBOARD_ROLES: ReadonlySet<string> = new Set([
   'textbox', 'searchbox', 'combobox', 'spinbutton', 'slider',
   'menu', 'menubar', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'listbox', 'option',
   'alertdialog',
])

// The app's menus, popovers and modals render on these layers, portaled outside the surfaces. They rarely take
// focus, so an open one is found by its layer. Toasts and drag ghosts share a layer but never take the pointer.
const OPEN_OVERLAY_SELECTOR = [
   '.z-\\[9999\\]:not(.pointer-events-none)',
   '.z-\\[10000\\]:not(.pointer-events-none)',
   '.z-\\[10001\\]:not(.pointer-events-none)',
   '[aria-modal="true"]',
].join(', ')

// #########
// # TYPES #
// #########

/** The parts of a keydown the rules read: a DOM KeyboardEvent fits. */
export interface NodeDeleteKeyEvent {
   key:              string
   ctrlKey:          boolean
   metaKey:          boolean
   altKey:           boolean
   shiftKey:         boolean
   repeat:           boolean
   isComposing:      boolean
   defaultPrevented: boolean
   target:           EventTarget | null
}

// ###########
// # HELPERS #
// ###########

// jsdom has no isContentEditable, so the attribute is read too.
function isEditable(element: Element): boolean {
   if (TEXT_ENTRY_TAGS.has(element.tagName)) return true
   if ((element as HTMLElement).isContentEditable === true) return true
   const editable = element.getAttribute('contenteditable')
   return editable !== null && editable !== 'false'
}

function takesKeyboard(element: Element): boolean {
   const role = element.getAttribute('role')
   return isEditable(element) || (role !== null && KEYBOARD_ROLES.has(role)) || element.getAttribute('aria-modal') === 'true'
}

// ##############
// # PUBLIC API #
// ##############

/** True when the press deletes the selected node: a plain Delete or Backspace, pressed once (a held key does
 *  not keep deleting), aimed at `surface` itself or a plain element inside it, with no menu or modal open. A
 *  press from a portaled window whose React tree runs through the surface is not inside it and is refused. */
export function isNodeDeleteKey(event: NodeDeleteKeyEvent, surface: Element): boolean {
   if (!DELETE_KEYS.has(event.key)) return false
   if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false
   if (event.repeat || event.isComposing || event.defaultPrevented) return false
   const target = event.target
   if (!(target instanceof Element) || !surface.contains(target)) return false
   for (let element: Element | null = target; element !== null && element !== surface; element = element.parentElement) {
      if (takesKeyboard(element)) return false
   }
   return surface.ownerDocument.querySelector(OPEN_OVERLAY_SELECTOR) === null
}

/** The node selected once the node at `index` of `siblings` is removed: the next sibling, else the previous one,
 *  else none. */
export function selectionAfterRemoval(siblings: readonly { id: NodeId }[], index: number): NodeId | null {
   return siblings[index + 1]?.id ?? siblings[index - 1]?.id ?? null
}
