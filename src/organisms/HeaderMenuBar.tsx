// -- React Imports --
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

// -- Type Imports --
import type { DocState, DocumentKind, Mode, PaneId, PaneNode, SaveStatus } from '../types'
import { isPanelVisible } from '../lib/paneTree'

// -- Atom Imports --
import { BandButton } from '../atoms/BandButton'

// -- Organism Imports --
import { ExportModal } from './ExportModal'
import { DialogBoundary } from './errors/DialogBoundary'

// -- Molecule Imports --
import { FileMenu } from '../molecules/FileMenu'
import { ViewMenu, type DockPanelToggle } from '../molecules/ViewMenu'
import { PreferencesMenu } from '../molecules/PreferencesMenu'
import { DocumentMenu } from '../molecules/DocumentMenu'
import { AboutMenu } from '../molecules/AboutMenu'
import { BinderSwitcher } from '../molecules/BinderSwitcher'
import { ErrorStatusItem } from '../molecules/errors/ErrorStatusItem'
import { RecoveryStatusItem } from '../molecules/recovery/RecoveryStatusItem'
import { SaveStatusIndicator } from '../molecules/SaveStatusIndicator'

// -- Lib Imports --
import { readDocumentFile } from '../lib/documentBackupFile'
import type { DocPresentation } from '../lib/documentRecord'
import type { MintBody } from '../lib/filesystem/mintFile'
import { refusalMessage } from '../lib/refusalMessage'
import { DEFAULT_DOC_ACCENT } from '../lib/documentTemplate'
import { importMarkdownFile } from '../lib/markdown'
import { pageViewGroup } from '../lib/typst/pageViewMenu'
import type { TypstShellMenus } from '../contexts/typstShell'
import { openTextFile } from '../lib/platform/fileTransfer'
import { fileExtensionOf, fillShown, reportError } from '../lib/errors'
import { giveWayFacts, MIN_DRAG_SPACE_PX, nextGiveWayLevel } from '../lib/bandGiveWay'

// -- Icon Imports --
import { Download, Eye, LayoutGrid, Undo2, Redo2, Database } from 'lucide-react'

// -- Hook Imports --
import { useErrorAttention } from '../hooks/useErrorAttention'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useBinderBackend } from '../contexts/BinderBackendContext'
import { useRecovery } from '../contexts/RecoveryContext'

// ====================
//  Open format sniffing
// ====================

// Route a picked file to the right loader. Extension decides when known; otherwise the content is
// sniffed (`{` -> JSON backup, else Markdown). HTML is export-only and never routed here.
type OpenFormat = 'backup' | 'markdown'

function detectOpenFormat(fileName: string, text: string): OpenFormat {
   const lowerName = fileName.toLowerCase()
   if (lowerName.endsWith('.mint') || lowerName.endsWith('.json')) return 'backup'
   if (lowerName.endsWith('.md') || lowerName.endsWith('.markdown')) return 'markdown'
   // Ambiguous / unknown extension (.txt, none, or anything else): sniff the content.
   const trimmed = text.trimStart()
   if (trimmed.startsWith('{'))   return 'backup'
   return 'markdown'
}

// Everything detectOpenFormat can route; shared by Open (new tab) and Import (new binder record). A
// `.mint` is the native document; `.json` still loads a legacy web-era backup.
const OPEN_FILE_FILTERS = [{ name: 'Documinter document', extensions: ['mint', 'json', 'md', 'markdown', 'txt'] }]

// #########
// # PROPS #
// #########

interface HeaderMenuBarProps {
   /** The Main menu or the documents, derived from App's view. Drives menu greying + actions. */
   mode:             'binder' | 'document'
   /** The active document as the Export dialog reads it: its content by kind, its theme and accent, and
    *  (Documint only) its presentation extras and page format. Null with no document open: the Document menu,
    *  the save status and the document actions stand down. */
   document:         MintBody | null
   /** Authoring kind of the active document (of the last one shown when none is open): the View menu lists the
    *  panes it offers, and the Document menu drops what a Typst document does not carry (sections,
    *  presentation, navigation, page setup). */
   kind:             DocumentKind
   theme:            'dark' | 'light'
   docTheme:         'light' | 'dark'
   docAccent:        string
   /** The editor preview toggle (wysiwyg/preview), distinct from the binder/document mode above. */
   previewMode:      Mode
   paneLayout:       PaneNode
   saveStatus:       SaveStatus
   /** Active tab is a scratch document with real content, never saved to the binder. Shows the
    *  persistent red "Never saved" indicator instead of the ordinary save-status pill. */
   neverSaved:       boolean
   /** How many tabs are open, for the Binder switcher's line saying they stay with this Binder. */
   openTabCount:     number
   onLoad:           (state: DocState, presentation: DocPresentation) => void
   onToggleTheme:    () => void
   onSetMode:        (mode: Mode) => void
   onTogglePanel:    (id: PaneId) => void
   /** The dockable side panels applicable to the active document, shown as toggles in the View menu. */
   dockPanels:       DockPanelToggle[]
   onManualSave:     () => void
   onSaveAs:         () => void
   /** Save the active document's chrome as a reusable template (File -> Save as template). */
   onSaveAsTemplate: () => void
   /** Fork the active Documint document into a fresh Typst tab (one-way). Surfaced in the Document menu. */
   onPromoteToTypst:  () => void
   /** True only when the active document is a Documint doc, gating the promote entry. */
   canPromoteToTypst: boolean
   /** Document history: step back / forward through the active tab's committed edits. Enabled state
    *  follows the tab's undo / redo stacks; the same actions bind to Ctrl+Z / Ctrl+Y in App. */
   onUndo:           () => void
   onRedo:           () => void
   canUndo:          boolean
   canRedo:          boolean
   onNew:            () => void
   /** Add a section to the active document, the Document menu's "Add section" entry. */
   onAddSection:     () => void
   /** The Main menu button: opens the last section visited, or goes back to the documents. */
   onToggleMainMenu: () => void
   onImportMarkdownFile: (source: string) => Promise<void>
   /** Notifies the binder (File -> Import... just added a record behind its back) so its list
    *  picks up the new card without waiting on an unrelated action to refresh it. Binder mode only. */
   onDocumentImported: () => void
   /** Download the whole binder as a `.tin` bundle (File -> Save binder as Tin...). Binder mode only. */
   onSaveTin:          () => void
   /** Open a `.tin` bundle, choosing merge vs replace (File -> Open Tin...). Binder mode only. */
   onOpenTin:          () => void
   onDocThemeChange: (theme: 'light' | 'dark') => void
   onDocAccentChange:(hex: string) => void
   /** Export dialog open state, lifted to App.tsx so the document background context menu's
    *  "Export..." item, this header's File -> Export... and App's Ctrl+E all drive the same modal. */
   exportOpen:       boolean
   onOpenExport:     () => void
   onCloseExport:    () => void
   /** Opens the document-level Presentation window (from the Export dialog's HTML branch and the
    *  Document menu's "Presentation..." entry). */
   onOpenPresentation?: () => void
   /** Opens the document-level Navigation window (the Document menu's "Navigation..." entry). */
   onOpenNav?:          () => void
   /** Opens the document-level Page setup window (the Document menu's "Page setup..." entry). */
   onOpenFormat?: () => void
   /** Closes the Export dialog and shows a Typst document's failing block. */
   onGoToTypstError?: (nodeId: string) => void
   /** Closes the Export dialog and shows a sample's problems. */
   onShowInSample?: (sampleId: string) => void
   /** How many slots set to Warn print past their boxes, for the Export dialog's line. */
   typstOverflowSlots?: number
   /** A Typst document's Document menu, View > Page view and View > Highlight data fields: the objects the Typst
    *  page background's menu reads too (TypstShellContext). Null on a Documint document. */
   typstMenus?: TypstShellMenus | null
}

// #############
// # GIVE WAY  #
// #############

/**
 * Measures row one and returns the give-way level it must draw at (see lib/bandGiveWay). The left and right groups
 * are shrink-0, so their measured widths are the real content widths; with the drag space they are what the row
 * needs. The width needed at each level is cached when the row is drawn at it, so the row steps back up only once
 * the level above is known to fit (no oscillation). Measured before paint so the bar never flashes an overflow.
 * resetKey (anything that changes a label or adds a control) clears the cache and starts again from the full
 * form, since the cached widths no longer describe the content. French gives way by itself: it is the measuring
 * that decides, never a pixel constant.
 */
function useHeaderGiveWay(resetKey: string) {
   const [level, setLevel] = useState(0)
   // Only the setter is used: a window resize bumps it purely to trigger the measuring layout effect.
   const [, setSizeTick] = useState(0)
   const barRef     = useRef<HTMLDivElement>(null)
   const leftRef    = useRef<HTMLDivElement>(null)
   const rightRef   = useRef<HTMLDivElement>(null)
   const widthsRef  = useRef<(number | undefined)[]>([])
   const prevKeyRef = useRef(resetKey)

   // A window resize bumps sizeTick so the measuring layout effect re-renders and re-measures.
   useEffect(() => {
      const bar = barRef.current
      if (!bar) return
      const observer = new ResizeObserver(() => setSizeTick(tick => tick + 1))
      observer.observe(bar)
      return () => observer.disconnect()
   }, [])

   // Measured every commit (no deps), so it converges: each setLevel re-measures until the level settles, a
   // same-value setLevel bails without a re-render. Available width is the row-one slot (the flex-1 box between
   // the band's wordmark and its window controls), so neither is part of the budget. A bar with no width (not laid
   // out) keeps the full form.
   // eslint-disable-next-line react-hooks/exhaustive-deps
   useLayoutEffect(() => {
      const bar = barRef.current, left = leftRef.current, right = rightRef.current
      if (!bar || !left || !right) return
      const available = bar.clientWidth
      const contentChanged = resetKey !== prevKeyRef.current
      prevKeyRef.current = resetKey
      if (contentChanged) {
         widthsRef.current = []
         if (level !== 0) { setLevel(0); return }
      }
      if (available <= 0) return
      widthsRef.current[level] = left.offsetWidth + right.offsetWidth + MIN_DRAG_SPACE_PX
      setLevel(nextGiveWayLevel(level, available, widthsRef.current))
   })

   return { level, barRef, leftRef, rightRef }
}

// One group of controls on row one: 4 px between its members.
function Cluster({ children }: { children: ReactNode }) {
   return <div className="shrink-0 flex items-center gap-1">{children}</div>
}

// #############
// # COMPONENT #
// #############

export function HeaderMenuBar({
   mode, document: activeDocument, kind, theme, docTheme, docAccent, previewMode, paneLayout, saveStatus, neverSaved, openTabCount,
   onLoad, onToggleTheme, onSetMode, onTogglePanel, dockPanels, onManualSave, onSaveAs, onSaveAsTemplate,
   onPromoteToTypst, canPromoteToTypst,
   onUndo, onRedo, canUndo, canRedo, onNew, onAddSection, onToggleMainMenu,
   onImportMarkdownFile, onDocumentImported, onSaveTin, onOpenTin, onDocThemeChange, onDocAccentChange,
   exportOpen, onOpenExport, onCloseExport, onOpenPresentation, onOpenNav,
   onOpenFormat, onGoToTypstError, onShowInSample, typstOverflowSlots, typstMenus = null,
}: HeaderMenuBarProps) {
   const { t, lang, setLang }              = useLang()
   const { showToast }                     = useToast()
   const backend                           = useBinderBackend()

   const isDocumentMode = mode === 'document'
   const hasDocument    = activeDocument !== null
   const isTypst        = kind === 'typst'
   const isMarkdownOnly = !isPanelVisible(paneLayout, 'wysiwyg')

   // Row-one give-way, keyed on what changes a label or adds a control: the mode and language (they resize the
   // labels), the document and its kind (Preview, the save state) and the two counts (they widen the right group),
   // so a change re-measures from the full form.
   const unseenErrors  = useErrorAttention().unseen
   const recoveryCount = useRecovery()?.copyCount ?? 0
   const { level, barRef, leftRef, rightRef } = useHeaderGiveWay(`${mode}-${lang}-${hasDocument}-${kind}-${unseenErrors}-${recoveryCount}`)
   const facts    = giveWayFacts(level)
   const gapClass = facts.countsTight ? 'gap-2' : 'gap-3'

   // =============
   //  File actions
   // =============

   // Unified Open: one picker, format-detected and handed to the matching loader (JSON backup / Markdown).
   // Both paths land in the editor (leaving binder mode); the toast reflects the detected format.
   async function handleOpen() {
      let picked
      try {
         picked = await openTextFile({ filters: OPEN_FILE_FILTERS })
      } catch (error) {
         reportError('import.file', error, { trigger: 'menu' }, { shown: t.readFileFailed })
         return
      }
      if (!picked) return
      try {
         const format = detectOpenFormat(picked.name, picked.text)
         if (format === 'backup') {
            const read = readDocumentFile(picked.text)
            if (read.status === 'refused') { showToast(refusalMessage(read.reason, t), { type: 'error' }); return }
            onLoad(read.state, read.presentation)
            showToast(t.documentImported, { type: 'success' })
         } else {
            await onImportMarkdownFile(picked.text)
            showToast(t.markdownImported, { type: 'success' })
         }
      } catch (error) {
         reportError('import.file', error, { trigger: 'menu', fileExtension: fileExtensionOf(picked.name) }, {
            shown: fillShown(t.openFileFailed, { name: picked.name }),
         })
      }
   }

   // Binder Import: the same picker + detection as handleOpen, but the loaded document becomes a new
   // binder record (saveDocument, no existingId) in the root instead of a tab. Never touches the open
   // tabs or leaves binder mode; the caller bumps the binder list so the card shows up right away.
   async function handleImport() {
      let picked
      try {
         picked = await openTextFile({ filters: OPEN_FILE_FILTERS })
      } catch (error) {
         reportError('import.binder', error, { trigger: 'menu' }, { shown: t.readFileFailed })
         return
      }
      if (!picked) return
      try {
         const format = detectOpenFormat(picked.name, picked.text)
         if (format === 'backup') {
            const read = readDocumentFile(picked.text)
            if (read.status === 'refused') { showToast(refusalMessage(read.reason, t), { type: 'error' }); return }
            await backend.saveDocument(read.state, read.presentation)
         } else {
            const loaded = importMarkdownFile(picked.text)
            const state: DocState = { kind: 'documint', meta: loaded.meta, sections: loaded.sections }
            await backend.saveDocument(state, { docTheme: 'light', docAccent: DEFAULT_DOC_ACCENT })
         }
         onDocumentImported()
         showToast(t.binderImportSuccess, { type: 'success' })
      } catch (error) {
         reportError('import.binder', error, { trigger: 'menu', fileExtension: fileExtensionOf(picked.name) }, {
            shown: fillShown(t.importFileFailed, { name: picked.name }),
         })
      }
   }

   function handlePreviewClick() {
      onSetMode(previewMode === 'preview' ? 'wysiwyg' : 'preview')
   }

   // =======
   //  Render
   // =======

   return (
      <>
         {/* Row one of the band (AppBand), between its wordmark and its window controls. data-tauri-drag-region
             turns the empty areas into the native window drag handle (inert in the browser; in Tauri only the
             region itself drags, so no button carries it). flex-1 min-w-0 so it yields width to the controls
             first; when low the labels fold, and overflow stays WITHIN this box. No padding of its own: the band
             owns the wordmark and the window controls, and the budget excludes both. */}
         <div ref={barRef} data-tauri-drag-region data-give-way-level={level} className="flex-1 min-w-0 self-stretch flex items-center">

            {/* Left group: the places and the menus. shrink-0 so useHeaderGiveWay reads its true content width.
                12 px between clusters, 8 at the last level. */}
            <div ref={leftRef} data-tauri-drag-region className={`flex items-center shrink-0 min-w-0 ${gapClass}`}>

            {/* The Main menu entry: opens the last section visited and reads as on while the Main menu shows; again
                goes back to the documents. Native only: the open Binder's name beside it, a switcher that moves to
                the Main menu's rail later. */}
            <Cluster>
               <BandButton
                  icon={<LayoutGrid size={16} />}
                  label={facts.verbsFolded ? null : t.mainMenu}
                  name={t.mainMenu}
                  title={t.mainMenuTitle}
                  onClick={onToggleMainMenu}
                  on={!isDocumentMode}
               />
               <BinderSwitcher openTabCount={openTabCount} folded={facts.verbsFolded} />
            </Cluster>

            <Cluster>
               <FileMenu
                  mode={mode}
                  hasDocument={hasDocument}
                  onNewDocument={onNew}
                  onOpen={handleOpen}
                  onSave={onManualSave}
                  onSaveAs={onSaveAs}
                  onSaveAsTemplate={onSaveAsTemplate}
                  onExport={onOpenExport}
                  onImport={handleImport}
                  onSaveTin={onSaveTin}
                  onOpenTin={onOpenTin}
                  t={t}
               />
               {isDocumentMode && (
                  <ViewMenu
                     kind={kind}
                     paneLayout={paneLayout}
                     onTogglePanel={onTogglePanel}
                     panesDisabled={!hasDocument}
                     dockPanels={dockPanels}
                     viewOptions={isTypst && typstMenus !== null ? [{
                        id:       'highlight-data-fields',
                        label:    t.viewHighlightDataFields,
                        icon:     <Database size={14} />,
                        visible:  typstMenus.highlightDataFields.isOn,
                        onToggle: typstMenus.highlightDataFields.onToggle,
                     }] : []}
                     pageView={typstMenus?.pageView == null ? null : pageViewGroup(typstMenus.pageView, t)}
                     t={t}
                  />
               )}
               {/* Document = the per-document customization set, sharing its entries with the document-background
                   context menu via buildDocumentMenuEntries. Document mode only; in preview readOnly just
                   disables "Add section". A Typst document prints light in the default accent: no theme or accent.
                   Greyed out with no document open. */}
               {isDocumentMode && (
                  <DocumentMenu
                     t={t}
                     disabled={!hasDocument}
                     docTheme={docTheme}
                     docAccent={docAccent}
                     previewMode={previewMode}
                     readOnly={previewMode === 'preview'}
                     onPromoteToTypst={onPromoteToTypst}
                     canPromoteToTypst={canPromoteToTypst}
                     // A Typst document's entries are the very object its page background's menu reads.
                     {...(isTypst ? typstMenus?.documentMenu : {
                        onAddSection,
                        onDocThemeChange,
                        onDocAccentChange,
                        onOpenPresentation,
                        onOpenNavigation: onOpenNav,
                        onOpenFormat,
                        onOpenExport,
                        onManualSave,
                        onSaveAs,
                        onTogglePreview: () => onSetMode(previewMode === 'preview' ? 'wysiwyg' : 'preview'),
                     })}
                  />
               )}
               {/* Stand-ins: Preferences (the Settings page replaces it, AS8) and About (its page, AS6). They fold
                   to icons before the row runs out of room, since they are not part of the drawn row. */}
               <PreferencesMenu
                  theme={theme}
                  onToggleTheme={onToggleTheme}
                  lang={lang}
                  onLangChange={setLang}
                  t={t}
                  folded={facts.verbsFolded}
               />
               <AboutMenu theme={theme} t={t} folded={facts.verbsFolded} />
            </Cluster>
            </div>

            {/* Spacer: the widest empty band and main drag handle, 48 px at least. Flex-grows, so it gives up
                width first; the left / right groups never shrink. */}
            <div data-tauri-drag-region className="flex-1 self-stretch min-w-12" />

            {/* Right group: status + document actions (the window controls belong to the band). shrink-0 so its
                width measures true. */}
            <div ref={rightRef} data-tauri-drag-region className={`flex items-center shrink-0 ${gapClass}`}>

            {/* Failures not yet seen in the error log, and the recovery copies waiting for a decision; each opens
                its window until the Main menu has the sections. */}
            {(unseenErrors > 0 || recoveryCount > 0) && (
               <Cluster>
                  <ErrorStatusItem tight={facts.countsTight} />
                  <RecoveryStatusItem tight={facts.countsTight} />
               </Cluster>
            )}

            {/* The save state is text, not a button; the document's own, so the workspace only. */}
            {isDocumentMode && hasDocument && (
               <Cluster>
                  <SaveStatusIndicator status={saveStatus} neverSaved={neverSaved} folded={facts.saveFolded} />
               </Cluster>
            )}

            {/* Document history: Undo / Redo, disabled at the ends of the stack. Ctrl+Z / Ctrl+Y live in
                App and keep working regardless of these buttons. */}
            {isDocumentMode && (
               <Cluster>
                  <BandButton
                     icon={<Undo2 size={16} />}
                     label={null}
                     name={t.undoAction}
                     title={`${t.undoAction} (Ctrl+Z)`}
                     onClick={onUndo}
                     disabled={!canUndo}
                  />
                  <BandButton
                     icon={<Redo2 size={16} />}
                     label={null}
                     name={t.redoAction}
                     title={`${t.redoAction} (Ctrl+Y)`}
                     onClick={onRedo}
                     disabled={!canRedo}
                  />
               </Cluster>
            )}

            {/* Document verbs: Preview (a Documint document only) and Export, which is also in File and Ctrl+E. */}
            {isDocumentMode && (
               <Cluster>
                  {hasDocument && !isTypst && (
                     <BandButton
                        icon={<Eye size={16} />}
                        label={facts.verbsFolded ? null : t.previewMode}
                        name={t.previewMode}
                        onClick={handlePreviewClick}
                        on={previewMode === 'preview' && !isMarkdownOnly}
                        disabled={isMarkdownOnly}
                     />
                  )}
                  <BandButton
                     icon={<Download size={16} />}
                     label={facts.verbsFolded ? null : t.exportButton}
                     name={t.exportButton}
                     title={`${t.exportButton} (Ctrl+E)`}
                     onClick={onOpenExport}
                     disabled={!hasDocument}
                  />
               </Cluster>
            )}
            </div>

         </div>

         {exportOpen && activeDocument !== null && (
            <DialogBoundary onClose={onCloseExport} surface="export-dialog">
               <ExportModal
                  body={activeDocument}
                  lang={lang}
                  onClose={onCloseExport}
                  onOpenPresentation={onOpenPresentation}
                  onGoToTypstError={onGoToTypstError}
                  onShowInSample={onShowInSample}
                  typstOverflowSlots={typstOverflowSlots ?? 0}
               />
            </DialogBoundary>
         )}
      </>
   )
}
