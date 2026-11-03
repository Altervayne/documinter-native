/*
 * What an image frame says about its picture where the interface names it: the words of its Fit frame to image
 * action (the Block panel and the toolbar), and whether the picture is a vector drawing (the Vector badge).
 */

// -- Utils Imports --
import { svgDrawingText } from './assetTable'
import { frameFitRefusal, isImageFrame } from './model/placedOperations'

// -- Type Imports --
import type { FlowNode, PlacedNode, TypstDocument } from './model/types'
import type { T } from '../i18n'

/** Why Fit frame to image does nothing on a frame, in words, or null when it would reshape it. */
export function frameFitRefusalText(frame: PlacedNode, t: T): string | null {
   const refusal = frameFitRefusal(frame)
   return refusal === null ? null : refusal === 'follows' ? t.typstImageFitFrameFollows : t.typstImageFitFrameNoFile
}

/** Whether a node is an image, or a placed item holding one alone, whose file is an SVG drawing. A mislabeled
 *  payload is not one, as the compiler reads it from no file either. */
export function isVectorImage(document: TypstDocument, node: FlowNode): boolean {
   const image = node.kind === 'placed' ? (isImageFrame(node) ? node.body[0] : null) : node
   if (image === null || image.kind !== 'block' || image.type !== 'image' || image.asset === undefined) return false
   const source = document.assets[image.asset]?.src
   return source !== undefined && svgDrawingText(source) !== null
}
