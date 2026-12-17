/*
 * When Delete or Backspace removes the selected Typst node. The key is bound on the surface that selects nodes
 * (the page canvas, the Structure panel), never on the whole window, and it stands down by the surface's rules
 * (surfaceKeys.ts) whenever the press could be typing or belongs to something open over the surface.
 */

// -- Utils Imports --
import { isOverlayOpen } from '../overlayOpen'
import { isSurfaceKeyTarget } from './surfaceKeys'

// -- Type Imports --
import type { NodeId } from './model/types'

// #############
// # CONSTANTS #
// #############

const DELETE_KEYS: ReadonlySet<string> = new Set(['Delete', 'Backspace'])

// #########
// # TYPES #
// #########

/** The parts of a keydown the rules read: a DOM KeyboardEvent fits. */
export interface NodeDeleteKeyEvent {
   key:              string
   ctrlKey:          boolean
   metaKey:          boolean
   altKey:           boolean
   shiftKey:         boolean
   repeat:           boolean
   isComposing:      boolean
   defaultPrevented: boolean
   target:           EventTarget | null
}

// ##############
// # PUBLIC API #
// ##############

/** True when the press deletes the selected node: a plain Delete or Backspace, pressed once (a held key does
 *  not keep deleting), aimed at `surface` itself or a plain element inside it, with no menu or modal open. A
 *  press from a portaled window whose React tree runs through the surface is not inside it and is refused. */
export function isNodeDeleteKey(event: NodeDeleteKeyEvent, surface: Element): boolean {
   if (!DELETE_KEYS.has(event.key)) return false
   if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false
   if (event.repeat || event.isComposing || event.defaultPrevented) return false
   return isSurfaceKeyTarget(event.target, surface) && !isOverlayOpen(surface.ownerDocument)
}

/** The node selected once the node at `index` of `siblings` is removed: the next sibling, else the previous one,
 *  else none. */
export function selectionAfterRemoval(siblings: readonly { id: NodeId }[], index: number): NodeId | null {
   return siblings[index + 1]?.id ?? siblings[index - 1]?.id ?? null
}
