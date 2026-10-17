// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- DnD Imports --
import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors, closestCenter, type DragEndEvent, type DragStartEvent, type Modifier } from '@dnd-kit/core'
import { SortableContext, horizontalListSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

// -- Icon Imports --
import { X, ChevronLeft, ChevronRight, Database, History, Plus } from 'lucide-react'

// -- Type Imports --
import type { DocMeta, OpenDocument } from '../types'

// -- Lib Imports --
import { isEmptyDocument } from '../lib/document'
import { fillShown } from '../lib/errors'
import { valueFieldCount } from '../lib/typst/press/dataPanelRows'

// -- Molecule Imports --
import { TabContextMenu } from '../molecules/TabContextMenu'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useRecovery } from '../contexts/RecoveryContext'

// Keep the dragged overlay gliding along the rail (horizontal only); a tab never moves vertically.
const RAIL_MODIFIERS: Modifier[] = [({ transform }) => ({ ...transform, y: 0 })]

// The strip is the band. An inactive tab is a dull neutral chip a step short of the strip's bottom edge; the
// active tab takes the surface right under the strip and sits on its edge, so it joins the content it shows.
// The join is the indicator: no accent line, which would merge with a colored band.
function tabChipClassName(isActive: boolean): string {
   return [
      'flex items-center pl-3 pr-1.5 gap-1.5 shrink-0 max-w-[14rem] rounded-t-md cursor-pointer transition-colors touch-none',
      isActive ? 'h-8 bg-tab-active' : 'h-7 mb-px bg-tab-idle hover:bg-tab-idle-hover',
   ].join(' ')
}

// #########################
// # TABCHIPCONTENT (VISUAL)
// #########################

interface TabChipContentProps {
   openDocument:   OpenDocument
   isActive:       boolean
   isEditing:      boolean
   titleDraft:     string
   placeholder:    string
   editAriaLabel:  string
   closeAriaLabel: string
   inputRef:       React.RefObject<HTMLInputElement | null>
   onClose:        () => void
   onDraftChange:  (value: string) => void
   onTitleBlur:    () => void
   onTitleKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void
   /** A recovery copy waits for this tab's document. */
   holdsCopy?:     boolean
   /** The tab shows a recovery copy, read only: the title of the document copied. */
   copyOf?:        string
}

/** The inner chip visual (title / edit input, dirty dot, close x). Shared by the sortable row and the
 *  drag-overlay clone so the dragged tab looks identical without duplicating markup. */
function TabChipContent({
   openDocument, isActive, isEditing, titleDraft, placeholder, editAriaLabel, closeAriaLabel,
   inputRef, onClose, onDraftChange, onTitleBlur, onTitleKeyDown, holdsCopy = false, copyOf,
}: TabChipContentProps) {
   const { t } = useLang()
   const isCopy  = copyOf !== undefined
   const isDirty = openDocument.saveStatus !== 'clean'
   // A scratch tab with real content was never saved (no record, no autosave): flag its dot red, the
   // header's "Never saved" danger colour. A pristine blank scratch tab shows no dot, like a clean tab. A tab
   // showing a recovery copy is never saved by design and shows none.
   const neverSaved = !isCopy && openDocument.documentId === null && !isEmptyDocument(openDocument)
   const title      = isCopy ? fillShown(t.recoveryCopyTabTitle, { title: copyOf || placeholder }) : openDocument.meta.title || placeholder
   // A Typst document filled from data says so on its tab: the pill gains the data glyph.
   const dataFieldCount = openDocument.kind === 'typst' ? valueFieldCount(openDocument.typst.press?.fields ?? []) : 0

   return (
      <>
         {/* A Typst identity pill; Documint tabs stay unbadged to keep the strip quiet (Typst is the
             distinguishing case). Reuses the new-document dialog's kind label. */}
         {openDocument.kind === 'typst' && (
            <span
               title={dataFieldCount > 0 ? t.typstPillDataTitle.replace('{count}', String(dataFieldCount)) : undefined}
               className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[0.6rem] font-semibold leading-none border ${isActive
                  ? 'border-border bg-control text-muted'
                  : 'border-[color-mix(in_srgb,var(--color-tab-idle-text)_35%,transparent)] bg-transparent text-tab-idle-text'}`}
            >
               {t.newDocKindTypst}
               {dataFieldCount > 0 && <Database size={10} className="shrink-0" />}
            </span>
         )}

         {isEditing ? (
            <input
               ref={inputRef}
               type="text"
               aria-label={editAriaLabel}
               value={titleDraft}
               onChange={event => onDraftChange(event.target.value)}
               onBlur={onTitleBlur}
               onKeyDown={onTitleKeyDown}
               onClick={event => event.stopPropagation()}
               onPointerDown={event => event.stopPropagation()}   // don't start a drag from the input
               className="font-mono text-sm bg-transparent border-0 border-b border-accent-fill outline-none w-40 text-text"
            />
         ) : (
            <span className={`font-mono text-sm truncate select-none transition-colors ${isActive ? 'text-text font-semibold' : 'text-tab-idle-text'}`}>
               {title}
            </span>
         )}

         {neverSaved
            ? <span className="shrink-0 w-1.5 h-1.5 rounded-full bg-red" />
            : isDirty && <span className="shrink-0 w-1.5 h-1.5 rounded-full bg-yellow" />}

         {holdsCopy && (
            <span title={t.recoveryTabMark} className={`shrink-0 inline-flex ${isActive ? 'text-muted' : 'text-tab-idle-text'}`}>
               <History size={12} />
            </span>
         )}

         <button
            type="button"
            aria-label={closeAriaLabel}
            onClick={event => { event.stopPropagation(); onClose() }}
            onPointerDown={event => event.stopPropagation()}   // don't start a drag from the close button
            className={`shrink-0 grid place-items-center w-4 h-4 rounded transition-colors hover:text-text ${isActive ? 'text-faint hover:bg-hover' : 'text-tab-idle-text'}`}
         >
            <X size={12} />
         </button>
      </>
   )
}

// #########################
// # TABCHIP (SORTABLE ROW)
// #########################

interface TabChipProps extends TabChipContentProps {
   onChipClick:       () => void
   onChipDoubleClick: () => void
   onChipContextMenu: (event: React.MouseEvent) => void
}

function TabChip({ onChipClick, onChipDoubleClick, onChipContextMenu, ...contentProps }: TabChipProps) {
   const { t } = useLang()
   const { openDocument, isActive, placeholder, copyOf } = contentProps
   // A 5px drag threshold (the shared PointerSensor) keeps a plain click landing as activate.
   const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: openDocument.tabKey })

   return (
      <div
         ref={setNodeRef}
         style={{
            // While dragging, the overlay clone represents this tab: hide the original and drop its
            // pointer-following transform (the strategy still shifts the OTHER chips to open the gap),
            // keeping the dragged tab out of the strip's clip and the bar at a fixed size.
            transform: isDragging ? undefined : CSS.Transform.toString(transform),
            transition,
            opacity: isDragging ? 0 : 1,
         }}
         {...attributes}
         {...listeners}
         onClick={onChipClick}
         onDoubleClick={onChipDoubleClick}
         onContextMenu={onChipContextMenu}
         title={copyOf !== undefined ? fillShown(t.recoveryCopyTabTitle, { title: copyOf || placeholder }) : openDocument.meta.title || placeholder}
         className={tabChipClassName(isActive)}
      >
         <TabChipContent {...contentProps} />
      </div>
   )
}

// #####################
// # DOCUMENTTITLEBAR  #
// #####################

interface DocumentTitleBarProps {
   openDocuments:  OpenDocument[]
   /** Null with no tab open. */
   activeTabKey:   string | null
   onActivateTab:  (tabKey: string) => void
   onCloseTab:     (tabKey: string) => void
   onReorderTabs:  (fromIndex: number, toIndex: number) => void
   onDuplicateTab: (tabKey: string) => void
   onMetaChange:   (patch: Partial<DocMeta>) => void
   /** The New tab button: the New document dialog. */
   onNewDocument:  () => void
}

/** The tab strip (second bar, document mode). One chip per open document: single-click activates,
 *  double-click renames inline (committed through onMetaChange onto the active tab's meta.title),
 *  right-click for Duplicate / Rename / Close. Each chip carries a dirty dot + close (x); the strip is
 *  drag-reorderable via a DragOverlay clone that never changes the active tab or resizes the bar. The
 *  New tab button ends the strip; the strip may hold no tab at all. */
export function DocumentTitleBar({ openDocuments, activeTabKey, onActivateTab, onCloseTab, onReorderTabs, onDuplicateTab, onMetaChange, onNewDocument }: DocumentTitleBarProps) {
   const { t } = useLang()
   const recovery = useRecovery()
   // The tab being title-edited (null = none). Tracking the tabKey, not a boolean, means a tab switch
   // or closing the edited tab implicitly ends editing (the input renders only while it matches the
   // active tab), so no reset-on-switch effect is needed.
   const [editingTabKey, setEditingTabKey] = useState<string | null>(null)
   const [titleDraft,    setTitleDraft]    = useState('')
   // The tab being dragged + its captured width, so the overlay clone matches the original.
   const [draggedTabKey, setDraggedTabKey] = useState<string | null>(null)
   const [dragWidth,     setDragWidth]     = useState<number | null>(null)
   const [contextMenu, setContextMenu] = useState<{ tabKey: string; x: number; y: number } | null>(null)
   const titleInputRef       = useRef<HTMLInputElement>(null)
   const suppressNextBlurRef = useRef(false)
   // The horizontally-scrolling element; its overflow state drives the scroll arrows.
   const scrollContainerRef = useRef<HTMLDivElement>(null)
   const [canScrollLeft,  setCanScrollLeft]  = useState(false)
   const [canScrollRight, setCanScrollRight] = useState(false)

   const activeDocument = openDocuments.find(document => document.tabKey === activeTabKey)
   const activeTitle    = activeDocument?.meta.title ?? ''
   const draggedTab     = draggedTabKey !== null ? openDocuments.find(document => document.tabKey === draggedTabKey) : undefined

   const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

   // Select all text once the input mounts.
   useEffect(() => { if (editingTabKey !== null) titleInputRef.current?.select() }, [editingTabKey])

   // Track horizontal overflow so the arrows show only when there's somewhere to scroll (1px tolerance
   // absorbs sub-pixel rounding). Re-run on openDocuments because opening / closing / reordering tabs
   // changes scrollWidth, which a ResizeObserver on the fixed-width container wouldn't catch.
   useEffect(() => {
      const container = scrollContainerRef.current
      if (!container) return
      function recompute() {
         const element = scrollContainerRef.current
         if (!element) return
         setCanScrollLeft(element.scrollLeft > 0)
         setCanScrollRight(element.scrollLeft < element.scrollWidth - element.clientWidth - 1)
      }
      recompute()
      container.addEventListener('scroll', recompute, { passive: true })
      const resizeObserver = new ResizeObserver(recompute)
      resizeObserver.observe(container)
      return () => {
         container.removeEventListener('scroll', recompute)
         resizeObserver.disconnect()
      }
   }, [openDocuments])

   // A vertical wheel scrolls the strip horizontally when it overflows. Attached non-passive (React's
   // onWheel is passive, so preventDefault would be ignored) and only hijacked on overflow.
   useEffect(() => {
      const container = scrollContainerRef.current
      if (!container) return
      function handleWheel(event: WheelEvent) {
         const element = scrollContainerRef.current
         if (!element || element.scrollWidth <= element.clientWidth || event.deltaY === 0) return
         event.preventDefault()
         element.scrollLeft += event.deltaY
      }
      container.addEventListener('wheel', handleWheel, { passive: false })
      return () => container.removeEventListener('wheel', handleWheel)
   }, [])

   function scrollByChunk(direction: -1 | 1) {
      const container = scrollContainerRef.current
      if (!container) return
      container.scrollBy({ left: direction * container.clientWidth * 0.8, behavior: 'smooth' })
   }

   const hasOverflow = canScrollLeft || canScrollRight

   // Single click: activate an inactive tab; the active tab is a no-op (renaming is double-click).
   function handleTabClick(tabKey: string) {
      if (tabKey !== activeTabKey) onActivateTab(tabKey)
   }

   // Enter inline title-edit (double-click or context-menu Rename). Activates the tab first if needed;
   // editing renders only once it's active.
   function startEditing(tabKey: string) {
      // A tab showing a recovery copy is read only.
      if (recovery?.copyTabTitles.has(tabKey)) return
      if (tabKey !== activeTabKey) onActivateTab(tabKey)
      const target = openDocuments.find(openDocument => openDocument.tabKey === tabKey)
      setTitleDraft(target?.meta.title ?? '')
      setEditingTabKey(tabKey)
   }

   function handleChipContextMenu(tabKey: string, event: React.MouseEvent) {
      event.preventDefault()
      setContextMenu({ tabKey, x: event.clientX, y: event.clientY })
   }

   function commitTitle(value: string) {
      const trimmed = value.trim()
      onMetaChange({ title: trimmed || activeTitle })   // empty value keeps the current title
      setEditingTabKey(null)
   }

   function handleTitleBlur() {
      if (suppressNextBlurRef.current) {
         suppressNextBlurRef.current = false
         return
      }
      commitTitle(titleDraft)
   }

   function handleTitleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
      if (event.key === 'Enter') {
         event.preventDefault()
         suppressNextBlurRef.current = true   // prevent double-commit on the resulting blur
         commitTitle(titleDraft)
         titleInputRef.current?.blur()
      } else if (event.key === 'Escape') {
         suppressNextBlurRef.current = true
         setEditingTabKey(null)
         titleInputRef.current?.blur()
      }
   }

   function handleDragStart(event: DragStartEvent) {
      setDraggedTabKey(String(event.active.id))
      setDragWidth(event.active.rect.current.initial?.width ?? null)
   }

   function handleDragEnd(event: DragEndEvent) {
      setDraggedTabKey(null)
      setDragWidth(null)
      const { active, over } = event
      if (!over || active.id === over.id) return
      const fromIndex = openDocuments.findIndex(document => document.tabKey === active.id)
      const toIndex   = openDocuments.findIndex(document => document.tabKey === over.id)
      if (fromIndex !== -1 && toIndex !== -1) onReorderTabs(fromIndex, toIndex)
   }

   function handleDragCancel() {
      setDraggedTabKey(null)
      setDragWidth(null)
   }

   return (
      <>
      {/* The strip is row two of the band (AppBand), which wears the band color and the 36 px height. Its empty
          background drags the window and a double-click on it maximizes, like the title bar. The bare attribute
          only acts on a press that lands on the element itself: the tabs, their close buttons, the arrows and
          New tab keep their own clicks and drags. */}
      <div data-tauri-drag-region className="flex-1 min-w-0 self-stretch flex items-end pt-1 px-2 gap-1">
         {/* Both arrow slots render together once the strip overflows, so disabling one (opacity-0)
             never shifts the tabs; no slots at all when there's room. */}
         {hasOverflow && (
            <button
               type="button"
               aria-label={t.scrollTabsLeft}
               disabled={!canScrollLeft}
               onClick={() => scrollByChunk(-1)}
               className="shrink-0 self-end grid place-items-center w-6 h-7 rounded text-band-muted hover:text-band-text bg-linear-to-r from-band to-transparent hover:bg-band-hover transition-colors disabled:opacity-0 disabled:pointer-events-none"
            >
               <ChevronLeft size={16} />
            </button>
         )}

         <div
            ref={scrollContainerRef}
            data-tauri-drag-region
            className="flex items-end gap-1 flex-1 min-w-0 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
         >
            <DndContext
               sensors={sensors}
               collisionDetection={closestCenter}
               modifiers={RAIL_MODIFIERS}
               onDragStart={handleDragStart}
               onDragEnd={handleDragEnd}
               onDragCancel={handleDragCancel}
            >
               <SortableContext items={openDocuments.map(openDocument => openDocument.tabKey)} strategy={horizontalListSortingStrategy}>
               {openDocuments.map(openDocument => (
                  <TabChip
                     key={openDocument.tabKey}
                     openDocument={openDocument}
                     isActive={openDocument.tabKey === activeTabKey}
                     isEditing={editingTabKey === openDocument.tabKey && openDocument.tabKey === activeTabKey}
                     titleDraft={titleDraft}
                     placeholder={t.untitledDoc}
                     editAriaLabel={t.docTitle}
                     closeAriaLabel={t.closeTab}
                     inputRef={titleInputRef}
                     onChipClick={() => handleTabClick(openDocument.tabKey)}
                     onChipDoubleClick={() => startEditing(openDocument.tabKey)}
                     onChipContextMenu={event => handleChipContextMenu(openDocument.tabKey, event)}
                     onClose={() => onCloseTab(openDocument.tabKey)}
                     onDraftChange={setTitleDraft}
                     onTitleBlur={handleTitleBlur}
                     onTitleKeyDown={handleTitleKeyDown}
                     holdsCopy={recovery?.tabMarks.has(openDocument.tabKey) ?? false}
                     copyOf={recovery?.copyTabTitles.get(openDocument.tabKey)}
                  />
               ))}
            </SortableContext>

            {/* The dragged tab in dnd-kit's own fixed overlay layer, so it escapes the strip's clip and
                follows the cursor without resizing the bar. Static + inert. */}
            <DragOverlay>
               {draggedTab && (
                  <div className={tabChipClassName(true)} style={{ width: dragWidth ?? undefined, pointerEvents: 'none' }}>
                     <TabChipContent
                        openDocument={draggedTab}
                        isActive
                        isEditing={false}
                        titleDraft=""
                        placeholder={t.untitledDoc}
                        editAriaLabel={t.docTitle}
                        closeAriaLabel={t.closeTab}
                        inputRef={titleInputRef}
                        onClose={() => {}}
                        onDraftChange={() => {}}
                        onTitleBlur={() => {}}
                        onTitleKeyDown={() => {}}
                        holdsCopy={recovery?.tabMarks.has(draggedTab.tabKey) ?? false}
                        copyOf={recovery?.copyTabTitles.get(draggedTab.tabKey)}
                     />
                  </div>
               )}
            </DragOverlay>
            </DndContext>
         </div>

         {hasOverflow && (
            <button
               type="button"
               aria-label={t.scrollTabsRight}
               disabled={!canScrollRight}
               onClick={() => scrollByChunk(1)}
               className="shrink-0 self-end grid place-items-center w-6 h-7 rounded text-band-muted hover:text-band-text bg-linear-to-l from-band to-transparent hover:bg-band-hover transition-colors disabled:opacity-0 disabled:pointer-events-none"
            >
               <ChevronRight size={16} />
            </button>
         )}

         <button
            type="button"
            aria-label={t.newDocumentTab}
            title={t.newDocumentTab}
            onClick={onNewDocument}
            className="shrink-0 self-center grid place-items-center w-7 h-7 rounded text-band-muted hover:text-band-text hover:bg-band-hover transition-colors cursor-pointer"
         >
            <Plus size={15} />
         </button>
      </div>

      {contextMenu && (
         <TabContextMenu
            position={{ x: contextMenu.x, y: contextMenu.y }}
            onDuplicate={() => { onDuplicateTab(contextMenu.tabKey); setContextMenu(null) }}
            onRename={() => { startEditing(contextMenu.tabKey); setContextMenu(null) }}
            onClose={() => { onCloseTab(contextMenu.tabKey); setContextMenu(null) }}
            onDismiss={() => setContextMenu(null)}
         />
      )}
      </>
   )
}
