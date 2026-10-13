/*
 * Whether a key pressed on a surface that selects Typst nodes (the page canvas, the Structure panel) is the surface's
 * to take. The keys are bound on the surface, never on the whole window, and they still stand down whenever the press
 * could be typing or belongs to something open over the surface: a text field, a menu, a list, a modal. Framework
 * free, so the rules are tested on plain DOM.
 */

// #############
// # CONSTANTS #
// #############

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

// ###########
// # HELPERS #
// ###########

// jsdom has no isContentEditable, so the attribute is read too.
function isEditableElement(element: Element): boolean {
   if (TEXT_ENTRY_TAGS.has(element.tagName)) return true
   if ((element as HTMLElement).isContentEditable === true) return true
   const editable = element.getAttribute('contenteditable')
   return editable !== null && editable !== 'false'
}

function takesKeyboard(element: Element): boolean {
   const role = element.getAttribute('role')
   return isEditableElement(element) || (role !== null && KEYBOARD_ROLES.has(role)) || element.getAttribute('aria-modal') === 'true'
}

// ##############
// # PUBLIC API #
// ##############

/** True when a press aimed at `target` is the surface's: the surface itself or a plain element inside it. A press
 *  from a portaled window whose React tree runs through the surface is not inside it and is refused. */
export function isSurfaceKeyTarget(target: EventTarget | null, surface: Element): boolean {
   if (!(target instanceof Element) || !surface.contains(target)) return false
   for (let element: Element | null = target; element !== null && element !== surface; element = element.parentElement) {
      if (takesKeyboard(element)) return false
   }
   return true
}

/** True while a menu, a popover or a modal is open over the app. */
export function isOverlayOpen(ownerDocument: Document): boolean {
   return ownerDocument.querySelector(OPEN_OVERLAY_SELECTOR) !== null
}
