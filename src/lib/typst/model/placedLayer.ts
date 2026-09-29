/*
 * Which layer of the page a placed item paints on. A page item and a flow item of the main flow take a layer:
 * behind the text or in front of it (the default, stored absent). A flow item inside a placed body paints with the
 * item holding it, and one in a header or a footer paints with the band, so any layer it carries has no effect
 * there; it keeps it, and the layer comes back into effect when the item moves out again.
 */

// -- Utils Imports --
import { findNode } from './nodeIndex'

// -- Type Imports --
import type { NodeId, PlacedNode, TypstDocument } from './types'

/** The layer a placed item paints on: behind the text, or in front of it. */
export type PlacedLayer = NonNullable<PlacedNode['layer']>

// ##############
// # PUBLIC API #
// ##############

/** Whether a placed item's layer takes effect where it sits: a page item, or a flow item of the main flow outside
 *  any placed item. */
export function placedTakesLayer(document: TypstDocument, placedId: NodeId): boolean {
   const location = findNode(document, placedId)
   if (location === null || location.node.kind !== 'placed') return false
   if (location.parent.kind === 'masterRegion' && location.parent.region === 'items') return true
   return location.region === 'flow' && !location.ancestors.some(id => findNode(document, id)?.node.kind === 'placed')
}

/** The outermost placed item holding a node, the node itself included, or null for a node outside any. */
export function outermostPlacedOf(document: TypstDocument, nodeId: NodeId): PlacedNode | null {
   const location = findNode(document, nodeId)
   if (location === null) return null
   for (const id of [...location.ancestors, nodeId]) {
      const node = findNode(document, id)?.node
      if (node?.kind === 'placed') return node
   }
   return null
}

/** The layer a node paints on as part of a placed item: that of the outermost placed item holding it when that
 *  item takes a layer, else in front. */
export function placedPaintLayer(document: TypstDocument, nodeId: NodeId): PlacedLayer {
   const outermost = outermostPlacedOf(document, nodeId)
   if (outermost === null || !placedTakesLayer(document, outermost.id)) return 'foreground'
   return outermost.layer ?? 'foreground'
}
