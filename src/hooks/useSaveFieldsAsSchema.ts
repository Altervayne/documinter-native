/*
 * Saving the document's fields into a schema: the schema file first, then the ids and the link in the document as one
 * undo step. A write that fails leaves the document as it was.
 */

// -- Context Imports --
import { useBinderBackend } from '../contexts/BinderBackendContext'
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { fillCounted, fillShown, reportError } from '../lib/errors'
import { isSameSchemaName } from '../lib/schemaRecord'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { linkToSaved } from '../lib/typst/schemas/saveFromDocument'
import { followersBySchema, isBehind } from '../lib/typst/schemas/schemaLibrary'
import { writeSchemaFromDocument } from '../lib/writeSchemaFromDocument'

// -- Type Imports --
import type { DocumentSchemaControls } from '../contexts/DocumentSchemaContext'
import type { SchemaRecord } from '../lib/schemaRecord'
import type { SchemaFollower } from '../lib/typst/schemas/schemaLibrary'
import type { SchemaFromDocument, SchemaFromDocumentResult } from '../lib/writeSchemaFromDocument'

export type SaveFieldsOutcome = SchemaFromDocumentResult['status'] | 'failed'

export function useSaveFieldsAsSchema({ session, documentId, activeTabKey, openSchema, openReview, onSchemaWritten }: DocumentSchemaControls): (request: SchemaFromDocument) => Promise<SaveFieldsOutcome> {
   const { t } = useLang()
   const backend = useBinderBackend()
   const editing = useTypstEditing()
   const { showToast } = useToast()

   /** How many other followers take an older version than the one saved. */
   async function behindCount(schema: SchemaRecord): Promise<number> {
      const isOtherBehind = (follower: SchemaFollower): boolean => follower.id !== documentId && isBehind(follower, schema)
      let followers: ReturnType<typeof followersBySchema>
      try {
         followers = followersBySchema(await backend.listDocuments(), await backend.listTemplates())
      } catch (error) {
         reportError('schema.list', error, { target: 'schema' }, { kind: 'degraded' })
         return 0
      }
      return [...followers].flatMap(([id, list]) => (id === schema.id ? list.filter(isOtherBehind) : [])).length
   }

   async function announce(schema: SchemaRecord, isNew: boolean): Promise<void> {
      const values = { name: schema.name, version: schema.version }
      const behind = isNew ? 0 : await behindCount(schema)
      const action = behind === 0
         ? { label: t.schemaOpen, onClick: () => openSchema(schema.id, schema.name) }
         : { label: t.schemaReview, onClick: () => openReview(schema.id, false) }
      const message = [
         fillShown(isNew ? t.schemaFromSaved : t.schemaFromSavedNext, values),
         ...(behind === 0 ? [] : [fillCounted(behind, t.schemaSavedBehindOne, t.schemaSavedBehind)]),
         t.schemaFromUndo,
      ].join(' ')
      showToast(message, { type: 'success', action })
   }

   /** The write's result, or null when the editor still holds a draft of the same schema it could not save. */
   async function flushAndWrite(request: SchemaFromDocument): Promise<SchemaFromDocumentResult | null> {
      // A draft still in the editor reaches its file before the case is read from it.
      const open = session.getOpen()?.record
      const isFlushed = await session.flush()
      if (!isFlushed && open !== undefined && (open.id === request.shown.target?.id || isSameSchemaName(open.name, request.name))) return null
      return writeSchemaFromDocument(backend, request)
   }

   return async request => {
      const tabKey = activeTabKey()
      let result: SchemaFromDocumentResult | null
      try {
         result = await flushAndWrite(request)
      } catch (error) {
         reportError('schema.save', error, { target: 'schema' }, { shown: fillShown(t.schemaFromFailed, { name: request.name.trim() }) })
         return 'failed'
      }
      if (result === null) return 'failed'
      if (result.status !== 'saved') return result.status
      const { schema } = result
      await session.refresh()
      onSchemaWritten()
      // Never linked into a document that came to the front meanwhile.
      if (activeTabKey() === tabKey) {
         editing.commit(TYPST_STRUCTURE_UNDO_KIND, current => ({ document: linkToSaved(current, schema), touched: [] }), { coalesce: false })
      }
      await announce(schema, request.shown.target === null)
      return 'saved'
   }
}
