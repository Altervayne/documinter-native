/*
 * The image check of a paste: every image source a payload carries must be an image data URL the HTML export
 * accepts (safeImageSrc) whose bytes are the image its type says (decodeAssetDataUrl). A remote URL, another scheme,
 * a mislabeled or undecodable payload fails. An image block that fails is left out of the paste and counted, never
 * pasted with a broken source; an image block with no picture yet passes as it is.
 */

// -- Utils Imports --
import { decodeAssetDataUrl } from '../imageData'
import { safeImageSrc } from '../text'

// -- Type Imports --
import type { Block } from '../../types'
import type { DocumintBlocksPayload } from './payload'

// #########
// # TYPES #
// #########

/** A payload whose images have been checked: the only kind a paste accepts. */
export type VerifiedBlocksPayload = DocumintBlocksPayload & {
   readonly imagesVerified: true
   /** The image blocks left out because their picture could not be read, inner blocks of a container included. */
   readonly skippedImages: number
}

// ###########
// # HELPERS #
// ###########

function readableImage(block: Block): boolean {
   if (block.type !== 'image' || block.src === undefined || block.src === '') return true
   return safeImageSrc(block.src) !== '' && decodeAssetDataUrl(block.src) !== null
}

// ##############
// # PUBLIC API #
// ##############

export function verifyImages(payload: DocumintBlocksPayload): VerifiedBlocksPayload {
   let skippedImages = 0
   const keep = (block: Block): boolean => {
      if (readableImage(block)) return true
      skippedImages += 1
      return false
   }
   const blocks = payload.blocks.filter(keep).map(block => (block.type !== 'container' ? block : {
      ...block,
      ...(block.left === undefined ? {} : { left: block.left.filter(keep) }),
      ...(block.right === undefined ? {} : { right: block.right.filter(keep) }),
   }))
   return { ...payload, blocks, imagesVerified: true, skippedImages }
}
