/*
 * The array menu of a Repeat with no array, opened at a point (the hairline's tag, the Block panel's button): pick an
 * Array field of the document, or make a new one. See repeatArrayMenu.tsx for its rows, useTypstRepeatArray.ts for
 * what a pick does.
 */

// -- Context / Hook Imports --
import { useFieldChips } from '../contexts/FieldChipContext'
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstRepeatArray } from '../hooks/useTypstRepeatArray'

// -- Lib Imports --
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
   const repeatArray = useTypstRepeatArray()
   const entries = repeatArrayMenuEntries({
      t,
      document:  editing.document,
      itemCount: array => chips?.itemCount(array) ?? 0,
      onChoose:  array => repeatArray.choose(repeatId, array),
      onNew:     () => repeatArray.chooseNew(repeatId),
   })
   return <ContextMenu position={position} entries={entries} onClose={onClose} focusFirst={focusFirst} className="min-w-[250px]" />
}
