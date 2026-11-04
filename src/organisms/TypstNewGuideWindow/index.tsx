/*
 * The New guide window: a guide's position, direction and category, and its template when the document has more
 * than one, with the guide drawn dashed on the page while it is set. It opens on the guide it was asked for and on the
 * category the last guide went to. Add guide adds it in one undo step, a new category with it, shows the guides and
 * selects it; a guide already lying there is selected instead and nothing is added. Cancel, Escape and the close
 * button write nothing.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useState } from 'react'

// -- Library Imports --
import { PopAWindow, usePopAWindowBounds } from 'react-pop-a-window'

// -- Icon Imports --
import { SeparatorHorizontal, SeparatorVertical } from 'lucide-react'

// -- Type Imports --
import type { WindowSize } from 'react-pop-a-window'
import type { GuidePreview } from '../../lib/typst/guideView'
import type { GuidePosition, PageGuide } from '../../lib/typst/model/types'
import type { NewGuideRequest } from '../../lib/typst/newGuideDefaults'
import type { CategoryChoice, NewCategoryDraft } from './GuideCategoryPicker'

// -- Lib / Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing, useTypstEditingActions, useTypstTabState } from '../../contexts/TypstEditingContext'
import {
   guideCategoryNameProblem, guideCategoryOf, nextGuideCategoryColor, nextGuideCategoryName,
} from '../../lib/typst/model/guideCategories'
import { setGuideCategoryShown } from '../../lib/typst/model/guideCategoryOperations'
import { addGuide, addGuideInNewCategory, guideLyingAt, guideMillimetres, masterPaperMm } from '../../lib/typst/model/guideOperations'
import { TYPST_GUIDE_CATEGORIES_UNDO_KIND, typstMasterUndoKind } from '../../lib/typst/model/undoKinds'
import { categoryField, defaultNewGuide } from '../../lib/typst/newGuideDefaults'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { SelectMenu } from '../../molecules/SelectMenu'
import { WindowTitleIcon } from '../../molecules/WindowTitleIcon'
import { FloatingWindowBoundary } from '../errors/FloatingWindowBoundary'
import { GuideCategoryPicker } from './GuideCategoryPicker'
import { GuidePositionRow } from './GuidePositionRow'

import './typstNewGuideWindow.css'

// #############
// # CONSTANTS #
// #############

// The window takes its content's height; the size is the engine's starting box.
const SIZE: WindowSize = { width: 344, height: 260 }
const MIN_SIZE: WindowSize = { width: 320, height: 200 }
const MARGIN = 12
const TOP = 120
// Room kept for the right dock, so the window opens beside the page rather than over the panel.
const RIGHT_DOCK_ROOM = 320

// A guide this far past its paper side is off the paper.
const OFF_PAPER_MM = 0.0005

const TEMPLATE_TRIGGER_CLASS = 'h-7 w-full rounded-md border border-border bg-control pl-2 pr-7 text-xs text-text outline-none focus-visible:border-accent-fill'

// #############
// # COMPONENT #
// #############

export function TypstNewGuideWindow() {
   const request = useTypstTabState().newGuideRequest
   const editing = useTypstEditingActions()
   if (request === null) return null
   return (
      <FloatingWindowBoundary operation="render.typst-press" surface="typst-press" onClose={editing.closeNewGuide} resetKey={request.serial}>
         <OpenNewGuideWindow key={request.serial} request={request} />
      </FloatingWindowBoundary>
   )
}

function OpenNewGuideWindow({ request }: { request: NewGuideRequest }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const bounds = usePopAWindowBounds()
   const { document } = editing
   const [opened] = useState(() => defaultNewGuide(document, request, editing.lastGuideCategory))
   const [initialPosition] = useState(() => ({ top: TOP, left: Math.max(MARGIN, bounds.width - SIZE.width - RIGHT_DOCK_ROOM) }))
   const [masterId, setMasterId] = useState(opened.master.id)
   const [axis, setAxis] = useState<PageGuide['axis']>(opened.axis)
   const [at, setAt] = useState<GuidePosition>(opened.at)
   const [choice, setChoice] = useState<CategoryChoice>({ kind: 'category', id: opened.category.id })
   const [draft, setDraft] = useState<NewCategoryDraft>(() => ({
      name:  nextGuideCategoryName(document, t.typstGuideCategoryDefaultName),
      color: nextGuideCategoryColor(document),
   }))

   // The template or the category chosen may go under the window (an undo): the first template, Uncategorized.
   const master = document.masters.find(candidate => candidate.id === masterId) ?? document.masters[0]
   const paper = masterPaperMm(master)
   const millimetres = guideMillimetres({ axis, at }, paper)
   const isOffPaper = millimetres > (axis === 'vertical' ? paper.width : paper.height) + OFF_PAPER_MM
   const category = choice.kind === 'new' ? null : guideCategoryOf(document, choice.id === null ? {} : { category: choice.id })
   const problem = choice.kind === 'new' ? guideCategoryNameProblem(document, draft.name, null) : null
   const color = category === null ? draft.color : category.color
   const canAdd = !isOffPaper && problem === null && category?.isLocked !== true

   const showPreview = useEffectEvent((preview: GuidePreview | null) => editing.previewNewGuide(preview))
   useEffect(() => {
      showPreview({ masterId: master.id, axis, mm: millimetres, color })
      return () => showPreview(null)
   }, [master.id, axis, millimetres, color])

   function add(): void {
      if (!canAdd) return
      const targetId = master.id
      if (!editing.showGuides) editing.setShowGuides(true)
      const existing = guideLyingAt(master, axis, at)
      if (existing !== undefined) {
         const existingCategory = guideCategoryOf(document, existing)
         if (!existingCategory.isShown) editing.applyView(current => setGuideCategoryShown(current, existingCategory.id, true))
         editing.selectGuide({ masterId: targetId, guideId: existing.id })
         editing.closeNewGuide()
         return
      }
      const guide: PageGuide = { id: crypto.randomUUID(), axis, at }
      if (category === null) {
         const created = { id: crypto.randomUUID(), name: draft.name.trim(), color: draft.color }
         editing.commit(TYPST_GUIDE_CATEGORIES_UNDO_KIND, current => addGuideInNewCategory(current, targetId, created, guide), { coalesce: false })
         editing.noteGuideCategory(created.id)
      } else {
         // A guide added to a hidden category would not be seen: show the category.
         if (!category.isShown) editing.applyView(current => setGuideCategoryShown(current, category.id, true))
         const placed = { ...guide, ...categoryField(category) }
         editing.commit(typstMasterUndoKind(targetId, 'guides'), current => addGuide(current, targetId, placed), { coalesce: false })
         editing.noteGuideCategory(category.id)
      }
      editing.selectGuide({ masterId: targetId, guideId: guide.id })
      editing.closeNewGuide()
   }

   const Icon = axis === 'vertical' ? SeparatorVertical : SeparatorHorizontal

   return (
      <PopAWindow
         title={t.typstGuideNewTitle}
         icon={<WindowTitleIcon icon={<Icon size={15} data-new-guide-icon={axis} />} />}
         initialPosition={initialPosition}
         initialSize={SIZE}
         minSize={MIN_SIZE}
         style={{ height: 'auto' }}
         bodyClassName="new-guide-window-body"
         closeLabel={t.close}
         resizeLabel={t.blockWindowResize}
         stopContextMenuPropagation={true}
         onClose={editing.closeNewGuide}
      >
         <div className="new-guide-rows">
            <GuidePositionRow axis={axis} at={at} paper={paper} onAxisChange={setAxis} onPositionChange={setAt} />
            <GuideCategoryPicker choice={choice} onChoose={setChoice} draft={draft} onDraftChange={setDraft} problem={problem} />
            {document.masters.length > 1 && (
               <div className="new-guide-field" data-new-guide-template="">
                  <span className="new-guide-label">{t.typstModeTemplate}</span>
                  <SelectMenu<string>
                     options={document.masters.map(candidate => ({ value: candidate.id, label: candidate.name }))}
                     value={master.id}
                     onChange={setMasterId}
                     ariaLabel={t.typstModeTemplate}
                     className={TEMPLATE_TRIGGER_CLASS}
                  />
               </div>
            )}
         </div>
         <div className="new-guide-footer">
            <Button size="sm" variant="ghost" onClick={editing.closeNewGuide}>{t.binderUnsavedCancel}</Button>
            <Button size="sm" variant="primary" disabled={!canAdd} onClick={add} className="disabled:cursor-default disabled:opacity-50">
               {t.typstGuideAdd}
            </Button>
         </div>
      </PopAWindow>
   )
}
