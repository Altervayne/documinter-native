// -- React Imports --
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// -- Type Imports --
import type { DocState, DocumentKind, Mode, PaneId, PaneNode, SaveStatus } from '../types'
import { isPanelVisible } from '../lib/paneTree'

// -- Atom Imports --
import { Button } from '../atoms/Button'
import { LogoMono } from '../atoms/Logo'

// -- Organism Imports --
import { ExportModal } from './ExportModal'
import { DialogBoundary } from './errors/DialogBoundary'

// -- Molecule Imports --
import { FileMenu } from '../molecules/FileMenu'
import { ViewMenu, type DockPanelToggle, type ViewMenuGroup } from '../molecules/ViewMenu'
import { PreferencesMenu } from '../molecules/PreferencesMenu'
import { DocumentMenu } from '../molecules/DocumentMenu'
import { AboutMenu } from '../molecules/AboutMenu'
import { BinderSwitcher } from '../molecules/BinderSwitcher'
import { WindowControls } from '../molecules/WindowControls'
import { ErrorStatusItem } from '../molecules/errors/ErrorStatusItem'
import { RecoveryStatusItem } from '../molecules/recovery/RecoveryStatusItem'
import { SaveStatusIndicator } from '../molecules/SaveStatusIndicator'

// -- Lib Imports --
import { isTauri } from '../lib/platform'
import { readDocumentFile } from '../lib/documentBackupFile'
import type { DocPresentation } from '../lib/documentRecord'
import type { MintBody } from '../lib/filesystem/mintFile'
import { refusalMessage } from '../lib/refusalMessage'
import { DEFAULT_DOC_ACCENT } from '../lib/documentTemplate'
import { importMarkdownFile } from '../lib/markdown'
import { zoomFitItems, zoomStepItems } from '../lib/typst/zoomMenu'
import type { CanvasZoom, ZoomCommand } from '../lib/typst/canvasZoom'
import type { T } from '../lib/i18n'
import { openTextFile } from '../lib/platform/fileTransfer'
import { fileExtensionOf, fillShown, reportError } from '../lib/errors'

// -- Icon Imports --
import { Eye, Library, PanelLeftClose, Undo2, Redo2, Database } from 'lucide-react'

// -- Hook Imports --
import { useErrorAttention } from '../hooks/useErrorAttention'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useBinderBackend } from '../contexts/BinderBackendContext'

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
   /** Binder vs document context, read from App's binderOpen state. Drives menu greying + actions. */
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
   onToggleBinder:   () => void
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
   /** A Typst document's page template settings (the Document menu's "Page setup...") and the page template
    *  opened in template mode ("Edit page template"). */
   onOpenTypstPageSetup?: () => void
   onEditPageTemplate?:   () => void
   /** Closes the Export dialog and shows a Typst document's failing block. */
   onGoToTypstError?: (nodeId: string) => void
   /** How many slots set to Warn print past their boxes, for the Export dialog's line. */
   typstOverflowSlots?: number
   /** A Typst document's language, and its setter (the Document menu's language row). */
   documentLanguage?:         string | null
   onDocumentLanguageChange?: (language: string) => void
   /** View > Highlight data fields, on a Typst document. */
   highlightDataFields?:         boolean
   onToggleHighlightDataFields?: () => void
   /** A Typst document's page zoom, for View > Page view; null on a Documint document. */
   canvasZoom?:    CanvasZoom | null
   /** Runs a zoom from the View menu; null while the page is not shown, which disables the items. */
   onZoomCommand?: ((command: ZoomCommand) => void) | null
}

// ####################
// # RESPONSIVE COLLAPSE
// ####################

// Draggable slack kept between the left menus and right controls; when the bar can't hold the full
// labels plus this gap, it collapses to icons (see index.css .hdr-compact).
const MIN_DRAG_GAP = 32

/**
 * Measures the title bar and returns whether it must run compact (icon-only). The left and right groups
 * are shrink-0, so their measured widths are the real content widths; when they plus MIN_DRAG_GAP exceed
 * the bar, compact. The natural width is cached so it expands again only once the FULL content fits (no
 * oscillation). Measured before paint so the bar never flashes an overflow. resetKey (mode + language)
 * re-expands to re-measure the fresh label widths.
 */
function useHeaderCompaction(resetKey: string) {
   const [compact, setCompact] = useState(false)
   // Only the setter is used: a window resize bumps it purely to trigger the measuring layout effect.
   const [, setSizeTick] = useState(0)
   const barRef         = useRef<HTMLDivElement>(null)
   const collapsibleRef = useRef<HTMLDivElement>(null)
   const leftRef        = useRef<HTMLDivElement>(null)
   const rightRef       = useRef<HTMLDivElement>(null)
   const naturalWidthRef = useRef(0)
   const prevKeyRef      = useRef(resetKey)

   // A window resize bumps sizeTick so the measuring layout effect re-renders and re-measures.
   useEffect(() => {
      const bar = barRef.current
      if (!bar) return
      const observer = new ResizeObserver(() => setSizeTick(tick => tick + 1))
      observer.observe(bar)
      return () => observer.disconnect()
   }, [])

   // Measured every commit (no deps), so it converges: each setCompact re-measures until the flag settles,
   // a same-value setCompact bails without a re-render. Available width is the COLLAPSIBLE region (the
   // flex-1 box excluding the window controls), so the controls are never part of the budget. A content
   // change (mode / language) while compact drops to expanded first, since compact widths can't tell us
   // the true full-label width.
   // eslint-disable-next-line react-hooks/exhaustive-deps
   useLayoutEffect(() => {
      const collapsible = collapsibleRef.current, left = leftRef.current, right = rightRef.current
      if (!collapsible || !left || !right) return
      const available = collapsible.clientWidth
      const contentChanged = resetKey !== prevKeyRef.current
      prevKeyRef.current = resetKey
      setCompact(wasCompact => {
         if (contentChanged && wasCompact) return false
         if (!wasCompact) {
            naturalWidthRef.current = left.offsetWidth + right.offsetWidth + MIN_DRAG_GAP
            return naturalWidthRef.current > available
         }
         return available < naturalWidthRef.current
      })
   })

   return { compact, barRef, collapsibleRef, leftRef, rightRef }
}

// #############
// # COMPONENT #
// #############

export function HeaderMenuBar({
   mode, document: activeDocument, kind, theme, docTheme, docAccent, previewMode, paneLayout, saveStatus, neverSaved, openTabCount,
   onLoad, onToggleTheme, onSetMode, onTogglePanel, dockPanels, onManualSave, onSaveAs, onSaveAsTemplate,
   onPromoteToTypst, canPromoteToTypst,
   onUndo, onRedo, canUndo, canRedo, onNew, onAddSection, onToggleBinder,
   onImportMarkdownFile, onDocumentImported, onSaveTin, onOpenTin, onDocThemeChange, onDocAccentChange,
   exportOpen, onOpenExport, onCloseExport, onOpenPresentation, onOpenNav,
   onOpenFormat, onOpenTypstPageSetup, onEditPageTemplate, onGoToTypstError, typstOverflowSlots, documentLanguage, onDocumentLanguageChange, highlightDataFields, onToggleHighlightDataFields,
   canvasZoom = null, onZoomCommand = null,
}: HeaderMenuBarProps) {
   const { t, lang, setLang }              = useLang()
   const { showToast }                     = useToast()
   const backend                           = useBinderBackend()

   const isDocumentMode = mode === 'document'
   const hasDocument    = activeDocument !== null
   const isTypst        = kind === 'typst'
   const isMarkdownOnly = !isPanelVisible(paneLayout, 'wysiwyg')

   // Title-bar responsive collapse, keyed on mode + lang (both resize the labels) and on the error status
   // item showing (it widens the right group), so it re-measures.
   const hasUnseenErrors = useErrorAttention().unseen > 0
   const { compact, barRef, collapsibleRef, leftRef, rightRef } = useHeaderCompaction(`${mode}-${lang}-${hasUnseenErrors}`)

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
         {/* data-tauri-drag-region turns the bar's empty areas into the native window drag handle
             (inert in the browser; in Tauri only the region itself drags, so menus stay clickable).
             The OS title bar is off in the shell, so this bar plus WindowControls IS the title bar. It wears
             the band, which the tab strip below continues without a hairline. */}
         <div ref={barRef} data-tauri-drag-region className={`shrink-0 flex items-center gap-1 p-1 px-3 bg-band z-200 ${compact ? 'hdr-compact' : ''}`}>

            {/* Collapsible region: everything EXCEPT the window controls. flex-1 min-w-0 so it yields
                width to the controls first; when low the labels fold, and overflow stays WITHIN this box. */}
            <div ref={collapsibleRef} className="flex-1 min-w-0 flex items-center gap-1">

            {/* Left group: identity + menus. shrink-0 so useHeaderCompaction reads its true content width;
                a drag region so the decorative logo (pointer-events-none) still drags the window. */}
            <div ref={leftRef} data-tauri-drag-region className="flex items-center gap-1 shrink-0 min-w-0">

            {/* Logo + wordmark are decorative: pointer-events-none lets a click fall through to the drag
                region, so grabbing the logo drags the window. The wordmark folds away first (hdr-collapse). */}
            <div className="flex items-center gap-2 mr-3 shrink-0 select-none pointer-events-none">
               {/* The band takes the palette's color, so the mark is drawn in the band's own text color to stay
                   readable on every band (Color, Mono, a custom palette). */}
               <LogoMono className="h-6 w-auto text-band-text" />
               <span className="hdr-collapse font-mono text-lg font-bold text-band-text tracking-tight">Documinter</span>
            </div>

            {/* Native only: the open Binder's name + switch / open / create. Renders nothing on the web
                or before a Binder is open. */}
            <BinderSwitcher openTabCount={openTabCount} />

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
                  viewOptions={isTypst && onToggleHighlightDataFields !== undefined ? [{
                     id:       'highlight-data-fields',
                     label:    t.viewHighlightDataFields,
                     icon:     <Database size={14} />,
                     visible:  highlightDataFields ?? true,
                     onToggle: onToggleHighlightDataFields,
                  }] : []}
                  pageView={canvasZoom === null ? null : pageViewGroup(canvasZoom, onZoomCommand, t)}
                  t={t}
               />
            )}
            {/* Preferences = app-wide settings (chrome theme + language). */}
            <PreferencesMenu
               theme={theme}
               onToggleTheme={onToggleTheme}
               lang={lang}
               onLangChange={setLang}
               t={t}
            />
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
                  onAddSection={isTypst ? undefined : onAddSection}
                  onDocThemeChange={isTypst ? undefined : onDocThemeChange}
                  onDocAccentChange={isTypst ? undefined : onDocAccentChange}
                  onOpenPresentation={isTypst ? undefined : onOpenPresentation}
                  onOpenNavigation={isTypst ? undefined : onOpenNav}
                  onOpenFormat={isTypst ? onOpenTypstPageSetup : onOpenFormat}
                  onEditPageTemplate={isTypst ? onEditPageTemplate : undefined}
                  onOpenExport={onOpenExport}
                  onManualSave={onManualSave}
                  onSaveAs={onSaveAs}
                  onPromoteToTypst={onPromoteToTypst}
                  canPromoteToTypst={canPromoteToTypst}
                  onTogglePreview={isTypst ? undefined : () => onSetMode(previewMode === 'preview' ? 'wysiwyg' : 'preview')}
                  documentLanguage={documentLanguage}
                  onDocumentLanguageChange={isTypst ? onDocumentLanguageChange : undefined}
               />
            )}
            <AboutMenu theme={theme} t={t} />
            </div>

            {/* Spacer: the widest empty band and main drag handle. Flex-grows, so it gives up width first;
                the left / right groups never shrink. */}
            <div data-tauri-drag-region className="flex-1 self-stretch" />

            {/* Right group: status + document actions (window controls are a separate sibling below).
                shrink-0 so its width measures true; a drag region so the save pill drags through. Folds
                to icons under pressure, only after the spacer. */}
            <div ref={rightRef} data-tauri-drag-region className="flex items-center gap-1 shrink-0">

            {/* Failures not yet seen in the error log; opens it. */}
            <ErrorStatusItem />

            {/* Recovery copies waiting for a decision, in any Binder; opens the Recovery copies window. */}
            <RecoveryStatusItem />

            {/* The save-status pill is display-only. pointer-events-none here so its band drags the window;
                its label folds away (hdr-collapse) when compact so it stops reserving width. */}
            {hasDocument && (
               <div className="shrink-0 flex items-center pointer-events-none">
                  <SaveStatusIndicator status={saveStatus} neverSaved={neverSaved} />
               </div>
            )}

            {/* Document history: Undo / Redo, disabled at the ends of the stack. Ctrl+Z / Ctrl+Y live in
                App and keep working regardless of these buttons. */}
            {isDocumentMode && (
               <>
                  <Button
                     variant="band"
                     size="icon"
                     onClick={onUndo}
                     disabled={!canUndo}
                     title={`${t.undoAction} (Ctrl+Z)`}
                     aria-label={t.undoAction}
                  >
                     <Undo2 size={14} />
                  </Button>
                  <Button
                     variant="band"
                     size="icon"
                     onClick={onRedo}
                     disabled={!canRedo}
                     title={`${t.redoAction} (Ctrl+Y)`}
                     aria-label={t.redoAction}
                  >
                     <Redo2 size={14} />
                  </Button>
               </>
            )}

            {/* Binder toggle, always visible; label reflects mode, and it reads as on while the Binder shows. */}
            <Button
               variant={isDocumentMode ? 'band' : 'band-active'}
               onClick={onToggleBinder}
            >
               {isDocumentMode ? <Library size={14} /> : <PanelLeftClose size={14} />}
               <span className="hdr-collapse">{isDocumentMode ? t.openBinder : t.closeBinder}</span>
            </Button>

            {/* Document-only quick actions; Export lives in File -> Export... (Ctrl+E). */}
            {isDocumentMode && hasDocument && !isTypst && (
               <Button
                  variant={previewMode === 'preview' && !isMarkdownOnly ? 'band-active' : 'band'}
                  onClick={handlePreviewClick}
                  disabled={isMarkdownOnly}
               >
                  <Eye size={14} /><span className="hdr-collapse">{t.previewMode}</span>
               </Button>
            )}
            </div>

            </div>

            {/* Native caption buttons, OUTSIDE the collapsible region and never shrunk, so they own the
                right edge and can never be pushed off screen; only the menus to their left fold. Tauri
                shell only (isTauri() is false in the browser, so nothing renders). */}
            {isTauri() && <WindowControls />}
         </div>

         {exportOpen && activeDocument !== null && (
            <DialogBoundary onClose={onCloseExport} surface="export-dialog">
               <ExportModal
                  body={activeDocument}
                  lang={lang}
                  onClose={onCloseExport}
                  onOpenPresentation={onOpenPresentation}
                  onGoToTypstError={onGoToTypstError}
                  typstOverflowSlots={typstOverflowSlots ?? 0}
               />
            </DialogBoundary>
         )}
      </>
   )
}

/** View > Page view of a Typst document: zoom in and out, then Fit width, Fit page and Actual size. */
function pageViewGroup(zoom: CanvasZoom, onZoomCommand: ((command: ZoomCommand) => void) | null, t: T): ViewMenuGroup {
   const fitItems = zoomFitItems(zoom, t)
   return {
      header: t.typstViewPageGroup,
      items:  [...zoomStepItems(t), ...fitItems].map(item => ({
         id:              item.id,
         label:           item.label,
         shortcut:        item.shortcut,
         checked:         item.checked,
         disabled:        onZoomCommand === null,
         separatorBefore: item === fitItems[0],
         onSelect:        () => onZoomCommand?.(item.command),
      })),
   }
}
