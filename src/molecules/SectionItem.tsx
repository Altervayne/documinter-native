// -- React Imports --
import { useRef, useState } from 'react'
import type React from 'react'

// -- Type Imports --
import type { Block, BlockType, Section } from '../types'
import type { ReadOnlyReason } from '../lib/blockClipboard/menuState'

// -- Lib / Util Imports --
import { scrollAndFlash } from '../lib/treeNavigation'
import { readOnlyTitle } from '../lib/blockClipboard/menuState'

// -- Library Imports --
import { BlockItem } from './BlockItem'
import { BlockTypePicker } from './BlockTypePicker'
import { SectionMenu } from './SectionMenu'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { DndContext, closestCenter, type DragEndEvent, useSensor, useSensors, PointerSensor } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { GripVertical, Copy, Trash2, ChevronRight, ChevronDown, Plus } from 'lucide-react'

// -- Context / Hook Imports --
import { useDocumentMutations } from '../contexts/DocumentMutationsContext'
import { useLang } from '../contexts/LangContext'

// #########
// # TYPES #
// #########

interface SectionItemProps {
   section:         Section
   /** Drives Insert above/below targets and the Move up/down disabled state. */
   index:           number
   /** Disables the menu's Move down. */
   isLastSection:   boolean
   /** Why the document takes no edit, or null: the menus, the header buttons and the grips turn off. */
   readOnly:        ReadOnlyReason | null
   onToggle:        () => void
   onDuplicate:     () => void
   onRemove:        () => void
   onReorderBlocks: (oldIdx: number, newIdx: number) => void
}

// #############
// # COMPONENT #
// #############

export function SectionItem({
   section,
   index,
   isLastSection,
   readOnly,
   onToggle,
   onDuplicate,
   onRemove,
   onReorderBlocks,
}: SectionItemProps) {
   const { t }   = useLang()
   const ctx     = useDocumentMutations()
   const [pickerOpen, setPickerOpen] = useState(false)
   const [pickerAnchorRect, setPickerAnchorRect] = useState<DOMRect | null>(null)
   const [sectionMenu, setSectionMenu] = useState<{ x: number; y: number } | null>(null)
   const addBlockButtonRef = useRef<HTMLButtonElement>(null)

   const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: section.id, disabled: readOnly !== null })
   const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }

   const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

   function handleDragEnd(event: DragEndEvent) {
      const { active, over } = event
      if (!over || active.id === over.id) return
      const oldIdx = section.blocks.findIndex(block => block.id === active.id)
      const newIdx = section.blocks.findIndex(block => block.id === over.id)
      if (oldIdx !== -1 && newIdx !== -1) onReorderBlocks(oldIdx, newIdx)
   }

   function handleTitleClick() {
      scrollAndFlash(`[data-section-id="${section.id}"]`, 'start')
   }

   // ==== Panel context menu (section header right-click) ====
   function handleSectionContextMenu(event: React.MouseEvent) {
      event.preventDefault()
      setSectionMenu({ x: event.clientX, y: event.clientY })
   }

   return (
      <div
         ref={setNodeRef} style={style} {...attributes}
         className="group/section"
      >
         <div
            className="flex items-center gap-1 h-8 mb-1 rounded-md hover:bg-hover transition-colors group/header"
            onContextMenu={handleSectionContextMenu}
         >

            <span
               {...listeners}
               className="shrink-0 px-0.5 text-faint group-hover/header:text-muted cursor-grab transition-colors"
               title={t.dragToReorder}
               onClick={event => event.stopPropagation()}
            >
               <GripVertical size={16} />
            </span>

            <button
               onClick={(event) => { event.stopPropagation(); onToggle() }}
               className="shrink-0 p-0.5 text-faint hover:text-muted transition-colors cursor-pointer"
               title={section.collapsed ? t.emptySection : t.structure}
            >
               {section.collapsed
                  ? <ChevronRight size={12} />
                  : <ChevronDown size={12} />
               }
            </button>

            {/* Click scrolls to the section on the canvas. */}
            <span
               className={`flex-1 min-w-0 truncate text-xs font-medium cursor-pointer select-none
                  ${section.title ? 'text-text/80' : 'text-faint italic'}`}
               onClick={handleTitleClick}
               title={section.title || t.noSections}
            >
               {section.title || t.untitledDoc}
            </span>

            <div className="flex items-center gap-0.5 shrink-0 pr-1 transition-opacity opacity-0 pointer-events-none group-hover/section:opacity-100 group-hover/section:pointer-events-auto">
               <button
                  ref={addBlockButtonRef}
                  onClick={() => {
                     setPickerAnchorRect(addBlockButtonRef.current?.getBoundingClientRect() ?? null)
                     setPickerOpen(true)
                  }}
                  title={readOnly === null ? t.addBlock : readOnlyTitle(readOnly, t)}
                  disabled={readOnly !== null}
                  className="p-1 text-muted hover:text-text rounded transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default disabled:hover:text-muted"
               >
                  <Plus size={11} />
               </button>
               <button
                  onClick={onDuplicate}
                  title={readOnly === null ? t.duplicateSection : readOnlyTitle(readOnly, t)}
                  disabled={readOnly !== null}
                  className="p-1 text-muted hover:text-text rounded transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default disabled:hover:text-muted"
               >
                  <Copy size={11} />
               </button>
               <button
                  onClick={onRemove}
                  title={readOnly === null ? t.deleteSection : readOnlyTitle(readOnly, t)}
                  disabled={readOnly !== null}
                  className="p-1 text-muted hover:text-red-500 rounded transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default disabled:hover:text-muted"
               >
                  <Trash2 size={11} />
               </button>
            </div>
         </div>

         {sectionMenu && (
            <SectionMenu
               section={section}
               index={index}
               isLastSection={isLastSection}
               position={sectionMenu}
               readOnly={readOnly}
               onToggle={onToggle}
               onDuplicate={onDuplicate}
               onRemove={onRemove}
               onClose={() => setSectionMenu(null)}
            />
         )}

         {!section.collapsed && (
            <div className="ml-5 flex flex-col">
               {section.blocks.length === 0 ? (
                  <button
                     onClick={(event) => {
                        setPickerAnchorRect(event.currentTarget.getBoundingClientRect())
                        setPickerOpen(true)
                     }}
                     disabled={readOnly !== null}
                     title={readOnly === null ? undefined : readOnlyTitle(readOnly, t)}
                     className="h-7 w-full flex items-center gap-1.5 pl-2 rounded-md border border-dashed border-border text-xs text-muted hover:text-text hover:bg-hover hover:border-faint transition-colors cursor-pointer select-none disabled:opacity-40 disabled:cursor-default disabled:hover:bg-transparent disabled:hover:text-muted disabled:hover:border-border"
                  >
                     <Plus size={10} className="shrink-0" />
                     {t.panelEmptyBlocks}
                  </button>
               ) : (
                  <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                     <SortableContext items={section.blocks.map(block => block.id)} strategy={verticalListSortingStrategy}>
                        {section.blocks.map((block: Block) => (
                           <BlockItem key={block.id} block={block} secId={section.id} readOnly={readOnly} />
                        ))}
                     </SortableContext>
                  </DndContext>
               )}
            </div>
         )}

         {pickerOpen && (
            <BlockTypePicker
               anchorRect={pickerAnchorRect ?? new DOMRect(0, 0, 0, 0)}
               onSelect={(type: BlockType) => {
                  ctx.addBlock(section.id, type)
                  setPickerOpen(false)
               }}
               onClose={() => setPickerOpen(false)}
            />
         )}
      </div>
   )
}
