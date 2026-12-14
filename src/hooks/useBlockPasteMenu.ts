/*
 * What a Documint menu's Paste row shows, kept up to date while the menu is open without ever holding the menu back.
 * The row is answered at once from the clipboard snapshot (an unknown clipboard counts as usable: the paste says why
 * it cannot land), and when the snapshot holds this app's blocks one read of the clipboard names a payload that
 * cannot be pasted. Subscribing to the snapshot is what turns on its watching of window focus and copies made
 * elsewhere, so the hook belongs in a component that exists only while a menu is open.
 */

// -- React Imports --
import { useEffect, useState } from 'react'

// -- Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useClipboardSnapshot } from './useTypstClipboard'

// -- Utils Imports --
import { clipboardTransport } from '../lib/clipboard/clipboardTransport'
import { blockPasteAvailability } from '../lib/blockClipboard/menuState'
import { readBlocks } from '../lib/blockClipboard/transfer'

// -- Type Imports --
import type { BlockPasteAvailability, ReadOnlyReason } from '../lib/blockClipboard/menuState'
import type { BlocksRead } from '../lib/blockClipboard/transfer'

export function useBlockPasteMenu(readOnly: ReadOnlyReason | null): BlockPasteAvailability {
   const { t } = useLang()
   const snapshot = useClipboardSnapshot()
   const [read, setRead] = useState<BlocksRead | null>(null)

   const holdsBlocks = snapshot.status === 'blocks' && readOnly === null
   const size = snapshot.status === 'blocks' ? snapshot.size : 0
   useEffect(() => {
      if (!holdsBlocks) return
      let isCurrent = true
      void readBlocks(clipboardTransport).then(next => {
         if (isCurrent) setRead(next)
      })
      return () => { isCurrent = false }
   }, [holdsBlocks, size])

   return blockPasteAvailability(snapshot.status, holdsBlocks ? read : null, readOnly, t)
}
