// -- React Imports --
import type { ReactNode, RefObject } from 'react'

// -- Context Imports --
import { DocumentSchemaContext } from './DocumentSchemaContext'

// -- Type Imports --
import type { DocumentSchemaControls } from './DocumentSchemaContext'

interface DocumentSchemaProviderProps extends Omit<DocumentSchemaControls, 'activeTabKey' | 'openSchema' | 'newSchema' | 'openReview' | 'skipInTab'> {
   /** False on a document that has no Data panel. */
   isTypst:         boolean
   activeTabKeyRef: RefObject<string | null>
   openSchemaRef:   RefObject<(id: string, name: string) => Promise<void>>
   newSchemaRef:    RefObject<() => Promise<void>>
   openReviewRef:   RefObject<(schemaId: string, onThisDocument: boolean) => Promise<void>>
   skipInTabRef:    RefObject<(revision: string) => void>
   children:        ReactNode
}

/** Gives the Data panel its way to the schemas. A component of its own so the value stays the same object while App
 *  draws at each letter: the panel would draw along otherwise. */
export function DocumentSchemaProvider({
   isTypst, session, documentId, documentTitle, isReadOnly, skippedRevision, refreshToken, onSchemaWritten,
   activeTabKeyRef, openSchemaRef, newSchemaRef, openReviewRef, skipInTabRef, children,
}: DocumentSchemaProviderProps) {
   const controls: DocumentSchemaControls = {
      session, documentId, documentTitle, isReadOnly, skippedRevision, refreshToken, onSchemaWritten,
      activeTabKey: () => activeTabKeyRef.current,
      openSchema:   (id, name) => void openSchemaRef.current(id, name),
      newSchema:    () => void newSchemaRef.current(),
      openReview:   (schemaId, onThisDocument) => void openReviewRef.current(schemaId, onThisDocument),
      skipInTab:    revision => skipInTabRef.current(revision),
   }
   return <DocumentSchemaContext.Provider value={isTypst ? controls : null}>{children}</DocumentSchemaContext.Provider>
}
