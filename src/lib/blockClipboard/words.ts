/*
 * The words of the block clipboard toasts: what a paste says once it lands (the notes worth a look) and why one did
 * not. Pure, so the sentences are tested without a toast on screen. Every problem `pasteProblem` can name has a case.
 */

// -- Type Imports --
import type { T } from '../i18n'
import type { BlocksPasteResult } from './paste'
import type { BlocksPasteProblem } from './messages'

// ###########
// # HELPERS #
// ###########

function counted(count: number, one: string, many: string): string {
   return count === 1 ? one : many.replace('{count}', String(count))
}

// ##############
// # PUBLIC API #
// ##############

/** The toast of a paste that landed, and whether it carries something to look at. */
export function pastedMessage(result: BlocksPasteResult, t: T): { text: string; hasNotes: boolean } {
   const notes: string[] = []
   if (result.skippedImages > 0) notes.push(counted(result.skippedImages, t.blockClipboardImageOne, t.blockClipboardImageMany))
   if (result.duplicateAnchors === 1) notes.push(t.blockClipboardAnchorOne.replace('{handle}', () => result.duplicateHandles[0]))
   else if (result.duplicateAnchors > 1) notes.push(t.blockClipboardAnchorMany.replace('{count}', String(result.duplicateAnchors)))
   if (result.unlinkedCharts === 1) notes.push(t.blockClipboardChartOne.replace('{handle}', () => result.unlinkedHandles[0]))
   else if (result.unlinkedCharts > 1) notes.push(t.blockClipboardChartMany.replace('{count}', String(result.unlinkedCharts)))
   return notes.length === 0
      ? { text: t.blockClipboardPasted, hasNotes: false }
      : { text: `${t.blockClipboardPasted}. ${notes.join(' ')}`, hasNotes: true }
}

/** The sentence of a read that gave nothing to paste, or of a paste the place refused; null for a place that is gone,
 *  which says nothing. */
export function problemMessage(problem: BlocksPasteProblem, t: T): string | null {
   if (problem.kind === 'refused') {
      switch (problem.refusal) {
         case 'placeGone':        return null
         case 'containerInColumn': return t.blockClipboardColumn
         case 'nothingToPaste':   return t.blockClipboardImageOnly
      }
   }
   const { read } = problem
   switch (read.status) {
      case 'nothing':      return t.typstClipboardNothing
      case 'formatLost':   return t.typstClipboardFormatLost
      case 'foreignNodes': return t.blockClipboardForeignNodes
      case 'newer':        return t.typstClipboardNewer
      case 'malformed':    return t.typstClipboardMalformed
      case 'tooLarge':     return t.typstClipboardTooLarge
      case 'failed':       return t.typstClipboardUnreadable.replace('{reason}', () => read.reason)
   }
}
