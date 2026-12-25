/*
 * Taking a schema into the open document: its missing fields and the link, as one step of undo, with a notice that
 * takes it back.
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { fillCounted, fillShown } from '../lib/errors'
import { pressOf } from '../lib/typst/model/pressLayer'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { matchFields, takeSchema } from '../lib/typst/schemas/matchFields'
import { savedVersionOf } from '../lib/typst/schemas/schemaVersion'

// -- Type Imports --
import type { ToastAction } from '../contexts/ToastContext'
import type { SchemaRecord } from '../lib/schemaRecord'
import type { DataPath } from '../lib/typst/model/types'

/** Returns the paths of the fields it added. */
export function useTakeSchema(): (schema: SchemaRecord) => DataPath[] {
   const { t } = useLang()
   const { showToast } = useToast()
   const { document, commit, offerUndo } = useTypstEditing()

   return schema => {
      const version = savedVersionOf(schema)
      if (version === null) return []
      const press = pressOf(document)
      const added = matchFields(press.fields, version.fields).rows.flatMap(({ kind, path }) => (kind === 'added' ? [path] : []))
      const message = [
         ...(added.length === 0 ? [] : [fillCounted(added.length, t.schemaPickDoneOne, t.schemaPickDone)]),
         ...(added.length > 0 && press.schema === undefined ? [] : [fillShown(t.schemaPickNowFollows, { name: version.name })]),
      ].join(' ')
      const edit = (): void => { commit(TYPST_STRUCTURE_UNDO_KIND, current => ({ document: takeSchema(current, version), touched: [] }), { coalesce: false }) }
      const show = (action: ToastAction | undefined): string => showToast(message, { type: 'success', action })
      if (offerUndo === undefined) {
         edit()
         show(undefined)
      } else offerUndo(t.undo, edit, show)
      return added
   }
}
