/*
 * How a field's text prints other than as typed: the capitals and the letter spacing of the look its style has. The
 * emitter writes both (styles/emitStyles.ts); the shown geometry carries neither.
 */

// -- Utils Imports --
import { findNode } from '../model/nodeIndex'
import { resolvedStyle } from '../styles/resolve'

// -- Type Imports --
import type { NodeId, TypstDocument } from '../model/types'

export interface PrintedLetters {
   isCapitals: boolean
   /** In em of the run's size. */
   trackingEm: number
}

export const PLAIN_LETTERS: PrintedLetters = { isCapitals: false, trackingEm: 0 }

const CAPITALS_TRACKING_EM = 0.08
const TITLE_TRACKING_EM = -0.02

export function printedLettersOf(document: TypstDocument, nodeId: NodeId): PrintedLetters {
   if (document.styles.base !== 'documint') return PLAIN_LETTERS
   const node = findNode(document, nodeId)?.node
   if (node?.kind === 'title') return { isCapitals: false, trackingEm: TITLE_TRACKING_EM }
   if (node?.kind !== 'block' || node.type !== 'h4' || !resolvedStyle(document, 'h3').capitals.value) return PLAIN_LETTERS
   return { isCapitals: true, trackingEm: CAPITALS_TRACKING_EM }
}

/** A text in the letters it prints. */
export function inPrintedLetters(text: string, letters: PrintedLetters): string {
   return letters.isCapitals ? text.toUpperCase() : text
}
