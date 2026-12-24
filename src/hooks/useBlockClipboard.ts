/*
 * Cut, copy and paste of one Documint block through the clipboard (src/lib/blockClipboard/). Copy writes the block;
 * Cut writes it and removes it as one undo step only once the write has resolved; Paste reads the clipboard fresh,
 * checks it, and only then resolves where it lands: the place is held by id and looked up against the freshest
 * sections, so a block deleted during the wait, or a tab switched, leaves a paste with nothing to do. Every outcome
 * that is not a plain success says so in a toast. A tab that takes no edit (a recovery copy, preview) takes no cut and no paste.
 */

// -- Context / Hook Imports --
import { useToast } from '../contexts/ToastContext'

// -- Utils Imports --
import { clipboardTransport } from '../lib/clipboard/clipboardTransport'
import { setSnapshot } from '../lib/clipboard/snapshot'
import { planCut } from '../lib/blockClipboard/cut'
import { neighbourAfterRemoval } from '../lib/blockSelection/order'
import { pasteProblem } from '../lib/blockClipboard/messages'
import { readOnlyTitle } from '../lib/blockClipboard/menuState'
import { pasteBlocks } from '../lib/blockClipboard/paste'
import { buildBlocksPayload } from '../lib/blockClipboard/payload'
import { readBlocks, writeBlocks } from '../lib/blockClipboard/transfer'
import { pastedMessage, problemMessage } from '../lib/blockClipboard/words'

// -- Type Imports --
import type { Dispatch, SetStateAction } from 'react'
import type { ToastAction } from '../contexts/ToastContext'
import type { ClipboardTransport } from '../lib/clipboard/clipboardTransport'
import type { T } from '../lib/i18n'
import type { ReadOnlyReason } from '../lib/blockClipboard/menuState'
import type { BlocksPlace } from '../lib/blockClipboard/paste'
import type { Section } from '../types'

// #########
// # TYPES #
// #########

/** What the hook needs from the app: the active tab's sections as they are now, the tab, and the write levers. */
export interface BlockClipboardHost {
   /** The active tab's sections, or null when it holds no Documint document. */
   readSections: () => Section[] | null
   activeTabKey: () => string | null
   /** Why the active tab takes no edit (a recovery copy, preview mode), or null. */
   readOnlyReason: () => ReadOnlyReason | null
   /** Writes the active tab's sections as one undo step of its own. */
   commit:       Dispatch<SetStateAction<Section[]>>
   offerUndo:    (label: string, edit: () => void, show: (action: ToastAction | undefined) => string) => void
   t:            T
}

export interface BlockClipboard {
   copy:           (blockId: string) => void
   /** `onRemoved` runs once after the block is removed, with the block that follows it (or precedes it, or null). */
   cut:            (blockId: string, onRemoved?: (neighbourId: string | null) => void) => void
   /** `onPasted` runs once after the paste is committed, with the ids of the pasted blocks in order. */
   pasteAfter:     (blockId: string, onPasted?: (pastedIds: string[]) => void) => void
   pasteInSection: (sectionId: string) => void
}

// ########
// # HOOK #
// ########

export function useBlockClipboard(host: BlockClipboardHost, transport: ClipboardTransport = clipboardTransport): BlockClipboard {
   const toast = useToast()

   const say = (message: string, type: 'success' | 'warning' | 'error', action?: ToastAction): string =>
      toast.showToast(message, action === undefined ? { type } : { type, action })

   async function copyBlock(blockId: string): Promise<void> {
      const sections = host.readSections()
      const payload = sections === null ? null : buildBlocksPayload(sections, blockId)
      if (payload === null) return
      const written = await writeBlocks(transport, payload)
      if (written.status === 'failed') {
         say(host.t.typstClipboardUnwritable.replace('{reason}', () => written.reason), 'error')
         return
      }
      setSnapshot({ status: 'blocks', size: written.size })
      say(host.t.blockClipboardCopied, 'success')
   }

   async function cutBlock(blockId: string, onRemoved?: (neighbourId: string | null) => void): Promise<void> {
      const reason = host.readOnlyReason()
      if (reason !== null) {
         say(readOnlyTitle(reason, host.t, 'cut'), 'warning')
         return
      }
      const sections = host.readSections()
      const plan = sections === null ? null : planCut(sections, blockId)
      if (plan === null) return
      const tabKey = host.activeTabKey()
      const written = await writeBlocks(transport, plan.payload)
      if (written.status === 'failed') {
         say(host.t.typstClipboardCutNotWritten.replace('{reason}', () => written.reason), 'error')
         return
      }
      setSnapshot({ status: 'blocks', size: written.size })
      // The removal runs on the sections as they are after the write: a tab switched, a recovery copy opened or the
      // block deleted meanwhile leaves the copy made and nothing removed.
      const current = host.activeTabKey() === tabKey && host.readOnlyReason() === null ? host.readSections() : null
      if (current === null || plan.remove(current) === current) {
         say(host.t.blockClipboardCopied, 'success')
         return
      }
      host.offerUndo(host.t.undo, () => host.commit(latest => plan.remove(latest)),
         action => say(host.t.blockClipboardCut, 'success', action))
      onRemoved?.(neighbourAfterRemoval(current, blockId))
   }

   async function pasteAt(place: BlocksPlace, onPasted?: (pastedIds: string[]) => void): Promise<void> {
      const readOnlyReason = host.readOnlyReason()
      if (readOnlyReason !== null) {
         say(readOnlyTitle(readOnlyReason, host.t, 'paste'), 'warning')
         return
      }
      const tabKey = host.activeTabKey()
      const read = await readBlocks(transport)
      const unreadable = pasteProblem(read)
      if (read.status !== 'ok') {
         setSnapshot(read.status === 'nothing' || read.status === 'formatLost' ? { status: 'none' } : { status: 'unknown' })
         const sentence = unreadable === null ? null : problemMessage(unreadable, host.t)
         if (sentence !== null) say(sentence, 'error')
         return
      }
      setSnapshot({ status: 'blocks', size: read.size })
      if (host.activeTabKey() !== tabKey || host.readOnlyReason() !== null) return
      const sections = host.readSections()
      if (sections === null) return

      // One id list for both runs: the commit runs again on fresher sections and must mint the same ids.
      const ids: string[] = []
      const idsFrom = (): (() => string) => {
         let issued = 0
         return () => {
            if (issued === ids.length) ids.push(crypto.randomUUID())
            issued += 1
            return ids[issued - 1]
         }
      }
      const result = pasteBlocks(sections, read.payload, place, idsFrom())
      const problem = pasteProblem(result)
      if (problem !== null) {
         const sentence = problemMessage(problem, host.t)
         if (sentence !== null) say(sentence, 'error')
         return
      }
      host.commit(latest => pasteBlocks(latest, read.payload, place, idsFrom()).sections)
      const message = pastedMessage(result, host.t)
      say(message.text, message.hasNotes ? 'warning' : 'success')
      onPasted?.(result.pasted)
   }

   return {
      copy:           blockId => { void copyBlock(blockId) },
      cut:            (blockId, onRemoved) => { void cutBlock(blockId, onRemoved) },
      pasteAfter:     (blockId, onPasted) => { void pasteAt({ kind: 'after', blockId }, onPasted) },
      pasteInSection: sectionId => { void pasteAt({ kind: 'sectionEnd', sectionId }) },
   }
}
