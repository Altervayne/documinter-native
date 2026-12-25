// -- React Imports --
import { useEffect } from 'react'

// -- Context Imports --
import { useTypstEditing } from '../../contexts/TypstEditingContext'

// -- Hook Imports --
import { useTakeSchema } from '../../hooks/useTakeSchema'

// -- Utils Imports --
import { pressOf } from '../../lib/typst/model/pressLayer'

// -- Component Imports --
import { SchemaPicker } from '../SchemaPicker'

// -- Type Imports --
import type { DocumentSchemaControls } from '../../contexts/DocumentSchemaContext'
import type { DataPath } from '../../lib/typst/model/types'

interface AddFromSchemaProps {
   controls:     DocumentSchemaControls
   onAdded:      (paths: DataPath[]) => void
   onSaveFields: () => void
   onClose:      () => void
}

/** The schema picker for the open document. The focus goes back to the panel's way into it. */
export function AddFromSchema({ controls, onAdded, onSaveFields, onClose }: AddFromSchemaProps) {
   const { document } = useTypstEditing()
   const take = useTakeSchema()
   const press = pressOf(document)

   // A document that had no field has the menu now, in place of the button that opened the picker.
   useEffect(() => () => { window.document.querySelector<HTMLElement>('[data-fields-menu], [data-start-from-schema]')?.focus() }, [])

   return (
      <SchemaPicker
         target={{ title: controls.documentTitle, press }}
         onTake={schema => {
            onAdded(take(schema))
            onClose()
         }}
         onClose={onClose}
         onSaveFields={press.fields.length === 0 ? null : () => { onClose(); onSaveFields() }}
         onOpenSchema={(id, name) => { onClose(); controls.openSchema(id, name) }}
         onNewSchema={() => { onClose(); controls.newSchema() }}
      />
   )
}
