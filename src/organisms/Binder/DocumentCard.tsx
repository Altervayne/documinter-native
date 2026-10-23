import { useState } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { BinderDocumentRecord } from '../../types'
import type { BinderViewMode } from '../../lib/appSettings'
import { useLang } from '../../contexts/LangContext'
import { selectedCardClassName, selectedRowClassName } from '../../lib/selectedRow'
import { DocumentCardMeta } from './DocumentCardMeta'
import { DocumentCardPreview } from './DocumentCardPreview'
import { DocumentRowBody } from './DocumentRowBody'
import { BinderContextMenu } from '../../molecules/BinderContextMenu'

interface DocumentCardProps {
   record:           BinderDocumentRecord
   /** A card with a preview, or one list row. */
   layout:           BinderViewMode
   isActive:         boolean   // open in the active tab -> "Currently editing"
   isOpen:           boolean   // open in some tab (active or not) -> "Open"
   isSelected:       boolean
   reorderable:      boolean   // manual sort active, only then do siblings shift to preview a reorder
   onSelect:         () => void
   onOpen:           () => void
   onDuplicate:      () => void
   onDelete:         () => void
   onExportHtml:     () => void
   onExportMarkdown: () => void
   onSaveAsTemplate: () => void
}

/**
 * A document as a card (a scaled preview over its title and dates) or, in the list layout, as one row. Either way the
 * whole thing is grabbable: drag onto a nav folder to move it, or (under manual sort) onto another to reorder. A 5px
 * drag threshold keeps single-click (select) and double-click (open) working.
 */
export function DocumentCard({
   record, layout, isActive, isOpen, isSelected, reorderable, onSelect, onOpen, onDuplicate, onDelete, onExportHtml, onExportMarkdown, onSaveAsTemplate,
}: DocumentCardProps) {
   const { t } = useLang()
   const [menuPosition, setMenuPosition] = useState<{ x: number; y: number } | null>(null)

   const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
      useSortable({ id: `doc:${record.id}` })
   // Apply the sortable position transform only when reordering is live; otherwise (drag-to-folder
   // in a non-manual sort) the dragged card is just hidden and siblings must not shift.
   const style = reorderable
      ? { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0 : 1 }
      : { opacity: isDragging ? 0 : 1 }

   function openMenu(event: React.MouseEvent) {
      event.preventDefault()
      event.stopPropagation()
      setMenuPosition({ x: event.clientX, y: event.clientY })
   }

   const isCards = layout === 'cards'
   const badge = isActive ? t.binderCurrentlyEditing : isOpen ? t.binderOpenTab : null

   // Ring priority: selected (strong) > active (subtle) > open (faint). Active/open also badge.
   const cardOutlineClass = isSelected
      ? 'border-accent-fill ring-2 ring-accent-fill'
      : isActive
         ? 'border-faint ring-2 ring-faint/40'
         : isOpen
            ? 'border-faint/70 ring-1 ring-faint/30'
            : 'border-border hover:border-faint'
   // The open document (current) reads like the selected one; its badge tells them apart.
   const rowStateClass = selectedRowClassName(isSelected || isActive)

   const moreButton = (
      <button
         type="button"
         aria-label="More actions"
         onClick={openMenu}
         onPointerDown={event => event.stopPropagation()}
         className={`p-1 rounded-md text-muted opacity-0 group-hover:opacity-100 hover:bg-hover transition-opacity cursor-pointer ${isCards ? 'absolute bottom-2 right-2' : 'shrink-0'}`}
      >
         <MoreHorizontal size={16} />
      </button>
   )

   return (
      <>
         {isCards ? (
            <div
               ref={setNodeRef}
               style={style}
               {...attributes}
               {...listeners}
               onClick={onSelect}
               onDoubleClick={onOpen}
               onContextMenu={openMenu}
               className={`group relative flex flex-col rounded-lg border bg-raised overflow-hidden cursor-grab active:cursor-grabbing transition-colors select-none ${cardOutlineClass} ${selectedCardClassName(isSelected)}`}
            >
               <DocumentCardPreview
                  meta={record.meta}
                  previewSections={record.previewSections}
                  docTheme={record.docTheme}
                  docAccent={record.docAccent}
               />

               <DocumentCardMeta record={record} />

               {badge !== null && (
                  <div className={`absolute top-2 left-2 z-10 px-2 py-0.5 rounded-md text-[0.6rem] font-mono font-semibold shadow-md ring-1 ${
                     isActive ? 'bg-accent-fill text-on-accent ring-black/20' : 'bg-raised text-muted ring-border'
                  }`}>
                     {badge}
                  </div>
               )}

               {moreButton}
            </div>
         ) : (
            <div
               ref={setNodeRef}
               style={style}
               {...attributes}
               {...listeners}
               onClick={onSelect}
               onDoubleClick={onOpen}
               onContextMenu={openMenu}
               className={`group flex h-[38px] items-center gap-2.5 border-t border-border px-3 text-[13px] text-text first:border-t-0 cursor-grab active:cursor-grabbing transition-colors select-none ${rowStateClass}`}
            >
               <DocumentRowBody record={record} badge={badge} />
               {moreButton}
            </div>
         )}

         {menuPosition && (
            <BinderContextMenu
               x={menuPosition.x}
               y={menuPosition.y}
               onClose={() => setMenuPosition(null)}
               onOpen={onOpen}
               onDuplicate={onDuplicate}
               onDelete={onDelete}
               onExportHtml={onExportHtml}
               onExportMarkdown={onExportMarkdown}
               onSaveAsTemplate={onSaveAsTemplate}
            />
         )}
      </>
   )
}
