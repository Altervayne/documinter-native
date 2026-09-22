// #############
// # CONSTANTS #
// #############

/** Pixels of breathing room added around each hit region so a hover/selection ring sits just outside the
 *  block's tight bounding box rather than hugging its glyphs. Applied in rendered pixels (post-scale), so
 *  the gap stays visually constant as a pane resizes. */
export const REGION_PADDING_PX = 4

// ###########
// # HELPERS #
// ###########

/** A rendered page's width in Typst points, read from its compiler SVG so a rendered pixel width can be
 *  turned into a pt->px scale. Prefers the `viewBox` (one SVG unit is one pt); falls back to the
 *  `width="...pt"` attribute. Returns null when neither parses, so a caller skips the overlay rather than
 *  mis-placing it. */
export function parsePageWidthPt(svg: string): number | null {
   const viewBoxMatch = svg.match(/viewBox="0 0 ([\d.]+) [\d.]+"/)
   if (viewBoxMatch) {
      const width = Number.parseFloat(viewBoxMatch[1])
      if (Number.isFinite(width) && width > 0) return width
   }
   const widthMatch = svg.match(/width="([\d.]+)pt"/)
   if (widthMatch) {
      const width = Number.parseFloat(widthMatch[1])
      if (Number.isFinite(width) && width > 0) return width
   }
   return null
}
