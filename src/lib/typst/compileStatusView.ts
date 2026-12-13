/*
 * What the compile status says, as data: the words and the dot's color. The pane toolbar draws it as a dot and
 * its words; the canvas bar draws it as the dot alone when short of room, and as a line of the More menu when it
 * has moved there.
 */

// -- Type Imports --
import type { T } from '../i18n'
import type { TypstPreviewResult } from './compilePreview'

// -- Lib Imports --
import { blockCountLabel, quarantineCounts } from './blockDiagnostics'

// #########
// # TYPES #
// #########

export interface CompileStatusInput {
   /** The newest settled compile, or null before the first one settles. */
   result:            TypstPreviewResult | null
   hasLastGoodResult: boolean
   isCompileSlow:     boolean
   /** The pending chip shows: the page trails what was typed, so the status says it compiles. A failed compile stays
    *  a failure. */
   isTypingBehind?:   boolean
   /** A gesture drawn on the page image and compiled on release, which the status names while it runs. */
   activity?:         string | null
}

export interface CompileStatusView {
   text:    string
   dot:     'green' | 'yellow' | 'red'
   /** The words take the error color (the compile failed or quarantined a block). */
   isError: boolean
}

// ##############
// # PUBLIC API #
// ##############

/** The status to show, or null before the first compile settles (unless that compile is already slow). */
export function compileStatusView({ result, hasLastGoodResult, isCompileSlow, isTypingBehind = false, activity = null }: CompileStatusInput, t: T): CompileStatusView | null {
   if (activity !== null) return { text: activity, dot: 'yellow', isError: false }
   if (isCompileSlow) return { text: t.typstPreviewCompiling, dot: 'yellow', isError: false }
   if (isTypingBehind && (result === null || result.ok)) return { text: t.typstPreviewCompiling, dot: 'yellow', isError: false }
   if (result === null) return null
   if (!result.ok) return { text: hasLastGoodResult ? t.typstPreviewShowingLastGood : t.typstPreviewErrors, dot: 'red', isError: true }
   const counts = quarantineCounts(result)
   if (counts.error > 0) return { text: blockCountLabel(counts.error, t.typstBlocksQuarantinedOne, t.typstBlocksQuarantinedMany), dot: 'red', isError: true }
   if (counts.pending > 0) return { text: blockCountLabel(counts.pending, t.typstBlocksPendingOne, t.typstBlocksPendingMany), dot: 'yellow', isError: false }
   return { text: t.typstPreviewUpToDate, dot: 'green', isError: false }
}
