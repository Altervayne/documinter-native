/*
 * The Guides section of a page template's settings: one row per guide (vertical ones first, each direction by
 * position) with its position in a length field and a delete button, + Vertical and + Horizontal (a guide at the
 * page center, selected, its field focused), Lock guides and Clear guides. Each change is one undo step. The
 * checkbox locks Uncategorized, where new guides go: the rows of locked guides are disabled, the add buttons while
 * Uncategorized is locked, and Clear guides spares locked guides. A percent guide shows its position in millimetres
 * and stays a percent when it is edited. The selected guide's row is
 * highlighted, and the section opens on it. A click on a row hands the keys to the page, so Delete and the arrows
 * act on its guide, unless the click put the caret in the row's field.
 */

// -- React Imports --
import { useEffect, useEffectEvent } from 'react'

// -- Icon Imports --
import { Plus, SeparatorHorizontal, SeparatorVertical, X } from 'lucide-react'

// -- Type Imports --
import type { BlockPanelFolds } from '../hooks/useBlockPanelFolds'
import type { EnteredLength } from '../lib/lengthUnits'
import type { OperationResult, PageGuide, PageMaster, TypstDocument } from '../lib/typst/model/types'

// -- Lib / Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { handGuideKeysToPage } from '../hooks/useTypstGuideKeys'
import { clsx } from '../lib/clsx'
import { selectedRowClassName } from '../lib/selectedRow'
import { enteredMillimetres } from '../lib/lengthUnits'
import { isGuideLocked } from '../lib/typst/model/guideCategories'
import { setGuideCategoryLocked } from '../lib/typst/model/guideCategoryOperations'
import {
   addGuide, clearGuides, guideLyingAt, guideMillimetres, guidePositionIn, guidePositionUnit, guidesInListOrder, guidesOf, masterPaperMm, moveGuide,
   removeGuide,
} from '../lib/typst/model/guideOperations'
import { typstGuideCategoryUndoKind, typstMasterUndoKind } from '../lib/typst/model/undoKinds'
import { storedLengthOf } from '../lib/typst/panelLengths'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { Checkbox } from '../atoms/Checkbox'
import { LengthField } from '../atoms/LengthField'
import { TypstPanelSection } from '../molecules/TypstPanelSection'

// #############
// # CONSTANTS #
// #############

const GUIDES_SECTION_ID = 'guides'

const GUIDE_STEPS = { mm: 0.5 }

const DISABLED_BUTTON = 'disabled:cursor-default disabled:text-faint disabled:hover:bg-control'

/** The id of a guide's length field, so a focus request can reach it. */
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
   const masterId = master.id
   const guides = guidesOf(master)
   // A new guide goes to Uncategorized.
   const isAddLocked = isGuideLocked(editing.document, {})
   const paper = masterPaperMm(master)
   const selectedId = editing.selectedGuide?.masterId === masterId ? editing.selectedGuide.guideId : null
   const focusId = editing.guideFieldFocus
   const isOpen = !folds.isCollapsed(GUIDES_SECTION_ID)

   // A guide selected on the page opens the section on its row.
   const revealSelected = useEffectEvent((guideId: string) => {
      folds.expand(GUIDES_SECTION_ID)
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
      const guide: PageGuide = { id: crypto.randomUUID(), axis, at }
      commitGuides(document => addGuide(document, masterId, guide))
      selectAndFocus(guide.id)
   }
   function moveTo(guide: PageGuide, value: EnteredLength | null): void {
      if (value === null) return
      const at = guidePositionIn(guidePositionUnit(guide.at), enteredMillimetres(value), guide.axis, paper)
      commitGuides(document => moveGuide(document, masterId, guide.id, at))
   }

   const row = (guide: PageGuide) => {
      const isVertical = guide.axis === 'vertical'
      const side = isVertical ? paper.width : paper.height
      const millimetres = guideMillimetres(guide, paper)
      const isOffPaper = millimetres > side + 0.0005
      const isLocked = isGuideLocked(editing.document, guide)
      const name = isVertical ? t.typstGuideVertical : t.typstGuideHorizontal
      const from = isVertical ? t.typstGuideFromLeft : t.typstGuideFromTop
      const Icon = isVertical ? SeparatorVertical : SeparatorHorizontal
      return (
         <div key={guide.id} data-guide-row={guide.id} className="flex flex-col">
            <div
               data-selected={selectedId === guide.id ? '' : undefined}
               onClick={() => {
                  if (selectedId !== guide.id) editing.selectGuide({ masterId, guideId: guide.id })
                  handGuideKeysToPage()
               }}
               className={clsx(
                  '-mx-1.5 flex min-h-[38px] cursor-pointer items-center gap-2 rounded-md py-0.5 pr-0.5 pl-1.5',
                  selectedRowClassName(selectedId === guide.id),
               )}
            >
               <Icon size={14} className="shrink-0 text-template" />
               <span title={name} className="min-w-0 flex-1 text-xs leading-[15px] text-text">
                  {isVertical ? t.typstGuideRowVertical : t.typstGuideRowHorizontal}
                  <small className="block text-[10.5px] text-muted">{from}</small>
               </span>
               <LengthField
                  id={guideFieldId(masterId, guide.id)}
                  value={storedLengthOf(guide.at.unit === 'percent' ? { unit: 'mm', value: millimetres } : guide.at)}
                  range={{ minMm: 0, maxMm: side }}
                  steps={GUIDE_STEPS}
                  ariaLabel={`${name}: ${from}`}
                  disabled={isLocked}
                  onCommit={value => moveTo(guide, value)}
                  className="w-[88px] shrink-0"
               />
               <button
                  type="button"
                  title={t.typstGuideDelete}
                  aria-label={t.typstGuideDelete}
                  disabled={isLocked}
                  onClick={event => {
                     event.stopPropagation()
                     commitGuides(document => removeGuide(document, masterId, guide.id))
                  }}
                  className="flex h-[22px] w-[22px] shrink-0 cursor-pointer items-center justify-center rounded-[5px] border-0 bg-transparent text-muted transition-colors enabled:hover:bg-hover enabled:hover:text-text disabled:cursor-default disabled:text-faint"
               >
                  <X size={14} />
               </button>
            </div>
            {isOffPaper && <span data-guide-off-paper="" className="ml-[22px] text-[11px] leading-snug text-yellow">{t.typstGuideOffPaper}</span>}
         </div>
      )
   }

   return (
      <TypstPanelSection
         id={GUIDES_SECTION_ID}
         title={t.typstGuidesSection}
         collapsed={!isOpen}
         onToggle={() => folds.toggle(GUIDES_SECTION_ID)}
         count={guides.length}
      >
         {guides.length === 0
            ? <span className="text-[11px] leading-snug text-muted">{t.typstGuidesEmpty}</span>
            : <div className="flex flex-col gap-0.5">{guidesInListOrder(guides, paper).map(row)}</div>}
         <div className="flex flex-wrap items-center gap-1.5">
            {(['vertical', 'horizontal'] as const).map(axis => (
               <Button key={axis} size="sm" title={t.typstGuideAddTitle} disabled={isAddLocked} onClick={() => addAtCenter(axis)} className={DISABLED_BUTTON}>
                  <Plus size={12} />
                  {axis === 'vertical' ? t.typstGuideRowVertical : t.typstGuideRowHorizontal}
               </Button>
            ))}
         </div>
         <div className="flex flex-wrap items-center gap-1.5">
            <Checkbox
               checked={isAddLocked}
               label={t.typstGuidesLock}
               onChange={locked => editing.commit(typstGuideCategoryUndoKind(null, 'locked'), document => setGuideCategoryLocked(document, null, locked), { coalesce: false })}
            />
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
