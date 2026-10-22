// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- DnD Imports --
import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors, closestCenter, type DragEndEvent, type DragStartEvent, type Modifier } from '@dnd-kit/core'
import { SortableContext, horizontalListSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

// -- Icon Imports --
import { X, ChevronLeft, ChevronRight, History, Plus } from 'lucide-react'

// -- Type Imports --
import type { DocMeta, OpenDocument } from '../types'

// -- Lib Imports --
import { isEmptyDocument } from '../lib/document'
import { fillShown } from '../lib/errors'
import { valueFieldCount } from '../lib/typst/press/dataPanelRows'
import { isPressDocument } from '../lib/typst/press/isPressDocument'
import { ONE_LINE_LEADING } from '../lib/oneLineText'
import { scrollToReveal, tabMaxWidth, TAB_MIN_PX } from '../lib/tabStripLayout'

// -- Atom Imports --
import { BandButton } from '../atoms/BandButton'
import { KindMark } from '../atoms/KindMark'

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
      'group/tab flex items-center pl-2.5 pr-[5px] gap-1.5 shrink-0 rounded-t-md cursor-pointer transition-colors touch-none',
      isActive ? 'h-8 bg-tab-active' : 'h-7 mb-px bg-tab-idle hover:bg-tab-idle-hover',
   ].join(' ')
}

/** The width limits of a tab: never under 120 px, never over `maxWidth` (40% of the room for tabs, once measured).
 *  Between them a tab is as wide as its whole name; tabs never shrink, the strip scrolls. */
function tabChipStyle(maxWidth: number | null): React.CSSProperties {
   return { minWidth: TAB_MIN_PX, maxWidth: maxWidth ?? undefined }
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

/** How many data fields a Typst tab's document is filled from, for its tooltip; Press itself is `isPressDocument`. */
function pressFieldCount(openDocument: OpenDocument): number {
   return openDocument.kind === 'typst' ? valueFieldCount(openDocument.typst.press?.fields ?? []) : 0
}

/** The inner chip visual (kind mark, title / edit input, state-and-close slot). Shared by the sortable row and the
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

   return (
      <>
         {/* The mark takes its hue on the active tab; an idle tab keeps the quiet text color. The Press fact is
             derived live from the document. */}
         <span className="shrink-0 size-4 grid place-items-center">
            <KindMark kind={openDocument.kind} press={openDocument.kind === 'typst' && isPressDocument(openDocument.typst)} tone={isActive ? 'active' : 'idle'} size={14} />
         </span>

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
               className={`font-sans text-[13px] ${ONE_LINE_LEADING} bg-transparent border-0 border-b border-accent-fill outline-none w-40 min-w-0 flex-1 text-text`}
            />
         ) : (
            <span className={`font-sans text-[13px] ${ONE_LINE_LEADING} truncate select-none flex-1 min-w-0 transition-colors ${isActive ? 'text-text font-semibold' : 'text-tab-idle-text'}`}>
               {title}
            </span>
         )}

         <button
            type="button"
            aria-label={closeAriaLabel}
            onClick={event => { event.stopPropagation(); onClose() }}
            onPointerDown={event => event.stopPropagation()}   // don't start a drag from the close button
            className={`group/close shrink-0 relative grid place-items-center size-[18px] rounded transition-colors hover:bg-hover hover:text-text ${isActive ? 'text-faint' : 'text-tab-idle-text'}`}
         >
            {neverSaved || isDirty ? (
               <>
                  <span className={`size-[7px] rounded-full group-hover/close:hidden ${neverSaved ? 'bg-red' : 'bg-yellow'}`} />
                  <X size={12} className="hidden group-hover/close:block" />
               </>
            ) : holdsCopy ? (
               <>
                  <span title={t.recoveryTabMark} className="flex group-hover/close:hidden"><History size={12} /></span>
                  <X size={12} className="hidden group-hover/close:block" />
               </>
            ) : (
               <X size={12} />
            )}
         </button>
      </>
   )
}

// #########################
// # TABCHIP (SORTABLE ROW)
// #########################

interface TabChipProps extends TabChipContentProps {
   /** The widest the tab grows; null before the strip is measured. */
   maxWidth:          number | null
   onChipClick:       () => void
   onChipDoubleClick: () => void
   onChipContextMenu: (event: React.MouseEvent) => void
}

function TabChip({ maxWidth, onChipClick, onChipDoubleClick, onChipContextMenu, ...contentProps }: TabChipProps) {
   const { t } = useLang()
   const { openDocument, isActive, placeholder, copyOf, holdsCopy } = contentProps
   // A 5px drag threshold (the shared PointerSensor) keeps a plain click landing as activate.
   const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: openDocument.tabKey })

   // The tooltip: the title, then what the mark and the dot cannot say in words.
   const baseTitle    = copyOf !== undefined ? fillShown(t.recoveryCopyTabTitle, { title: copyOf || placeholder }) : openDocument.meta.title || placeholder
   const dataFields   = pressFieldCount(openDocument)
   const tooltipParts = [baseTitle]
   if (dataFields > 0) tooltipParts.push(fillShown(t.typstPillDataTitle, { count: String(dataFields) }))
   if (holdsCopy) tooltipParts.push(t.recoveryTabMark)

   return (
      <div
         ref={setNodeRef}
         data-tab-key={openDocument.tabKey}
         style={{
            ...tabChipStyle(maxWidth),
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
         title={tooltipParts.join(' - ')}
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
   // The widest a tab grows (40% of the room the strip has for tabs), measured after layout.
   const [maxTabPx, setMaxTabPx] = useState<number | null>(null)
   const stripRef   = useRef<HTMLDivElement>(null)
   const newTabRef  = useRef<HTMLSpanElement>(null)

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
         setCanScrollLeft(element.scrollLeft > 1)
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

   // The room for tabs is the strip less its own padding and the New tab button; the cap follows it as the window resizes.
   useEffect(() => {
      const strip  = stripRef.current
      const newTab = newTabRef.current
      if (!strip || !newTab) return
      function measure() {
         if (!strip || !newTab) return
         const stripStyle  = getComputedStyle(strip)
         const newTabStyle = getComputedStyle(newTab)
         const room = strip.clientWidth
            - (parseFloat(stripStyle.paddingLeft) || 0) - (parseFloat(stripStyle.paddingRight) || 0)
            - newTab.offsetWidth - (parseFloat(newTabStyle.marginLeft) || 0)
         setMaxTabPx(tabMaxWidth(room))
      }
      measure()
      const resizeObserver = new ResizeObserver(measure)
      resizeObserver.observe(strip)
      return () => resizeObserver.disconnect()
   }, [])

   // Bring the active tab into view when it changes or a tab opens, leaving room so it never sits under a fade.
   useEffect(() => {
      const container = scrollContainerRef.current
      if (!container || activeTabKey === null) return
      const activeElement = [...container.querySelectorAll<HTMLElement>('[data-tab-key]')].find(element => element.dataset.tabKey === activeTabKey)
      if (!activeElement) return
      container.scrollLeft = scrollToReveal({
         tabLeft:       activeElement.offsetLeft,
         tabWidth:      activeElement.offsetWidth,
         scrollLeft:    container.scrollLeft,
         viewportWidth: container.clientWidth,
         contentWidth:  container.scrollWidth,
      })
   }, [activeTabKey, openDocuments.length])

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
          background drags the window and a double-click on it maximizes, like the title bar; that includes the
          48 px kept after New tab. The bare attribute only acts on a press that lands on the element itself: the
          tabs, their close buttons, the arrows and New tab keep their own clicks and drags. */}
      <div ref={stripRef} data-tauri-drag-region className="relative flex-1 min-w-0 self-stretch flex items-end pl-2 pr-12">
         {/* The holder is the scroller's own size, so the arrows and fades (positioned against it) sit on its edges. */}
         <div className="relative min-w-0 h-9 flex">
            <div
               ref={scrollContainerRef}
               data-tauri-drag-region
               className="relative flex items-end gap-1 flex-auto min-w-0 h-9 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
                  {openDocuments.map(openDocument => {
                     const isActive = openDocument.tabKey === activeTabKey
                     return (
                        <TabChip
                           key={openDocument.tabKey}
                           openDocument={openDocument}
                           isActive={isActive}
                           isEditing={editingTabKey === openDocument.tabKey && isActive}
                           titleDraft={titleDraft}
                           placeholder={t.untitledDoc}
                           editAriaLabel={t.docTitle}
                           closeAriaLabel={t.closeTab}
                           inputRef={titleInputRef}
                           maxWidth={maxTabPx}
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
                     )
                  })}
                  </SortableContext>

                  {/* The dragged tab in dnd-kit's own fixed overlay layer, so it escapes the strip's clip, rides
                      above the fades and follows the cursor without resizing the bar. Static + inert. */}
                  <DragOverlay>
                     {draggedTab && (
                        <div
                           className={tabChipClassName(true)}
                           style={{ ...tabChipStyle(maxTabPx), width: dragWidth ?? undefined, minWidth: dragWidth ?? TAB_MIN_PX, pointerEvents: 'none' }}
                        >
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

            {/* The fades take no press; each side draws only while tabs are hidden there. */}
            <div aria-hidden="true" data-side="left" data-shown={canScrollLeft ? '' : undefined} className="tab-strip-fade" />
            <div aria-hidden="true" data-side="right" data-shown={canScrollRight ? '' : undefined} className="tab-strip-fade" />

            {canScrollLeft && (
               <button
                  type="button"
                  aria-label={t.scrollTabsLeft}
                  title={t.scrollTabsLeft}
                  onClick={() => scrollByChunk(-1)}
                  className="absolute left-1 top-1.5 z-3 grid place-items-center size-6 rounded-md text-band-text hover:bg-band-hover transition-colors cursor-pointer"
               >
                  <ChevronLeft size={16} />
               </button>
            )}
            {canScrollRight && (
               <button
                  type="button"
                  aria-label={t.scrollTabsRight}
                  title={t.scrollTabsRight}
                  onClick={() => scrollByChunk(1)}
                  className="absolute right-1 top-1.5 z-3 grid place-items-center size-6 rounded-md text-band-text hover:bg-band-hover transition-colors cursor-pointer"
               >
                  <ChevronRight size={16} />
               </button>
            )}
         </div>

         <span ref={newTabRef} className="shrink-0 self-center ml-2 flex">
            <BandButton icon={<Plus size={16} />} label={null} name={t.newDocumentTab} onClick={onNewDocument} />
         </span>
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
