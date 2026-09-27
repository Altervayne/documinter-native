/*
 * What the editor says about a placed frame whose content runs past its fixed height, read off the click map's
 * overflow report and the frame's rule. Warn prints the text past the box, so the page always says so; Shrink
 * that reached its smallest size clips the rest and says so too; Clip is never silent while its frame is being
 * worked on, and counts the lines it cuts. The export dialog counts the slots that print past their boxes.
 */

// -- Type Imports --
import type { ClickRegion } from './compilePreview'
import type { NodeId, TypstDocument } from './model/types'

// -- Utils Imports --
import { findNode } from './model/nodeIndex'
import { frameFitOf, slotOverflowIn } from './emitNode'

// #########
// # TYPES #
// #########

/** The cue under an overflowing frame. */
export type OverflowCue =
   | { kind: 'warn' }
   | { kind: 'floor' }
   | { kind: 'clip'; lines: number }

// ##############
// # PUBLIC API #
// ##############

/** The cue a region's overflow calls for, or null when its content fits (or it is no placed frame). */
export function overflowCueOf(document: TypstDocument, region: ClickRegion): OverflowCue | null {
   if (region.overflow === undefined) return null
   const node = findNode(document, region.id)?.node
   if (node === undefined || node.kind !== 'placed') return null
   switch (frameFitOf(node)) {
      case 'shrink':   return { kind: 'floor' }
      case 'clip':     return { kind: 'clip', lines: Math.max(1, region.overflow.hiddenLines) }
      case 'overflow': return { kind: 'warn' }
   }
}

/** The placed frames whose slot is set to Warn and runs past its box on some page, each counted once. */
export function warnOverflowFrames(document: TypstDocument, regions: readonly ClickRegion[]): NodeId[] {
   const frames = new Set<NodeId>()
   for (const region of regions) {
      if (region.overflow === undefined || frames.has(region.id)) continue
      const node = findNode(document, region.id)?.node
      if (node === undefined || node.kind !== 'placed' || node.height === undefined) continue
      if (slotOverflowIn(node.body) === 'warn') frames.add(region.id)
   }
   return [...frames]
}
