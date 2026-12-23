/* The regions of a page whose text prints in one style: what the canvas outlines while the style's card is open. */

// -- Type Imports --
import type { ClickRegion } from './compilePreview'
import type { TypstDocument } from './model/types'
import type { StyleCardId } from './styles/resolve'

// -- Utils Imports --
import { printsCaption } from './captionEmit'
import { findNode } from './model/nodeIndex'
import { resolvedBlock } from './styles/resolve'

/** The regions of the titles and text blocks printing in a style, and for the caption style of the images and tables
 *  printing one: one per page part and per copy, in click-map order. With `isFlowVeiled` (a page
 *  template is open) the main text's are left out. */
export function regionsInStyle(document: TypstDocument, cardId: StyleCardId, regions: readonly ClickRegion[], isFlowVeiled: boolean): ClickRegion[] {
   return regions.filter(region => {
      const location = findNode(document, region.id)
      if (location === null || (isFlowVeiled && location.region === 'flow')) return false
      const { node } = location
      if (node.kind !== 'title' && node.kind !== 'block') return false
      if (cardId === 'caption') return printsCaption(node)
      return resolvedBlock(document, node.kind === 'title' ? 'title' : node.type, node).styleId === cardId
   })
}
