/*
 * The words of an image frame's Fit frame to image action, where it is offered: the Block panel and the toolbar.
 */

// -- Utils Imports --
import { frameFitRefusal } from './model/placedOperations'

// -- Type Imports --
import type { PlacedNode } from './model/types'
import type { T } from '../i18n'

/** Why Fit frame to image does nothing on a frame, in words, or null when it would reshape it. */
export function frameFitRefusalText(frame: PlacedNode, t: T): string | null {
   const refusal = frameFitRefusal(frame)
   return refusal === null ? null : refusal === 'follows' ? t.typstImageFitFrameFollows : t.typstImageFitFrameNoFile
}
