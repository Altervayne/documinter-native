// -- React Imports --
import { useState } from 'react'

// -- Type Imports --
import type { Block } from '../types'
import type { ReadOnlyReason } from '../lib/blockClipboard/menuState'

// -- Lib / Util Imports --
import { blkPreview } from '../lib/document'
import { BLOCK_ICONS_MAP } from '../lib/constants'
import { ONE_LINE_LEADING } from '../lib/oneLineText'
import { scrollAndFlash } from '../lib/treeNavigation'

// -- Library Imports --
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../contexts/LangContext'

// -- Component Imports --
import { TreeBlockMenu } from './TreeBlockMenu'

// #########
// # TYPES #
// #########

interface BlockItemProps {
   block: Block
   secId: string
   /** Why the document takes no edit, or null: the block menu turns off every row that writes and the grip does not drag. */
   readOnly: ReadOnlyReason | null
}

// #############
// # COMPONENT #
// #############

export function BlockItem({ block, secId, readOnly }: BlockItemProps) {
   const { t } = useLang()
   const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: block.id, disabled: readOnly !== null })
   const style    = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }
   const TypeIcon = BLOCK_ICONS_MAP[block.type]

   const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null)

   function handleClick() {
      scrollAndFlash(`[data-block-id="${block.id}"]`, 'nearest')
   }

   function handleContextMenu(event: React.MouseEvent) {
      event.preventDefault()
      setContextMenuPos({ x: event.clientX, y: event.clientY })
   }

   return (
      <>
         <div
            ref={setNodeRef} style={style} {...attributes}
            className="group flex items-center gap-1.5 pl-1 h-7 rounded-md text-xs text-muted hover:bg-hover hover:text-text transition-colors cursor-pointer"
            onClick={handleClick}
            onContextMenu={handleContextMenu}
         >
            <span
               {...listeners}
               className="text-faint group-hover:text-muted cursor-grab shrink-0 transition-colors"
               title={t.dragToReorder}
               onClick={event => event.stopPropagation()}
            >
               <GripVertical size={16} />
            </span>

            <span className="text-faint group-hover:text-muted shrink-0 transition-colors">
               {TypeIcon && <TypeIcon size={12} />}
            </span>

            <span className={`flex-1 min-w-0 truncate text-xs ${ONE_LINE_LEADING}`}>
               {blkPreview(block)}
            </span>
         </div>

         {contextMenuPos && (
            <TreeBlockMenu
               secId={secId}
               blockId={block.id}
               position={contextMenuPos}
               readOnly={readOnly}
               onClose={() => setContextMenuPos(null)}
            />
         )}
      </>
   )
}
