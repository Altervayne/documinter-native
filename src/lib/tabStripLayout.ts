// The tab strip's size rules, pure, so the component only measures and draws.

// #############
// # CONSTANTS #
// #############

/** A tab is never narrower than this: its mark, about eight characters and the close button. */
export const TAB_MIN_PX = 120
/** A tab is never wider than this share of the width the strip has for tabs; a longer name ends in an ellipsis. */
export const TAB_MAX_SHARE = 0.4
/** The room kept between the active tab and a fade when the strip scrolls to it. */
export const TAB_REVEAL_MARGIN_PX = 44

// #########
// # RULES #
// #########

/** The widest a tab grows for a strip with `availableWidth` for tabs (the strip less its padding and the New tab
 *  button). A tab holds its whole name, mark and close button whatever width that takes, up to this; the strip
 *  scrolls instead of shrinking tabs. Null before the strip is laid out (a width of 0), so nothing is capped then. */
export function tabMaxWidth(availableWidth: number): number | null {
   if (availableWidth <= 0) return null
   return Math.max(TAB_MIN_PX, Math.floor(availableWidth * TAB_MAX_SHARE))
}

interface RevealInput {
   /** The tab's left edge and width, in the scrolled content. */
   tabLeft:       number
   tabWidth:      number
   scrollLeft:    number
   viewportWidth: number
   contentWidth:  number
}

/** The scroll position that brings a tab into view with `TAB_REVEAL_MARGIN_PX` to spare on the side it was
 *  hidden on, so it never sits under a fade. A tab already clear of both margins leaves the scroll alone. */
export function scrollToReveal({ tabLeft, tabWidth, scrollLeft, viewportWidth, contentWidth }: RevealInput): number {
   const furthest = Math.max(0, contentWidth - viewportWidth)
   let next = scrollLeft
   if (tabLeft + tabWidth > next + viewportWidth - TAB_REVEAL_MARGIN_PX) next = tabLeft + tabWidth - viewportWidth + TAB_REVEAL_MARGIN_PX
   if (tabLeft < next + TAB_REVEAL_MARGIN_PX) next = tabLeft - TAB_REVEAL_MARGIN_PX
   return Math.min(furthest, Math.max(0, next))
}
