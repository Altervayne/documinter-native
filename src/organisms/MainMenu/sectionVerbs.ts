/*
 * The verbs of the Binder, Templates and Schemas sections live in row 2 (MainMenuActions), but what they do belongs to the
 * page: New folder starts an inline rename in the folder being browsed, Import... files into it, Import template
 * stores into the library the page lists, New schema opens one in the page. So a page registers its verbs here while it is mounted and row 2 calls
 * them; nothing renders from them, which is why they live in a ref (App owns it, as it owns the row and the page).
 */

// -- React Imports --
import { useEffect } from 'react'
import type { MutableRefObject } from 'react'

export interface SectionVerbs {
   /** Binder: a new document filed into the folder being browsed. */
   newDocument:    () => void
   /** Binder: a new folder in the folder being browsed, named inline. */
   newFolder:      () => void
   /** Binder: pick a file and import it as a document into the folder being browsed. */
   importFile:     () => void
   /** Templates: pick a template file and store it. */
   importTemplate: () => void
   /** Schemas: open a new schema. */
   newSchema:      () => void
}

export type SectionVerbsRef = MutableRefObject<Partial<SectionVerbs>>

/** Registers the page's verbs while it is mounted, and takes them back when it leaves. */
export function useSectionVerbs(verbsRef: SectionVerbsRef, verbs: Partial<SectionVerbs>): void {
   useEffect(() => {
      verbsRef.current = verbs
      return () => { verbsRef.current = {} }
   })
}
