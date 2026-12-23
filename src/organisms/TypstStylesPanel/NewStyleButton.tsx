/*
 * The New style button under the author's paragraph styles. With a paragraph selected the style is made from it, as
 * the Block panel does. It reads the selection apart from the panel, which then never renders for one.
 */

// -- Icon Imports --
import { Plus } from 'lucide-react'

// -- Context / Lib Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditingActions, useTypstTabState } from '../../contexts/TypstEditingContext'
import { panelLeafOf } from '../../lib/typst/blockPanelSections'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { createStyle } from '../../lib/typst/model/styleOperations'
import { TYPST_CUSTOM_STYLES_UNDO_KIND } from '../../lib/typst/model/undoKinds'
import { customCardId, type CustomCardId } from '../../lib/typst/styles/resolve'

export function NewStyleButton({ onCreate }: { onCreate: (cardId: CustomCardId) => void }) {
   const { t } = useLang()
   const { commit, readDocument } = useTypstEditingActions()
   const { selectedId, templateMode } = useTypstTabState()

   const create = (): void => {
      const location = selectedId === null ? null : findNode(readDocument(), selectedId)
      // A page template's paragraph takes a style only while the template is edited.
      const isEditable = location !== null && (location.region === 'flow' || templateMode !== null)
      const paragraphId = isEditable ? panelLeafOf(location.node)?.id ?? null : null
      const styleId = crypto.randomUUID()
      commit(TYPST_CUSTOM_STYLES_UNDO_KIND, document => createStyle(document, styleId, t.typstStyleNew, paragraphId), { coalesce: false })
      onCreate(customCardId(styleId))
   }
   return (
      <button type="button" className="style-new" data-new-style="" onClick={create}>
         <Plus size={13} />
         <span className="min-w-0 truncate">{t.typstStyleNew}</span>
      </button>
   )
}
