/*
 * The one selection rule for a list row (the Overseer's variation G, 2026-10-23). A selected or current row takes
 * the accent tint (`bg-selected`), a deeper tint while hovered (`bg-selected-hover`), a semibold label and an
 * accent icon. A navigation list (the Main menu rail, the Settings categories, Structure) adds a 2 px accent bar
 * at the left edge; a list of records (Binder rows and cards, Data fields, a picker's current item) does not.
 * An unselected row hovers on the neutral grey, `bg-hover`. Keyboard focus in a menu stays like hover, a toggle
 * that is on keeps its own look, and the canvas keeps its own selection rings: none of those use this.
 * Pure strings, so the Tailwind scanner finds every class here.
 */

// #############
// # CONSTANTS #
// #############

/** The tint of a selected row, and the deeper tint while it is hovered. */
export const SELECTED_FILL_CLASS = 'bg-selected hover:bg-selected-hover'

/** The bar of a navigation list: 2 px, inset from the row's top and bottom, flush on its left edge. */
const SELECTED_BAR_CLASS = "relative before:absolute before:left-0 before:inset-y-[7px] before:w-0.5 before:rounded-full before:bg-accent-fill before:content-['']"

// ##########
// # HELPER #
// ##########

interface SelectedRowOptions {
   /** True on a navigation list only. */
   bar?: boolean
}

/** The background, hover, label weight and (on a navigation list) bar of a row: the selected look, or the plain hover. */
export function selectedRowClassName(selected: boolean, { bar = false }: SelectedRowOptions = {}): string {
   if (!selected) return 'hover:bg-hover'
   const look = `${SELECTED_FILL_CLASS} font-semibold text-text`
   return bar ? `${look} ${SELECTED_BAR_CLASS}` : look
}

/** The icon of a row: the accent while selected, `restClassName` (the list's resting tone) otherwise. */
export function selectedIconClassName(selected: boolean, restClassName: string): string {
   return selected ? 'text-accent-fill' : restClassName
}

/** The tint of a selected card: laid over the card's own `bg-raised` as an image, so the card keeps its surface. */
export function selectedCardClassName(selected: boolean): string {
   return selected ? 'bg-[image:linear-gradient(var(--color-selected),var(--color-selected))]' : ''
}

/** An option of a popup list whose highlight follows the pointer and the arrow keys (`lit`) instead of the CSS hover:
 *  the current value takes the selected tint, a lit row the hover grey, both together the deeper tint. */
export function selectedOptionClassName(selected: boolean, lit: boolean): string {
   if (selected) return lit ? 'bg-selected-hover font-semibold text-text' : 'bg-selected font-semibold text-text'
   return lit ? 'bg-hover text-text' : 'text-text/75'
}
