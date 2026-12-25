// -- React Imports --
import type { ReactNode, RefObject } from 'react'

// -- Context Imports --
import { DocumentSchemaContext } from './DocumentSchemaContext'

// -- Type Imports --
import type { DocumentSchemaControls } from './DocumentSchemaContext'

interface DocumentSchemaProviderProps extends Omit<DocumentSchemaControls, 'activeTabKey' | 'openSchema' | 'newSchema'> {
   /** False on a document that has no Data panel. */
   isTypst:         boolean
   activeTabKeyRef: RefObject<string | null>
   openSchemaRef:   RefObject<(id: string, name: string) => Promise<void>>
   newSchemaRef:    RefObject<() => Promise<void>>
   children:        ReactNode
}

/** Gives the Data panel its way to the schemas. A component of its own so the value stays the same object while App
 *  draws at each letter: the panel would draw along otherwise. */
export function DocumentSchemaProvider({ isTypst, session, documentId, documentTitle, isReadOnly, activeTabKeyRef, openSchemaRef, newSchemaRef, children }: DocumentSchemaProviderProps) {
   const controls: DocumentSchemaControls = {
      session, documentId, documentTitle, isReadOnly,
      activeTabKey: () => activeTabKeyRef.current,
      openSchema:   (id, name) => void openSchemaRef.current(id, name),
      newSchema:    () => void newSchemaRef.current(),
   }
   return <DocumentSchemaContext.Provider value={isTypst ? controls : null}>{children}</DocumentSchemaContext.Provider>
}
