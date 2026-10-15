// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { insertCatalogNode, newCatalogNode, opensEditorOnInsert, type InsertionPlace } from '../lib/typst/catalogInsertion'
import { isSlot } from '../lib/typst/model/slotSetting'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'

// -- Type Imports --
import type { CatalogBlockKind } from '../lib/typst/blockKinds'
import type { HeldMarkShape } from '../lib/typst/heldMarks'

/** Where the page holds an insert's mark until it shows the new block: the page it lands on, and what to draw
 *  there meanwhile (null draws nothing). */
export interface InsertionHold {
   page:  number
   shape: HeldMarkShape | null
}

/** Inserts a catalog block into the active Typst document as one undo step, selects it and brings it into
 *  view. A slot asks the Block panel to focus its Label. A block that prints nothing until filled in opens its
 *  editor window too, beside the block once the page shows it; until then the page holds `hold`'s mark. Without a
 *  page on screen the window opens beside `anchorRect` at once. A Repeat, which prints nothing until its array is
 *  chosen, asks the page to open its array menu once its hairline shows. */
export function useTypstInsertion(): (kind: CatalogBlockKind, place: InsertionPlace, anchorRect: DOMRect, hold: InsertionHold | null) => void {
   // Read when a block is inserted, not before: a surface may run without the language.
   const lang = useLang()
   const editing = useTypstEditing()

   return (kind, place, anchorRect, hold) => {
      const node = newCatalogNode(kind, lang.t, () => crypto.randomUUID())
      const before = editing.document
      const touched = editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => insertCatalogNode(document, node, place), { coalesce: false })
      if (touched.length === 0) return
      editing.reveal(node.id)
      if (isSlot(node)) editing.focusName(node.id)
      if (node.kind === 'repeat') editing.requestArrayMenu(node.id)
      const opensEditor = opensEditorOnInsert(node)
      if (hold === null || window.document.querySelector('[data-typst-canvas]') === null) {
         if (opensEditor) editing.openEditor({ nodeId: node.id, anchorRect })
         return
      }
      editing.holdInsert({
         nodeId: node.id, page: hold.page, shape: hold.shape, opensEditor, fallbackRect: anchorRect, before, startedAtMs: performance.now(),
      })
   }
}
