// -- Type Imports --
import type { OpenDocument } from '../types'

// ########
// # HOOK #
// ########

/** The open tab `activeTabKey` names, undefined with no tab open. Taken through a hook so the React Compiler reads
 *  the tab as it reads the list it comes from, unchanged for the rest of the render: found inline, the tab and
 *  every value read off it would count as changing at each later call that takes them, and App would not compile. */
export function useActiveDocument(openDocuments: readonly OpenDocument[], activeTabKey: string | null): OpenDocument | undefined {
   return activeTabKey === null ? undefined : openDocuments.find(document => document.tabKey === activeTabKey)
}
