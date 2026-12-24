// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'

// -- Utils Imports --
import { reportError } from '../lib/errors'
import { openTextFile } from '../lib/platform/fileTransfer'
import { readJsonObject } from '../lib/typst/model/jsonText'
import { withSampleFields } from '../lib/typst/schemas/schemaDraft'

// -- Type Imports --
import type { SchemaSession } from '../lib/schemaSession'

/** Reads the fields of the open schema from a JSON file, which it keeps as its first sample. With `opensNew` a new
 *  schema is opened for them, once the file is chosen and holds some. */
export function useSchemaJson(session: SchemaSession): (opensNew: boolean) => Promise<void> {
   const { t } = useLang()
   const { showToast } = useToast()
   return async opensNew => {
      let picked
      try {
         picked = await openTextFile({ filters: [{ name: 'JSON', extensions: ['json'] }] })
      } catch (error) {
         reportError('schema.import', error, { target: 'schema', fileExtension: '.json' }, { shown: t.schemaReadFailed })
         return
      }
      if (picked === null) return
      const { name, text } = picked
      if (readJsonObject(text) === null) {
         showToast(t.schemaNotJsonObject, { type: 'error' })
         return
      }
      if (opensNew && (await session.openNew()) !== 'open') return
      const newId = (): string => crypto.randomUUID()
      session.edit(draft => withSampleFields(draft, { id: newId(), name: name.replace(/\.json$/i, '') || t.typstDataDefaultSample, json: text }, newId))
   }
}
