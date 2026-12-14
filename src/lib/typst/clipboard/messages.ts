/*
 * The words of the clipboard toasts: what a copy, a cut and a paste say once they land, and why one did not. Pure, so
 * the sentences are tested without a toast on screen. A paste that lands says what the author should look at (fields
 * the document does not declare, rules that may hide the block, templates it lacks, chips and bindings that could not
 * come along); a refusal or a failed read names its reason, and nothing is ever left unsaid.
 */

// -- Utils Imports --
import { withPrunedBindings } from '../press/fieldMoveText'

// -- Type Imports --
import type { T } from '../../i18n'
import type { PasteRefusal, PasteResult } from './paste'
import type { NodesRead } from './transfer'

// ###########
// # HELPERS #
// ###########

function counted(count: number, one: string, many: string): string {
   return count === 1 ? one : many.replace('{count}', String(count))
}

function blocks(count: number, one: string, many: string): string {
   return count <= 1 ? one : many.replace('{count}', String(count))
}

// ##############
// # PUBLIC API #
// ##############

/** The toast of a copy; `count` is the nodes written (the block and the placed items anchored to it). */
export function copiedMessage(count: number, t: T): string {
   return blocks(count, t.typstClipboardCopied, t.typstClipboardCopiedMany)
}

export function cutMessage(count: number, t: T): string {
   return blocks(count, t.typstClipboardCut, t.typstClipboardCutMany)
}

/** The toast of a paste that landed, and whether it carries something to look at. */
export function pastedMessage(result: PasteResult, count: number, t: T): { text: string; hasNotes: boolean } {
   const notes: string[] = []
   if (result.unknownFields.length > 0) {
      notes.push(counted(result.unknownFields.length, t.typstClipboardUnknownFieldsOne, t.typstClipboardUnknownFieldsMany))
      if (result.unknownRules > 0) notes.push(counted(result.unknownRules, t.typstClipboardUnknownRulesOne, t.typstClipboardUnknownRulesMany))
   }
   if (result.droppedMasters.length === 1) {
      notes.push(t.typstClipboardMasterOne.replace('{name}', () => result.droppedMasters[0]))
   } else if (result.droppedMasters.length > 1) {
      notes.push(t.typstClipboardMasterMany.replace('{count}', String(result.droppedMasters.length)).replace('{names}', () => result.droppedMasters.join(', ')))
   }
   const chips = result.pruned ?? 0
   if (chips > 0) notes.push(counted(chips, t.typstClipboardChipsOne, t.typstClipboardChipsMany))
   const withBindings = withPrunedBindings(notes.length === 0 ? null : notes.join(' '), result.prunedBindings, t)
   const base = blocks(count, t.typstClipboardPasted, t.typstClipboardPastedMany)
   return withBindings === null ? { text: base, hasNotes: false } : { text: `${base}. ${withBindings}`, hasNotes: true }
}

/** The confirmation of "Declare them"; `count` is the fields declared. */
export function declaredMessage(count: number, t: T): string {
   return counted(count, t.typstClipboardDeclaredOne, t.typstClipboardDeclaredMany)
}

export function refusalMessage(refusal: PasteRefusal, t: T): string {
   switch (refusal) {
      case 'topLevelOnly':   return t.typstClipboardRefusedTopLevel
      case 'insideRepeat':   return t.typstClipboardRefusedRepeat
      case 'onlyInTemplates': return t.typstClipboardRefusedOnlyTemplates
      case 'notInTemplates': return t.typstClipboardRefusedNotTemplates
      case 'other':          return t.typstClipboardRefusedOther
   }
}

/** Why a read gave no payload to paste. */
export function unreadableMessage(read: Exclude<NodesRead, { status: 'ok' }>, t: T): string {
   switch (read.status) {
      case 'nothing':    return t.typstClipboardNothing
      case 'formatLost': return t.typstClipboardFormatLost
      case 'foreignBlocks': return t.typstClipboardForeignBlocks
      case 'newer':      return t.typstClipboardNewer
      case 'malformed':  return t.typstClipboardMalformed
      case 'tooLarge':   return t.typstClipboardTooLarge
      case 'failed':     return t.typstClipboardUnreadable.replace('{reason}', () => read.reason)
   }
}
