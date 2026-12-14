/*
 * Copy: the payload a Documint block becomes on the clipboard. One versioned envelope around the block in the form a
 * `.mint` file stores it, a container with its columns and a list with its items. What lives outside the block (meta
 * fields, presentation, the page format, a forced page break mapped by block id) does not travel. A paste reads the
 * envelope back through the strict reader in parse.ts: the clipboard is a channel any program can write to.
 */

// -- Utils Imports --
import { findBlockOnCanvas } from '../document'

// -- Type Imports --
import type { Block, Section } from '../../types'

// #############
// # CONSTANTS #
// #############

/** The `format` key of the envelope. */
export const DOCUMINT_BLOCKS_FORMAT = 'documinter.documint-blocks'

/** The envelope version this build writes and reads. */
export const DOCUMINT_BLOCKS_VERSION = 1

/** The most text a payload may hold before it is parsed. */
export const DOCUMINT_BLOCKS_MAX_CHARS = 64 * 1024 * 1024

// #########
// # TYPES #
// #########

export interface DocumintBlocksSource {
   kind: 'documint'
}

/** What a paste works from, in memory form. The ids are the source's and are never trusted: a paste gives every
 *  block and list item a fresh one. */
export interface DocumintBlocksPayload {
   source: DocumintBlocksSource
   blocks: Block[]
}

export type DocumintBlocksParseResult =
   | { status: 'ok'; payload: DocumintBlocksPayload }
   | { status: 'newer'; version: number }
   | { status: 'malformed'; path: string; reason: string }

// ###########
// # HELPERS #
// ###########

/** The block as a document stores it: a render-only paragraph fragment never leaves the page. */
function storedBlock(block: Block): Block {
   const { paragraphFragment: _fragment, ...stored } = block
   if (stored.type !== 'container') return stored
   return {
      ...stored,
      ...(stored.left === undefined ? {} : { left: stored.left.map(storedBlock) }),
      ...(stored.right === undefined ? {} : { right: stored.right.map(storedBlock) }),
   }
}

// ##############
// # PUBLIC API #
// ##############

/** The payload of a block anywhere on the canvas, a container column included, or null for an unknown id. */
export function buildBlocksPayload(sections: Section[], blockId: string): DocumintBlocksPayload | null {
   const found = findBlockOnCanvas(sections, blockId)
   if (found === null) return null
   return { source: { kind: 'documint' }, blocks: [storedBlock(found.block)] }
}

/** The envelope as plain data, ready for JSON. */
export function blocksEnvelope(payload: DocumintBlocksPayload): Record<string, unknown> {
   return {
      format:  DOCUMINT_BLOCKS_FORMAT,
      version: DOCUMINT_BLOCKS_VERSION,
      source:  payload.source,
      blocks:  payload.blocks.map(storedBlock),
   }
}

export function serializeBlocksPayload(payload: DocumintBlocksPayload): string {
   return JSON.stringify(blocksEnvelope(payload))
}
