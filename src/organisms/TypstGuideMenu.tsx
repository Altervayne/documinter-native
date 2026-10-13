// -- Icon Imports --
import { Pencil, SeparatorHorizontal, SeparatorVertical, Trash2 } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useLengthFormat } from '../hooks/useLengthFormat'

// -- Type Imports --
import type { ContextMenuEntry } from '../molecules/ContextMenu'
import type { TypstGuideRef } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { formatLength } from '../lib/lengthUnits'
import { guideMillimetres, guidesOf, removeGuide, setGuidesLocked } from '../lib/typst/model/guideOperations'
import { typstMasterUndoKind } from '../lib/typst/model/undoKinds'

// -- Component Imports --
import { ContextMenu } from '../molecules/ContextMenu'

// #########
// # TYPES #
// #########

/** A guide's menu, open at a point of the screen. */
export interface GuideMenuRequest {
   guide: TypstGuideRef
   x:     number
   y:     number
   /** Opened from the keys (Shift+F10, the Menu key): the first row takes the focus. */
   keyboard?: boolean
}

interface TypstGuideMenuProps {
   request: GuideMenuRequest
   onClose: () => void
}

// #############
// # COMPONENT #
// #############

/** A guide's right-click menu, titled with the guide and its position: Edit position (the guide's field in the
 *  Guides section), Delete guide, and Lock guides for its whole template. Clearing every guide is the Guides
 *  section's, never one guide's. */
export function TypstGuideMenu({ request, onClose }: TypstGuideMenuProps) {
   const { t } = useLang()
   const format = useLengthFormat()
   const editing = useTypstEditing()
   const { masterId, guideId } = request.guide
   const master = editing.document.masters.find(candidate => candidate.id === masterId)
   const guide = master === undefined ? undefined : guidesOf(master).find(candidate => candidate.id === guideId)
   if (master === undefined || guide === undefined) return null
   const isLocked = master.guidesLocked === true
   const isVertical = guide.axis === 'vertical'
   const Icon = isVertical ? SeparatorVertical : SeparatorHorizontal
   const title = t.typstGuideMenuTitle
      .replace('{name}', () => (isVertical ? t.typstGuideVertical : t.typstGuideHorizontal))
      .replace('{length}', () => formatLength(guideMillimetres(guide.at), format))

   const entries: ContextMenuEntry[] = [
      { type: 'title', label: title, icon: <Icon size={14} /> },
      {
         label:    t.typstGuideEdit,
         icon:     <Pencil size={14} />,
         onSelect: () => {
            editing.selectGuide(request.guide)
            editing.focusGuideField(guideId)
         },
      },
      {
         label:    t.typstGuideDelete,
         icon:     <Trash2 size={14} />,
         shortcut: t.shortcutDeleteKey,
         disabled: isLocked,
         onSelect: () => { editing.commit(typstMasterUndoKind(masterId, 'guides'), document => removeGuide(document, masterId, guideId), { coalesce: false }) },
      },
      { type: 'separator' },
      {
         label:    t.typstGuidesLock,
         checked:  isLocked,
         onSelect: () => { editing.commit(typstMasterUndoKind(masterId, 'guidesLocked'), document => setGuidesLocked(document, masterId, !isLocked), { coalesce: false }) },
      },
   ]
   return <ContextMenu position={{ x: request.x, y: request.y }} entries={entries} onClose={onClose} focusFirst={request.keyboard === true} />
}
