/*
 * Whether a menu's Paste row can be used, and if not, why: the one question a menu answers from the clipboard. It
 * reads three things the caller already has (what the clipboard held at the last look, what a read of it gave, and
 * the refusal a dry run of the paste named for the spot), so the sentence is built without any waiting. The row's
 * hint is the short reason, its tooltip the full sentence the paste itself would have said.
 */

// -- Utils Imports --
import { refusalMessage, unreadableMessage } from './messages'

// -- Type Imports --
import type { T } from '../../i18n'
import type { PasteRefusal } from './paste'
import type { ClipboardSnapshot } from '../../clipboard/snapshot'
import type { NodesRead } from './transfer'

// #########
// # TYPES #
// #########

export type PasteAvailability =
   | { allowed: true }
   | { allowed: false; hint?: string; title: string }

// #############
// # CONSTANTS #
// #############

export const PASTE_ALLOWED: PasteAvailability = { allowed: true }

// ###########
// # HELPERS #
// ###########

function refusalHint(refusal: PasteRefusal, t: T): string | undefined {
   switch (refusal) {
      case 'topLevelOnly':    return t.typstMenuTopLevelOnly
      case 'insideRepeat':    return t.typstMenuInsideRepeat
      case 'onlyInTemplates': return t.typstMenuPasteOnlyTemplates
      case 'notInTemplates':  return t.typstMenuPasteNotTemplates
      case 'other':           return undefined
   }
}

function unreadableHint(read: Exclude<NodesRead, { status: 'ok' | 'failed' }>, t: T): string {
   switch (read.status) {
      case 'nothing':   return t.typstMenuNothingToPaste
      case 'foreignBlocks': return t.typstMenuPasteForeignBlocks
      case 'newer':     return t.typstMenuPasteNewer
      default:          return t.typstMenuPasteUnreadable
   }
}

// ##############
// # PUBLIC API #
// ##############

/**
 * What the Paste row shows. `status` is the clipboard at the last look; `read` a fresh read of it, once one has come
 * back (null until then, and a read that failed leaves the row enabled so the paste says why); `refusal` what the
 * paste's dry run named for this spot (null when it would land, or while nothing has been read to dry-run).
 */
export function pasteAvailability(status: ClipboardSnapshot['status'], read: NodesRead | null, refusal: PasteRefusal | null, t: T): PasteAvailability {
   if (status === 'none' || status === 'other') return { allowed: false, hint: t.typstMenuNothingToPaste, title: t.typstClipboardNothing }
   if (read !== null && read.status !== 'ok' && read.status !== 'failed') {
      return { allowed: false, hint: unreadableHint(read, t), title: unreadableMessage(read, t) }
   }
   if (refusal === null) return PASTE_ALLOWED
   return { allowed: false, hint: refusalHint(refusal, t), title: refusalMessage(refusal, t) }
}
