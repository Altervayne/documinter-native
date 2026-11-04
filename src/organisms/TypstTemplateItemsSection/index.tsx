/*
 * The Template items section of a page template's settings: every item the template draws, so one hidden under text
 * can still be picked. Rows are grouped by layer, the front group first, each shown front to back. A click selects the
 * item, the pointer over a row rings it on the page, and a page item's grip reorders it within its layer and page
 * scope (First page and Following pages rows carry a chip), one undo step per drop. A flow item's row is fixed, with its
 * reason under it.
 */

// -- DnD Imports --
import { closestCenter, DndContext, DragOverlay, type Modifier } from '@dnd-kit/core'
import { SortableContext } from '@dnd-kit/sortable'

// -- Type Imports --
import type { BlockPanelFolds } from '../../hooks/useBlockPanelFolds'
import type { PageMaster } from '../../lib/typst/model/types'
import type { TemplateItemRow as Row } from '../../lib/typst/templateItemRows'

// -- Lib / Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditingActions, useTypstTabState } from '../../contexts/TypstEditingContext'
import { movePlacedTo } from '../../lib/typst/model/placedStacking'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { templateItemRows } from '../../lib/typst/templateItemRows'
import { useTemplateItemsDrag } from './useTemplateItemsDrag'

// -- Component Imports --
import { TypstPanelSection } from '../../molecules/TypstPanelSection'
import { TemplateItemFace } from './TemplateItemFace'
import { TemplateItemRow } from './TemplateItemRow'

// #############
// # CONSTANTS #
// #############

const ITEMS_SECTION_ID = 'templateItems'

/** A row is dragged up and down only. */
const LOCK_VERTICAL_MODIFIER: Modifier = ({ transform }) => ({ ...transform, x: 0 })

/** The rows keep their places while one is dragged: the drop line marks where it lands. */
const NO_DISPLACEMENT = () => null

// ###########
// # HELPERS #
// ###########

/** The rows cut into runs sharing a reorder scope, in display order. */
function runsOf(rows: readonly Row[]): Row[][] {
   const runs: Row[][] = []
   for (const row of rows) {
      const last = runs[runs.length - 1]
      if (last !== undefined && last[0].segment === row.segment) last.push(row)
      else runs.push([row])
   }
   return runs
}

// #############
// # COMPONENT #
// #############

interface TypstTemplateItemsSectionProps {
   master: PageMaster
   /** The Block panel's collapsed sections. */
   folds:  BlockPanelFolds
}

export function TypstTemplateItemsSection({ master, folds }: TypstTemplateItemsSectionProps) {
   const { t } = useLang()
   const editing = useTypstEditingActions()
   const { selectedId, previewRingId } = useTypstTabState()
   const rows = templateItemRows(master)
   const drag = useTemplateItemsDrag(
      rows,
      move => editing.commit(typstPropertyUndoKind(move.id, 'restack'), document => movePlacedTo(document, move.id, move.index), { coalesce: false }),
      editing.previewRing,
   )
   if (rows.length === 0) return null

   const activeRow = rows.find(row => row.id === drag.activeId)
   const help = rows.length === 1 ? t.typstTemplateItemsHelpOne : t.typstTemplateItemsHelp.replace('{count}', () => String(rows.length))
   const select = (row: Row): void => {
      editing.previewRing(null)
      editing.select(row.id)
   }
   // The ring follows the pointer, but a drag holds it on the item being moved.
   const ring = (row: Row, isOver: boolean): void => {
      if (drag.activeId === null) editing.previewRing(isOver ? row.id : null)
   }

   return (
      <TypstPanelSection
         id={ITEMS_SECTION_ID}
         title={t.typstTemplateItems}
         collapsed={folds.isCollapsed(ITEMS_SECTION_ID)}
         onToggle={() => folds.toggle(ITEMS_SECTION_ID)}
         count={rows.length}
      >
         <span className="text-[10.8px] leading-snug text-muted">{help}</span>
         <DndContext
            sensors={drag.sensors}
            collisionDetection={closestCenter}
            modifiers={[LOCK_VERTICAL_MODIFIER]}
            onDragStart={drag.onDragStart}
            onDragOver={drag.onDragOver}
            onDragEnd={drag.onDragEnd}
            onDragCancel={drag.onDragCancel}
         >
            <div className="flex flex-col gap-0.5">
               {runsOf(rows).map((run, index, runs) => (
                  <SortableContext key={run[0].segment} items={run.filter(row => !row.isFlow).map(row => row.id)} strategy={NO_DISPLACEMENT}>
                     {(index === 0 || runs[index - 1][0].group !== run[0].group) && (
                        <div data-template-items-group={run[0].group} className="flex h-[22px] items-end px-1.5 pb-[3px] text-[9.6px] leading-none font-semibold tracking-[0.05em] text-muted uppercase">
                           {run[0].group === 'front' ? t.typstTemplateItemsFront : t.typstTemplateLayerBehind}
                        </div>
                     )}
                     {run.map(row => (
                        <TemplateItemRow
                           key={row.id}
                           row={row}
                           isCurrent={selectedId === row.id}
                           isRinged={previewRingId === row.id}
                           dropSide={drag.dropMark?.rowId === row.id ? drag.dropMark.side : null}
                           onSelect={() => select(row)}
                           onRing={isOver => ring(row, isOver)}
                        />
                     ))}
                  </SortableContext>
               ))}
            </div>
            <DragOverlay>
               {activeRow === undefined ? null : (
                  <div className="rounded-md border border-border bg-raised shadow-xl">
                     <TemplateItemFace row={activeRow} isCurrent={false} isRinged={false} />
                  </div>
               )}
            </DragOverlay>
         </DndContext>
      </TypstPanelSection>
   )
}
