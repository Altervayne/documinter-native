// The line height and digit centring every clipped or fixed-height one-line piece of text wears.

/** The line height of one line of text in a box that clips it (`truncate`, `overflow-hidden`) or fixes its height.
 *  A line box as tall as the font size (`leading-none`) ends above the descenders of g, y, p, q and j, and a clipping
 *  box cuts them; 1.3 holds them in every sans font the app can fall back to. A control of fixed height keeps that
 *  height (its text is centred in it), so swapping this in changes no size. */
export const ONE_LINE_LEADING = 'leading-[1.3]'

/** Trims a count's line box to the digits' cap height and baseline, so a number sits at the exact middle of its
 *  pill whatever the font's ascent and descent are. A browser without `text-box` draws it as before. */
export const CENTERED_DIGITS = '[text-box:trim-both_cap_alphabetic]'
