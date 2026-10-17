// The tab strip's size rules, pure, so the component only measures and draws.

// #############
// # CONSTANTS #
// #############

/** The widest a tab grows (about 44 sans characters). */
export const TAB_MAX_PX = 320
/** Tabs shrink to these before the strip scrolls: 96 px idle, 160 px active. */
export const TAB_IDLE_MIN_PX   = 96
export const TAB_ACTIVE_MIN_PX = 160
/** An idle tab narrower than this hides its close button until hover. */
export const TAB_NARROW_PX = 124
/** An idle tab narrower than this shows only its mark. */
export const TAB_MARK_ONLY_PX = 56
/** The fade over a scrolled edge, and its solid part. */
export const TAB_FADE_PX       = 64
export const TAB_FADE_SOLID_PX = 30
/** The room kept between the active tab and a fade when the strip scrolls to it. */
export const TAB_REVEAL_MARGIN_PX = 44

// #########
// # RULES #
// #########

export type TabWidthMode = 'full' | 'narrow' | 'mark'

/** How much of an idle tab fits in `width`. The active tab always keeps its mark and close, and a width of 0 (not
 *  laid out yet) never hides anything. */
export function tabWidthMode(width: number, isActive: boolean): TabWidthMode {
   if (isActive || width <= 0) return 'full'
   if (width < TAB_MARK_ONLY_PX) return 'mark'
   if (width < TAB_NARROW_PX) return 'narrow'
   return 'full'
}

export function sameTabModes(left: Readonly<Record<string, TabWidthMode>>, right: Readonly<Record<string, TabWidthMode>>): boolean {
   const leftKeys = Object.keys(left)
   if (leftKeys.length !== Object.keys(right).length) return false
   return leftKeys.every(key => left[key] === right[key])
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
