/*
 * What a block paste has to tell the author, as data: why nothing landed, and the counts worth a look once it did
 * (image blocks left out, anchors now used twice, charts whose table is not here). The toast words them; every
 * reason has a case, so nothing is ever left unsaid.
 */

// -- Type Imports --
import type { BlocksPasteRefusal, BlocksPasteResult } from './paste'
import type { BlocksRead } from './transfer'

// #########
// # TYPES #
// #########

/** Why a paste did nothing: a read that gave no payload, or a payload the place refused. */
export type BlocksPasteProblem =
   | { kind: 'unreadable'; read: Exclude<BlocksRead, { status: 'ok' }> }
   | { kind: 'refused'; refusal: BlocksPasteRefusal; skippedImages: number }

// ##############
// # PUBLIC API #
// ##############

/** The problem of a read that gave nothing to paste, or of a paste that landed nothing; null when it landed. */
export function pasteProblem(outcome: BlocksRead | BlocksPasteResult): BlocksPasteProblem | null {
   if ('status' in outcome) return outcome.status === 'ok' ? null : { kind: 'unreadable', read: outcome }
   return outcome.refusal === null ? null : { kind: 'refused', refusal: outcome.refusal, skippedImages: outcome.skippedImages }
}
