/*
 * The Guides section of a page template's settings: the template's guides grouped by category (Uncategorized last),
 * then + Vertical and + Horizontal (a guide at the page center in the selected guide's category, else in
 * Uncategorized; selected, its field focused), + Category (a new category with its name in edit) and Clear guides,
 * which spares locked categories. Each change is one undo step; showing or hiding a category is a view choice outside
 * the undo history. The selected guide's row is highlighted and the section opens on it. A click on a row hands the keys
 * to the page, so Delete and the arrows act on its guide, unless the click put the caret in the row's field.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useState } from 'react'

// -- Icon Imports --
import { Plus } from 'lucide-react'

// -- Type Imports --
import type { BlockPanelFolds } from '../../hooks/useBlockPanelFolds'
import type { GuideCategory, OperationResult, PageGuide, PageMaster, TypstDocument } from '../../lib/typst/model/types'

// -- Lib / Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import {
   guideCategoryOf, isGuideLocked, nextGuideCategoryColor, nextGuideCategoryName, resolvedGuideCategories, uncategorizedGuideCategory,
} from '../../lib/typst/model/guideCategories'
import { addGuideCategory, setGuideCategoryShown } from '../../lib/typst/model/guideCategoryOperations'
import { addGuide, clearGuides, guideLyingAt, guidesInListOrder, guidesOf, masterPaperMm } from '../../lib/typst/model/guideOperations'
import { TYPST_GUIDE_CATEGORIES_UNDO_KIND, typstMasterUndoKind } from '../../lib/typst/model/undoKinds'
import { guideCategoryFoldId } from './guideFolds'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { TypstPanelSection } from '../../molecules/TypstPanelSection'
import { GuideCategoryGroup } from './GuideCategoryGroup'

import './typstGuidesSection.css'

// #############
// # CONSTANTS #
// #############

const GUIDES_SECTION_ID = 'guides'

const DISABLED_BUTTON = 'disabled:cursor-default disabled:text-faint disabled:hover:bg-control'

/** The id of a guide's position field, so a focus request can reach it. */
function guideFieldId(masterId: string, guideId: string): string {
   return `typst-guide-${masterId}-${guideId}`
}

// #############
// # COMPONENT #
// #############

interface TypstGuidesSectionProps {
   master: PageMaster
   /** The Block panel's collapsed sections. */
   folds:  BlockPanelFolds
}

export function TypstGuidesSection({ master, folds }: TypstGuidesSectionProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const [renamingId, setRenamingId] = useState<string | null>(null)
   const masterId = master.id
   const guides = guidesOf(master)
   const paper = masterPaperMm(master)
   const selectedId = editing.selectedGuide?.masterId === masterId ? editing.selectedGuide.guideId : null
   const focusId = editing.guideFieldFocus
   const isOpen = !folds.isCollapsed(GUIDES_SECTION_ID)

   // A new guide goes to the selected guide's category, or to Uncategorized when there is none or it is locked.
   const selectedGuide = guides.find(guide => guide.id === selectedId)
   const selectedCategory = selectedGuide === undefined ? null : guideCategoryOf(editing.document, selectedGuide)
   const target = selectedCategory !== null && !selectedCategory.isLocked ? selectedCategory : uncategorizedGuideCategory(editing.document)

   // A guide selected on the page opens the section and its category on its row.
   const revealSelected = useEffectEvent((guideId: string) => {
      const guide = guidesOf(master).find(candidate => candidate.id === guideId)
      folds.expand(GUIDES_SECTION_ID)
      if (guide !== undefined) folds.expand(guideCategoryFoldId(guideCategoryOf(editing.document, guide).id))
      document.getElementById(guideFieldId(masterId, guideId))?.closest('[data-guide-row]')?.scrollIntoView?.({ block: 'nearest' })
   })
   useEffect(() => {
      if (selectedId !== null) revealSelected(selectedId)
   }, [selectedId])

   // A guide just added, or asked for from the page, takes the caret in its field once the field is there.
   const takeFocus = useEffectEvent((guideId: string) => {
      const input = document.getElementById(guideFieldId(masterId, guideId))
      if (!(input instanceof HTMLInputElement)) return
      input.focus()
      input.select()
      editing.focusGuideField(null)
   })
   useEffect(() => {
      if (focusId !== null && isOpen) takeFocus(focusId)
   }, [focusId, isOpen])

   const commitGuides = (operation: (document: TypstDocument) => OperationResult): void => {
      editing.commit(typstMasterUndoKind(masterId, 'guides'), operation, { coalesce: false })
   }
   const selectAndFocus = (guideId: string): void => {
      editing.selectGuide({ masterId, guideId })
      editing.focusGuideField(guideId)
   }

   function addAtCenter(axis: PageGuide['axis']): void {
      const at = { unit: 'mm', value: (axis === 'vertical' ? paper.width : paper.height) / 2 } as const
      // A guide already at the center is the one asked for.
      const existing = guideLyingAt(master, axis, at)
      if (existing !== undefined) {
         selectAndFocus(existing.id)
         return
      }
      const guide: PageGuide = target.id === null ? { id: crypto.randomUUID(), axis, at } : { id: crypto.randomUUID(), axis, at, category: target.id }
      // A guide added to a hidden category would not be seen: show the category.
      if (!target.isShown) editing.applyView(document => setGuideCategoryShown(document, target.id, true))
      commitGuides(document => addGuide(document, masterId, guide))
      editing.noteGuideCategory(target.id)
      selectAndFocus(guide.id)
   }
   function addCategory(): void {
      const category: GuideCategory = {
         id:    crypto.randomUUID(),
         name:  nextGuideCategoryName(editing.document, t.typstGuideCategoryDefaultName),
         color: nextGuideCategoryColor(editing.document),
      }
      editing.commit(TYPST_GUIDE_CATEGORIES_UNDO_KIND, document => addGuideCategory(document, category), { coalesce: false })
      setRenamingId(category.id)
   }

   return (
      <TypstPanelSection
         id={GUIDES_SECTION_ID}
         title={t.typstGuidesSection}
         collapsed={!isOpen}
         onToggle={() => folds.toggle(GUIDES_SECTION_ID)}
         count={guides.length}
      >
         <div className="flex flex-col gap-1">
            {resolvedGuideCategories(editing.document).map(category => (
               <GuideCategoryGroup
                  key={category.id ?? 'uncategorized'}
                  category={category}
                  guides={guidesInListOrder(guides.filter(guide => guideCategoryOf(editing.document, guide).id === category.id), paper)}
                  masterId={masterId}
                  paper={paper}
                  folds={folds}
                  selectedId={selectedId}
                  isRenaming={renamingId !== null && renamingId === category.id}
                  onRenameStart={() => setRenamingId(category.id)}
                  onRenameEnd={() => setRenamingId(null)}
                  fieldIdOf={guideId => guideFieldId(masterId, guideId)}
               />
            ))}
         </div>
         <div className="flex flex-wrap items-center gap-1.5">
            {(['vertical', 'horizontal'] as const).map(axis => (
               <Button
                  key={axis}
                  size="sm"
                  title={target.isLocked ? t.typstGuidesLocked : t.typstGuideAddTitle}
                  disabled={target.isLocked}
                  onClick={() => addAtCenter(axis)}
                  className={DISABLED_BUTTON}
               >
                  <Plus size={12} />
                  {axis === 'vertical' ? t.typstGuideRowVertical : t.typstGuideRowHorizontal}
               </Button>
            ))}
            <Button size="sm" onClick={addCategory}>
               <Plus size={12} />
               {t.typstGuideCategoryAdd}
            </Button>
            <span className="flex-1" />
            <Button
               size="sm"
               variant="ghost"
               disabled={guides.every(guide => isGuideLocked(editing.document, guide))}
               onClick={() => commitGuides(document => clearGuides(document, masterId))}
               className="disabled:cursor-default disabled:text-faint disabled:hover:bg-transparent"
            >
               {t.typstGuidesClear}
            </Button>
         </div>
         <span className="text-[11px] leading-snug text-muted">{t.typstGuidesHint}</span>
      </TypstPanelSection>
   )
}
