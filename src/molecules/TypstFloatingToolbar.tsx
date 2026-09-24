// -- React Imports --
import type { PointerEvent, ReactNode } from 'react'

// -- Icon Imports --
import { ArrowUp, ArrowDown, Code, Copy, Pencil, Trash2, AlignLeft, AlignCenter, AlignRight, GripVertical } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// #########
// # TYPES #
// #########

/** The toolbar's edit button: the node's editor window, "Edit source" for raw Typst. */
export interface ToolbarEditAction {
   variant: 'edit' | 'source'
   onEdit:  () => void
}

interface TypstFloatingToolbarProps {
   onMoveUp:    () => void
   onMoveDown:  () => void
   onDuplicate: () => void
   onDelete:    () => void
   /** Absent for a node with no editor window (a grid, a page break). */
   edit?:       ToolbarEditAction
   /** An image leaf's alignment, with its setter; absent for any other node. */
   imageAlign?: { value: 'left' | 'center' | 'right'; onChange: (align: 'left' | 'center' | 'right') => void }
   /** Pointer handlers for the drag grip that reorders the node among its siblings. */
   reorder: {
      onPointerDown: (event: PointerEvent) => void
      onPointerMove: (event: PointerEvent) => void
      onPointerUp:   (event: PointerEvent) => void
   }
}

// #############
// # COMPONENT #
// #############

/** The contextual toolbar that floats above the selected node: a drag grip to reorder, move up/down, the edit
 *  window, (for an image) alignment, duplicate and delete. Actions run against the live model through node
 *  operations, so the render recompiles a beat later and the selection ring lands on the node's new
 *  position. */
export function TypstFloatingToolbar({ onMoveUp, onMoveDown, onDuplicate, onDelete, edit, imageAlign, reorder }: TypstFloatingToolbarProps) {
   const { t } = useLang()

   return (
      <div
         onClick={event => event.stopPropagation()}
         onDoubleClick={event => event.stopPropagation()}
         className="flex items-center gap-0.5 rounded-lg border border-border bg-raised px-1 py-1 shadow-xl"
      >
         <div
            onPointerDown={reorder.onPointerDown}
            onPointerMove={reorder.onPointerMove}
            onPointerUp={reorder.onPointerUp}
            title={t.typstCanvasDrag}
            aria-label={t.typstCanvasDrag}
            className="flex h-7 w-5 cursor-grab items-center justify-center rounded-md text-muted/70 transition-colors hover:bg-accent/10 hover:text-accent active:cursor-grabbing"
         >
            <GripVertical size={14} />
         </div>
         <span className="mx-0.5 h-4 w-px bg-border" />
         <ToolbarButton icon={<ArrowUp size={14} />}   label={t.typstCanvasMoveUp}   onClick={onMoveUp} />
         <ToolbarButton icon={<ArrowDown size={14} />} label={t.typstCanvasMoveDown} onClick={onMoveDown} />
         {edit !== undefined && (
            <>
               <span className="mx-0.5 h-4 w-px bg-border" />
               <ToolbarButton
                  icon={edit.variant === 'source' ? <Code size={14} /> : <Pencil size={14} />}
                  label={edit.variant === 'source' ? t.typstCanvasEditSource : t.typstCanvasEdit}
                  onClick={edit.onEdit}
               />
            </>
         )}
         {imageAlign !== undefined && (
            <>
               <span className="mx-0.5 h-4 w-px bg-border" />
               <ToolbarButton icon={<AlignLeft size={14} />}   label={t.typstCanvasAlignLeft}   active={imageAlign.value === 'left'}   onClick={() => imageAlign.onChange('left')} />
               <ToolbarButton icon={<AlignCenter size={14} />} label={t.typstCanvasAlignCenter} active={imageAlign.value === 'center'} onClick={() => imageAlign.onChange('center')} />
               <ToolbarButton icon={<AlignRight size={14} />}  label={t.typstCanvasAlignRight}  active={imageAlign.value === 'right'}  onClick={() => imageAlign.onChange('right')} />
            </>
         )}
         <span className="mx-0.5 h-4 w-px bg-border" />
         <ToolbarButton icon={<Copy size={14} />}   label={t.typstCanvasDuplicate} onClick={onDuplicate} />
         <ToolbarButton icon={<Trash2 size={14} />} label={t.typstCanvasDelete}    danger onClick={onDelete} />
      </div>
   )
}

interface ToolbarButtonProps {
   icon:    ReactNode
   label:   string
   onClick: () => void
   active?: boolean
   danger?: boolean
}

function ToolbarButton({ icon, label, onClick, active = false, danger = false }: ToolbarButtonProps) {
   const tone = danger
      ? 'text-muted hover:text-red hover:bg-red/10'
      : active
         ? 'text-accent bg-accent/12'
         : 'text-muted hover:text-accent hover:bg-accent/10'
   return (
      <button
         type="button"
         onClick={onClick}
         title={label}
         aria-label={label}
         className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer ${tone}`}
      >
         {icon}
      </button>
   )
}
