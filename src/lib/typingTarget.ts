/*
 * Whether a key press is aimed at somewhere the user types: a text field, a select, or an editable region such as a
 * text block. Plain-letter shortcuts and the Escape handlers of a canvas gesture stand down there. Framework free.
 */

// The elements that take typing. A contenteditable with no value, or "true", is editable; "false" is not.
const TYPING_SELECTOR = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"]'

/** True when `target` is, or sits inside, an element the user types in. */
export function isTypingTarget(target: EventTarget | null): boolean {
   if (!(target instanceof Element)) return false
   return target.closest(TYPING_SELECTOR) !== null
}
