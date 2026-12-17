/*
 * Whether a menu, a popover or a modal is open over the app. The keys of a canvas stand down while one is: it owns the
 * keyboard even when it took no focus. Framework free, so the rule is tested on plain DOM.
 */

// #############
// # CONSTANTS #
// #############

// The app's menus, popovers and modals render on these layers, portaled outside the surfaces. They rarely take
// focus, so an open one is found by its layer. Toasts and drag ghosts share a layer but never take the pointer.
const OPEN_OVERLAY_SELECTOR = [
   '.z-\\[9999\\]:not(.pointer-events-none)',
   '.z-\\[10000\\]:not(.pointer-events-none)',
   '.z-\\[10001\\]:not(.pointer-events-none)',
   '[aria-modal="true"]',
].join(', ')

// ##############
// # PUBLIC API #
// ##############

/** True while a menu, a popover or a modal is open over the app. */
export function isOverlayOpen(ownerDocument: Document): boolean {
   return ownerDocument.querySelector(OPEN_OVERLAY_SELECTOR) !== null
}
