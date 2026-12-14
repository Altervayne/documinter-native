/*
 * Whether a Documint menu's Paste row can be used, and if not, why: the one question a menu answers from the clipboard.
 * It reads what the clipboard held at the last look and what a read of it gave, so the sentence is built without any
 * waiting. The row's hint is the short reason, its tooltip the full sentence the paste itself would have said.
 */

// -- Utils Imports --
import { pasteProblem } from './messages'
import { problemMessage } from './words'

// -- Type Imports --
import type { ClipboardSnapshot } from '../clipboard/snapshot'
import type { T } from '../i18n'
import type { BlocksRead } from './transfer'

// #########
// # TYPES #
// #########

/** Why a document takes no edit: preview mode, or a recovery copy shown to compare. */
export type ReadOnlyReason = 'preview' | 'recoveryCopy'

export type BlockPasteAvailability =
   | { allowed: true }
   | { allowed: false; hint: string; title: string }

// ###########
// # HELPERS #
// ###########

function unreadableHint(read: Exclude<BlocksRead, { status: 'ok' | 'failed' }>, t: T): string {
   switch (read.status) {
      case 'nothing':      return t.typstMenuNothingToPaste
      case 'foreignNodes': return t.blockMenuHintTypst
      case 'newer':        return t.blockMenuHintNewer
      default:             return t.typstMenuPasteUnreadable
   }
}

// ##############
// # PUBLIC API #
// ##############

/** The tooltip of a row that writes, turned off by a read-only document; Cut and Paste name what they cannot do. */
export function readOnlyTitle(reason: ReadOnlyReason, t: T, action?: 'cut' | 'paste'): string {
   if (reason === 'preview') return t.blockMenuReadOnlyPreview
   if (action === 'cut') return t.blockClipboardReadOnlyCut
   if (action === 'paste') return t.blockClipboardReadOnlyPaste
   return t.blockMenuReadOnlyRecovery
}

/**
 * What the Paste row shows. `status` is the clipboard at the last look; `read` a fresh read of it, once one has come
 * back (null until then; a read that failed leaves the row enabled so the paste says why). A read-only tab refuses
 * first, whatever the clipboard holds.
 */
export function blockPasteAvailability(status: ClipboardSnapshot['status'], read: BlocksRead | null, readOnly: ReadOnlyReason | null, t: T): BlockPasteAvailability {
   if (readOnly !== null) return { allowed: false, hint: t.blockMenuReadOnly, title: readOnlyTitle(readOnly, t, 'paste') }
   if (status === 'none' || status === 'other') return { allowed: false, hint: t.typstMenuNothingToPaste, title: t.typstClipboardNothing }
   if (status === 'nodes') return { allowed: false, hint: t.blockMenuHintTypst, title: t.blockClipboardForeignNodes }
   if (read === null || read.status === 'ok' || read.status === 'failed') return { allowed: true }
   const problem = pasteProblem(read)
   const title = problem === null ? null : problemMessage(problem, t)
   return { allowed: false, hint: unreadableHint(read, t), title: title ?? t.typstClipboardMalformed }
}
