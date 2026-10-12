/*
 * The Label field opening a placed item's section of the Block panel: the item's name in Structure, in the panel
 * header and in every list that names it. Empty, it shows the name the item goes by without one. It commits on
 * leaving the field or on Enter, one undo step; an emptied field clears the label.
 */

// -- Type Imports --
import type { PlacedNode } from '../lib/typst/model/types'

// -- Lib / Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { setPlacedLabel } from '../lib/typst/model/placedName'
import { typstPropertyUndoKind } from '../lib/typst/model/undoKinds'

// -- Component Imports --
import { TypstInspectorField } from '../molecules/TypstInspectorField'

// #############
// # CONSTANTS #
// #############

const INPUT_CLASS = 'w-full rounded-md border border-border bg-control px-2 py-1 text-xs text-text outline-none focus:border-accent-fill/60'

// #############
// # COMPONENT #
// #############

interface TypstPlacedLabelFieldProps {
   node:        PlacedNode
   /** The name the item goes by without a label. */
   placeholder: string
}

export function TypstPlacedLabelField({ node, placeholder }: TypstPlacedLabelFieldProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const label = node.label ?? ''

   return (
      <TypstInspectorField label={t.typstPlacedLabel}>
         <input
            key={`${node.id}:${label}`}
            type="text"
            defaultValue={label}
            placeholder={placeholder}
            aria-label={t.typstPlacedLabel}
            onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
            onBlur={event => {
               const next = event.currentTarget.value
               if (next.trim() !== label) editing.commit(typstPropertyUndoKind(node.id, 'label'), document => setPlacedLabel(document, node.id, next))
            }}
            className={INPUT_CLASS}
         />
      </TypstInspectorField>
   )
}
