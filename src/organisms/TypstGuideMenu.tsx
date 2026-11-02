// -- Icon Imports --
import { Pencil, SeparatorHorizontal, SeparatorVertical, Tags, Trash2 } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useLengthFormat } from '../hooks/useLengthFormat'

// -- Type Imports --
import type { ContextMenuEntry } from '../molecules/ContextMenu'
import type { TypstGuideRef } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { decimalText, formatLength } from '../lib/lengthUnits'
import { shortcutText } from '../lib/shortcuts/shortcutText'
import { guideCategoryOf, resolvedGuideCategories } from '../lib/typst/model/guideCategories'
import { setGuideCategoryLocked } from '../lib/typst/model/guideCategoryOperations'
import { guideMillimetres, guidesOf, masterPaperMm, removeGuide, setGuideCategory } from '../lib/typst/model/guideOperations'
import { typstGuideCategoryUndoKind, typstMasterUndoKind } from '../lib/typst/model/undoKinds'

// -- Component Imports --
import { GuideCategoryChip } from '../atoms/GuideCategoryChip'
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

/** A guide's right-click menu, titled with the guide and its position and, under it, its category: Edit position (the
 *  guide's field in the Guides section), Delete guide, a Category submenu moving the guide, and Lock category for
 *  every guide of its category. Clearing every guide is the Guides section's, never one guide's. */
export function TypstGuideMenu({ request, onClose }: TypstGuideMenuProps) {
   const { t } = useLang()
   const format = useLengthFormat()
   const editing = useTypstEditing()
   const { masterId, guideId } = request.guide
   const master = editing.document.masters.find(candidate => candidate.id === masterId)
   const guide = master === undefined ? undefined : guidesOf(master).find(candidate => candidate.id === guideId)
   if (master === undefined || guide === undefined) return null
   const category = guideCategoryOf(editing.document, guide)
   const isLocked = category.isLocked
   const isVertical = guide.axis === 'vertical'
   const Icon = isVertical ? SeparatorVertical : SeparatorHorizontal
   // A percent guide reads as typed; a length in the unit.
   const position = guide.at.unit === 'percent'
      ? `${decimalText(guide.at.value, 4, format.decimalSeparator)} %`
      : formatLength(guideMillimetres(guide, masterPaperMm(master)), format)
   const title = t.typstGuideMenuTitle
      .replace('{name}', () => (isVertical ? t.typstGuideVertical : t.typstGuideHorizontal))
      .replace('{length}', () => position)
   const categoryName = category.name ?? t.typstGuideUncategorized

   const moveEntries: ContextMenuEntry[] = resolvedGuideCategories(editing.document).map(candidate => ({
      id:       `category:${candidate.id ?? ''}`,
      label:    candidate.name ?? t.typstGuideUncategorized,
      icon:     <GuideCategoryChip color={candidate.color} />,
      checked:  candidate.id === category.id,
      // A guide takes no place in a locked category.
      disabled: candidate.isLocked && candidate.id !== category.id,
      onSelect: () => { editing.commit(typstMasterUndoKind(masterId, 'guides'), document => setGuideCategory(document, masterId, guideId, candidate.id), { coalesce: false }) },
   }))

   const entries: ContextMenuEntry[] = [
      {
         type:     'title',
         label:    title,
         icon:     <Icon size={14} />,
         subtitle: <><GuideCategoryChip color={category.color} /><span className="truncate">{categoryName}</span></>,
      },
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
         shortcut: shortcutText('guideDelete', t),
         disabled: isLocked,
         onSelect: () => { editing.commit(typstMasterUndoKind(masterId, 'guides'), document => removeGuide(document, masterId, guideId), { coalesce: false }) },
      },
      { type: 'submenu', id: 'category', label: t.typstGuideCategoryMenu, icon: <Tags size={14} />, disabled: isLocked, entries: moveEntries },
      { type: 'separator' },
      {
         label:    t.typstGuideCategoryLockRow,
         checked:  isLocked,
         onSelect: () => {
            editing.commit(typstGuideCategoryUndoKind(category.id, 'locked'), document => setGuideCategoryLocked(document, category.id, !isLocked), { coalesce: false })
         },
      },
   ]
   return <ContextMenu position={{ x: request.x, y: request.y }} entries={entries} onClose={onClose} focusFirst={request.keyboard === true} />
}
