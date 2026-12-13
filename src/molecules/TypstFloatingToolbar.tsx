// -- React Imports --
import type { PointerEvent, ReactNode } from 'react'

// -- Icon Imports --
import { Anchor, ArrowUp, ArrowDown, Code, Copy, Lock, LockOpen, Pencil, Pin, Ratio, TextCursor, Trash2, AlignLeft, AlignCenter, AlignRight, GripVertical } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// #########
// # TYPES #
// #########

/** The toolbar's lead button: Edit text for text typed on the page, else the node's editor window (an image's, "Edit
 *  source" for raw Typst). */
export interface ToolbarEditAction {
   variant: 'text' | 'image' | 'edit' | 'source'
   onEdit:  () => void
}

/** A placed item's Position button: where it lives now (on the page, or moving with the text), and the switch. */
export interface ToolbarPositionAction {
   isOnPage: boolean
   title:    string
   onToggle: () => void
}

/** An image frame's Fit frame to image: `refusal` says why it does nothing, and disables it, or is null. */
export interface ToolbarFitFrameAction {
   refusal: string | null
   onFit:   () => void
}

/** A page template item's lock: shown as locked or open, and a click steps to the next lock. */
export interface ToolbarLockAction {
   isLocked: boolean
   title:    string
   onCycle:  () => void
}

interface TypstFloatingToolbarProps {
   /** Absent for a placed item, which moves on the page, not among its siblings. */
   onMoveUp?:   () => void
   onMoveDown?: () => void
   onDuplicate: () => void
   onDelete:    () => void
   /** Absent for a node with no editor window (a grid, a page break). */
   edit?:       ToolbarEditAction
   /** A placed item's Position switch, first on the toolbar. */
   position?:   ToolbarPositionAction
   /** A page template item's lock, in template mode. */
   lock?:       ToolbarLockAction
   /** An image frame's Fit frame to image, right after its Position switch. */
   fitFrame?:   ToolbarFitFrameAction
   /** An image leaf's alignment, with its setter; absent for any other node. */
   imageAlign?: { value: 'left' | 'center' | 'right'; onChange: (align: 'left' | 'center' | 'right') => void }
   /** Pointer handlers for the drag grip that moves the node: within its list, into a grid cell or a placed item's
    *  body, or out of one; absent for a placed item. */
   reorder?: {
      onPointerDown: (event: PointerEvent) => void
      onPointerMove: (event: PointerEvent) => void
      onPointerUp:   (event: PointerEvent) => void
   }
}

// #############
// # COMPONENT #
// #############

/** The contextual toolbar that floats above the selected node: a drag grip to move it, the lead button (Edit text,
 *  or the editor window), move up/down (neither for a placed item, which is dragged on the page, and shows its
 *  Position switch instead, then for an image frame Fit frame to image), (for an image) alignment, (for a page
 *  template item) its lock, duplicate and delete.
 *  Actions run against the live model through node operations, so the render recompiles a beat later and the
 *  selection ring lands on the node's new position. */
export function TypstFloatingToolbar({ onMoveUp, onMoveDown, onDuplicate, onDelete, edit, position, lock, fitFrame, imageAlign, reorder }: TypstFloatingToolbarProps) {
   const { t } = useLang()
   const hasLeadingTools = reorder !== undefined || onMoveUp !== undefined || onMoveDown !== undefined || edit !== undefined
      || imageAlign !== undefined || position !== undefined || lock !== undefined || fitFrame !== undefined

   return (
      <div
         onClick={event => event.stopPropagation()}
         onDoubleClick={event => event.stopPropagation()}
         className="flex items-center gap-0.5 rounded-lg border border-border bg-raised px-1 py-1 shadow-xl"
      >
         {reorder !== undefined && (
            <>
               <div
                  onPointerDown={reorder.onPointerDown}
                  onPointerMove={reorder.onPointerMove}
                  onPointerUp={reorder.onPointerUp}
                  title={t.typstCanvasDrag}
                  aria-label={t.typstCanvasDrag}
                  className="flex h-7 w-5 cursor-grab items-center justify-center rounded-md text-faint transition-colors hover:bg-hover hover:text-text active:cursor-grabbing"
               >
                  <GripVertical size={14} />
               </div>
               <span className="mx-0.5 h-4 w-px bg-border" />
            </>
         )}
         {edit !== undefined && (
            <>
               <EditButton edit={edit} />
               {(position !== undefined || fitFrame !== undefined || onMoveUp !== undefined || onMoveDown !== undefined) && <span className="mx-0.5 h-4 w-px bg-border" />}
            </>
         )}
         {position !== undefined && (
            <ToolbarButton icon={position.isOnPage ? <Pin size={14} /> : <Anchor size={14} />} label={position.title} active onClick={position.onToggle} />
         )}
         {fitFrame !== undefined && (
            <>
               <span className="mx-0.5 h-4 w-px bg-border" />
               <ToolbarButton
                  icon={<Ratio size={14} />}
                  label={t.typstImageFitFrame}
                  title={fitFrame.refusal === null ? t.typstImageFitFrame : `${t.typstImageFitFrame}. ${fitFrame.refusal}`}
                  disabled={fitFrame.refusal !== null}
                  onClick={fitFrame.onFit}
               />
            </>
         )}
         {onMoveUp !== undefined && <ToolbarButton icon={<ArrowUp size={14} />} label={t.typstCanvasMoveUp} onClick={onMoveUp} />}
         {onMoveDown !== undefined && <ToolbarButton icon={<ArrowDown size={14} />} label={t.typstCanvasMoveDown} onClick={onMoveDown} />}
         {imageAlign !== undefined && (
            <>
               <span className="mx-0.5 h-4 w-px bg-border" />
               <ToolbarButton icon={<AlignLeft size={14} />}   label={t.typstCanvasAlignLeft}   active={imageAlign.value === 'left'}   onClick={() => imageAlign.onChange('left')} />
               <ToolbarButton icon={<AlignCenter size={14} />} label={t.typstCanvasAlignCenter} active={imageAlign.value === 'center'} onClick={() => imageAlign.onChange('center')} />
               <ToolbarButton icon={<AlignRight size={14} />}  label={t.typstCanvasAlignRight}  active={imageAlign.value === 'right'}  onClick={() => imageAlign.onChange('right')} />
            </>
         )}
         {lock !== undefined && (
            <>
               <span className="mx-0.5 h-4 w-px bg-border" />
               <ToolbarButton icon={lock.isLocked ? <Lock size={14} /> : <LockOpen size={14} />} label={lock.title} active={lock.isLocked} onClick={lock.onCycle} />
            </>
         )}
         {hasLeadingTools && <span className="mx-0.5 h-4 w-px bg-border" />}
         <ToolbarButton icon={<Copy size={14} />}   label={t.typstCanvasDuplicate} onClick={onDuplicate} />
         <ToolbarButton icon={<Trash2 size={14} />} label={t.typstCanvasDelete}    danger onClick={onDelete} />
      </div>
   )
}

/** The lead button, as its variant reads. */
function EditButton({ edit }: { edit: ToolbarEditAction }) {
   const { t } = useLang()
   switch (edit.variant) {
      case 'text':   return <ToolbarButton icon={<TextCursor size={14} />} label={t.typstEditText} title={t.typstEditTextTitle} onClick={edit.onEdit} />
      case 'image':  return <ToolbarButton icon={<Pencil size={14} />} label={t.typstCanvasEdit} title={t.typstEditImageTitle} onClick={edit.onEdit} />
      case 'source': return <ToolbarButton icon={<Code size={14} />} label={t.typstCanvasEditSource} onClick={edit.onEdit} />
      case 'edit':   return <ToolbarButton icon={<Pencil size={14} />} label={t.typstCanvasEdit} onClick={edit.onEdit} />
   }
}

interface ToolbarButtonProps {
   icon:      ReactNode
   label:     string
   onClick:   () => void
   active?:   boolean
   danger?:   boolean
   /** The tooltip, when it says more than the label (a disabled button's reason). */
   title?:    string
   disabled?: boolean
}

export function ToolbarButton({ icon, label, onClick, active = false, danger = false, title, disabled = false }: ToolbarButtonProps) {
   const tone = disabled
      ? 'text-faint cursor-default'
      : danger
         ? 'text-muted hover:text-red hover:bg-red/10 cursor-pointer'
         : active
            ? 'text-accent-text bg-accent-fill/14 cursor-pointer'
            : 'text-muted hover:text-text hover:bg-hover cursor-pointer'
   return (
      <button
         type="button"
         onClick={onClick}
         title={title ?? label}
         aria-label={label}
         disabled={disabled}
         className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors ${tone}`}
      >
         {icon}
      </button>
   )
}
