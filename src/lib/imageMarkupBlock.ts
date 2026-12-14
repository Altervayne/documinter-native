/*
 * The adapter between an `image` Block and the pure image-markup layer, which speaks `ImageMarkupSpec`.
 * On the block, the base image (src/alt/caption) lives on its own fields; only the overlay dims +
 * element stack live in `block.imageMarkup`. These two helpers bridge the representations so the
 * renderer/fence stay untouched. From a fence `src` is always '' (no base64 in text formats).
 */

import type { Block } from '../types'
import type { ImageMarkupSpec } from './imageMarkup'

export function imageBlockHasMarkup(block: Block): boolean {
   return block.imageMarkup !== undefined
}

/** Reconstruct an ImageMarkupSpec from an image block: src/alt/caption from the block's fields,
 *  dims + overlay stack from `imageMarkup`. */
export function imageBlockToMarkupSpec(block: Block): ImageMarkupSpec {
   const overlay = block.imageMarkup
   const spec: ImageMarkupSpec = {
      src:      block.src ?? '',
      width:    overlay?.width  ?? 0,
      height:   overlay?.height ?? 0,
      elements: overlay?.elements ?? [],
   }
   if (block.alt     !== undefined && block.alt     !== '') spec.alt     = block.alt
   if (block.caption !== undefined && block.caption !== '') spec.caption = block.caption
   return spec
}

/** Build a markup-mode image Block from an ImageMarkupSpec: overlay keeps dims + elements, src/alt/
 *  caption land on the block. */
export function markupSpecToImageBlock(id: string, spec: ImageMarkupSpec): Block {
   const block: Block = {
      id,
      type: 'image',
      src:  spec.src ?? '',
      imageMarkup: { width: spec.width, height: spec.height, elements: spec.elements },
   }
   if (spec.alt     !== undefined && spec.alt     !== '') block.alt     = spec.alt
   if (spec.caption !== undefined && spec.caption !== '') block.caption = spec.caption
   return block
}

// ###########
// # REPLACE #
// ###########

/** How far the new picture's width-to-height ratio may sit from the overlay's (as a share of it) for the markup to stay. */
export const REPLACE_ASPECT_TOLERANCE = 0.01

type ImageOverlay = NonNullable<Block['imageMarkup']>

/** The overlay as it stands over a replacement picture of `width` x `height`: the same elements with the new dimensions
 *  when the picture has the overlay's shape, undefined when it does not (the overlay is normalized to the old frame, so it
 *  is never stretched onto another one) or when either shape is unknown. */
export function overlayAfterReplace(overlay: ImageOverlay, width: number, height: number): ImageOverlay | undefined {
   if (!(overlay.width > 0) || !(overlay.height > 0) || !(width > 0) || !(height > 0)) return undefined
   const oldRatio = overlay.width / overlay.height
   const newRatio = width / height
   if (Math.abs(newRatio - oldRatio) / oldRatio > REPLACE_ASPECT_TOLERANCE) return undefined
   return { ...overlay, width, height }
}

// ################
// # DISPLAY SIZE #
// ################

/** How a marked-up image sits in its column when the author set a size on it. */
export interface ImageMarkupFrame {
   width:       string
   maxWidth:    string
   marginLeft:  string
   marginRight: string
}

/** The frame of a marked-up image that carries a display height (`imageHeight`, the size a plain image is given by
 *  its grip or its field): as wide as that height makes the image at its own aspect, never wider than the column,
 *  and placed by `align`. Null while the image has no height set or no known dimensions, so it fills the column.
 *  Adding, editing or removing markup leaves `imageHeight` alone; this is what keeps the size on show. */
export function imageMarkupFrame(block: Block): ImageMarkupFrame | null {
   const height  = block.imageHeight
   const overlay = block.imageMarkup
   if (height === undefined || !(height > 0) || overlay === undefined || !(overlay.width > 0) || !(overlay.height > 0)) return null
   const widthPixels = Math.round(height * overlay.width / overlay.height)
   const align = block.align ?? 'center'
   return {
      width:       `${widthPixels}px`,
      maxWidth:    '100%',
      marginLeft:  align === 'left' ? '0' : 'auto',
      marginRight: align === 'right' ? '0' : 'auto',
   }
}

/** The frame as inline CSS declarations, for the HTML export; empty when there is none. */
export function imageMarkupFrameCss(block: Block): string {
   const frame = imageMarkupFrame(block)
   return frame === null ? '' : `width:${frame.width};max-width:${frame.maxWidth};margin-left:${frame.marginLeft};margin-right:${frame.marginRight};`
}
