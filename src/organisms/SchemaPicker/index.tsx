/*
 * The one place a schema is chosen, for the open document or for a new one. For a document it shows what the schema
 * would do before anything is done: the best fit first, the merge drawn on the map. The caller takes the choice.
 */

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Hook Imports --
import { useSchemaLibrary } from '../../hooks/useSchemaLibrary'

// -- Utils Imports --
import { pickerChoices } from '../../lib/typst/schemas/pickerChoices'
import { savedVersionOf } from '../../lib/typst/schemas/schemaVersion'
import { typeWordsOf } from './pickerWords'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { SchemaListFailure } from '../../molecules/SchemaListFailure'
import { NoSchemas } from './NoSchemas'
import { PickerDialog } from './PickerDialog'
import { PickerFrame } from './PickerFrame'

// -- Type Imports --
import type { SchemaRecord } from '../../lib/schemaRecord'
import type { PressLayer } from '../../lib/typst/model/types'

interface SchemaPickerProps {
   /** The document that would take the schema; null for one that is not made yet. */
   target:        { title: string; press: PressLayer } | null
   /** The schema shown first, in place of the best one. */
   initialId?:    string
   onTake:        (schema: SchemaRecord) => void
   onClose:       () => void
   /** The way to a first schema from the document's own fields; null without fields. */
   onSaveFields?: (() => void) | null
   onOpenSchema:  (id: string, name: string) => void
   onNewSchema:   () => void
}

export function SchemaPicker({ target, initialId, onTake, onClose, onSaveFields = null, onOpenSchema, onNewSchema }: SchemaPickerProps) {
   const { t } = useLang()
   const { schemas, followers, isLoading, hasFailed, refresh } = useSchemaLibrary(0)
   const press = target?.press ?? null
   const fields = press?.fields ?? null
   // Compared and folded here, away from the search: a letter typed makes none of it again.
   const choices = pickerChoices(schemas, followers, fields, field => typeWordsOf(field, t))
   const waiting = schemas.filter(schema => savedVersionOf(schema) === null)

   if (isLoading) return null
   const frame = {
      title:    target === null ? t.schemaPickTitleNew : t.schemaPickTitle,
      subtitle: target === null ? t.schemaPickForNew : target.title,
   }
   if (choices.length > 0) {
      return (
         <PickerDialog
            {...frame}
            choices={choices}
            waiting={waiting}
            press={press}
            initialId={initialId}
            onTake={onTake}
            onClose={onClose}
            onOpenSchema={onOpenSchema}
            onNewSchema={onNewSchema}
         />
      )
   }
   return (
      <PickerFrame {...frame} className="w-full max-w-[520px]" footer={<Button size="sm" variant="ghost" onClick={onClose}>{t.binderUnsavedCancel}</Button>} onClose={onClose}>
         {hasFailed && schemas.length === 0
            ? <SchemaListFailure onRetry={refresh} />
            : <NoSchemas waiting={waiting} onSaveFields={onSaveFields} onOpenSchema={onOpenSchema} onNewSchema={onNewSchema} />}
      </PickerFrame>
   )
}
