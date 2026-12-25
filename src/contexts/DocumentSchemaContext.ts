/*
 * What the Data panel of a Typst document needs of the app to tie its fields to a schema of the Binder: the schema
 * session, which document is shown and whether it takes edits, and the way to a schema's page. App provides it; a
 * panel rendered without it offers neither saving nor the schema line.
 */

// -- React Imports --
import { createContext, useContext } from 'react'

// -- Type Imports --
import type { SchemaSession } from '../lib/schemaSession'

export interface DocumentSchemaControls {
   session:       SchemaSession
   /** Null while the document has never been saved. */
   documentId:    string | null
   documentTitle: string
   isReadOnly:    boolean
   /** The tab shown at this moment, read after a write to know whether it is still the one saved from. */
   activeTabKey:  () => string | null
   /** `name` is what a failure to open it is said with. */
   openSchema:    (id: string, name: string) => void
   /** Opens the Schemas page on a new schema. */
   newSchema:     () => void
   /** Opens the review of the documents behind a schema, on the document shown when `onThisDocument`. */
   openReview:    (schemaId: string, onThisDocument: boolean) => void
   /** The version not to mention to a document that has never been saved. */
   skippedRevision: string | undefined
   skipInTab:       (revision: string) => void
   /** Changes when the schemas were written by something else than the panel. */
   refreshToken:    number
   /** The panel wrote to a schema's file. */
   onSchemaWritten: () => void
}

export const DocumentSchemaContext = createContext<DocumentSchemaControls | null>(null)

export function useDocumentSchema(): DocumentSchemaControls | null {
   return useContext(DocumentSchemaContext)
}
