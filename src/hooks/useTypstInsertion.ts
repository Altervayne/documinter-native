// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { insertCatalogNode, newCatalogNode, opensEditorOnInsert, type InsertionPlace } from '../lib/typst/catalogInsertion'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'

// -- Type Imports --
import type { CatalogBlockKind } from '../lib/typst/blockKinds'

/** Inserts a catalog block into the active Typst document as one undo step, selects it and brings it into
 *  view. A block that prints nothing until filled in (an image, an equation) opens its editor window beside
 *  `anchorRect` too, since there is nothing on the page to click yet. */
export function useTypstInsertion(): (kind: CatalogBlockKind, place: InsertionPlace, anchorRect: DOMRect) => void {
   const { t } = useLang()
   const editing = useTypstEditing()

   return (kind, place, anchorRect) => {
      const node = newCatalogNode(kind, t, () => crypto.randomUUID())
      const touched = editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => insertCatalogNode(document, node, place), { coalesce: false })
      if (touched.length === 0) return
      editing.reveal(node.id)
      if (opensEditorOnInsert(node)) editing.openEditor({ nodeId: node.id, anchorRect })
   }
}
