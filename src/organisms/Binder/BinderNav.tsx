import { FolderPlus, ChevronLeft, X, Files, LayoutTemplate } from 'lucide-react'
import { SortableContext, type SortingStrategy } from '@dnd-kit/sortable'
import type { BinderFolderRecord } from '../../types'
import { useLang } from '../../contexts/LangContext'
import { BinderNavFolder } from './BinderNavFolder'

/** Folders don't shift during a drag, zone detection drives the nest highlight / reorder line. */
const noopStrategy: SortingStrategy = () => null

export type FolderDropZone = 'before' | 'after' | 'nest'
export interface FolderDropTarget { id: string; zone: FolderDropZone }

interface BinderNavProps {
   view:                 'documents' | 'templates'
   onSelectDocuments:    () => void
   onSelectTemplates:    () => void
   currentFolder:        BinderFolderRecord | null   // null = root ("All Documents")
   subfolders:           BinderFolderRecord[]
   folderDocumentCounts: Record<string, number>
   selectedFolderId:     string | null
   editingFolderId:      string | null
   isDocumentDragging:   boolean
   draggingDocFolderId:  string | null   // folderId of the doc being dragged (its own folder isn't a drop target)
   folderDropTarget:     FolderDropTarget | null   // during a folder drag: the hovered row + zone
   rootRef?:             React.RefObject<HTMLDivElement | null>      // for drag-over-nav detection
   backRef?:             React.RefObject<HTMLButtonElement | null>   // Back button, up-drop hit target
   isUpTarget?:          boolean   // a dragged card is hovering the Back button (up-drop)
   isDragging?:          boolean   // any drag in progress, shows the Cancel-move dropzone
   cancelRef?:           React.RefObject<HTMLDivElement | null>      // Cancel-move zone hit target
   isCancelTarget?:      boolean   // the cursor is over the Cancel-move dropzone
   onNavigateUp:         () => void
   onSelectFolder:       (id: string | null) => void
   onEnterFolder:        (folder: BinderFolderRecord) => void
   onNewFolder:          () => void
   onFolderMenu:         (folder: BinderFolderRecord, event: React.MouseEvent) => void
   onCommitRename:       (id: string, name: string) => void
   onCancelRename:       () => void
}

/**
 * Left-hand drill-down folder panel. Lists the current folder's immediate subfolders (flat, no
 * nesting); double-click enters one. "New folder" creates a subfolder and enters inline rename.
 */
export function BinderNav({
   view, onSelectDocuments, onSelectTemplates,
   currentFolder, subfolders, folderDocumentCounts, selectedFolderId, editingFolderId, isDocumentDragging,
   draggingDocFolderId, folderDropTarget, rootRef, backRef, isUpTarget, isDragging, cancelRef, isCancelTarget,
   onNavigateUp, onSelectFolder, onEnterFolder, onNewFolder, onFolderMenu, onCommitRename, onCancelRename,
}: BinderNavProps) {
   const { t } = useLang()
   const isTemplates = view === 'templates'

   return (
      <div ref={rootRef} className="w-60 shrink-0 flex flex-col min-h-0 border-r border-border bg-panel">
         {/* Toggles to the Documents view keeping whichever folder was open, so a trip to Templates
             and back returns to it. Going up a level is the Back row's job, below. */}
         <button
            type="button"
            onClick={onSelectDocuments}
            className={`flex w-full items-center gap-1.5 px-3 py-2.5 border-b border-border text-xs font-semibold transition-colors cursor-pointer ${
               !isTemplates ? 'bg-accent-fill/14 text-text' : 'text-muted hover:text-text hover:bg-hover'
            }`}
         >
            <Files size={14} className="shrink-0" />
            <span className="truncate">{t.binderAllDocuments}</span>
         </button>

         <button
            type="button"
            onClick={onSelectTemplates}
            className={`flex w-full items-center gap-1.5 px-3 py-2.5 border-b border-border text-xs font-semibold transition-colors cursor-pointer ${
               isTemplates ? 'bg-accent-fill/14 text-text' : 'text-muted hover:text-text hover:bg-hover'
            }`}
         >
            <LayoutTemplate size={14} className="shrink-0" />
            <span className="truncate">{t.binderTemplates}</span>
         </button>

         {!isTemplates && (
         <div className="flex-1 overflow-y-auto p-1.5 flex flex-col gap-0.5">
            {/* Up-one-level row, and the up-drop target (backRef + isUpTarget) for a dragged card. */}
            {currentFolder && (
               <button
                  ref={backRef}
                  type="button"
                  onClick={onNavigateUp}
                  className={`flex w-full items-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer mb-0.5 ${
                     isUpTarget ? 'bg-accent-fill/14 ring-1 ring-inset ring-accent-fill text-accent-text' : 'text-muted hover:text-text hover:bg-hover'
                  }`}
               >
                  <ChevronLeft size={14} className="shrink-0" />
                  <span className="truncate">{currentFolder.name}</span>
               </button>
            )}
            <SortableContext items={subfolders.map(folder => `folder:${folder.id}`)} strategy={noopStrategy}>
               {subfolders.map(folder => {
                  const isFolderTarget = folderDropTarget?.id === folder.id
                  return (
                  <BinderNavFolder
                     key={folder.id}
                     folder={folder}
                     documentCount={folderDocumentCounts[folder.id] ?? 0}
                     isSelected={selectedFolderId === folder.id}
                     isEditing={editingFolderId === folder.id}
                     isDocumentDragging={isDocumentDragging}
                     isSourceFolder={draggingDocFolderId === folder.id}
                     nestHighlight={isFolderTarget && folderDropTarget!.zone === 'nest'}
                     reorderEdge={isFolderTarget && folderDropTarget!.zone !== 'nest' ? folderDropTarget!.zone : null}
                     onSelect={() => onSelectFolder(folder.id)}
                     onEnter={() => onEnterFolder(folder)}
                     onContextMenu={event => onFolderMenu(folder, event)}
                     onMoreClick={event => onFolderMenu(folder, event)}
                     onCommitRename={name => onCommitRename(folder.id, name)}
                     onCancelRename={onCancelRename}
                  />
                  )
               })}
            </SortableContext>
            {subfolders.length === 0 ? (
               <button
                  type="button"
                  onClick={onNewFolder}
                  className="group/empty mt-1 w-full flex flex-col items-center gap-2.5 px-3 py-6 rounded-lg border border-dashed border-border hover:border-faint hover:bg-hover text-center transition-colors cursor-pointer"
               >
                  <FolderPlus size={26} className="text-faint group-hover/empty:text-muted transition-colors" />
                  <span className="flex flex-col gap-0.5">
                     <span className="text-sm font-medium text-muted">{t.binderNoFolders}</span>
                     <span className="text-xs text-muted">{t.binderNoFoldersHint}</span>
                  </span>
               </button>
            ) : (
               <div className="sticky bottom-0 mt-1 bg-panel">
                  <button
                     type="button"
                     onClick={onNewFolder}
                     className="w-full flex items-center justify-center gap-2 px-2 py-1.5 text-xs font-medium text-muted hover:text-text hover:bg-hover rounded-md border border-dashed border-border hover:border-faint transition-colors cursor-pointer"
                  >
                     <FolderPlus size={13} />
                     {t.binderNewFolder}
                  </button>
               </div>
            )}
         </div>
         )}

         {/* Fills the remaining nav height so the panel keeps its shape in the Templates view. */}
         {isTemplates && <div className="flex-1" />}

         {/* Cancel-move dropzone: dropping here aborts the move (hit-tested by cursor geometry in the
             binder, like the Back button). */}
         {isDragging && (
            <div
               ref={cancelRef}
               className={`binder-cancel-zone shrink-0 m-1.5 flex items-center justify-center gap-1.5 px-2 py-2 rounded-md border border-dashed text-xs font-medium transition-colors ${
                  isCancelTarget ? 'border-red bg-red/10 text-red' : 'border-border text-muted'
               }`}
            >
               <X size={13} />
               {t.binderCancelMove}
            </div>
         )}
      </div>
   )
}
