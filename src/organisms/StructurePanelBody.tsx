// -- React Imports --
import { useState } from 'react'

// -- Library Imports --
import { DndContext, DragOverlay, closestCenter, type DragEndEvent, type DragStartEvent, useSensor, useSensors, PointerSensor } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { Plus, SquareDashed, GripVertical, ChevronDown } from 'lucide-react'

// -- Type Imports --
import type { Section } from '../types'
import type { ReadOnlyReason } from '../lib/blockClipboard/menuState'

// -- Molecule / Context Imports --
import { SectionItem } from '../molecules/SectionItem'
import { useLang } from '../contexts/LangContext'
import { readOnlyTitle } from '../lib/blockClipboard/menuState'

// #########
// # TYPES #
// #########

interface StructurePanelBodyProps {
   sections:          Section[]
   /** Why the document takes no edit (preview, a recovery copy), or null: the tree turns off every control that writes. */
   readOnly:          ReadOnlyReason | null
   onAddSection:      () => void
   onToggleSec:       (secId: string) => void
   onDuplicateSec:    (secId: string) => void
   onRemoveSec:       (secId: string) => void
   onReorderSections: (oldIndex: number, newIndex: number) => void
   onReorderBlocks:   (secId: string, oldIndex: number, newIndex: number) => void
}

// #############
// # COMPONENT #
// #############

/** The Structure panel's body: the scrollable, drag-reorderable section tree plus the add-section
 *  affordance. Chrome-free, so it renders the same docked or floating. */
export function StructurePanelBody({
   sections, readOnly,
   onAddSection, onToggleSec, onDuplicateSec, onRemoveSec,
   onReorderSections, onReorderBlocks,
}: StructurePanelBodyProps) {
   const { t } = useLang()
   const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
   const [activeSectionId, setActiveSectionId] = useState<string | null>(null)

   function handleDragStart(event: DragStartEvent) {
      setActiveSectionId(String(event.active.id))
   }

   function handleDragEnd(event: DragEndEvent) {
      setActiveSectionId(null)
      const { active, over } = event
      if (!over || active.id === over.id) return
      const oldIndex = sections.findIndex(section => section.id === active.id)
      const newIndex = sections.findIndex(section => section.id === over.id)
      if (oldIndex !== -1 && newIndex !== -1) onReorderSections(oldIndex, newIndex)
   }

   function handleDragCancel() {
      setActiveSectionId(null)
   }

   return (
      <div className="overflow-y-auto flex-1 min-h-0 p-2">
         {sections.length === 0 ? (
            <button
               onClick={onAddSection}
               disabled={readOnly !== null}
               title={readOnly === null ? undefined : readOnlyTitle(readOnly, t)}
               className="w-full flex flex-col items-center gap-2 mt-1 py-5 px-3 rounded-lg border border-dashed border-border hover:bg-hover hover:border-faint text-center cursor-pointer transition-colors select-none disabled:opacity-40 disabled:cursor-default disabled:hover:bg-transparent disabled:hover:border-border"
            >
               <SquareDashed size={20} className="text-faint" />
               <div className="flex flex-col gap-0.5">
                  <span className="text-xs font-medium text-muted">{t.panelNoSections}</span>
                  <span className="text-xs text-muted">{t.panelNoSectionsHint}</span>
               </div>
            </button>
         ) : (
            <DndContext
               sensors={sensors}
               collisionDetection={closestCenter}
               onDragStart={handleDragStart}
               onDragEnd={handleDragEnd}
               onDragCancel={handleDragCancel}
            >
               <SortableContext items={sections.map(section => section.id)} strategy={verticalListSortingStrategy}>
                  {sections.map((section, index) => (
                     <SectionItem
                        key={section.id}
                        section={section}
                        index={index}
                        isLastSection={index === sections.length - 1}
                        readOnly={readOnly}
                        onToggle={()     => onToggleSec(section.id)}
                        onDuplicate={() => onDuplicateSec(section.id)}
                        onRemove={()    => onRemoveSec(section.id)}
                        onReorderBlocks={(oldIndex, newIndex) => onReorderBlocks(section.id, oldIndex, newIndex)}
                     />
                  ))}
               </SortableContext>

               <DragOverlay>
                  {activeSectionId && (() => {
                     const activeSection = sections.find(section => section.id === activeSectionId)
                     return activeSection ? (
                        <div
                           className="flex items-center gap-1 h-8 rounded-md bg-raised border border-border shadow-lg px-0.5 pointer-events-none"
                           style={{ opacity: 0.92 }}
                        >
                           <span className="shrink-0 px-0.5 text-faint">
                              <GripVertical size={16} />
                           </span>
                           <span className="shrink-0 p-0.5 text-faint">
                              <ChevronDown size={12} />
                           </span>
                           <span className="flex-1 min-w-0 truncate text-xs font-medium text-text/80 select-none">
                              {activeSection.title || t.untitledDoc}
                           </span>
                        </div>
                     ) : null
                  })()}
               </DragOverlay>
            </DndContext>
         )}

         {/* Sticky add-section button, shown only when sections exist (the empty-state card handles zero). */}
         {sections.length > 0 && (
            <div className="sticky bottom-0 bg-panel mt-4">
               <button
                  onClick={onAddSection}
                  disabled={readOnly !== null}
                  title={readOnly === null ? undefined : readOnlyTitle(readOnly, t)}
                  className="w-full flex items-center justify-center gap-2 px-2 py-1.5 text-xs font-medium text-muted hover:text-text hover:bg-hover rounded-md border border-dashed border-border hover:border-faint transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default disabled:hover:bg-transparent disabled:hover:text-muted disabled:hover:border-border"
               >
                  <Plus size={13} />
                  {t.addSection}
               </button>
            </div>
         )}
      </div>
   )
}
