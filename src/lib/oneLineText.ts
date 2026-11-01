// The line height every clipped or fixed-height one-line piece of text wears (count digits: `lib/countDigits.ts`).

/** The line height of one line of text in a box that clips it (`truncate`, `overflow-hidden`) or fixes its height.
 *  A line box as tall as the font size (`leading-none`) ends above the descenders of g, y, p, q and j, and a clipping
 *  box cuts them; 1.3 holds them in every sans font the app can fall back to. A control of fixed height keeps that
 *  height (its text is centred in it), so swapping this in changes no size. */
export const ONE_LINE_LEADING = 'leading-[1.3]'
