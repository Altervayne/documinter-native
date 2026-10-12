import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { DndContext, DragOverlay, pointerWithin, useDndMonitor } from '@dnd-kit/core'
import { SortableContext, rectSortingStrategy } from '@dnd-kit/sortable'
import { Folder, ArrowDown, ArrowUp, FilePlus, FileJson } from 'lucide-react'
import type { BinderFolderRecord, BinderDocumentRecord } from '../../types'
import { downloadTin, tinDownloadName, type TinFile } from '../../lib/tinFile'
import { tinExportFailureText } from '../../lib/tinFailureMessage'
import { fillShown, reportError } from '../../lib/errors'
import type { DocumentSortBy } from '../../lib/binderSearch'
import type { DocumentTemplate } from '../../lib/documentTemplate'
import type { LibraryTemplate } from '../../lib/libraryTemplate'
import { useBinderDocuments } from '../../hooks/useBinderDocuments'
import { useBinderNav } from '../../hooks/useBinderNav'
import { useBinderSearch } from '../../hooks/useBinderSearch'
import { useBinderDragAndDrop, SPRING_HOLD_MS } from '../../hooks/useBinderDragAndDrop'
import { useBinderFileImport } from '../../hooks/useBinderFileImport'
import { useTemplates } from '../../hooks/useTemplates'
import { useTypstTemplateSaving } from '../../hooks/useTypstTemplateSaving'
import { useLang } from '../../contexts/LangContext'
import { useToast } from '../../contexts/ToastContext'
import { useBinderBackend } from '../../contexts/BinderBackendContext'
import { BinderNav } from './BinderNav'
import { BinderBreadcrumb } from './BinderBreadcrumb'
import { BinderControls } from './BinderControls'
import { DocumentCard } from './DocumentCard'
import { DocumentCardPreview } from './DocumentCardPreview'
import { DocumentCardMeta } from './DocumentCardMeta'
import { TemplatesPane } from './TemplatesPane'
import { SaveTypstTemplateDialog } from '../SaveTypstTemplateDialog'
import { BinderFolderMenu } from '../../molecules/BinderFolderMenu'
import { ConfirmDialog } from '../../molecules/ConfirmDialog'
import { PromptDialog } from '../../molecules/PromptDialog'
import { BinderFolderDeleteDialog } from '../../molecules/BinderFolderDeleteDialog'
import './binderDragOverlay.css'

/** Lives inside the DndContext; reports whether the cursor is over a folder row (a down-drop). */
function FolderOverWatcher({ onChange }: { onChange: (overFolder: boolean) => void }) {
   useDndMonitor({
      onDragOver(event) { onChange(String(event.over?.id ?? '').startsWith('folder:')) },
      onDragEnd()       { onChange(false) },
      onDragCancel()    { onChange(false) },
   })
   return null
}

export interface BinderProps {
   /** ids of every document with an open tab (badged "Open" in their folder). */
   openDocumentIds:   string[]
   /** id of the document in the active tab (badged "Currently editing"). null = active tab unsaved. */
   activeDocumentId:  string | null
   /** Folder to open into (the current document's folder); null = root. Seeds the initial view. */
   initialFolder:     BinderFolderRecord | null
   /** Which top-level view to open into (Documents by default; Templates from "New from template"). */
   initialView?:      'documents' | 'templates'
   /** Bumped by the caller after adding a record from outside the binder (File -> Import...), so the
    *  list picks up the new card without an in-binder action. */
   refreshToken:      number
   /** Open a stored document in the editor (adds or focuses its tab). */
   onOpenDocument:    (id: string) => void
   /** Create a blank document and open it. With a folderId, the new document is filed there. */
   onNewDocument:     (folderId?: string) => void
   /** Create a new document from a template of either type and open it (filed into folderId when given). */
   onNewFromTemplate: (template: LibraryTemplate, folderId?: string) => void
   /** Overwrite the active document's chrome with a template's, keeping its content. */
   onApplyTemplate:   (template: DocumentTemplate) => void
   /** Notify the editor that a document was deleted (so it can close its tab if open). */
   onDocumentDeleted: (id: string) => void
   /** Report the folder currently being browsed, so App can target a File-menu Tin import at it.
    *  Fires on mount and on every navigation; root is the sentinel '0'. */
   onCurrentFolderChange: (folderId: string) => void
   /** A `.tin` file was dropped onto the binder body; the parsed bundle bubbles up with its drop
    *  folder as the merge target (App owns the merge/replace mode dialog). */
   onTinDropped:      (tin: TinFile, targetFolderId: string) => void
}

const ROOT_FOLDER_ID = '0'

/**
 * Binder root, the in-app document library, full-screen over the editor when open. Two-pane
 * drill-down: folder nav + breadcrumb + the document grid for the current folder.
 */
export function Binder({ openDocumentIds, activeDocumentId, initialFolder, initialView = 'documents', refreshToken, onOpenDocument, onNewDocument, onNewFromTemplate, onApplyTemplate, onDocumentDeleted, onCurrentFolderChange, onTinDropped }: BinderProps) {
   const { t } = useLang()
   const { showToast } = useToast()
   const backend = useBinderBackend()

   // ============================
   //  Navigation + shared refresh
   // ============================
   const [currentFolderId, setCurrentFolderId] = useState(initialFolder?.id ?? ROOT_FOLDER_ID)
   const [currentFolder, setCurrentFolder]     = useState<BinderFolderRecord | null>(initialFolder)
   const [view, setView]                       = useState<'documents' | 'templates'>(initialView)
   const [dataVersion, setDataVersion]         = useState(0)
   const bumpData = useCallback(() => setDataVersion(version => version + 1), [])

   // File -> Import... adds a document from outside this component, then bumps refreshToken. The mount-time
   // token is already covered by the initial list read below, so only a change re-reads (adjusted during
   // render, so the re-read lands in the same commit).
   const [seenRefreshToken, setSeenRefreshToken] = useState(refreshToken)
   if (seenRefreshToken !== refreshToken) {
      setSeenRefreshToken(refreshToken)
      setDataVersion(version => version + 1)
   }

   // =======================================================================================
   //  Search + sort (session-local; an active search goes global, escaping the current folder).
   //  Search/filter state lives in useBinderSearch; sort stays local, composed with its criteria.
   // =======================================================================================
   const search = useBinderSearch()
   const { resetSearch } = search   // pulled out so navigateTo can depend on the stable callback
   const [sortBy, setSortBy]   = useState<DocumentSortBy>('updatedAt')
   const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')

   // Live external-change subscription: when the watcher reconciles an Explorer edit, bumping the data
   // version re-reads nav + grid + templates.
   useEffect(() => backend.subscribe(bumpData), [backend, bumpData])

   const templates = useTemplates(dataVersion, bumpData)
   const nav  = useBinderNav(currentFolderId, dataVersion, bumpData)
   const docs = useBinderDocuments(
      {
         // An active search spans the whole binder unless the scope switch limits it to this folder.
         folderId: search.hasActiveCriteria && search.scope === 'global' ? undefined : currentFolderId,
         criteria: search.hasActiveCriteria ? search.criteria : undefined,
         sortBy,
         sortDir,
      },
      dataVersion,
      bumpData,
   )

   // ============================
   //  Selection / editing / menus
   // ============================
   const [selectedFolderId, setSelectedFolderId]     = useState<string | null>(null)
   const [editingFolderId, setEditingFolderId]       = useState<string | null>(null)
   const [selectedDocumentId, setSelectedDocumentId] = useState<string | null>(null)
   const [folderMenu, setFolderMenu]                 = useState<{ folder: BinderFolderRecord; x: number; y: number } | null>(null)
   const [folderPendingDelete, setFolderPendingDelete]     = useState<BinderFolderRecord | null>(null)
   const [documentPendingDelete, setDocumentPendingDelete] = useState<BinderDocumentRecord | null>(null)
   // Text-input dialog shared by "save document as template" (mode 'save') and "rename template".
   const [templateNameDialog, setTemplateNameDialog]       = useState<
      | { mode: 'save'; documentId: string; initialName: string }
      | { mode: 'rename'; templateId: string; initialName: string }
      | null
   >(null)
   const [templatePendingDelete, setTemplatePendingDelete] = useState<LibraryTemplate | null>(null)

   const navigateTo = useCallback((folder: BinderFolderRecord | null) => {
      setView('documents')        // entering a folder is a Documents-view action
      setCurrentFolder(folder)
      setCurrentFolderId(folder?.id ?? ROOT_FOLDER_ID)
      setSelectedFolderId(null)
      setSelectedDocumentId(null)
      resetSearch()               // navigating exits a global search + clears advanced filters
   }, [resetSearch])

   // Keep App told which folder is on screen, so a File-menu Tin import (whose picker lives in the
   // header) can graft the bundle into the folder the user is looking at.
   useEffect(() => { onCurrentFolderChange(currentFolderId) }, [currentFolderId, onCurrentFolderChange])

   // ==================
   //  Template actions
   // ==================
   // A Typst document opens Save as template on its content, which says what the template keeps; a Documint one
   // asks for the name only.
   const typstTemplateSaving = useTypstTemplateSaving(t, bumpData)
   const openTypstTemplateSave = typstTemplateSaving.open
   const openSaveAsTemplate = useCallback(async (record: BinderDocumentRecord) => {
      if (record.kind !== 'typst') {
         setTemplateNameDialog({ mode: 'save', documentId: record.id, initialName: record.meta.title ?? '' })
         return
      }
      let loaded
      try {
         loaded = await backend.loadDocument(record.id, { touch: false })
      } catch (error) {
         reportError('template.save-typst', error, { documentId: record.id, documentKind: 'typst', documentTitle: record.meta.title }, { shown: t.binderOpenFailed })
         return
      }
      if (loaded?.kind !== 'typst') { showToast(t.binderOpenFailed, { type: 'error' }); return }
      openTypstTemplateSave({
         source: { typst: loaded.typst, docTheme: loaded.docTheme, docAccent: loaded.docAccent },
         title:  loaded.meta.title,
      })
   }, [backend, showToast, t, openTypstTemplateSave])

   const handleConfirmTemplateName = useCallback(async (name: string) => {
      const dialog = templateNameDialog
      setTemplateNameDialog(null)
      if (!dialog) return
      if (dialog.mode === 'rename') { void templates.handleRename(dialog.templateId, name); return }
      // Save mode: capture only the document's chrome, no content.
      let loaded
      try {
         loaded = await backend.loadDocument(dialog.documentId, { touch: false })
      } catch (error) {
         reportError('template.save', error, { documentId: dialog.documentId }, { shown: fillShown(t.templateSaveFailed, { name }) })
         return
      }
      if (!loaded) { showToast(t.binderOpenFailed, { type: 'error' }); return }
      if (loaded.kind === 'typst') { showToast(t.templatesTypstUnavailable, { type: 'error' }); return }
      await templates.handleSave(name, {
         meta:         loaded.meta,
         docTheme:     loaded.docTheme,
         docAccent:    loaded.docAccent,
         presentation: loaded.presentation,
         format:       loaded.format,
      })
   }, [templateNameDialog, templates, showToast, t, backend])

   const handleConfirmDeleteTemplate = useCallback(() => {
      const template = templatePendingDelete
      setTemplatePendingDelete(null)
      if (template) void templates.handleDelete(template.id)
   }, [templatePendingDelete, templates])

   // ===============
   //  Folder actions
   // ===============
   const handleNewFolder = useCallback(async () => {
      const id = await nav.createFolder(currentFolderId, t.binderNewFolder)
      if (id !== null) setEditingFolderId(id)
   }, [nav, currentFolderId, t])

   const handleNewSubfolder = useCallback(async (folder: BinderFolderRecord) => {
      const id = await nav.createFolder(folder.id, t.binderNewFolder)
      if (id === null) return
      navigateTo(folder)          // drill into the parent so the new subfolder is visible
      setEditingFolderId(id)
   }, [nav, navigateTo, t])

   // Collect the folder + its whole subtree into a `.tin` bundle and download it. Carries no templates
   // (those are app-wide, not folder-scoped); the file is named from the folder.
   const handleExportFolderTin = useCallback(async (folder: BinderFolderRecord): Promise<void> => {
      const attempt = async (): Promise<void> => {
         try {
            const tin = await backend.collectFolderSubtreeForTin(folder.id)
            await downloadTin(tin, tinDownloadName(folder.name || t.binderNewFolder, tin.exportedAt))
            showToast(t.tinFolderExported, { type: 'success' })
         } catch (error) {
            reportError('tin.export.folder', error, { target: 'tin' }, {
               shown: tinExportFailureText(error, t),
               retry: () => { void attempt() },
            })
         }
      }
      await attempt()
   }, [showToast, t, backend])

   const handleConfirmDeleteFolder = useCallback((recursive: boolean) => {
      const folder = folderPendingDelete
      setFolderPendingDelete(null)
      if (!folder) return
      void nav.deleteFolder(folder.id, recursive).then(deletedDocumentIds => {
         // A recursive delete may remove documents open in tabs; close each so a later autosave
         // doesn't resurrect it (saveDocument upserts a missing id).
         for (const deletedId of deletedDocumentIds) {
            if (openDocumentIds.includes(deletedId)) onDocumentDeleted(deletedId)
         }
      })
      // If we're inside the deleted folder (or a descendant), pop back to root.
      if (currentFolderId === folder.id || nav.ancestors.some(ancestor => ancestor.id === folder.id)) {
         navigateTo(null)
      }
   }, [folderPendingDelete, nav, currentFolderId, openDocumentIds, onDocumentDeleted, navigateTo])

   const handleConfirmDeleteDocument = useCallback(() => {
      const record = documentPendingDelete
      setDocumentPendingDelete(null)
      if (!record) return
      void docs.handleDelete(record.id)
      if (openDocumentIds.includes(record.id)) onDocumentDeleted(record.id)
   }, [documentPendingDelete, docs, openDocumentIds, onDocumentDeleted])

   // ============
   //  Drag & drop
   // ============
   // Card-on-card reordering only persists in manual sort; in any other sort only a drop onto a
   // folder (a move) does anything.
   const manualSortActive = sortBy === 'manual' && !search.hasActiveCriteria
   const clearDocumentSelection = useCallback(() => setSelectedDocumentId(null), [])

   // The whole drag-and-drop subsystem (puck morph, spring folder-nav, back/cancel hit-tests) lives
   // in useBinderDragAndDrop; the root binds its handlers and renders from its state and refs.
   const {
      sensors, onDragStart, onDragEnd, onDragCancel, setIsOverFolder,
      navRef, backRef, cancelRef,
      activeDrag, isDocDragging, isFolderDragging, isOverNav, overBack, overCancel, folderTarget,
      overlayCardRef, clusterRef, puckVisible, puckIntent, springActive, springRunId,
   } = useBinderDragAndDrop({
      docs,
      nav,
      navigateTo,
      currentFolder,
      currentFolderId,
      manualSortActive,
      clearDocumentSelection,
   })

   // Native file-drop import covers the whole binder body and routes each dropped file by content: a
   // template export becomes a template, a document backup a new document. Separate from dnd-kit.
   const fileImport = useBinderFileImport({ currentFolderId, onImported: bumpData, onTinDropped })

   return (
      <div className="flex flex-col flex-1 min-h-0 bg-bg">
         {/* pointerWithin: the drop target is whatever sits directly under the cursor, so a card lands
             in the folder it is over, not the nearest-center one. */}
         <DndContext
            sensors={sensors}
            collisionDetection={pointerWithin}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            onDragCancel={onDragCancel}
         >
         <FolderOverWatcher onChange={setIsOverFolder} />
         <div
            className="relative flex flex-1 min-h-0"
            onDragOver={fileImport.handleFileDragOver}
            onDragLeave={fileImport.handleFileDragLeave}
            onDrop={fileImport.handleFileDrop}
         >
            {fileImport.isFileDragOver && (
               <div className="absolute inset-3 z-20 pointer-events-none flex flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-accent/60 bg-accent/10 text-accent">
                  {/* Shadow on the icon + label so they stay legible over the content the translucent
                      overlay sits on. */}
                  <div
                     className="flex flex-col items-center gap-2.5"
                     style={{ filter: 'drop-shadow(0 1px 3px rgba(0, 0, 0, 0.45))' }}
                  >
                     <FileJson size={34} />
                     <span className="text-sm font-medium">{t.binderDropToImport}</span>
                  </div>
               </div>
            )}
            <BinderNav
               view={view}
               // Toggle back to Documents without touching the current folder, so leaving for Templates
               // and returning lands on the same folder. Going up is the Back row's and breadcrumb's job.
               onSelectDocuments={() => setView('documents')}
               onSelectTemplates={() => setView('templates')}
               currentFolder={currentFolder}
               subfolders={nav.subfolders}
               folderDocumentCounts={nav.folderDocumentCounts}
               selectedFolderId={selectedFolderId}
               editingFolderId={editingFolderId}
               isDocumentDragging={isDocDragging}
               draggingDocFolderId={activeDrag?.type === 'doc' ? activeDrag.record.folderId : null}
               folderDropTarget={isFolderDragging ? folderTarget : null}
               rootRef={navRef}
               backRef={backRef}
               isUpTarget={overBack}
               isDragging={!!activeDrag}
               cancelRef={cancelRef}
               isCancelTarget={overCancel}
               onNavigateUp={() => navigateTo(nav.ancestors.length > 0 ? nav.ancestors[nav.ancestors.length - 1] : null)}
               onSelectFolder={setSelectedFolderId}
               onEnterFolder={navigateTo}
               onNewFolder={handleNewFolder}
               onFolderMenu={(folder, event) => { event.preventDefault(); setFolderMenu({ folder, x: event.clientX, y: event.clientY }) }}
               onCommitRename={(id, name) => { setEditingFolderId(null); void nav.renameFolder(id, name) }}
               onCancelRename={() => setEditingFolderId(null)}
            />

            {view === 'templates' ? (
               <TemplatesPane
                  templates={templates.templates}
                  typstTemplates={templates.typstTemplates}
                  isLoading={templates.isLoading}
                  onUse={template => onNewFromTemplate(template, currentFolderId)}
                  onApply={template => onApplyTemplate(template)}
                  onDuplicate={template => void templates.handleDuplicate(template)}
                  onExport={template => templates.handleExport(template)}
                  onRename={template => setTemplateNameDialog({ mode: 'rename', templateId: template.id, initialName: template.name })}
                  onDelete={template => setTemplatePendingDelete(template)}
                  onImport={() => templates.handleImport()}
               />
            ) : (
            <div className="flex flex-1 flex-col min-h-0">
               <div className="px-6 pt-4 pb-3 border-b border-border flex flex-col gap-3">
                  <BinderBreadcrumb ancestors={nav.ancestors} currentFolder={currentFolder} onNavigate={navigateTo} />
                  <BinderControls
                     search={search.searchInput}
                     onSearchChange={search.setSearchInput}
                     sortBy={sortBy}
                     onSortByChange={setSortBy}
                     sortDir={sortDir}
                     onSortDirToggle={() => setSortDir(direction => direction === 'asc' ? 'desc' : 'asc')}
                     dateFilters={search.dateFilters}
                     onDateFilterChange={search.setDateFilter}
                     hasNeverOpened={search.hasNeverOpened}
                     onHasNeverOpenedToggle={() => search.setHasNeverOpened(value => !value)}
                     scope={search.scope}
                     onScopeChange={search.setScope}
                     onClearFilters={search.clearFilters}
                  />
               </div>

               <div className="relative flex-1 overflow-y-auto p-6">
                  {docs.isLoading ? (
                     <div className="text-muted text-sm">…</div>
                  ) : docs.documents.length === 0 ? (
                     search.hasActiveCriteria ? (
                        <div className="flex h-full items-center justify-center text-muted text-sm">{t.binderNoResults}</div>
                     ) : (
                        <div className="flex h-full items-center justify-center">
                           <button
                              type="button"
                              onClick={() => onNewDocument(currentFolderId)}
                              className="flex flex-col items-center gap-3 py-12 px-10 rounded-xl border border-dashed border-accent/30 hover:border-accent/50 hover:bg-accent/5 text-center cursor-pointer transition-colors select-none"
                           >
                              <FilePlus size={32} className="text-accent/40" />
                              <div className="flex flex-col gap-1">
                                 <span className="text-sm font-medium text-muted">{t.binderEmptyTitle}</span>
                                 <span className="text-xs font-medium text-accent/70">{t.binderEmptyHint}</span>
                              </div>
                           </button>
                        </div>
                     )
                  ) : (
                     <SortableContext items={docs.documents.map(record => `doc:${record.id}`)} strategy={rectSortingStrategy}>
                        <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))' }}>
                           {docs.documents.map(record => (
                              <DocumentCard
                                 key={record.id}
                                 record={record}
                                 isActive={record.id === activeDocumentId}
                                 isOpen={openDocumentIds.includes(record.id)}
                                 isSelected={record.id === selectedDocumentId}
                                 reorderable={manualSortActive}
                                 onSelect={() => setSelectedDocumentId(record.id)}
                                 onOpen={() => onOpenDocument(record.id)}
                                 onDuplicate={() => docs.handleDuplicate(record.id)}
                                 onDelete={() => setDocumentPendingDelete(record)}
                                 onExportHtml={() => docs.handleExportHtml(record.id)}
                                 onExportMarkdown={() => docs.handleExportMarkdown(record.id)}
                                 onSaveAsTemplate={() => void openSaveAsTemplate(record)}
                              />
                           ))}
                        </div>
                     </SortableContext>
                  )}
               </div>
            </div>
            )}
         </div>

         <DragOverlay>
            {activeDrag && (
               activeDrag.type === 'doc' ? (
                  // State A: full card clone, which funnels into the cursor puck (State B below).
                  <div
                     ref={overlayCardRef}
                     data-over-nav={isOverNav ? 'true' : 'false'}
                     className="binder-overlay-card w-full h-full flex items-stretch rounded-lg border border-accent bg-raised overflow-hidden shadow-2xl"
                  >
                     <DocumentCardPreview
                        meta={activeDrag.record.meta}
                        previewSections={activeDrag.record.previewSections}
                        docTheme={activeDrag.record.docTheme}
                        docAccent={activeDrag.record.docAccent}
                     />
                     <DocumentCardMeta record={activeDrag.record} />
                  </div>
               ) : (
                  // Folder chip (State A), cross-fades to the puck (State B) when over a nest/up target.
                  <div
                     data-over-nav={puckVisible ? 'true' : 'false'}
                     className="binder-overlay-chip flex items-center gap-1.5 rounded-md border border-accent bg-raised shadow-xl px-2 py-1.5 text-sm text-text"
                  >
                     <Folder size={14} className="text-muted shrink-0" />
                     <span className="truncate">{activeDrag.label}</span>
                  </div>
               )
            )}
         </DragOverlay>

         {/* State B of the morph: a "puck" pinned to the live cursor (fixed, outside the overlay so
             dnd-kit's transform can't offset it). Mounted for the whole drag, faded in by CSS. A card
             uses its document accent + a title pill; a folder uses the app accent + a folder pill. */}
         {activeDrag && (
            <div
               ref={clusterRef}
               data-over-nav={puckVisible ? 'true' : 'false'}
               data-intent={puckIntent ?? 'none'}
               data-kind={activeDrag.type}
               className={`binder-overlay-cluster fixed z-[1000] pointer-events-none${activeDrag.type === 'doc' && activeDrag.record.docTheme === 'dark' ? ' doc-dark' : ''}`}
               style={activeDrag.type === 'doc' ? { '--doc-accent': activeDrag.record.docAccent } as CSSProperties : undefined}
            >
               {springActive && (
                  <svg key={springRunId} className="binder-spring-ring" width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
                     <circle className="binder-spring-track" cx="14" cy="14" r="11" />
                     <circle className="binder-spring-fill" cx="14" cy="14" r="11" style={{ animationDuration: `${SPRING_HOLD_MS}ms` }} />
                  </svg>
               )}
               <div className="binder-overlay-dot" />
               <div className="binder-overlay-pill">
                  {activeDrag.type === 'doc' ? (
                     <>
                        <span className="pill-swatch" style={{ background: activeDrag.record.docAccent }} />
                        <span className="pill-title">{activeDrag.record.meta.title || t.untitledDoc}</span>
                     </>
                  ) : (
                     <>
                        <Folder size={12} className="pill-folder-icon shrink-0" />
                        <span className="pill-title">{activeDrag.label || t.binderNewFolder}</span>
                     </>
                  )}
               </div>
               <div className="binder-overlay-arrow binder-overlay-arrow-down"><ArrowDown size={15} strokeWidth={2.5} /></div>
               <div className="binder-overlay-arrow binder-overlay-arrow-up"><ArrowUp size={15} strokeWidth={2.5} /></div>
            </div>
         )}
         </DndContext>

         {folderMenu && (
            <BinderFolderMenu
               x={folderMenu.x}
               y={folderMenu.y}
               onClose={() => setFolderMenu(null)}
               onRename={() => setEditingFolderId(folderMenu.folder.id)}
               onNewSubfolder={() => void handleNewSubfolder(folderMenu.folder)}
               onExportTin={() => void handleExportFolderTin(folderMenu.folder)}
               onDelete={() => setFolderPendingDelete(folderMenu.folder)}
            />
         )}

         {folderPendingDelete && (
            <BinderFolderDeleteDialog
               onConfirm={handleConfirmDeleteFolder}
               onCancel={() => setFolderPendingDelete(null)}
            />
         )}

         {documentPendingDelete && (
            <ConfirmDialog
               title={t.binderDeleteDocTitle}
               message={t.binderDeleteDocWarning}
               confirmLabel={t.binderDelete}
               cancelLabel={t.binderUnsavedCancel}
               danger
               onConfirm={handleConfirmDeleteDocument}
               onCancel={() => setDocumentPendingDelete(null)}
            />
         )}

         {templateNameDialog && (
            <PromptDialog
               title={templateNameDialog.mode === 'rename' ? t.templateRenameTitle : t.saveAsTemplateTitle}
               label={t.saveAsTemplateLabel}
               initialValue={templateNameDialog.initialName}
               confirmLabel={templateNameDialog.mode === 'rename' ? t.templateRenameConfirm : t.saveAsTemplateConfirm}
               cancelLabel={t.binderUnsavedCancel}
               onConfirm={name => void handleConfirmTemplateName(name)}
               onCancel={() => setTemplateNameDialog(null)}
            />
         )}

         {typstTemplateSaving.request && (
            <SaveTypstTemplateDialog
               source={typstTemplateSaving.request.source}
               title={typstTemplateSaving.request.title}
               onSave={choice => void typstTemplateSaving.save(choice)}
               onCancel={typstTemplateSaving.cancel}
            />
         )}

         {templatePendingDelete && (
            <ConfirmDialog
               title={t.templateDeleteTitle}
               message={t.templateDeleteWarning}
               confirmLabel={t.templateDelete}
               cancelLabel={t.binderUnsavedCancel}
               danger
               onConfirm={handleConfirmDeleteTemplate}
               onCancel={() => setTemplatePendingDelete(null)}
            />
         )}
      </div>
   )
}
