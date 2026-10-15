/*
 * The array menu of a Repeat or a repeated grid row, opened at a point (the hairline's tag, the Block panel's Choose
 * an array... or Change...): pick an Array field of the document, or make a new one. See repeatArrayMenu.tsx for its
 * rows, useTypstRepeatCommands.ts for what a pick does.
 */

// -- Context / Hook Imports --
import { useFieldChips } from '../contexts/FieldChipContext'
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstRepeatCommands } from '../hooks/useTypstRepeatCommands'

// -- Lib Imports --
import { findNode } from '../lib/typst/model/nodeIndex'
import { ownRepeatSource } from '../lib/typst/model/pressScope'
import { repeatArrayMenuEntries } from '../lib/typst/repeatArrayMenu'

// -- Component Imports --
import { ContextMenu } from '../molecules/ContextMenu'

// -- Type Imports --
import type { NodeId } from '../lib/typst/model/types'

interface TypstRepeatArrayMenuProps {
   repeatId:    NodeId
   position:    { x: number; y: number }
   onClose:     () => void
   /** Opened from the keys: the first row takes the focus. */
   focusFirst?: boolean
}

export function TypstRepeatArrayMenu({ repeatId, position, onClose, focusFirst = false }: TypstRepeatArrayMenuProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const chips = useFieldChips()
   const commands = useTypstRepeatCommands()
   const node = findNode(editing.document, repeatId)?.node
   const current = node === undefined ? undefined : ownRepeatSource(node)?.array
   const entries = repeatArrayMenuEntries({
      t,
      document:  editing.document,
      itemCount: array => chips?.itemCount(array) ?? 0,
      onChoose:  array => commands.setRepeatArray(repeatId, array),
      onNew:     () => commands.setRepeatArray(repeatId, null),
      ...current === undefined ? {} : { current },
   })
   return <ContextMenu position={position} entries={entries} onClose={onClose} focusFirst={focusFirst} className="min-w-[250px]" />
}
