/*
 * What a menu's Paste row shows, kept up to date while the menu is open without ever holding the menu back. The row is
 * answered at once from the clipboard snapshot (an unknown clipboard counts as usable: the paste says why if it cannot
 * land), and the reason a placement refuses is resolved right after: one read of the clipboard, then a dry run of the
 * paste at the menu's place against the current document. Subscribing to the snapshot is what turns on its watching of
 * window focus and copies made elsewhere, so it runs only while a menu is open.
 */

// -- React Imports --
import { useEffect, useState } from 'react'

// -- Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useClipboardSnapshot } from './useTypstClipboard'

// -- Utils Imports --
import { clipboardTransport } from '../lib/typst/clipboard/clipboardTransport'
import { pasteAvailability } from '../lib/typst/clipboard/menuState'
import { pasteRefusal } from '../lib/typst/clipboard/paste'
import { readNodes } from '../lib/typst/clipboard/transfer'
import { insertionTarget } from '../lib/typst/editPermissions'
import { canvasModeOf } from '../lib/typst/templateMode'

// -- Type Imports --
import type { PasteAvailability } from '../lib/typst/clipboard/menuState'
import type { PasteRefusal } from '../lib/typst/clipboard/paste'
import type { VerifiedNodesPayload } from '../lib/typst/clipboard/payload'
import type { InsertionPlace } from '../lib/typst/catalogInsertion'
import type { NodesRead } from '../lib/typst/clipboard/transfer'

export interface PasteMenu {
   availability: PasteAvailability
   /** Where Paste lands, as the menu holds it; null where nothing lands. */
   place:        InsertionPlace | null
}

/**
 * `placeOf` gives the place for the clipboard's blocks, or for no blocks yet (null) while the clipboard has not been
 * read: a node menu's place never depends on them, the page background's does (its place follows the kind of block).
 */
export function usePasteMenu(placeOf: (payload: VerifiedNodesPayload | null) => InsertionPlace | null): PasteMenu {
   const { t } = useLang()
   const editing = useTypstEditing()
   const snapshot = useClipboardSnapshot()
   const [read, setRead] = useState<NodesRead | null>(null)

   const holdsBlocks = snapshot.status === 'nodes'
   const size = snapshot.status === 'nodes' ? snapshot.size : 0
   useEffect(() => {
      if (!holdsBlocks) return
      let isCurrent = true
      void readNodes(clipboardTransport).then(next => {
         if (isCurrent) setRead(next)
      })
      return () => { isCurrent = false }
   }, [holdsBlocks, size])

   const payload = holdsBlocks && read?.status === 'ok' ? read.payload : null
   const place = placeOf(payload)
   let refusal: PasteRefusal | null = null
   if (place === null) {
      refusal = 'other'
   } else if (payload !== null) {
      refusal = pasteRefusal(editing.document, payload, place, { target: insertionTarget(canvasModeOf(editing.templateMode), editing.templateMode) })
   }
   return { availability: pasteAvailability(snapshot.status, holdsBlocks ? read : null, refusal, t), place }
}
