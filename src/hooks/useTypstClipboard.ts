/*
 * Cut, copy and paste of Typst nodes through the clipboard (src/lib/typst/clipboard/). Copy writes the node and the
 * placed items anchored to it; Cut writes the same and removes it as one undo step only once the write has resolved;
 * Paste reads the clipboard fresh, parses and hashes it, and only then resolves where it lands: the place is held by
 * node id and looked up against the freshest document inside the commit, so a node deleted or a tab switched during
 * the wait leaves a paste with nothing to do. Every outcome that is not a plain success says so in a toast: a
 * failed read or write, an empty clipboard, a refusal with its reason, a landing with what to look at. A landing that
 * left data fields undeclared offers "Declare them" on its toast: the copy's own declarations, as one more undo step.
 */

// -- React Imports --
import { useSyncExternalStore } from 'react'

// -- Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { clipboardTransport } from '../lib/clipboard/clipboardTransport'
import { copiedMessage, cutMessage, declaredMessage, pastedMessage, refusalMessage, unreadableMessage } from '../lib/typst/clipboard/messages'
import { planCut } from '../lib/typst/clipboard/cut'
import { declareMissingFields, newlyDeclared } from '../lib/typst/clipboard/fields'
import { pasteNodes, pasteRefusal } from '../lib/typst/clipboard/paste'
import { buildNodesPayload } from '../lib/typst/clipboard/payload'
import { getSnapshot, setSnapshot, subscribeSnapshot } from '../lib/clipboard/snapshot'
import { readNodes, writeNodes } from '../lib/typst/clipboard/transfer'
import { insertionTarget } from '../lib/typst/editPermissions'
import { findNode } from '../lib/typst/model/nodeIndex'
import { siblingList } from '../lib/typst/model/placedAnchors'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { selectionAfterRemoval } from '../lib/typst/nodeDeleteKey'
import { canvasModeOf } from '../lib/typst/templateMode'

// -- Type Imports --
import type { ToastAction } from '../contexts/ToastContext'
import type { ClipboardSnapshot } from '../lib/clipboard/snapshot'
import type { ClipboardTransport } from '../lib/clipboard/clipboardTransport'
import type { PasteRefusal, PasteResult } from '../lib/typst/clipboard/paste'
import type { InsertionPlace } from '../lib/typst/catalogInsertion'
import type { DataField, DataPath, NodeId } from '../lib/typst/model/types'

// #############
// # CONSTANTS #
// #############

const STRUCTURAL = { coalesce: false }

// #########
// # TYPES #
// #########

export interface TypstClipboard {
   /** Copies the node and the placed items anchored to it. */
   copy:      (nodeId: NodeId) => void
   /** Copies the node, then removes it; `select` takes the node that follows it (the selection by default). */
   cut:       (nodeId: NodeId, select?: (nodeId: NodeId | null) => void) => void
   /** Pastes at a place; the place's node, if it has one, is looked up only once the clipboard has been read. */
   paste:     (place: InsertionPlace) => void
   /** The paste with nothing selected: the end of the main flow in content mode; in template mode no list is implied,
    *  so it asks for a block. */
   pastePage: () => void
}

/** What the commit of a paste found, read once it returns. */
type PasteOutcome =
   | { kind: 'gone' }
   | { kind: 'landed'; result: PasteResult }
   | { kind: 'refused'; reason: PasteRefusal }

// ###########
// # HELPERS #
// ###########

/** The node a place is held by, or null for a place that names none (the end of the flow). */
function anchorOf(place: InsertionPlace): NodeId | null {
   switch (place.kind) {
      case 'after':    return place.nodeId
      case 'anchored': return place.anchorId
      default:         return null
   }
}

function subscribe(listener: () => void): () => void {
   return subscribeSnapshot(listener)
}

// ########
// # HOOK #
// ########

export function useTypstClipboard(transport: ClipboardTransport = clipboardTransport): TypstClipboard {
   const editing = useTypstEditing()
   // Read when a message is said, not before: a surface may run without them.
   const lang = useLang()
   const toast = useToast()

   const say = (message: string, type: 'success' | 'warning' | 'error', action?: ToastAction): void => {
      toast.showToast(message, action === undefined ? { type } : { type, action })
   }

   /** "Declare them": the declarations the copy carried for the fields the paste left unknown, as one more undo step.
    *  It works from the payload and the ids held since the paste (never a new read of the clipboard), against the
    *  document as it is now: a field declared since is not declared again, and it does nothing once the pasted block is
    *  no longer in this document (undone, deleted, or another tab). */
   function declareUnknown(pastedId: NodeId, fields: readonly DataField[], paths: readonly DataPath[]): void {
      let declared = 0
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => {
         if (findNode(document, pastedId) === null) {
            declared = 0
            return { document, touched: [] }
         }
         const result = declareMissingFields(document, fields)
         declared = newlyDeclared(document, result.document, paths)
         return result
      }, STRUCTURAL)
      say(declared === 0 ? lang.t.typstClipboardDeclareNone : declaredMessage(declared, lang.t), declared === 0 ? 'warning' : 'success')
   }

   async function copyNode(nodeId: NodeId): Promise<void> {
      const payload = buildNodesPayload(editing.document, nodeId)
      if (payload === null) return
      const written = await writeNodes(transport, payload)
      if (written.status === 'failed') {
         say(lang.t.typstClipboardUnwritable.replace('{reason}', () => written.reason), 'error')
         return
      }
      setSnapshot({ status: 'nodes', size: written.size })
      say(copiedMessage(payload.nodes.length, lang.t), 'success')
   }

   async function cutNode(nodeId: NodeId, select: (nodeId: NodeId | null) => void): Promise<void> {
      const plan = planCut(editing.document, nodeId, canvasModeOf(editing.templateMode))
      if (plan === null) {
         if (findNode(editing.document, nodeId) !== null) say(lang.t.typstClipboardCutRefused, 'warning')
         return
      }
      const written = await writeNodes(transport, plan.payload)
      if (written.status === 'failed') {
         say(lang.t.typstClipboardCutNotWritten.replace('{reason}', () => written.reason), 'error')
         return
      }
      setSnapshot({ status: 'nodes', size: written.size })
      // The neighbour to select is read from the document the removal runs on, not the one the key found.
      let next: NodeId | null = null
      let removed = false
      const touched = editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => {
         const location = findNode(document, nodeId)
         removed = location !== null
         next = location === null ? null : selectionAfterRemoval(siblingList(document, nodeId), location.index)
         return plan.remove(document)
      }, STRUCTURAL)
      if (touched.length > 0 && removed) {
         select(next)
         say(cutMessage(plan.payload.nodes.length, lang.t), 'success')
      } else {
         say(copiedMessage(plan.payload.nodes.length, lang.t), 'success')
      }
   }

   async function pasteAt(place: InsertionPlace): Promise<void> {
      const target = insertionTarget(canvasModeOf(editing.templateMode), editing.templateMode)
      const read = await readNodes(transport)
      if (read.status !== 'ok') {
         setSnapshot(read.status === 'nothing' || read.status === 'formatLost' ? { status: 'none' } : { status: 'unknown' })
         say(unreadableMessage(read, lang.t), read.status === 'failed' || read.status === 'formatLost' ? 'error' : 'warning')
         return
      }
      setSnapshot({ status: 'nodes', size: read.size })
      const { payload } = read
      const anchorId = anchorOf(place)
      // One id list for the commit: the operation may run again on fresher state and must mint the same ids.
      const ids: NodeId[] = []
      const idFor = (index: number): NodeId => {
         while (ids.length <= index) ids.push(crypto.randomUUID())
         return ids[index]
      }
      let outcome: PasteOutcome = { kind: 'gone' }
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => {
         if (anchorId !== null && findNode(document, anchorId) === null) {
            outcome = { kind: 'gone' }
            return { document, touched: [] }
         }
         let issued = 0
         const nextId = (): NodeId => {
            issued += 1
            return idFor(issued - 1)
         }
         const result = pasteNodes(document, payload, place, nextId, { target })
         outcome = result.touched.length > 0
            ? { kind: 'landed', result }
            : { kind: 'refused', reason: pasteRefusal(document, payload, place, { target }) ?? 'other' }
         return result
      }, STRUCTURAL)
      const settled = outcome as PasteOutcome
      if (settled.kind === 'gone') return
      if (settled.kind === 'refused') {
         say(refusalMessage(settled.reason, lang.t), 'warning')
         return
      }
      if (settled.result.selected !== null) editing.reveal(settled.result.selected)
      const { result } = settled
      const message = pastedMessage(result, payload.nodes.length, lang.t)
      // Offered only when the copy carries a declaration for at least one of the fields the paste left unknown.
      const pastedId = result.selected
      const canDeclare = pastedId !== null && result.unknownFields.length > 0
         && newlyDeclared(result.document, declareMissingFields(result.document, payload.fields).document, result.unknownFields) > 0
      say(message.text, message.hasNotes ? 'warning' : 'success', canDeclare
         ? { label: lang.t.typstClipboardDeclare, onClick: () => declareUnknown(pastedId, payload.fields, result.unknownFields) }
         : undefined)
   }

   return {
      copy:      nodeId => { void copyNode(nodeId) },
      cut:       (nodeId, select) => { void cutNode(nodeId, select ?? (next => editing.select(next))) },
      paste:     place => { void pasteAt(place) },
      pastePage: () => {
         if (editing.templateMode !== null) say(lang.t.typstClipboardSelectFirst, 'warning')
         else void pasteAt({ kind: 'end' })
      },
   }
}

/** What the clipboard held the last time anything looked, for a menu to enable Paste from. Watching the window for
 *  focus and for copies made elsewhere runs only while something uses this. */
export function useClipboardSnapshot(): ClipboardSnapshot {
   return useSyncExternalStore(subscribe, getSnapshot)
}
