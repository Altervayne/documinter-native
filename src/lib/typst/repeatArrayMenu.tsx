/*
 * The menu a repeat's array is chosen from (a Repeat's hairline "Repeat: choose the array", the Block panel's Choose
 * an array... and Change...): the document's Array fields, each with its item count in the sample shown and the one
 * in use checked, then New Array field... and the line saying what the counts are. On a document with no Array field
 * it holds New Array field... alone. Pure: it acts through the two callbacks it is given.
 */

// -- Icon Imports --
import { Brackets, Plus } from 'lucide-react'

// -- Lib Imports --
import { itemCountLabel } from './press/dataLabels'

// -- Type Imports --
import type { ContextMenuEntry } from '../../molecules/ContextMenu'
import type { DataPath, TypstDocument } from './model/types'
import type { T } from '../i18n'

const ICON = 13

export interface RepeatArrayMenuInput {
   t:         T
   document:  TypstDocument
   itemCount: (array: DataPath) => number
   onChoose:  (array: DataPath) => void
   onNew:     () => void
   /** The array the repeat reads now, checked. */
   current?:  DataPath
}

/** The arrays a Repeat can print an item of: the document's Array fields at the root (repeats do not nest). */
export function repeatableArraysOf(document: TypstDocument): DataPath[] {
   return (document.press?.fields ?? []).filter(field => field.type === 'array').map(field => field.key)
}

export function repeatArrayMenuEntries({ t, document, itemCount, onChoose, onNew, current }: RepeatArrayMenuInput): ContextMenuEntry[] {
   const arrays = repeatableArraysOf(document)
   const newField: ContextMenuEntry = { id: 'newArray', label: t.typstNewArrayField, icon: <Plus size={ICON} />, onSelect: onNew }
   if (arrays.length === 0) return [newField]
   return [
      { type: 'header', label: t.typstRepeatForEach },
      ...arrays.map((array): ContextMenuEntry => ({
         id:           `array:${array}`,
         label:        array,
         labelContent: <code className="font-mono text-[11.5px]">{array}</code>,
         icon:         <Brackets size={ICON} />,
         hint:         itemCountLabel(itemCount(array), t),
         ...current === undefined ? {} : { checked: current === array },
         onSelect:     () => onChoose(array),
      })),
      { type: 'separator' },
      newField,
      { type: 'note', label: t.typstArrayPickerHint },
   ]
}
