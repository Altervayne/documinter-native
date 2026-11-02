/*
 * One guide in the Guides section: its axis, a position field with a unit chooser, a swatch giving it a color of its
 * own (muted and showing the category's while it follows the category) and a delete button. A guide of a locked
 * category takes no change. A click on the row selects the guide and hands the keys to the page, unless the click put
 * the caret in the row's field.
 */

// -- Icon Imports --
import { SeparatorHorizontal, SeparatorVertical, X } from 'lucide-react'

// -- Type Imports --
import type { GuidePosition, OperationResult, PageGuide, TypstDocument } from '../../lib/typst/model/types'
import type { ResolvedGuideCategory } from '../../lib/typst/model/guideCategories'
import type { PaperDimensions } from '../../lib/typst/paperCatalog'

// -- Lib / Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { handGuideKeysToPage } from '../../hooks/useTypstGuideKeys'
import { clsx } from '../../lib/clsx'
import { selectedRowClassName } from '../../lib/selectedRow'
import { GUIDE_CATEGORY_PRESETS } from '../../lib/typst/model/guideCategories'
import { guideMillimetres, moveGuide, removeGuide, setGuideColor } from '../../lib/typst/model/guideOperations'
import { typstGuideColorUndoKind, typstMasterUndoKind } from '../../lib/typst/model/undoKinds'

// -- Component Imports --
import { ColorSwatchField } from '../../molecules/ColorSwatchField'
import { GuidePositionField } from '../../molecules/GuidePositionField'

// #########
// # TYPES #
// #########

interface GuideRowProps {
   guide:      PageGuide
   masterId:   string
   paper:      PaperDimensions
   category:   ResolvedGuideCategory
   /** The id of the position field, so a focus request from the page can reach it. */
   fieldId:    string
   isSelected: boolean
}

// #############
// # COMPONENT #
// #############

export function GuideRow({ guide, masterId, paper, category, fieldId, isSelected }: GuideRowProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const isVertical = guide.axis === 'vertical'
   const side = isVertical ? paper.width : paper.height
   const isOffPaper = guideMillimetres(guide, paper) > side + 0.0005
   const isLocked = category.isLocked
   const isFollowing = guide.color === undefined
   const name = isVertical ? t.typstGuideVertical : t.typstGuideHorizontal
   const from = isVertical ? t.typstGuideFromLeft : t.typstGuideFromTop
   const Icon = isVertical ? SeparatorVertical : SeparatorHorizontal

   function commitGuides(operation: (document: TypstDocument) => OperationResult): void {
      editing.commit(typstMasterUndoKind(masterId, 'guides'), operation, { coalesce: false })
   }
   function moveTo(position: GuidePosition): void {
      commitGuides(document => moveGuide(document, masterId, guide.id, position))
   }

   return (
      <div data-guide-row={guide.id} className="flex flex-col">
         <div
            data-selected={isSelected ? '' : undefined}
            onClick={() => {
               if (!isSelected) editing.selectGuide({ masterId, guideId: guide.id })
               handGuideKeysToPage()
            }}
            className={clsx(
               'flex min-h-[38px] cursor-pointer items-center gap-2 rounded-md py-0.5 pr-0.5 pl-1.5',
               selectedRowClassName(isSelected),
            )}
         >
            <Icon size={14} className="shrink-0 text-template" />
            <span title={name} className="min-w-0 flex-1 text-xs leading-[15px] text-text">
               {isVertical ? t.typstGuideRowVertical : t.typstGuideRowHorizontal}
               <small className="block text-[10.5px] text-muted">{from}</small>
            </span>
            <GuidePositionField
               id={fieldId}
               position={guide.at}
               axis={guide.axis}
               paper={paper}
               ariaLabel={`${name}: ${from}`}
               disabled={isLocked}
               onCommit={moveTo}
               className="w-[100px] shrink-0"
            />
            {/* The picker is portaled but its clicks still bubble here: they must not select the row. */}
            <span className="flex shrink-0" onClick={event => event.stopPropagation()}>
               <ColorSwatchField
                  value={guide.color ?? category.color}
                  following={isFollowing}
                  title={t.typstGuideColor}
                  ariaLabel={isFollowing ? t.typstGuideColorFollows : t.typstGuideColorOwn}
                  swatches={[...GUIDE_CATEGORY_PRESETS]}
                  disabled={isLocked}
                  onChange={color => editing.commit(typstGuideColorUndoKind(masterId, guide.id), document => setGuideColor(document, masterId, guide.id, color))}
                  onReset={() => editing.commit(typstGuideColorUndoKind(masterId, guide.id), document => setGuideColor(document, masterId, guide.id, null), { coalesce: false })}
                  resetLabel={t.typstGuideFollowCategory}
                  className="guide-override-swatch"
               />
            </span>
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
