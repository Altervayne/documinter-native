/*
 * One row of the Template items list. A page item is sortable by its grip: its row stays where it is while it is
 * dragged and a drop line marks the edge it will land on. A flow item's row is fixed and carries its reason.
 */

// -- Icon Imports --
import { GripVertical } from 'lucide-react'

// -- DnD Imports --
import { useSortable } from '@dnd-kit/sortable'

// -- Type Imports --
import type { TemplateItemRow as Row } from '../../lib/typst/templateItemRows'

// -- Lib / Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { TemplateItemFace } from './TemplateItemFace'

// #########
// # TYPES #
// #########

interface TemplateItemRowProps {
   row:       Row
   isCurrent: boolean
   isRinged:  boolean
   /** The edge of this row the dragged row would land on, null when it would not land here. */
   dropSide:  'before' | 'after' | null
   onSelect:  () => void
   onRing:    (isOver: boolean) => void
}

// #############
// # COMPONENT #
// #############

function DropLine() {
   return (
      <div
         data-template-drop-line=""
         className="relative mx-1 -my-px h-0.5 rounded-sm bg-accent-fill before:absolute before:-top-0.5 before:-left-[3px] before:size-1.5 before:rounded-full before:bg-accent-fill before:content-['']"
      />
   )
}

function SortableRow({ row, isCurrent, isRinged, dropSide, onSelect, onRing }: TemplateItemRowProps) {
   const { t } = useLang()
   const { setNodeRef, setActivatorNodeRef, attributes, listeners, isDragging } = useSortable({ id: row.id })
   return (
      <>
         {dropSide === 'before' && <DropLine />}
         <TemplateItemFace
            row={row}
            isCurrent={isCurrent}
            isRinged={isRinged}
            isDragging={isDragging}
            grip={(
               <span
                  ref={setActivatorNodeRef}
                  {...attributes}
                  {...listeners}
                  title={t.typstTemplateItemsReorder}
                  aria-label={t.typstTemplateItemsReorder}
                  className="flex shrink-0 cursor-grab touch-none text-faint hover:text-muted"
               >
                  <GripVertical size={12} />
               </span>
            )}
            rowRef={setNodeRef}
            onSelect={onSelect}
            onRing={onRing}
         />
         {dropSide === 'after' && <DropLine />}
      </>
   )
}

export function TemplateItemRow(props: TemplateItemRowProps) {
   if (props.row.isFlow) return <TemplateItemFace row={props.row} isCurrent={props.isCurrent} isRinged={props.isRinged} onSelect={props.onSelect} onRing={props.onRing} />
   return <SortableRow {...props} />
}
