// -- React Imports --
import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction, type ReactNode } from 'react'
import { flushSync } from 'react-dom'

// -- Library Imports --
import { arrayMove } from '@dnd-kit/sortable'

// -- Lib / Util Imports --
import { mkBlock, mkSection, isEmptyDocument } from './lib/document'
import { withNewBlock, type NewBlockPlace } from './lib/documintCatalog/clickPlace'
import { translations, type Lang, type T } from './lib/i18n'
import { readAutosave, clearLegacyAutosave } from './lib/autosaveStorage'
import { NameTakenError } from './lib/filesystem/filesystemBackend'
import { tinExportFailureText, tinImportFailureText } from './lib/tinFailureMessage'
import { loadSessionDocuments, saveAndReadBack, saveCopyToFolder, SaveAsCopyLeftError } from './lib/documentPersistence'
import { createDiskQuestions } from './lib/diskQuestions'
import { createFirstSaves } from './lib/firstSaves'
import { createOwnSaves } from './lib/ownSaves'
import { readMint } from './lib/filesystem/mintFile'
import { refusalMessage } from './lib/refusalMessage'
import { applyTypstOperation, holdsSameContent, mintBodyOf, saveArgumentsOf, snapshotOf, tabFromLoaded, withLoadedContent, withRestoredSnapshot, withSavedVersion, withSnapshot, withTabSaveStatus } from './lib/openDocument'
import { classifyDiskChange } from './lib/native/diskConflict'
import { binderRelativePath, fileNameOf, readLaunchFileText, readLaunchFileBytes } from './lib/native/launchFile'
import type { ReadOnlyReason } from './lib/blockClipboard/menuState'
import type { DocPresentation } from './lib/documentRecord'
import type { TinImportSummary } from './lib/tinMapping'
import { parseTin, gunzipToString, downloadTin, tinDownloadName, type TinFile } from './lib/tinFile'
import { readTinQuestions, type CountedTinQuestion } from './lib/readTinQuestions'
import type { SchemaTakes } from './lib/tinSchemas'
import { ROOT_FOLDER_ID } from './lib/binderConstants'
import { parseTemplateFile } from './lib/filesystem/templateFile'
import { instantiateTemplate, captureTemplate, applyTemplateChrome, DEFAULT_DOC_ACCENT, type DocumentTemplate } from './lib/documentTemplate'
import { freshTemplateCopy, isTypstTemplate, type LibraryTemplate } from './lib/libraryTemplate'
import { instantiateTypstTemplate, type TypstTemplate } from './lib/typst/templateLibrary/typstTemplate'
import { withTemplatePaper } from './lib/typst/templateLibrary/templatePaper'
import {
   emptyHistory, recordEdit, applyUndo, applyRedo, canUndo, canRedo,
   historyLimitsOf,
   type HistoryStep, type RecordOptions, type UndoHistory,
} from './lib/undoHistory'
import { blankTypstDocument } from './lib/typst/model/blank'
import { TYPST_DOCUMENT_LOOK } from './lib/typst/emitDocument'
import { afterNextPaint, isPerfTraceEnabled, noteEditOrigin, noteTraceSpan, nowMs } from './lib/typst/perfTrace'
import { cloneTypstWithFreshIds } from './lib/typst/model/clone'
import { findNode } from './lib/typst/model/nodeIndex'
import { collectPromotionImageSources, type DocumintSource, type PromotionResult } from './lib/typst/model/promote'
import { promoteAsCopy } from './lib/typst/model/promotionModes'
import { assetKeyLookup, prepareAssetKeys } from './lib/typst/model/assetKeys'
import { documentLanguageOf, setDocumentLanguage } from './lib/typst/model/documentLanguage'
import { readHighlightDataFields, writeHighlightDataFields } from './lib/typst/highlightDataFields'
import { isTypstTextUndoKind, TYPST_DOCUMENT_LANGUAGE_UNDO_KIND } from './lib/typst/model/undoKinds'
import { takeSchema } from './lib/typst/schemas/matchFields'
import { densityOf } from './lib/typst/model/density'
import { resolvedGuideCategories } from './lib/typst/model/guideCategories'
import { setGuideCategoryShown } from './lib/typst/model/guideCategoryOperations'
import { newGuideAtCenter } from './lib/typst/newGuideDefaults'
import type { NodeId, OperationResult, TypstDocument } from './lib/typst/model/types'
import { fillCounted, fillShown, reportError, type ErrorContext } from './lib/errors'
import { publishOpenDocuments, mirroredChangeCount } from './lib/recovery/recoveryMirror'
import { lastSavedAt } from './lib/recovery/documentStanding'
import { isRecoveryOfferHeld, readRestoredTabs, releaseRecoveryOfferHold, writeRestoredTabs } from './lib/recovery/restoredTabs'
import { holdSwitchNotice, keepTabsAsCopies, removeQuietly, tabsKeptOnSwitch, takeSwitchNotice } from './lib/recovery/switchKeptTabs'
import { canSaveTab, firstTabHoldingOffer, prepareRecoveryLaunch } from './lib/recovery/recoveryOffer'
import { binderPathsIgnoreCase, nativeRecoveryStore } from './lib/recovery/nativeRecoveryCopies'
import { typstNodeLabel } from './lib/typst/nodeLabel'
import { isTauri } from './lib/platform'
import { readBinderRegistry } from './lib/native/binderRegistry'
import { isPanelVisible as isPaneVisible } from './lib/paneTree'
import {
   readLastDocumentKind, readLaunchTabs, readLengthUnit, readShowGuides, readShowRulers, writeLastDocumentKind, writeLengthUnit,
   writeShowGuides, writeShowRulers,
} from './lib/appSettings'
import { closeTabIn, launchTabSet } from './lib/tabList'
import { readNewDocumentDefaults } from './lib/newDocumentDefaults'

// -- Hook Imports --
import { useSectionMutations } from './hooks/useSectionMutations'
import { useAppShortcuts } from './hooks/useAppShortcuts'
import { useSaveOnLeave, useSchemaSession } from './hooks/useSchemaDraft'
import { useReviewTabs } from './hooks/useReviewTabs'
import { useTabSkips } from './hooks/useTabSkips'
import { tabReviewKey } from './lib/schemaReview'
import { useTabScrollMemory } from './hooks/useTabScrollMemory'
import { useBlockClipboard } from './hooks/useBlockClipboard'
import { useBlockMutations } from './hooks/useBlockMutations'
import { useContainerMutations } from './hooks/useContainerMutations'

// -- Context Imports --
import { DocumentMutationsContext } from './contexts/DocumentMutationsContext'
import { LangProvider, useLang } from './contexts/LangContext'
import { LengthUnitContext } from './contexts/LengthUnitContext'
import { useToast, type ToastAction } from './contexts/ToastContext'
import { useUndoOffers } from './hooks/useUndoOffers'
import { useBinderBackend } from './contexts/BinderBackendContext'
import { useNativeBinderControls, type PendingLaunchOpen } from './contexts/NativeBinderContext'
import { TypstDeferredDocument, TypstEditingProvider, type TypstCommitOptions, type TypstEditing, type TypstHistoryCaret } from './contexts/TypstEditingContext'
import { TypstShellProvider } from './contexts/TypstShellContext'
import { DocumentSchemaProvider } from './contexts/DocumentSchemaProvider'
import { DocumintCanvasBridgeProvider } from './contexts/DocumintCanvasBridge'
import type { TypstShellMenus } from './contexts/typstShell'
import { SurfaceRecoveryContext, type SurfaceRecovery } from './contexts/SurfaceRecoveryContext'
import { useTypstEditingState } from './hooks/useTypstEditingState'
import { restoreTextCaret } from './hooks/useTypstTextEditing'
import { compileTypstEditAhead } from './hooks/useTypstCompile'
import { useTabCanvasZoom } from './hooks/useTabCanvasZoom'
import { zoomAfter, type ZoomCommand } from './lib/typst/canvasZoom'
import { INITIAL_VIEW_STATE, backToWorkspace, openSection, shownView, toggleSection, type MainMenuSection, type ViewState } from './lib/appView'
import { useTypstAssetRetention } from './hooks/useTypstAssetRetention'
import { useTypstTemplateSaving } from './hooks/useTypstTemplateSaving'
import { useRecoveryCopies } from './hooks/useRecoveryCopies'
import { useErrorAttention } from './hooks/useErrorAttention'
import { isPressDocument } from './lib/typst/press/isPressDocument'
import { useRecoveryActions } from './hooks/useRecoveryActions'
import { RecoveryContext } from './contexts/RecoveryContext'
import { UndoOfferContext } from './contexts/UndoOfferContext'

// -- Component Imports --
import { AppBand } from './organisms/AppBand'
import { HeaderMenuBar } from './organisms/HeaderMenuBar'
import { DocumentTitleBar } from './organisms/DocumentTitleBar'
import { DockedWorkspace } from './organisms/DockedWorkspace'
import { StructurePanelBody } from './organisms/StructurePanelBody'
import { PagesPanelBody } from './organisms/PagesPanelBody'
import { AnchorsPanelBody } from './organisms/AnchorsPanelBody'
import { FormatPanelBody } from './organisms/FormatPanelBody'
import { PresentationPanelBody } from './organisms/PresentationPanelBody'
import { NavPanelBody } from './organisms/NavPanelBody'
import { TemplatesPanelBody } from './organisms/TemplatesPanelBody'
import { TypstTemplatesPanelBody } from './organisms/TypstTemplatesPanelBody'
import { SaveTypstTemplateDialog } from './organisms/SaveTypstTemplateDialog'
import { TypstPreviewPanel } from './organisms/TypstPreviewPanel'
import { TypstCanvasEditor } from './organisms/TypstCanvasEditor'
import { TypstFooterBar } from './organisms/TypstFooterBar'
import { TypstLeafEditor } from './organisms/TypstLeafEditor'
import { TypstNewGuideWindow } from './organisms/TypstNewGuideWindow'
import { TypstShapeLibrary } from './organisms/TypstShapeLibrary'
import { TypstStructurePanel } from './organisms/TypstStructurePanel'
import { TypstBlockPanel } from './organisms/TypstBlockPanel'
import { TypstBlocksPanel } from './organisms/TypstBlocksPanel'
import { DocumintBlocksPanel } from './organisms/DocumintBlocksPanel'
import { TypstOutlinePanel } from './organisms/TypstOutlinePanel'
import { TypstDataPanel } from './organisms/TypstDataPanel'
import { TypstPressHost } from './organisms/TypstPressHost'
import { TypstStylesPanel } from './organisms/TypstStylesPanel'
import { TypstConditionalsPanel } from './organisms/TypstRules/TypstConditionalsPanel'
import { TypstSourcePane } from './organisms/TypstSourcePane'
import { useDockState } from './hooks/useDockState'
import { usePagesPanelData } from './hooks/usePagesPanelData'
import { printDocument, computeDocumentPages } from './lib/exportLayout'
import { ALL_PANEL_IDS, applicablePanels, PANEL_REGISTRY, type PanelContext } from './lib/panelRegistry'
import { isPanelVisible } from './lib/dockPolicy'
import type { DockPanelToggle } from './molecules/ViewMenu'
import type { PanelId } from './lib/dockLayout'
import { WysiwygArea } from './organisms/WysiwygArea'
import { MarkdownPanel } from './organisms/MarkdownPanel'
import { WorkspaceLayout } from './organisms/WorkspaceLayout'
import { MainMenu } from './organisms/MainMenu'
import type { SettingsCategoryId } from './organisms/MainMenu/Settings/settingsIndex'
import { MainMenuActions } from './organisms/MainMenu/MainMenuActions'
import { MainMenuRowTwo } from './organisms/MainMenu/MainMenuRowTwo'
import { SchemasSection } from './organisms/MainMenu/Schemas'
import { TemplatesSection } from './organisms/MainMenu/Templates'
import type { SectionVerbs } from './organisms/MainMenu/sectionVerbs'
import type { HomeOpenTab } from './organisms/MainMenu/Home'
import { NoDocumentPanel } from './molecules/NoDocumentPanel'
import { Binder } from './organisms/Binder'
import { ConfirmDialog } from './molecules/ConfirmDialog'
import { DiskConflictDialog } from './molecules/DiskConflictDialog'
import { TinImportDialog } from './molecules/TinImportDialog'
import { TinSchemasDialog } from './organisms/TinSchemasDialog'
import { SaveAsDialog } from './molecules/SaveAsDialog'
import { PromptDialog } from './molecules/PromptDialog'
import { NewDocumentDialog } from './molecules/NewDocumentDialog'
import { PromoteToTypstDialog } from './organisms/PromoteToTypstDialog'
import { ToastContainer } from './atoms/ToastContainer'
import { UpdateDialog } from './organisms/UpdateDialog'
import { dismissUpdatePrompt } from './lib/updater/updaterStore'
import { RecoveryBar } from './molecules/recovery/RecoveryBar'
import { SurfaceBoundary } from './organisms/errors/SurfaceBoundary'
import { HeaderBoundary } from './organisms/errors/HeaderBoundary'
import { EditingAreaBoundary } from './organisms/errors/EditingAreaBoundary'
import { TabStripBoundary } from './organisms/errors/TabStripBoundary'
import { BinderBoundary } from './organisms/errors/BinderBoundary'
import { SchemasBoundary } from './organisms/errors/SchemasBoundary'
import { TemplatesBoundary } from './organisms/errors/TemplatesBoundary'
import { SchemaConflict } from './organisms/SchemaEditor/SchemaConflict'
import { DialogBoundary } from './organisms/errors/DialogBoundary'
import { FloatingWindowBoundary } from './organisms/errors/FloatingWindowBoundary'

// -- Icon Imports --
import { Code, Pencil } from 'lucide-react'

// -- Markdown Imports --
import { importMarkdownFile } from './lib/markdown'

// -- Platform Imports --
import { openBinaryFile } from './lib/platform/fileTransfer'

// -- Type Imports --
import type { BinderDocumentRecord, BinderFolderRecord, BlockType, DocMeta, DocState, DocumentKind, Mode, OpenDocument, PaneId, SaveStatus, Section } from './types'
import type { DocPresentationExtras } from './lib/presentation'
import type { DocFormat, PageKind } from './lib/format'
import type { NewDocumentRequest } from './lib/newDocumentChoice'
import type { PendingLaunchOpen as LaunchOpen } from './contexts/NativeBinderContext'
import type { BinderBackend } from './lib/binderBackend'
import type { PageShape } from './lib/typst/paperCatalog'
import type { LengthUnit } from './lib/lengthUnits'
import { useWorkspaceState } from './hooks/useWorkspaceState'
import { useDocumentPages } from './hooks/useDocumentPages'
import { useActiveDocument } from './hooks/useActiveDocument'

const EMPTY_META: DocMeta = { title: '', fields: [] }
// What the Documint-only surfaces read on a Typst tab, where they are never shown.
const NO_SECTIONS: Section[] = []

type DocumintTab = Extract<OpenDocument, { kind: 'documint' }>
// Debounce before re-running the offscreen height measure, so a burst of keystrokes measures once on the
// pause. The canvas paginates synchronously from cached heights every render; only the heights settle later.
const PAGINATION_DEBOUNCE_MS = 180

// Where the recovery copies are kept: the app's data folder, through the native side. Nowhere outside it.
const RECOVERY_STORE = isTauri() ? nativeRecoveryStore : null

// What resets a crashed surface while no tab is open: the first document opened starts it fresh.
const NO_TAB_RESET_KEY = 'no-tab'

// How many times a tab is written before it is left, while it is edited during each write.
const FLUSH_PASSES = 3
// The turns waited for a render to bring openDocumentsRef up to date.
const MIRROR_TRIES = 100

// The Typst panel bodies, made once: they take no props, so the same element on every render of App lets a panel
// render only for the document, the tab state and the contexts it reads.
const TYPST_PANEL_BODIES = {
   structure:    <TypstDeferredDocument><TypstStructurePanel /></TypstDeferredDocument>,
   blocks:       <TypstDeferredDocument><TypstBlocksPanel /></TypstDeferredDocument>,
   block:        <TypstDeferredDocument><TypstBlockPanel /></TypstDeferredDocument>,
   outline:      <TypstDeferredDocument><TypstOutlinePanel /></TypstDeferredDocument>,
   data:         <TypstDeferredDocument><TypstDataPanel /></TypstDeferredDocument>,
   conditionals: <TypstDeferredDocument><TypstConditionalsPanel /></TypstDeferredDocument>,
   styles:       <TypstStylesPanel />,
}

/** A Typst edit whose compile ahead of the render waits for the hand-over: the tab, the document the first edit not
 *  yet compiled was made on, the document as edited, and what the compile reads beside it. */
interface PendingEditAhead {
   documentKey: string
   previous:    TypstDocument
   document:    TypstDocument
   title:       string
   t:           T
   lang:        Lang
}

/** What a failure report may say about a tab's document: its kind, its id and its title, never its content. */
function documentErrorContext(tab: OpenDocument | undefined): ErrorContext {
   if (tab === undefined) return {}
   return { documentKind: tab.kind, documentId: tab.documentId ?? undefined, documentTitle: tab.meta.title }
}

// A fresh blank tab: new identity, no binder record yet, clean. Shared by New, the binder's New (seeds its folder)
// and the "New document" launch setting.
function createBlankDocument(sectionTitle: string, pendingFolderId: string | null = null): DocumintTab {
   return {
      tabKey:    crypto.randomUUID(),
      kind:      'documint',
      meta:      EMPTY_META,
      sections:  [mkSection(sectionTitle)],
      docTheme:  'light',
      docAccent: DEFAULT_DOC_ACCENT,
      documentId:            null,
      saveStatus:            'clean',
      pendingNewDocFolderId: pendingFolderId,
      syncedUpdatedAt:       null,
   }
}

// A fresh blank Typst tab: one page master on the page chosen at creation, margins scaled to its paper on the round
// values of the unit lengths show in, an empty title and one empty paragraph. No binder record yet, clean, like
// createBlankDocument.
function createBlankTypstDocument(page: PageShape, masterName: string, pendingFolderId: string | null, lengthUnit: LengthUnit): OpenDocument {
   return {
      tabKey:    crypto.randomUUID(),
      kind:      'typst',
      meta:      EMPTY_META,
      typst:     blankTypstDocument({ page, masterName, newId: () => crypto.randomUUID(), lengthUnit }),
      ...TYPST_DOCUMENT_LOOK,
      documentId:            null,
      saveStatus:            'clean',
      pendingNewDocFolderId: pendingFolderId,
      syncedUpdatedAt:       null,
   }
}

// A fresh tab pre-styled from a template: a blank body wearing the template's chrome (meta scaffold with
// fresh field ids, theme, accent, presentation, format). No binder record yet, clean, like createBlankDocument.
function createDocumentFromTemplate(template: DocumentTemplate, sectionTitle: string, pendingFolderId: string | null = null): DocumintTab {
   // Wrap randomUUID so it keeps its `crypto` receiver (an unbound reference throws Illegal invocation).
   const chrome = instantiateTemplate(template, () => crypto.randomUUID())
   return {
      tabKey:    crypto.randomUUID(),
      kind:      'documint',
      meta:      chrome.meta,
      sections:  [mkSection(sectionTitle)],
      docTheme:  chrome.docTheme,
      docAccent: chrome.docAccent,
      presentation: chrome.presentation,
      format:       chrome.format,
      documentId:            null,
      saveStatus:            'clean',
      pendingNewDocFolderId: pendingFolderId,
      syncedUpdatedAt:       null,
   }
}

// A fresh tab made from a Typst template: its content with fresh ids, its accent and theme, and moved to another
// paper when one was chosen for it. No binder record yet, clean and untitled, like createBlankDocument.
/** The page a Typst template's new document is moved to, and whether its margins are scaled to it (on the round
 *  values of the unit lengths show in). */
interface TemplatePaperChoice {
   page:         PageShape
   scaleMargins: boolean
   lengthUnit:   LengthUnit
}

function createDocumentFromTypstTemplate(template: TypstTemplate, pendingFolderId: string | null = null, paper: TemplatePaperChoice | null = null): OpenDocument {
   const made = instantiateTypstTemplate(template, () => crypto.randomUUID())
   return {
      tabKey:    crypto.randomUUID(),
      kind:      'typst',
      meta:      EMPTY_META,
      typst:     paper === null ? made.typst : withTemplatePaper(made.typst, paper.page, paper.scaleMargins, paper.lengthUnit),
      ...TYPST_DOCUMENT_LOOK,
      documentId:            null,
      saveStatus:            'clean',
      pendingNewDocFolderId: pendingFolderId,
      syncedUpdatedAt:       null,
   }
}

/** The one document of the "New document" launch setting: a blank of the type the New document dialog opens on,
 *  a Typst one on the last paper used. */
function createLaunchDocument(t: T): OpenDocument {
   const defaults = readNewDocumentDefaults()
   return defaults.kind === 'typst'
      ? createBlankTypstDocument(defaults.blankTypstPage, t.typstDefaultMasterName, null, readLengthUnit())
      : createBlankDocument(t.defaultSectionTitle)
}

/** A launched file that opens a tab of its own (an import opens none). */
function opensTab(launch: LaunchOpen | null): boolean {
   return launch !== null && (launch.kind === 'binder-doc' || launch.kind === 'loose')
}

/** Runs `task`, then `settle` whether it resolved or threw; a failure still rejects after `settle`. Out of the
 *  component, which the React Compiler does not compile with a `finally` in it. */
async function settleAfter(task: () => Promise<void>, settle: () => void): Promise<void> {
   try {
      await task()
   } finally {
      settle()
   }
}

/** The folder a Binder document is filed in; null at the root. */
async function folderOfDocument(backend: BinderBackend, documentId: string): Promise<BinderFolderRecord | null> {
   const folderId = await backend.getDocumentFolderId(documentId)
   return folderId && folderId !== '0' ? backend.getFolder(folderId) : null
}

/** The id of the Binder document a launched file is, found by its path in the Binder; null for none. */
async function launchedDocumentIdOf(backend: BinderBackend, binderRoot: string, filePath: string): Promise<string | null> {
   const relativePath = binderRelativePath(binderRoot, filePath)
   return relativePath !== null && backend.resolveDocumentByRelativePath
      ? backend.resolveDocumentByRelativePath(relativePath)
      : null
}

export default function App() {
   // The active persistence backend: every save / load / list goes through it, so the storage engine can
   // be swapped without touching the handlers below.
   const backend = useBinderBackend()

   // Native only: the Binder-switcher controls + a pending `.mint` launch to open. Null on the web.
   const nativeBinder = useNativeBinderControls()
   // The Binder this App shows, constant for its life: a switch remounts App. Its tabs are kept under it.
   const binderPath = nativeBinder?.activePath ?? null
   const ignoreBinderPathCase = isTauri() && binderPathsIgnoreCase()

   // The open tabs, in strip order, and the active one. The list may be empty: the workspace then shows the start
   // surface. It is filled by the hydration effect, which also sets `hydrated` once the launch tabs are settled, so
   // Home never shows for a moment before the restored tabs land.
   const [openDocuments, setOpenDocumentsInState] = useState<OpenDocument[]>([])
   const [activeTabKey, setActiveTabKey] = useState<string | null>(null)
   const [hydrated, setHydrated] = useState(false)
   // Mirror of activeTabKey for the stable setter levers + async paths that must target the current
   // tab without re-subscribing.
   const activeTabKeyRef = useRef<string | null>(activeTabKey)
   useEffect(() => { activeTabKeyRef.current = activeTabKey }, [activeTabKey])

   // Each tab keeps its own session-only history, keyed by tabKey and held OUTSIDE OpenDocument so it
   // can never reach autosave or serialization. Dropped when the tab closes; a new or opened tab
   // starts empty on first edit. History is never restored across a reload.
   const historyRef = useRef<Map<string, UndoHistory>>(new Map())

   // History lives in a ref (never in serializable state), so the toolbar's Undo / Redo enabled state
   // is mirrored into React state and refreshed after every history change and on tab switch.
   const [canUndoActive, setCanUndoActive] = useState(false)
   const [canRedoActive, setCanRedoActive] = useState(false)
   const refreshHistoryFlags = useCallback(() => {
      const history = activeTabKeyRef.current === null ? undefined : historyRef.current.get(activeTabKeyRef.current)
      setCanUndoActive(!!history && canUndo(history))
      setCanRedoActive(!!history && canRedo(history))
   }, [])

   // Mirror of the whole list for async paths (the debounced save's promotion, persistNow) that must
   // read a tab's latest identity/status by tabKey without re-subscribing.
   const openDocumentsRef = useRef(openDocuments)
   // True from a committed edit until the mirror holds its result: a probe of the mirror meanwhile misses that edit.
   const hasUnmirroredEditRef = useRef(false)
   // The edits committed with their render deferred (text typed on the page), in commit order, not yet handed to
   // React. The mirror already holds them, so it stays ahead of the state until they are handed over.
   const deferredEditsRef = useRef<((documents: OpenDocument[]) => OpenDocument[])[]>([])
   const cancelHandOverRef = useRef<(() => void) | null>(null)
   // The compile ahead of the render of the keys typed since the last hand-over, started with that hand-over: the
   // keys typed within one frame emit their document once, and no key's own task emits it.
   const pendingEditAheadRef = useRef<PendingEditAhead | null>(null)
   const [startPendingEditAhead] = useState(() => (): void => {
      const pending = pendingEditAheadRef.current
      if (pending === null) return
      pendingEditAheadRef.current = null
      compileTypstEditAhead(pending.documentKey, pending.previous, pending.document, pending.title, pending.t, pending.lang)
   })
   useEffect(() => {
      if (deferredEditsRef.current.length > 0) return
      openDocumentsRef.current = openDocuments
      hasUnmirroredEditRef.current = false
   }, [openDocuments])
   // Every write of the list hands the deferred edits over first, so React applies the edits in commit order.
   const [setOpenDocuments] = useState(() => (action: SetStateAction<OpenDocument[]>): void => {
      const deferred = deferredEditsRef.current
      if (deferred.length > 0) {
         deferredEditsRef.current = []
         cancelHandOverRef.current?.()
         cancelHandOverRef.current = null
         startPendingEditAhead()
         setOpenDocumentsInState(documents => deferred.reduce((list, edit) => edit(list), documents))
         refreshHistoryFlags()
      }
      setOpenDocumentsInState(action)
   })
   // The deferred edits render in a task of their own after the next paint, so the keystroke that made them paints
   // first, and in one render however many keys came in meanwhile. Their compile ahead starts first, so the compiler
   // runs while React renders; the undo buttons take the history in the same render.
   const [deferRender] = useState(() => (edit: (documents: OpenDocument[]) => OpenDocument[]): void => {
      deferredEditsRef.current.push(edit)
      if (cancelHandOverRef.current !== null) return
      cancelHandOverRef.current = afterNextPaint(() => {
         cancelHandOverRef.current = null
         const deferred = deferredEditsRef.current
         if (deferred.length === 0) return
         deferredEditsRef.current = []
         startPendingEditAhead()
         const startedAtMs = isPerfTraceEnabled() ? nowMs() : null
         flushSync(() => {
            setOpenDocumentsInState(documents => deferred.reduce((list, edit) => edit(list), documents))
            refreshHistoryFlags()
         })
         if (startedAtMs !== null) noteTraceSpan('key handover', nowMs() - startedAtMs)
      })
   })
   // The recovery copies a crash left: offered on their tabs, kept until restored and saved or discarded. A
   // tab showing a copy is read only (readOnlyTabsRef): no edit, no save, and no copy of a copy at a crash.
   const recovery = useRecoveryCopies(RECOVERY_STORE, openDocuments)
   const { readOnlyTabsRef } = recovery
   // Read once by the hydration effect, which runs once.
   const adoptRecoveryLaunchRef = useRef(recovery.adoptLaunch)
   useEffect(() => { adoptRecoveryLaunchRef.current = recovery.adoptLaunch })

   // The read-only mirror the whole-app crash screen writes recovery copies from (App's state is gone by
   // then). Cleared when App unmounts, so a Binder switch never offers the previous Binder's tabs.
   useEffect(() => {
      publishOpenDocuments(openDocuments.filter(document => canSaveTab(document.tabKey, readOnlyTabsRef.current)))
   }, [openDocuments, readOnlyTabsRef])
   useEffect(() => () => publishOpenDocuments([]), [])

   // The interface language, which the Typst commit also compiles the page words with.
   const [lang, setLang] = useState<Lang>(
      () => (localStorage.getItem('documinter-lang') as Lang) ?? 'en'
   )
   useEffect(() => { localStorage.setItem('documinter-lang', lang) }, [lang])
   const t = translations[lang]

   // ############################
   // # UNDO / REDO (PER-TAB)    #
   // ############################

   // The history itself and its Undo / Redo flags sit with the tab list above: every write of the list may refresh them.

   // Every change of the active history (an edit, an undo, a redo, a tab switch) goes through `historyChanged`, so a
   // toast's Undo only ever undoes the step it reports.
   const { historyChanged, offer: offerUndoStep } = useUndoOffers(activeTabKeyRef)

   // The single choke point every content lever routes through (commitActiveEdit, for the active tab): snapshot the
   // tab's pre-edit slice into history, then apply the edit. `kind` coalesces a burst of like edits into one entry, unless
   // `options.coalesce` is false (a structural edit). produceNext runs inside the functional update so it
   // composes on the freshest state (two levers can commit in one tick: a page op writes sections then
   // format). Bookkeeping writes (save status, tab open/close) never come here.
   // An edit with `defersRender` (a key typed on the page) is applied to the mirror at once, so the next edit and the
   // next probe compose on it, and reaches React after the next paint (deferRender); any other write hands it over
   // first.
   // With `mirrorsNow` the mirror holds the edit at once, as after an undo, so a save asked for right after writes it;
   // the caller has made sure that the mirror misses no earlier edit.
   const commitTabEdit = useCallback((tabKey: string, kind: string, produceNext: (document: OpenDocument) => OpenDocument, options?: RecordOptions & { defersRender?: boolean; mirrorsNow?: boolean }) => {
      const base = openDocumentsRef.current
      const editedTab = base.find(document => document.tabKey === tabKey)
      // A tab showing a recovery copy takes no edit: it is there to compare.
      if (!editedTab || readOnlyTabsRef.current.has(tabKey)) return
      if (isPerfTraceEnabled()) noteEditOrigin(nowMs())
      const previous = historyRef.current.get(tabKey) ?? emptyHistory()
      const { coalesceMs, depthCap } = historyLimitsOf(editedTab.kind === 'typst', isTypstTextUndoKind(kind))
      historyRef.current.set(tabKey, recordEdit(previous, snapshotOf(editedTab), kind, Date.now(), coalesceMs, depthCap, options))
      if (tabKey === activeTabKeyRef.current) historyChanged()
      const produce = (documents: OpenDocument[]): OpenDocument[] => documents.map(document =>
         document.tabKey === tabKey ? produceNext(document) : document)
      // A deferred edit's undo buttons update with its hand-over: a change of them now would render App in the key's
      // own task.
      if (options?.defersRender !== true) refreshHistoryFlags()
      if (options?.defersRender === true) {
         const next = produce(base)
         openDocumentsRef.current = next
         deferRender(documents => (documents === base ? next : produce(documents)))
         return
      }
      hasUnmirroredEditRef.current = true
      if (options?.mirrorsNow === true) openDocumentsRef.current = produce(base)
      setOpenDocuments(produce)
   }, [refreshHistoryFlags, historyChanged, readOnlyTabsRef, deferRender, setOpenDocuments])
   const commitActiveEdit = useCallback((kind: string, produceNext: (document: OpenDocument) => OpenDocument, options?: RecordOptions & { defersRender?: boolean }) => {
      if (activeTabKeyRef.current !== null) commitTabEdit(activeTabKeyRef.current, kind, produceNext, options)
   }, [commitTabEdit])

   // Write a restored slice back onto a tab, leaving its identity + save bookkeeping untouched. Goes
   // through the same setOpenDocuments path as a live edit, so autosave and the pure paged reflow
   // re-derive on their own; it deliberately does NOT record history (undo/redo drive the stacks).
   const applySnapshotToTab = useCallback((tabKey: string, step: HistoryStep) => {
      setOpenDocuments(documents => documents.map(document =>
         document.tabKey === tabKey ? withRestoredSnapshot(document, step.snapshot) : document))
   }, [setOpenDocuments])

   // The selected Typst node, its open editor window and template mode, per active tab.
   const activeTypstTab = openDocuments.find(document => document.tabKey === activeTabKey)
   const typstEditingState = useTypstEditingState(activeTabKey, activeTypstTab?.kind === 'typst' ? activeTypstTab.typst : null)
   const selectTypstNode = typstEditingState.select
   const startTypstEditing = typstEditingState.startEditing
   const textCaret = typstEditingState.textCaret
   const canvasZoom = useTabCanvasZoom(activeTabKey, openDocuments.map(document => document.tabKey))

   // An undo or redo of a Typst edit hands the node it touched back, selected, when it is still there.
   // A step with a caret starts text editing there, in the field and at the offset it was typed at.
   const selectRestoredNode = useCallback((step: HistoryStep) => {
      const { snapshot } = step
      if (snapshot.kind !== 'typst') return
      const caret = step.caret as TypstHistoryCaret | undefined
      if (caret !== undefined && findNode(snapshot.typst, caret.target.nodeId) !== null) {
         startTypstEditing(caret.target, snapshot.typst)
         restoreTextCaret(textCaret, caret)
         return
      }
      const restored = step.touched.find(id => findNode(snapshot.typst, id) !== null)
      if (restored !== undefined) selectTypstNode(restored)
      restoreTextCaret(textCaret, null)
   }, [selectTypstNode, startTypstEditing, textCaret])

   const stepHistory = useCallback((direction: 'undo' | 'redo') => {
      const tabKey = activeTabKeyRef.current
      const activeTab = openDocumentsRef.current.find(document => document.tabKey === tabKey)
      if (tabKey === null || !activeTab) return
      const history = historyRef.current.get(tabKey)
      if (!history) return
      // The caret now stands where an undo of this step's reverse (a redo, or an undo again) puts it back.
      const caretNow = activeTab.kind === 'typst' ? textCaret.get() : null
      const caret = caretNow === null ? undefined : { target: caretNow.target, selection: caretNow.selection, page: caretNow.page }
      const step = direction === 'undo'
         ? applyUndo(history, snapshotOf(activeTab), caret)
         : applyRedo(history, snapshotOf(activeTab), historyLimitsOf(activeTab.kind === 'typst', false).depthCap, caret)
      if (!step) return
      historyRef.current.set(tabKey, step.history)
      refreshHistoryFlags()
      historyChanged()
      applySnapshotToTab(tabKey, step)
      // The mirror holds the restored slice at once, so a key typed before the render composes on it.
      openDocumentsRef.current = openDocumentsRef.current.map(document =>
         document.tabKey === tabKey ? withRestoredSnapshot(document, step.snapshot) : document)
      hasUnmirroredEditRef.current = true
      selectRestoredNode(step)
   }, [applySnapshotToTab, refreshHistoryFlags, historyChanged, selectRestoredNode, textCaret])

   const undo = useCallback(() => stepHistory('undo'), [stepHistory])
   const redo = useCallback(() => stepHistory('redo'), [stepHistory])

   // Switching tabs shows a different history, so refresh the toolbar's enabled state for the new tab.
   // eslint-disable-next-line react-hooks/set-state-in-effect
   useEffect(() => { refreshHistoryFlags() }, [activeTabKey, refreshHistoryFlags])
   useEffect(() => { historyChanged() }, [activeTabKey, historyChanged])

   const offerUndo = useCallback((label: string, edit: () => void, show: (action: ToastAction | undefined) => string) => {
      offerUndoStep(label, edit, show, undo)
   }, [offerUndoStep, undo])

   // The active document, derived from the list (undefined with no tab open); its content + identity drive the
   // render + effects below. documentId / saveStatus are per-tab.
   const activeDocument = useActiveDocument(openDocuments, activeTabKey)
   const hasDocument = activeDocument !== undefined
   const activeFormatKind: PageKind = activeDocument?.format?.kind ?? 'infinite'

   // The kind and page format of the last document shown, kept while no document is open so the docks and the
   // center keep that layout and opening the next document does not reshuffle the screen. The kind outlives
   // the session, for a launch that opens no document.
   const [lastShown, setLastShown] = useState<{ kind: DocumentKind; formatKind: PageKind }>(() => ({ kind: readLastDocumentKind(), formatKind: 'infinite' }))
   if (activeDocument !== undefined && (activeDocument.kind !== lastShown.kind || activeFormatKind !== lastShown.formatKind)) {
      setLastShown({ kind: activeDocument.kind, formatKind: activeFormatKind })
   }
   useEffect(() => { writeLastDocumentKind(lastShown.kind) }, [lastShown.kind])

   const kind         = activeDocument?.kind ?? lastShown.kind
   const meta         = activeDocument?.meta ?? EMPTY_META
   const docTheme     = activeDocument?.docTheme ?? 'light'
   const docAccent    = activeDocument?.docAccent ?? DEFAULT_DOC_ACCENT
   const presentation = activeDocument?.presentation
   const format       = activeDocument?.format
   const documentId   = activeDocument?.documentId ?? null
   const saveStatus: SaveStatus = activeDocument?.saveStatus ?? 'clean'
   // The Documint surfaces read the sections; on a Typst tab they are never shown. The content is what
   // autosave watches, whichever kind it is.
   const sections = activeDocument?.kind === 'documint' ? activeDocument.sections : NO_SECTIONS
   const content  = activeDocument === undefined ? null : activeDocument.kind === 'documint' ? activeDocument.sections : activeDocument.typst

   // A tab showing a recovery copy: read only, never saved, no save status.
   const activeIsCopy = activeTabKey !== null && recovery.copyTabs[activeTabKey] !== undefined
   // A scratch tab (no binder record) holding real content: no autosave runs, so closing it loses it.
   // Drives the red "Never saved" indicator. Gated on isEmptyDocument so a pristine blank stays quiet.
   const activeNeverSaved = activeDocument !== undefined && documentId === null && !activeIsCopy && !isEmptyDocument(activeDocument)

   // The compiler's image store follows the open documents: evicted on tab close, tab switch and save.
   useTypstAssetRetention(openDocuments, activeTabKey, saveStatus)

   // Binder records that currently have an open tab (for the open-vs-active card highlight).
   const openDocumentIds = openDocuments
      .map(document => document.documentId)
      .filter((id): id is string => id !== null)

   // Hands the mutation hooks a Section[] setter that updates only the active tab, so the hooks stay
   // oblivious to tabs (they receive a plain Dispatch<SetStateAction<Section[]>>).
   const setActiveSections = useCallback((updater: SetStateAction<Section[]>) => {
      commitActiveEdit('sections', document => document.kind !== 'documint'
         ? document
         : { ...document, sections: typeof updater === 'function' ? updater(document.sections) : updater })
   }, [commitActiveEdit])

   // The same lever for an edit that is a step of its own (a block cut or paste): never merged into the edits
   // around it, so a cut then a paste within the coalescing window stay two undo steps.
   const setActiveSectionsStructural = useCallback((updater: SetStateAction<Section[]>) => {
      commitActiveEdit('sections-structural', document => document.kind !== 'documint'
         ? document
         : { ...document, sections: typeof updater === 'function' ? updater(document.sections) : updater }, { coalesce: false })
   }, [commitActiveEdit])

   // A Typst node operation through the choke point. The operation runs once against the tab as it is now to
   // learn whether it changes anything (a dead undo entry is never recorded) and which nodes it touches, then
   // again inside the update so it composes on the freshest state; when that state is still the probed tab, the
   // probe's result is the same and is taken as it is. The probe's document starts compiling before React renders
   // the edit, and the page's compile of that same document coalesces onto it; the tabs stay the truth. Behind an
   // edit the mirror does not hold yet the probe misses that edit, so nothing starts early then.
   const commitTypstEdit = useCallback((undoKind: string, operation: (document: TypstDocument) => OperationResult, options?: TypstCommitOptions): readonly NodeId[] => {
      const tabKey = activeTabKeyRef.current
      const activeTab = openDocumentsRef.current.find(document => document.tabKey === tabKey)
      const probe = activeTab === undefined ? null : applyTypstOperation(activeTab, operation)
      if (probe === null || activeTab === undefined) return []
      if (activeTab.kind === 'typst' && probe.tab.kind === 'typst' && tabKey !== null && !readOnlyTabsRef.current.has(tabKey) && !hasUnmirroredEditRef.current) {
         if (isPerfTraceEnabled()) noteEditOrigin(nowMs())
         // A deferred edit's compile starts with its hand-over, from the document the first key not yet compiled
         // was typed on; any other edit's starts now, after the keys still waiting for theirs.
         if (pendingEditAheadRef.current !== null && pendingEditAheadRef.current.documentKey !== tabKey) startPendingEditAhead()
         const previous = pendingEditAheadRef.current?.previous ?? activeTab.typst
         pendingEditAheadRef.current = { documentKey: tabKey, previous, document: probe.tab.typst, title: probe.tab.meta.title, t, lang }
         if (options?.defersRender !== true) startPendingEditAhead()
      }
      commitActiveEdit(undoKind, document => (document === activeTab ? probe.tab : applyTypstOperation(document, operation)?.tab ?? document), { coalesce: options?.coalesce, opensStep: options?.opensStep, touched: probe.touched, caret: options?.caret, defersRender: options?.defersRender })
      return probe.touched
   }, [commitActiveEdit, readOnlyTabsRef, startPendingEditAhead, t, lang])
   // A view choice on a Typst tab (the sample the page shows): saved with the document, never an undo step.
   const applyTypstView = useCallback((operation: (document: TypstDocument) => OperationResult) => {
      setOpenDocuments(documents => documents.map(document =>
         document.tabKey === activeTabKeyRef.current ? applyTypstOperation(document, operation)?.tab ?? document : document))
   }, [setOpenDocuments])
   // The language a Typst document's text and data are set in: one undo step per change.
   const setActiveDocumentLanguage = useCallback((language: string) => {
      commitTypstEdit(TYPST_DOCUMENT_LANGUAGE_UNDO_KIND, document => setDocumentLanguage(document, language))
   }, [commitTypstEdit])
   const setActiveDocTheme = useCallback((nextTheme: 'light' | 'dark') => {
      // Clicking the already-active theme is a no-op, so it must not spawn a dead undo entry.
      if (openDocumentsRef.current.find(document => document.tabKey === activeTabKeyRef.current)?.docTheme === nextTheme) return
      commitActiveEdit('docTheme', document => ({ ...document, docTheme: nextTheme }))
   }, [commitActiveEdit])
   const setActiveDocAccent = useCallback((nextAccent: string) => {
      // Re-selecting the current accent changes nothing, so skip the history entry.
      if (openDocumentsRef.current.find(document => document.tabKey === activeTabKeyRef.current)?.docAccent === nextAccent) return
      commitActiveEdit('docAccent', document => ({ ...document, docAccent: nextAccent }))
   }, [commitActiveEdit])
   // Patch the active tab's presentation extras (watermark, ...). A real document change: flows through
   // autosave + persist like any edit. `undefined` clears them entirely.
   const setActivePresentation = useCallback((next: DocPresentationExtras | undefined) => {
      commitActiveEdit('presentation', document => document.kind === 'documint' ? { ...document, presentation: next } : document)
   }, [commitActiveEdit])
   // Patch the active tab's page format. A real document change: flows through autosave + persist like any
   // edit. `undefined` reverts to the infinite default.
   const setActiveFormat = useCallback((next: DocFormat | undefined) => {
      commitActiveEdit('format', document => document.kind === 'documint' ? { ...document, format: next } : document)
   }, [commitActiveEdit])
   // Commit new sections AND a new format in one edit, so a page operation (which changes both the
   // block flow and the break markers) records a single undo entry rather than two.
   const commitSectionsAndFormat = useCallback((nextSections: Section[], nextFormat: DocFormat | undefined) => {
      commitActiveEdit('page-op', document => document.kind === 'documint' ? { ...document, sections: nextSections, format: nextFormat } : document)
   }, [commitActiveEdit])
   // A page break commits under its OWN undo kind so toggling one never coalesces into an adjacent margin /
   // width / band edit (those route through setActiveFormat = 'format'). Each explicit break is its own undo step.
   const setActivePageBreak = useCallback((next: DocFormat | undefined) => {
      commitActiveEdit('page-break', document => document.kind === 'documint' ? { ...document, format: next } : document)
   }, [commitActiveEdit])
   // Non-recording format write for the page reconcile pass (re-anchoring a break whose anchor block was
   // deleted). A follow-on to the delete, which already recorded its entry, so it must NOT record a second.
   // Snapshots carry `format`, so undo/redo stay consistent. Mirrors applySnapshotToTab's non-recording path.
   const setActiveFormatSilently = useCallback((next: DocFormat | undefined) => {
      setOpenDocuments(documents => documents.map(document =>
         document.tabKey === activeTabKeyRef.current && document.kind === 'documint' ? { ...document, format: next } : document))
   }, [setOpenDocuments])
   // Per-tab save-status setter. Status lives on each OpenDocument, so autosave, persistNow, and the fade
   // timer target a specific tab by key (the active tab, or the captured originating tab for an async save).
   const setTabSaveStatus = useCallback((tabKey: string, status: SaveStatus) => {
      setOpenDocuments(documents => withTabSaveStatus(documents, tabKey, status))
   }, [setOpenDocuments])

   const [theme, setTheme] = useState<'dark' | 'light'>(
      () => (localStorage.getItem('documinter-theme') as 'dark' | 'light') ?? 'dark'
   )
   useEffect(() => {
      document.documentElement.dataset.theme = theme
      localStorage.setItem('documinter-theme', theme)
   }, [theme])

   // Settings > General > Units: how every length shows, app-wide. Display only, so no document changes with it.
   const [lengthUnit, setLengthUnit] = useState(readLengthUnit)
   const changeLengthUnit = useCallback((unit: LengthUnit): void => {
      setLengthUnit(unit)
      writeLengthUnit(unit)
   }, [])
   // Kept while the unit is, so the readers of every length do not render with App.
   const lengthUnitChoice = useMemo(() => ({ unit: lengthUnit, setUnit: changeLengthUnit }), [lengthUnit, changeLengthUnit])

   // View > Page view > Rulers (Ctrl+R), and Settings > Editing: the rulers on a Typst page's edges, per install, shown
   // by default. The menu item and the Settings switch are two views of this one state.
   const [showRulers, setShowRulers] = useState(readShowRulers)
   function changeShowRulers(shown: boolean): void {
      setShowRulers(shown)
      writeShowRulers(shown)
   }

   // View > Page view > Guides (Ctrl+;): the page templates' guides on a Typst page, per install, shown by default.
   const [showGuides, setShowGuides] = useState(readShowGuides)
   function changeShowGuides(shown: boolean): void {
      setShowGuides(shown)
      writeShowGuides(shown)
   }

   // View > Highlight data fields, and Settings > Editing: the dotted underline under values that come from the data,
   // per install.
   const [highlightDataFields, setHighlightDataFields] = useState(readHighlightDataFields)
   function changeHighlightDataFields(shown: boolean): void {
      setHighlightDataFields(shown)
      writeHighlightDataFields(shown)
   }
   const toggleHighlightDataFields = () => changeHighlightDataFields(!highlightDataFields)

   // ######################################
   // # SAVE STATUS + AUTOSAVE (INDEXEDDB) #
   // ######################################

   const { showToast } = useToast()

   // skipNextAutosaveRef + autosaveTimerRef stay single refs: only the active tab is editable and debounces
   // a save, so one skip flag + one timer suffice; switching tabs flushes the outgoing save first (activateTab).
   const skipNextAutosaveRef  = useRef(true)   // skip the initial mount cycle (no spurious save)
   const hasHydratedRef       = useRef(false)
   const [ownSaves]           = useState(createOwnSaves)
   const [firstSaves]         = useState(createFirstSaves)
   const [diskQuestions]      = useState(createDiskQuestions)
   // The active tab as the last autosave cycle found it.
   const cycledTabRef         = useRef<OpenDocument | undefined>(undefined)
   const autosaveTimerRef     = useRef<ReturnType<typeof setTimeout> | null>(null)
   // Read in the first render so the persistence effect can't overwrite the stored set before the hydration
   // effect reads it.
   const [initialRestore]     = useState(() => readRestoredTabs(binderPath, ignoreBinderPathCase))

   // Keep a stable, always-current reporter so the autosave effect doesn't depend on t. Try again saves the
   // same tab again, whichever tab is active by then.
   const reportSaveFailedRef  = useRef<(error: unknown, tabKey: string, trigger: 'autosave' | 'manual') => void>(() => {})
   const persistTabRef        = useRef<(tabKey: string) => Promise<string | null>>(async () => null)
   // A rename rejected by the native backend (title stem collides with a sibling): toast + revert the tab's
   // title to the last saved value (the rename never happened, so the file still holds it). Read it back and
   // restore. A ref, same rationale as reportSaveFailedRef.
   const notifyNameTakenRef   = useRef<(tabKey: string, documentId: string | null) => void>(() => {})
   // Read once by the hydration effect, which must not run again on a language switch.
   const reportRestoreFailedRef = useRef<(failure: unknown, tabCount: number) => void>(() => {})
   const newLaunchDocumentRef   = useRef<() => OpenDocument>(() => createLaunchDocument(t))
   // A launched file waiting to open, read by the hydration effect after its awaits.
   const pendingLaunchOpenRef   = useRef<LaunchOpen | null>(nativeBinder?.pendingLaunchOpen ?? null)
   useEffect(() => { pendingLaunchOpenRef.current = nativeBinder?.pendingLaunchOpen ?? null })
   useEffect(() => {
      newLaunchDocumentRef.current = () => createLaunchDocument(t)
      reportRestoreFailedRef.current = (failure, tabCount) => {
         reportError('session.restore-tabs', failure, { tabCount, trigger: 'startup' }, { shown: t.sessionRestoreFailed })
      }
      reportSaveFailedRef.current = (error, tabKey, trigger) => {
         const tab = openDocumentsRef.current.find(document => document.tabKey === tabKey)
         reportError(trigger === 'autosave' ? 'document.save.autosave' : 'document.save.manual', error, { ...documentErrorContext(tab), trigger }, {
            shown: fillShown(t.saveFailed, { title: tab?.meta.title || t.untitledDoc }),
            retry: () => { void persistTabRef.current(tabKey) },
         })
      }
      notifyNameTakenRef.current = (tabKey, documentId) => {
         showToast(t.titleNameTaken, { type: 'error' })
         if (documentId === null) return
         backend.loadDocument(documentId, { touch: false }).then(saved => {
            if (!saved) return
            setOpenDocuments(documents => documents.map(document =>
               document.tabKey === tabKey ? { ...document, meta: { ...document.meta, title: saved.meta.title } } : document))
         }).catch(error => reportError('document.rename.revert', error, { documentId }))
      }
   })

   // Replace the open-tab set with the launch set (restored tabs, recovery tabs, the launch document, or a legacy
   // migration), activating `activeTabKey` when given (the first tab holding a recovery copy), else the tab
   // matching activeDocumentId, else the first. Programmatic, so it skips the autosave cycle it triggers. Callers
   // pass a non-empty restoredTabs.
   const applyRestoredTabs = useCallback((restoredTabs: OpenDocument[], activeDocumentId: string | null, activeTabKey: string | null = null) => {
      skipNextAutosaveRef.current = true
      const activeTab = restoredTabs.find(tab => tab.tabKey === activeTabKey)
         ?? restoredTabs.find(tab => tab.documentId === activeDocumentId)
         ?? restoredTabs[0]
      setOpenDocuments(restoredTabs)
      setActiveTabKey(activeTab.tabKey)
   }, [setOpenDocuments])

   // One-time async hydration, on launch and on every Binder switch (App remounts per Binder): the tabs the
   // "Tabs at launch" setting asks for (this Binder's tabs from last time, each loaded in full; none; or one new
   // document), or a legacy localStorage autosave migrated. Nothing open lands on Home, shown only
   // once this settles. A document that exists but cannot be read is reported, and the stored tab set is then
   // left as it is for this session, so the next start offers it again instead of the set losing it.
   //
   // The recovery copies are read in the same pass, so their bars land with the tabs and never pop in: a copy
   // identical to its file goes, a copy offered for the first time reopens its tab when it has none (whatever the
   // setting), and the first tab holding one becomes active.
   useEffect(() => {
      let cancelled = false
      async function hydrate() {
         await settleAfter(async () => {
            try {
               await restoreLaunchTabs()
            } catch (failure) {
               reportRestoreFailedRef.current(failure, initialRestore.documentIds.length)
            }
         }, () => { if (!cancelled) setHydrated(true) })
      }
      async function restoreLaunchTabs() {
         const restore = initialRestore
         const legacy  = readAutosave()
         if (restore.documentIds.length === 0 && legacy) {
            await settleAfter(async () => {
               try {
                  // Migrate a legacy localStorage autosave into the binder. Keep the old key until the write confirms.
                  const migratedId = await backend.saveDocument(
                     { kind: 'documint', meta: legacy.meta, sections: legacy.sections },
                     { docTheme: legacy.docTheme, docAccent: legacy.docAccent },
                  )
                  clearLegacyAutosave()
                  if (cancelled) return
                  applyRestoredTabs([tabFromLoaded({ ...legacy, kind: 'documint', updatedAt: '' }, migratedId)], migratedId)
               } catch (error) {
                  // Keep showing the legacy document in memory as an unsaved one; its key stays for a later retry.
                  reportError('session.migrate-legacy', error, { trigger: 'startup' })
                  if (!cancelled) applyRestoredTabs([tabFromLoaded({ ...legacy, kind: 'documint', updatedAt: '' }, null)], null)
               }
            }, () => { if (!cancelled) hasHydratedRef.current = true })
            return
         }
         // Load each persisted id in tab order, skipping any deleted since last session. Only "restore" reads them.
         const setting = readLaunchTabs()
         const restoredIds = setting === 'restore' ? restore.documentIds : []
         const session = await loadSessionDocuments(restoredIds, id => backend.loadDocument(id), () => cancelled)
         if (cancelled) return
         const held = isRecoveryOfferHeld()
         const restoredTabs = session.restored.map(({ loaded, documentId }) => tabFromLoaded(loaded, documentId))
         const launch = await prepareRecoveryLaunch({
            store:           RECOVERY_STORE ?? { read: async () => [], write: async () => {}, remove: async () => {} },
            // The Binder a copy was written in is the registry's active one at the crash; this is the one open now.
            activePath:      readBinderRegistry().activePath,
            ignoreCase:      RECOVERY_STORE !== null && binderPathsIgnoreCase(),
            preloaded:       new Map(session.restored.map(({ loaded, documentId }) => [documentId, loaded])),
            load:            id => backend.loadDocument(id, { touch: false }),
            openDocumentIds: new Set(session.restored.map(({ documentId }) => documentId)),
            hold:            held,
            newTabKey:       () => crypto.randomUUID(),
            onLoadFailure:   (failure, copy) => reportError('recovery.compare', failure, { documentKind: copy.kind, documentTitle: copy.title, trigger: 'startup' }, { kind: 'degraded' }),
            onReadFailure:   failure => reportError('recovery.read', failure, { trigger: 'startup' }, { kind: 'degraded' }),
         })
         if (cancelled) return
         const launchTabs = launchTabSet({
            setting,
            restored:          restoredTabs,
            reopened:          launch.reopened.map(entry => entry.tab),
            launchOpenPending: opensTab(pendingLaunchOpenRef.current),
            newDocument:       newLaunchDocumentRef.current,
         })
         const reopenedFrom = Object.fromEntries(launch.reopened.filter(entry => entry.fromCopy).map(entry => [entry.tab.tabKey, entry.name]))
         if (launchTabs.length > 0) {
            applyRestoredTabs(launchTabs, restore.activeDocumentId, firstTabHoldingOffer(launchTabs, launch.kept, reopenedFrom, launch.offered))
         }
         adoptRecoveryLaunchRef.current(launch)
         if (held) releaseRecoveryOfferHold()
         if (session.failures.length > 0) {
            const failure = session.failures.length === 1 ? session.failures[0] : new AggregateError(session.failures, `${session.failures.length} documents could not be reopened`)
            reportRestoreFailedRef.current(failure, restoredIds.length)
            return
         }
         hasHydratedRef.current = true
      }
      void hydrate()
      return () => { cancelled = true }
   }, [applyRestoredTabs, backend, initialRestore])

   // Persist this Binder's open-tab set + active tab, only after a hydration that read every document, so
   // neither the empty list before it nor a partial restore overwrites the stored set. No tab open keeps an empty
   // set, so the next launch lands on Home. Tabs without a binder id aren't listed; a scratch tab
   // earns a slot once an explicit Save binds it (a Binder switch keeps it as a recovery copy instead). Written
   // only when the set changes, never on an edit that leaves it as it was.
   const writtenRestoredTabsRef = useRef<string | null>(null)
   useEffect(() => {
      if (!hasHydratedRef.current) return
      const documentIds = openDocuments
         .map(openDocument => openDocument.documentId)
         .filter((id): id is string => id !== null)
      const written = JSON.stringify([binderPath, ignoreBinderPathCase, documentId, documentIds])
      if (written === writtenRestoredTabsRef.current) return
      writtenRestoredTabsRef.current = written
      writeRestoredTabs(binderPath, { documentIds, activeDocumentId: documentId }, ignoreBinderPathCase)
   }, [openDocuments, documentId, binderPath, ignoreBinderPathCase])

   // Autosave on any document change, debounced 1.5s. Runs ONLY for a tab already bound to a record
   // (documentId set). A scratch tab persists nothing here until an explicit Save binds it via persistNow.
   useEffect(() => {
      const activeTab = openDocumentsRef.current.find(document => document.tabKey === activeTabKeyRef.current)
      const cycledTab = cycledTabRef.current
      cycledTabRef.current = activeTab
      if (skipNextAutosaveRef.current) {
         skipNextAutosaveRef.current = false
         // A skipped cycle is a load, a hydration or another tab shown: no edit. A tab that arrives with unsaved work
         // (its save failed, or it was changed in the background) keeps saying so and gets its autosave below; one
         // whose save is under way is settled by that save.
         if (activeTab?.saveStatus !== 'dirty') {
            if (activeTab !== undefined && activeTab.saveStatus !== 'saving') setTabSaveStatus(activeTab.tabKey, 'clean')
            return
         }
      }
      // A tab that took a file, by its first save or a Save As, is only saved again when it was edited meanwhile.
      const onlyTookFile = activeTab !== undefined && cycledTab !== undefined && cycledTab.tabKey === activeTab.tabKey
         && cycledTab.documentId !== activeTab.documentId && holdsSameContent(activeTab, cycledTab)
      if (onlyTookFile && (activeTab.saveStatus === 'clean' || activeTab.saveStatus === 'saved')) return
      // A scratch tab has no record: persist nothing, schedule nothing (no timer to clean up either).
      if (!activeTab || activeTab.documentId === null || !canSaveTab(activeTab.tabKey, readOnlyTabsRef.current)) return
      // Capture the tab that originated this edit. The resolved save promotes/marks THIS tab by key,
      // never whatever happens to be active when the promise settles.
      const originatingTabKey = activeTab.tabKey
      setTabSaveStatus(originatingTabKey, 'dirty')
      const write = (): void => {
         // Read the originating tab's latest content and identity at fire time (a prior cycle may have
         // promoted it). A tab closed or saved since has nothing left to save.
         const originatingTab = openDocumentsRef.current.find(document => document.tabKey === originatingTabKey)
         if (!originatingTab || originatingTab.saveStatus === 'saved' || originatingTab.saveStatus === 'clean') return
         // The answer about the other version on disk writes the tab, or replaces it.
         if (diskQuestions.isAsked(originatingTabKey)) return
         const { state, presentation: chrome } = saveArgumentsOf(originatingTab)
         setTabSaveStatus(originatingTabKey, 'saving')
         // The record read back syncs the tab to the version just written, so the watcher does not read this
         // save as external. Only a failed write lands in the catch.
         ownSaves.track(originatingTab.documentId, saveAndReadBack(
            backend,
            state,
            chrome,
            originatingTab.documentId ?? undefined,
            originatingTab.pendingNewDocFolderId ?? undefined,
            { ...documentErrorContext(originatingTab), trigger: 'autosave' },
         )).then(({ savedId, record: savedRecord }) => {
            setOpenDocuments(documents => documents.map(document =>
               document.tabKey === originatingTabKey ? withSavedVersion(document, originatingTab, savedId, savedRecord?.updatedAt) : document))
         }, error => {
            setTabSaveStatus(originatingTabKey, 'dirty')
            if (error instanceof NameTakenError) notifyNameTakenRef.current(originatingTabKey, originatingTab.documentId)
            else reportSaveFailedRef.current(error, originatingTabKey, 'autosave')
         })
      }
      autosaveTimerRef.current = setTimeout(() => {
         const looking = diskQuestions.looking(originatingTabKey)
         if (looking === null) write()
         else void looking.then(write)
      }, 1500)
      return () => {
         if (autosaveTimerRef.current !== null) clearTimeout(autosaveTimerRef.current)
      }
   }, [documentId, kind, meta, content, docTheme, docAccent, presentation, format, setTabSaveStatus, backend, ownSaves, diskQuestions, readOnlyTabsRef, setOpenDocuments])

   // Fade the "Saved" indicator out after 2.5 s, unless the tab has unsaved work again by then.
   useEffect(() => {
      if (saveStatus !== 'saved') return
      const clearTimer = setTimeout(() => {
         const tabKey = activeTabKeyRef.current
         if (tabKey === null) return
         setOpenDocuments(documents => documents.some(document => document.tabKey === tabKey && document.saveStatus === 'saved')
            ? withTabSaveStatus(documents, tabKey, 'clean') : documents)
      }, 2500)
      return () => clearTimeout(clearTimer)
   }, [saveStatus, setOpenDocuments])

   // Browser tab title, asterisk while there are changes on disk: a bound tab mid-save cycle, or a
   // scratch tab that has never been saved at all.
   useEffect(() => {
      const baseTitle = meta.title ? `${meta.title} - Documinter` : 'Documinter'
      document.title  = (saveStatus !== 'clean' || activeNeverSaved) ? `* ${baseTitle}` : baseTitle
   }, [saveStatus, activeNeverSaved, meta.title])

   // Waits for `isReached`, for the render that brings the mirror up to date.
   const [untilMirror] = useState(() => async (isReached: () => boolean): Promise<void> => {
      for (let tries = 0; tries < MIRROR_TRIES && !isReached(); tries += 1) await new Promise(resolve => setTimeout(resolve, 0))
   })

   // Write a tab's document now (persistNow: the active tab, cancelling its pending autosave; a failed save's
   // Try again: the tab that failed). The SINGLE explicit binding point: for
   // a scratch tab it creates the record and assigns the id, turning autosave on. Awaitable so callers can
   // flush first. Returns the saved id (newly assigned if none), or null on failure: openDocumentsRef's
   // promotion hasn't synced at the await boundary, so callers needing the id use it directly. Implicit-flush
   // callers (opening the binder, tab-switch drain) must gate on documentId !== null so they never mint a
   // record for a scratch tab.
   const persistTab = useCallback(async (flushTabKey: string): Promise<string | null> => {
      if (flushTabKey === activeTabKeyRef.current && autosaveTimerRef.current !== null) {
         clearTimeout(autosaveTimerRef.current)
         autosaveTimerRef.current = null
      }
      // Asked again after each wait: of two saves waiting together, only one may make the file.
      const pending = (): Promise<unknown> | null => diskQuestions.looking(flushTabKey) ?? firstSaves.landing(flushTabKey)
      for (let wait = pending(); wait !== null; wait = pending()) await wait
      if (firstSaves.idOf(flushTabKey) !== null) await untilMirror(() => openDocumentsRef.current.find(document => document.tabKey === flushTabKey)?.documentId !== null)
      const flushTab = openDocumentsRef.current.find(document => document.tabKey === flushTabKey)
      if (!flushTab || !canSaveTab(flushTabKey, readOnlyTabsRef.current) || diskQuestions.isAsked(flushTabKey)) return null
      setTabSaveStatus(flushTabKey, 'saving')
      const existingId = flushTab.documentId ?? firstSaves.idOf(flushTabKey) ?? undefined
      const wasCreate = existingId === undefined
      const trackedId = existingId ?? null
      const folderId = flushTab.pendingNewDocFolderId ?? undefined
      const bumpedTitleOf = (record: BinderDocumentRecord | null): string | null => (wasCreate ? (record?.meta.title ?? null) : null)
      try {
         const { state, presentation: chrome } = saveArgumentsOf(flushTab)
         // The saved light record carries the disk updatedAt the tab must sync to (so the watcher never
         // mistakes this save for an external change), and, on a CREATE, the possibly-bumped title (the
         // native filename policy takes the next free title on a stem collision). An update never bumps.
         const save = ownSaves.track(trackedId, saveAndReadBack(
            backend,
            state,
            chrome,
            existingId,
            folderId,
            { ...documentErrorContext(flushTab), trigger: 'manual' },
         ))
         if (wasCreate) void firstSaves.track(flushTabKey, save)
         const { savedId, record: savedRecord } = await save
         const savedTitle = bumpedTitleOf(savedRecord)
         setOpenDocuments(documents => documents.map(document => {
            if (document.tabKey !== flushTabKey) return document
            // Sync the possibly-bumped title only when the user has not edited it during the save round-trip.
            const meta = (savedTitle !== null && savedTitle !== document.meta.title && document.meta.title === flushTab.meta.title)
               ? { ...document.meta, title: savedTitle }
               : document.meta
            return { ...withSavedVersion(document, flushTab, savedId, savedRecord?.updatedAt), meta }
         }))
         return savedId
      } catch (error) {
         setTabSaveStatus(flushTabKey, 'dirty')
         if (error instanceof NameTakenError) notifyNameTakenRef.current(flushTabKey, flushTab.documentId)
         else reportSaveFailedRef.current(error, flushTabKey, 'manual')
         return null
      }
   }, [setTabSaveStatus, backend, ownSaves, firstSaves, diskQuestions, untilMirror, readOnlyTabsRef, setOpenDocuments])
   useEffect(() => { persistTabRef.current = persistTab }, [persistTab])

   // Write a tab before it is left. An edit made during the write has no autosave to come once the tab is not shown,
   // so the tab is written again, a few times at most: it then stays unsaved.
   const saveBeforeLeaving = useCallback(async (tabKey: string): Promise<string | null> => {
      const find = (): OpenDocument | undefined => openDocumentsRef.current.find(document => document.tabKey === tabKey)
      let savedId: string | null = null
      for (let pass = 0; pass < FLUSH_PASSES; pass += 1) {
         const flushed = find()
         savedId = await persistTab(tabKey)
         if (savedId === null || flushed === undefined) return savedId
         await untilMirror(() => !hasUnmirroredEditRef.current && find()?.documentId !== null)
         const tab = find()
         if (tab === undefined || holdsSameContent(tab, flushed)) return savedId
      }
      return savedId
   }, [persistTab, untilMirror])

   const persistNow = useCallback(async () => activeTabKeyRef.current === null ? null : persistTab(activeTabKeyRef.current), [persistTab])

   const handleManualSave = useCallback(() => { void persistNow() }, [persistNow])

   // The schema open in the Schemas section, with an undo of its own that no document shares.
   const schemaSession = useSchemaSession(t)

   // Native only: a Binder switch unmounts App and its autosave cleanup only clears the timer, so the host
   // awaits this first. The open schema and every bound tab with unsaved work are saved; every never-saved tab holding content is kept as a
   // recovery copy of this Binder, offered again when it opens. False (a failed save or copy, already
   // reported) cancels the switch.
   const registerSwitchFlush = nativeBinder?.registerSwitchFlush
   const binderName = nativeBinder?.activeName ?? ''
   const reopenedFromRef = useRef(recovery.reopenedFrom)
   useEffect(() => { reopenedFromRef.current = recovery.reopenedFrom })
   const reportKeepFailedRef = useRef<(failure: unknown, tabCount: number) => void>(() => {})
   // The copies the last prepare created: what an abandoned switch deletes.
   const switchCopiesRef = useRef<string[]>([])
   useEffect(() => {
      reportKeepFailedRef.current = (failure, tabCount) => {
         reportError('recovery.keep-on-switch', failure, { tabCount, trigger: 'manual' }, { shown: t.switchKeepFailed })
      }
   })
   useEffect(() => {
      if (registerSwitchFlush === undefined || binderPath === null) return
      return registerSwitchFlush({
         prepare: async () => {
            if (!(await schemaSession.flush())) return false
            const unsaved = openDocumentsRef.current.filter(document => document.documentId !== null
               && (document.saveStatus === 'dirty' || document.saveStatus === 'saving') && canSaveTab(document.tabKey, readOnlyTabsRef.current))
            for (const { tabKey } of unsaved) {
               // A tab closed meanwhile has nothing left to save.
               if ((await saveBeforeLeaving(tabKey)) === null && openDocumentsRef.current.some(document => document.tabKey === tabKey)) return false
            }
            const kept = tabsKeptOnSwitch(openDocumentsRef.current, readOnlyTabsRef.current)
            if (kept.length === 0 || RECOVERY_STORE === null) return true
            try {
               const written = await keepTabsAsCopies(kept, {
                  store:        RECOVERY_STORE,
                  binderPath,
                  now:          Date.now(),
                  reopenedFrom: reopenedFromRef.current,
                  changeCount:  mirroredChangeCount,
               })
               switchCopiesRef.current = written.created
            } catch (failure) {
               reportKeepFailedRef.current(failure, kept.length)
               return false
            }
            holdSwitchNotice({ count: kept.length, binderName })
            return true
         },
         abandon: () => {
            holdSwitchNotice(null)
            if (RECOVERY_STORE !== null) void removeQuietly(RECOVERY_STORE, switchCopiesRef.current)
            switchCopiesRef.current = []
         },
      })
   }, [registerSwitchFlush, saveBeforeLeaving, binderPath, binderName, readOnlyTabsRef, schemaSession])

   // The line the last switch left about the tabs it kept with the Binder it left.
   useEffect(() => {
      const notice = takeSwitchNotice()
      if (notice === null) return
      showToast(fillCounted(notice.count, t.switchKeptTabOne, t.switchKeptTabMany, { binder: notice.binderName }), { type: 'neutral' })
   }, [showToast, t])

   // ############################################
   // # EXTERNAL DISK CHANGES (NATIVE BACKEND)   #
   // ############################################
   // The filesystem backend fires subscribe() when an Explorer edit / deletion reconciles. A document open in
   // a tab is then reconciled against its on-disk record: a clean tab silently reloads, a deleted file turns
   // the tab into an unsaved scratch (content kept), and a dirty tab raises a conflict the user resolves.

   // Tabs (by key) whose open document changed on disk while dirty, awaiting a keep-mine / load-disk choice.
   // Resolved one at a time (the head); the multi-tab case is rare.
   const [conflictQueue, setConflictQueue] = useState<string[]>([])
   const askAboutDisk = useCallback((tabKey: string) => {
      diskQuestions.ask(tabKey)
      setConflictQueue(queue => queue.includes(tabKey) ? queue : [...queue, tabKey])
   }, [diskQuestions])
   const endDiskQuestion = useCallback((tabKey: string) => {
      diskQuestions.answer(tabKey)
      setConflictQueue(queue => queue.filter(key => key !== tabKey))
   }, [diskQuestions])
   // Waits for the tab to show another version of its file than `before`, so a save does not write the one it replaced.
   const [untilResynced] = useState(() => (before: OpenDocument): Promise<void> => untilMirror(() =>
      openDocumentsRef.current.find(document => document.tabKey === before.tabKey)?.syncedUpdatedAt !== before.syncedUpdatedAt))

   // Replace a bound tab's content with the disk version, programmatically: mark it clean and re-sync its disk
   // stamp WITHOUT an undo entry (setOpenDocuments directly, never commitActiveEdit). When it is the active
   // tab, the incoming content must not read as a user edit, so the next autosave cycle is skipped.
   // Resolves false when the tab keeps what it shows: the disk version could not be read (reported), or the tab was
   // edited during the read, which is asked about like any conflict.
   const reloadTabFromDisk = useCallback(async (tabKey: string, id: string, operation: 'document.reload-from-disk' | 'document.conflict.load-disk'): Promise<boolean> => {
      const before = openDocumentsRef.current.find(document => document.tabKey === tabKey)
      let loaded
      try {
         loaded = await backend.loadDocument(id, { touch: false })
      } catch (error) {
         const tab = openDocumentsRef.current.find(document => document.tabKey === tabKey)
         reportError(operation, error, documentErrorContext(tab), {
            shown: fillShown(t.reloadFromDiskFailed, { title: tab?.meta.title || t.untitledDoc }),
         })
         return false
      }
      if (!loaded) return true
      const target = openDocumentsRef.current.find(document => document.tabKey === tabKey && document.documentId === id)
      if (!target) return true   // closed or rebound during the load
      if (operation === 'document.reload-from-disk' && (hasUnmirroredEditRef.current || before === undefined || !holdsSameContent(target, before))) {
         askAboutDisk(tabKey)
         return false
      }
      if (activeTabKeyRef.current === tabKey) skipNextAutosaveRef.current = true
      setOpenDocuments(documents => documents.map(document =>
         document.tabKey === tabKey && document.documentId === id ? withLoadedContent(document, loaded) : document))
      return true
   }, [backend, t, setOpenDocuments, askAboutDisk])

   // Reconcile every bound tab against its on-disk record on an external change. Reads the light record per
   // tab (no content unless a reload is needed), re-checks the tab is unchanged across the await, then applies
   // the classified outcome.
   const onExternalChange = useCallback(() => {
      async function checkTab(tabKey: string, id: string): Promise<void> {
         let diskRecord: BinderDocumentRecord | null
         try { diskRecord = await backend.getDocumentRecord(id) }
         catch (error) {
            // Skipped this pass; the next external change checks it again.
            reportError('document.disk-reconcile', error, { documentId: id }, { kind: 'degraded' })
            return
         }
         // A save of this app may be what changed the record, before its tab carries the date.
         await ownSaves.settled(id)
         if (diskRecord !== null && ownSaves.isOwn(id, diskRecord.updatedAt)) return
         const tab = openDocumentsRef.current.find(document => document.tabKey === tabKey)
         if (!tab || tab.documentId !== id) return   // closed or rebound mid-pass
         const outcome = classifyDiskChange(
            { documentId: tab.documentId, syncedUpdatedAt: tab.syncedUpdatedAt, saveStatus: tab.saveStatus },
            diskRecord,
         )
         if (outcome === 'deleted') {
            firstSaves.forget(tabKey)
            // Keep the content, drop the binding: the tab becomes a never-saved scratch (red indicator via
            // activeNeverSaved), and a later Save recreates the file. Content is untouched, so no autosave wakes.
            setOpenDocuments(documents => documents.map(document =>
               document.tabKey === tabKey && document.documentId === id
                  ? { ...document, documentId: null, syncedUpdatedAt: null, syncedTypst: undefined, saveStatus: 'clean' }
                  : document))
            showToast(t.diskDeletedToast, { type: 'warning' })
            await untilResynced(tab)
         } else if (outcome === 'reload') {
            if (await reloadTabFromDisk(tabKey, id, 'document.reload-from-disk')) {
               showToast(t.diskReloadedToast, { type: 'neutral' })
               await untilResynced(tab)
            }
         } else if (outcome === 'conflict') {
            askAboutDisk(tabKey)
         }
      }
      // Each tab on its own, so one whose save does not return holds up no other.
      for (const { tabKey, documentId: id } of openDocumentsRef.current) {
         if (id !== null) diskQuestions.look(tabKey, checkTab(tabKey, id))
      }
   }, [backend, ownSaves, firstSaves, diskQuestions, showToast, t, reloadTabFromDisk, setOpenDocuments, askAboutDisk, untilResynced])

   // A second subscriber alongside the binder view's: the backend hands external changes to both.
   useEffect(() => backend.subscribe(onExternalChange), [backend, onExternalChange])

   // Drop closed tabs from the conflict queue (a folder delete can close several open tabs at once), so the
   // dialog never stalls on a head tab that no longer exists.
   useEffect(() => {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setConflictQueue(queue => {
         const live = queue.filter(key => openDocuments.some(document => document.tabKey === key))
         return live.length === queue.length ? queue : live
      })
   }, [openDocuments])

   // Resolve the head conflict. Keep-mine syncs the tab's stamp to the current disk version so the same change
   // does not re-prompt, also when the write that follows fails. Load-disk reloads and discards the unsaved edits.
   // Either way the tab leaves the queue.
   const resolveConflictKeepMine = useCallback(async (tabKey: string) => {
      const tab = openDocumentsRef.current.find(document => document.tabKey === tabKey)
      let isGone = tab === undefined || tab.documentId === null
      if (tab && tab.documentId !== null) {
         const id = tab.documentId
         try {
            const record = await backend.getDocumentRecord(id)
            isGone = record === null
            if (record) {
               setOpenDocuments(documents => documents.map(document =>
                  document.tabKey === tabKey && document.documentId === id
                     ? { ...document, syncedUpdatedAt: record.updatedAt, syncedTypst: undefined }
                     : document))
            }
         } catch (error) {
            // The stamp stays as it was; a later change simply asks again.
            reportError('document.conflict.keep-mine', error, documentErrorContext(tab), { kind: 'degraded' })
         }
      }
      endDiskQuestion(tabKey)
      // Without a file any more, the tab keeps its content for a Save to come.
      if (!isGone) await persistTab(tabKey)
   }, [backend, setOpenDocuments, endDiskQuestion, persistTab])

   // A disk version that cannot be read keeps the question open, so the writer can try again or keep theirs.
   const resolveConflictLoadDisk = useCallback(async (tabKey: string) => {
      const tab = openDocumentsRef.current.find(document => document.tabKey === tabKey)
      if (tab && tab.documentId !== null) {
         if (!(await reloadTabFromDisk(tabKey, tab.documentId, 'document.conflict.load-disk'))) return
         await untilResynced(tab)
      }
      endDiskQuestion(tabKey)
   }, [reloadTabFromDisk, untilResynced, endDiskQuestion])

   // ###############
   // # TAB SYSTEM  #
   // ###############

   // The single switch primitive every activation routes through.
   const activateTab = useCallback(async (tabKey: string) => {
      if (tabKey === activeTabKeyRef.current) return   // already active, nothing to do
      // Flush-on-switch: drain the outgoing tab's pending save before leaving, so a debounced write can't be
      // dropped or land against the wrong tab.
      const outgoing = openDocumentsRef.current.find(document => document.tabKey === activeTabKeyRef.current)
      if (outgoing && (outgoing.saveStatus === 'dirty' || outgoing.saveStatus === 'saving')) {
         await saveBeforeLeaving(outgoing.tabKey)
      }
      // Skip-on-activation: the incoming tab's content becoming active must not be read as an edit
      // (same mechanism as a programmatic replace), so the autosave cycle skips it, unsaved work aside.
      skipNextAutosaveRef.current = true
      setActiveTabKey(tabKey)
   }, [saveBeforeLeaving])

   // Activate a tab at once, refs included, for a flow that closes a tab or edits right after in the same step
   // (the recovery copy's tab). `followedByEdit` keeps the autosave cycle on, so that edit saves like any edit.
   const switchTabNow = useCallback((tabKey: string, followedByEdit: boolean) => {
      if (tabKey === activeTabKeyRef.current) return
      if (!followedByEdit) skipNextAutosaveRef.current = true
      activeTabKeyRef.current = tabKey
      setActiveTabKey(tabKey)
   }, [])

   // Set the tab list and the active tab, refs included, so a follow-up read in the same step sees the new state at
   // once (a batch of closes from a recursive folder delete chains off fresh state instead of each call clobbering
   // the last with a stale snapshot). A new active tab is not an edit, so the autosave cycle it triggers is skipped.
   const replaceTabs = useCallback((tabs: OpenDocument[], nextActiveTabKey: string | null) => {
      openDocumentsRef.current = tabs
      setOpenDocuments(tabs)
      if (nextActiveTabKey === activeTabKeyRef.current) return
      skipNextAutosaveRef.current = true
      activeTabKeyRef.current = nextActiveTabKey
      setActiveTabKey(nextActiveTabKey)
   }, [setOpenDocuments])

   // Remove a tab (after any unsaved-changes guard). If active, activate a neighbor (right, else left). The last
   // tab leaves the list empty: Home shows.
   const performCloseTab = useCallback((tabKey: string) => {
      const next = closeTabIn(openDocumentsRef.current, activeTabKeyRef.current, tabKey)
      if (next === null) return
      // Drop the closed tab's history: it is session-only and must not outlive the tab.
      historyRef.current.delete(tabKey)
      replaceTabs(next.tabs, next.activeTabKey)
   }, [replaceTabs])

   // Reorder the tab strip. Only the array order changes, the active tab's content + identity are
   // untouched (activeTabKey is unchanged), so this triggers no autosave and no activation.
   const reorderTabs = useCallback((fromIndex: number, toIndex: number) => {
      setOpenDocuments(documents => arrayMove(documents, fromIndex, toIndex))
   }, [setOpenDocuments])

   // #############################
   // # BINDER (DOCUMENT LIBRARY) #
   // #############################

   // Which screen shows, the workspace or a Main menu section, and the section the Main menu button opens. With
   // nothing open the Main menu stands on Home (shownView), whatever was chosen last.
   const [viewState, setViewState] = useState<ViewState>(INITIAL_VIEW_STATE)
   const nothingOpen   = !hasDocument && hydrated
   const shown         = shownView(viewState.view, nothingOpen)
   const mainMenuShown = shown.kind === 'mainMenu'
   // Leaving a view never changes the active tab, so this returns to the tab that was left. The workspace of a
   // document never stays mounted under the Main menu.
   const leaveMainMenu = () => setViewState(backToWorkspace)

   // Clear (Error log) and Discard all (Recovery copies) are verbs of row 2 whose question stands in the page's
   // strip, so the two share one flag. It belongs to the section on screen and is dropped when another shows.
   const shownSection = shown.kind === 'mainMenu' ? shown.section : null
   const [askState, setAskState] = useState<{ section: MainMenuSection | null; asking: boolean }>({ section: shownSection, asking: false })
   if (askState.section !== shownSection) setAskState({ section: shownSection, asking: false })
   const setAsking = (asking: boolean) => setAskState({ section: shownSection, asking })

   useSaveOnLeave(schemaSession, shownSection === 'schemas')

   // The error log's open state is a store (lib/errors) that the toast, the crash bars, the band's count and the
   // recovery card all call; the log is a Main menu section now, so App shows it whenever the store opens. The
   // section itself marks the failures seen while it is on screen, and closes the store when it leaves.
   const { logOpen } = useErrorAttention()
   const [seenLogOpen, setSeenLogOpen] = useState(false)
   if (logOpen !== seenLogOpen) {
      setSeenLogOpen(logOpen)
      if (logOpen) setViewState(openSection('errorLog'))
   }

   // A Ctrl+Shift+O pressed on the workspace: the Binder switcher only stands on the Main menu's rail, so go to Home
   // and have it open once it is there.
   const [switcherRequested, setSwitcherRequested] = useState(false)
   // The category Settings shows: General until another is chosen, or until the Binder switcher's Manage Binders asks for Binders.
   const [settingsCategory, setSettingsCategory] = useState<SettingsCategoryId>('general')
   // What row 2's Binder, Templates and Schemas verbs do, registered by whichever of these pages is on screen.
   const sectionVerbsRef = useRef<Partial<SectionVerbs>>({})
   // The folder the binder should open into, the current document's folder, resolved before the
   // binder mounts so it lands there directly (no root-then-folder flash). null = root.
   const [binderInitialFolder, setBinderInitialFolder] = useState<BinderFolderRecord | null>(null)
   // Bumped after File -> Import... adds a record behind the mounted Binder's back (the write happens in
   // HeaderMenuBar). Binder watches this and re-reads its list.
   const [binderRefreshToken, setBinderRefreshToken] = useState(0)
   const handleDocumentImported = useCallback(() => {
      setBinderRefreshToken(token => token + 1)
   }, [])

   // #################################
   // # DOCUMENTS BEHIND THEIR SCHEMA #
   // #################################

   // A schema's file was written by something else than its editor: the editor reads it again, and so do the lists.
   const handleSchemaWritten = useCallback(() => {
      void schemaSession.refresh()
      setBinderRefreshToken(token => token + 1)
   }, [schemaSession])
   const tabSkips = useTabSkips(openDocuments, handleSchemaWritten)
   const { copySkip } = tabSkips
   // Documents being loaded into a tab: their files are not rewritten meanwhile.
   const openingIdsRef = useRef(new Set<string>())
   const reviewTabs = useReviewTabs({
      openDocumentsRef, hasUnmirroredEditRef, readOnlyTabsRef, openingIdsRef, commitTabEdit, persistTab,
      skippedRevision: tabKey => tabSkips.revisions.get(tabKey),
      skip:            tabSkips.skip,
   })
   // The review open in the Schemas section, over its library or the open schema. `target` is the document it opens on.
   const [schemaReview, setSchemaReview] = useState<{ schemaId: string; target: string | null } | null>(null)

   // ##################
   // # TINS (.tin I/O) #
   // ##################

   // The folder the binder is currently showing, reported up so a File-menu Tin import (its picker lives in
   // the header) grafts into it. A ref, not state: nothing renders from it and the async onchange reads the
   // latest value. Root is the sentinel '0'.
   const binderCurrentFolderIdRef = useRef('0')
   const handleBinderFolderChange = useCallback((folderId: string) => {
      binderCurrentFolderIdRef.current = folderId
   }, [])

   // A parsed Tin awaiting the user's merge / replace choice, and the merge target (the folder it
   // was picked or dropped into). Replace ignores the target.
   const [tinModeRequest, setTinModeRequest]     = useState<{ tin: TinFile; targetFolderId: string } | null>(null)
   // A Tin being merged with schemas that are here at another version, awaiting which of each to keep.
   const [tinSchemasRequest, setTinSchemasRequest] = useState<{ tin: TinFile; targetFolderId: string; questions: CountedTinQuestion[] } | null>(null)
   // A Tin awaiting the second, destructive Replace confirmation (kept apart so Merge never touches it).
   const [tinReplaceConfirm, setTinReplaceConfirm] = useState<TinFile | null>(null)
   // Bumped only on a Replace to remount the Binder fresh at root: the folder it was showing may be
   // one of the records the wipe just removed, so re-seeding to root avoids a stale breadcrumb.
   const [binderRemountKey, setBinderRemountKey] = useState(0)

   // Compose the "N templates, N folders, N documents, N schemas" fragment shared by the mode dialog's summary
   // and the post-import toast, filling the translated pattern's placeholders.
   const formatTinCounts = useCallback((counts: TinImportSummary) => t.tinImportModeCounts
      .replace('{templates}', String(counts.templates))
      .replace('{folders}',   String(counts.folders))
      .replace('{documents}', String(counts.documents))
      .replace('{schemas}',   String(counts.schemas)), [t])

   // File -> Save binder as Tin...: collect the whole binder and download it, stamped with today.
   const handleSaveBinderTin = useCallback((): Promise<void> => {
      async function saveBinderTin(): Promise<void> {
         try {
            const tin = await backend.collectBinderForTin()
            await downloadTin(tin, tinDownloadName('documinter-binder', tin.exportedAt))
            showToast(t.tinExported, { type: 'success' })
         } catch (error) {
            reportError('tin.export.binder', error, { target: 'tin' }, {
               shown: tinExportFailureText(error, t),
               retry: () => { void saveBinderTin() },
            })
         }
      }
      return saveBinderTin()
   }, [showToast, t, backend])

   // File -> Open Tin...: pick a `.tin`, gunzip, parse. A corrupt gzip or non-Tin errors out with no writes;
   // a valid one opens the merge / replace dialog, targeting the folder the binder is currently showing.
   const handleOpenTin = useCallback(async () => {
      let picked
      try {
         picked = await openBinaryFile({ filters: [{ name: 'Documinter Tin', extensions: ['tin'] }] })
      } catch (error) {
         reportError('tin.open', error, { target: 'tin' }, { shown: t.tinReadFailed })
         return
      }
      if (!picked) return
      try {
         const tin = parseTin(await gunzipToString(picked.bytes))
         if (!tin) { showToast(t.tinInvalid, { type: 'error' }); return }
         setTinModeRequest({ tin, targetFolderId: binderCurrentFolderIdRef.current })
      } catch (error) {
         reportError('tin.open', error, { target: 'tin' }, { shown: t.tinInvalid })
      }
   }, [showToast, t])

   // A `.tin` dropped onto the binder body (routed by useBinderFileImport): same mode dialog, with the
   // drop's folder as the merge target.
   const handleTinDropped = useCallback((tin: TinFile, targetFolderId: string) => {
      setTinModeRequest({ tin, targetFolderId })
   }, [])

   // Write an imported Tin, then refresh the binder list and toast the counts. A Replace also closes every open
   // tab (their ids may be gone), drops all session history, and remounts the Binder at root; a Merge just
   // refreshes the list. The open schema is saved and closed before a Replace, and opened again when that fails. A merge
   // that takes the Tin's version of it saves it first, so an edit made meanwhile stops the merge. A merge can write to any
   // schema here, if only its skips, so the open one is read again after it.
   const runTinImport = useCallback(async (tin: TinFile, mode: 'merge' | 'replace', targetFolderId: string, takes?: SchemaTakes) => {
      const openSchemaId = schemaSession.getOpen()?.record.id
      const takesOpenSchema = openSchemaId !== undefined && takes?.has(openSchemaId) === true
      if (mode === 'replace' && !(await schemaSession.close())) return
      if (takesOpenSchema && !(await schemaSession.flush())) return
      try {
         const summary = await backend.importTin(tin, mode, targetFolderId, takes)
         if (mode === 'merge') await schemaSession.refresh()
         if (mode === 'replace') {
            historyRef.current.clear()
            schemaSession.forget()
            setSchemaReview(null)
            replaceTabs([], null)
            setBinderInitialFolder(null)
            binderCurrentFolderIdRef.current = '0'
            setBinderRemountKey(key => key + 1)
         }
         setBinderRefreshToken(token => token + 1)
         showToast(`${t.tinImportedPrefix} ${formatTinCounts(summary)}`, { type: 'success' })
      } catch (error) {
         // No Try again: a merge run twice would graft the Tin twice.
         reportError(mode === 'replace' ? 'tin.import.replace' : 'tin.import.merge', error, { target: 'tin' }, { shown: tinImportFailureText(error, t) })
         if (mode === 'replace' && openSchemaId !== undefined) await schemaSession.open(openSchemaId).catch(() => 'missing')
      }
   }, [showToast, t, formatTinCounts, replaceTabs, backend, schemaSession])

   // Merge chosen: graft into the target folder straight away (non-destructive), unless a schema is here at another
   // version, which is asked about first.
   const handleTinMerge = useCallback(async () => {
      const request = tinModeRequest
      setTinModeRequest(null)
      if (!request) return
      let questions: CountedTinQuestion[]
      try {
         questions = await readTinQuestions(backend, schemaSession, request.tin)
      } catch (error) {
         reportError('tin.import.merge', error, { target: 'tin' }, { shown: t.tinImportFailed })
         return
      }
      if (questions.length > 0) setTinSchemasRequest({ ...request, questions })
      else await runTinImport(request.tin, 'merge', request.targetFolderId)
   }, [tinModeRequest, runTinImport, backend, schemaSession, t])

   const handleTinSchemasChosen = useCallback((takes: SchemaTakes) => {
      const request = tinSchemasRequest
      setTinSchemasRequest(null)
      if (request) void runTinImport(request.tin, 'merge', request.targetFolderId, takes)
   }, [tinSchemasRequest, runTinImport])

   const handleTinSchemasCancel = useCallback(() => {
      setTinSchemasRequest(null)
      if (tinSchemasRequest) setTinModeRequest({ tin: tinSchemasRequest.tin, targetFolderId: tinSchemasRequest.targetFolderId })
   }, [tinSchemasRequest])

   // Replace chosen: hand off to the destructive second confirmation (no write yet).
   const handleTinReplaceStep = useCallback(() => {
      const request = tinModeRequest
      setTinModeRequest(null)
      if (request) setTinReplaceConfirm(request.tin)
   }, [tinModeRequest])

   const handleConfirmTinReplace = useCallback(() => {
      const tin = tinReplaceConfirm
      setTinReplaceConfirm(null)
      if (tin) void runTinImport(tin, 'replace', '0')
   }, [tinReplaceConfirm, runTinImport])

   // Open a Main menu section: flush any pending changes first so the document appears up-to-date in the Binder,
   // resolve its folder, then mount. Only a BOUND tab flushes: opening the Main menu must never mint a record
   // for a scratch tab behind the user's back.
   const enterMainMenu = useCallback(async (section: MainMenuSection) => {
      if (documentId !== null && saveStatus !== 'clean') await persistNow()
      let folder: BinderFolderRecord | null = null
      const activeTab = openDocumentsRef.current.find(document => document.tabKey === activeTabKeyRef.current)
      const openId = activeTab?.documentId ?? null
      if (openId) {
         try {
            folder = await folderOfDocument(backend, openId)
         } catch (error) {
            // The Binder opens at its root instead.
            reportError('binder.locate-document', error, { documentId: openId }, { kind: 'degraded' })
         }
      }
      setBinderInitialFolder(folder)
      setViewState(openSection(section))
   }, [documentId, saveStatus, persistNow, backend])

   // Pending action awaiting unsaved-changes confirmation: a dirty tab close (discard-and-close).
   // Opening a doc / creating one adds or focuses a tab, discarding nothing, so neither needs a guard.
   const [pendingNavigation, setPendingNavigation] = useState<{ kind: 'close-tab'; tabKey: string; reason: 'dirty' | 'unsaved-open' } | null>(null)

   // Close a tab, guarding two ways data could be lost:
   //  - dirty/saving: unsaved edits on a bound tab (discard-and-close).
   //  - a scratch tab with real content (documentId null), whatever its origin: no stored record, so closing
   //    loses it. The blank scaffold has nothing to lose.
   // Anything safely stored (a binder record, or the empty blank) closes immediately.
   const closeTab = useCallback((tabKey: string) => {
      const target = openDocumentsRef.current.find(document => document.tabKey === tabKey)
      if (!target) return
      // A tab showing a recovery copy loses nothing when it closes: the copy stays where it is kept.
      if (!canSaveTab(tabKey, readOnlyTabsRef.current)) {
         performCloseTab(tabKey)
         return
      }
      if (target.saveStatus === 'dirty' || target.saveStatus === 'saving') {
         setPendingNavigation({ kind: 'close-tab', tabKey, reason: 'dirty' })
         return
      }
      if (target.documentId === null && !isEmptyDocument(target)) {
         setPendingNavigation({ kind: 'close-tab', tabKey, reason: 'unsaved-open' })
         return
      }
      performCloseTab(tabKey)
   }, [performCloseTab, readOnlyTabsRef])

   // Open a document from the binder: focus its tab if already open, otherwise load it into a new
   // tab. Opening discards nothing (it never replaces another tab), so there is no unsaved-changes
   // guard on this path. Closes the binder either way.
   const handleOpenDocument = useCallback((id: string): Promise<void> => {
      async function openDocument(id: string): Promise<void> {
         const existing = openDocumentsRef.current.find(document => document.documentId === id)
         if (existing) {
            void activateTab(existing.tabKey)
            setViewState(backToWorkspace)
            showToast(t.binderDocumentOpened, { type: 'success' })
            return
         }
         try {
            const loaded = await backend.loadDocument(id)
            if (!loaded) { showToast(t.binderOpenFailed, { type: 'error' }); return }
            const newTab = tabFromLoaded(loaded, id)
            // The mirror holds the tab at once: a rewrite of its file looks there right before it writes.
            openDocumentsRef.current = [...openDocumentsRef.current, newTab]
            setOpenDocuments(documents => [...documents, newTab])
            void activateTab(newTab.tabKey)
            setViewState(backToWorkspace)
            showToast(t.binderDocumentOpened, { type: 'success' })
         } catch (error) {
            // Leave the binder open; nothing was added.
            reportError('document.open', error, { documentId: id }, {
               shown: t.binderOpenFailed,
               retry: () => { void openMarked() },
            })
         }
      }
      function openMarked(): Promise<void> {
         openingIdsRef.current.add(id)
         return settleAfter(() => openDocument(id), () => { openingIdsRef.current.delete(id) })
      }
      return openMarked()
   }, [activateTab, showToast, t, backend, setOpenDocuments])

   // Open a `.mint` by absolute path as a scratch tab (documentId null, "never saved"): a launched file
   // that sits outside any Binder, or one inside a Binder the index has not caught up to. Its bytes are
   // parsed like any Open; a Save-As later files it into the Binder.
   const openLooseFile = useCallback((filePath: string): Promise<void> => {
      async function openLoose(filePath: string): Promise<void> {
         let read
         try {
            read = readMint(await readLaunchFileText(filePath))
         } catch (error) {
            reportError('launch.open-loose', error, { fileExtension: '.mint', trigger: 'launch' }, {
               shown: fillShown(t.openFileFailed, { name: fileNameOf(filePath) }),
               retry: () => { void openLoose(filePath) },
            })
            return
         }
         if (read.status === 'refused') {
            showToast(read.reason === 'not-a-document' ? t.binderOpenFailed : refusalMessage(read.reason, t), { type: 'error' })
            return
         }
         const looseTab = tabFromLoaded(read.parsed.loaded, null)
         setOpenDocuments(documents => [...documents, looseTab])
         void activateTab(looseTab.tabKey)
         setViewState(backToWorkspace)
         showToast(t.binderDocumentOpened, { type: 'success' })
      }
      return openLoose(filePath)
   }, [activateTab, showToast, t, setOpenDocuments])

   // Import a launched `.tin` into the open Binder: read its gzip bytes, parse, and raise the same
   // merge / replace dialog as File -> Open Tin, targeting the Binder root. A newly created Binder is
   // empty, so "Merge" restores the Tin whole; an existing Binder gets the usual choice.
   const openLaunchedTin = useCallback(async (filePath: string) => {
      let bytes
      try {
         bytes = await readLaunchFileBytes(filePath)
      } catch (error) {
         reportError('launch.tin', error, { target: 'tin', trigger: 'launch' }, { shown: t.tinReadFailed })
         return
      }
      try {
         const tin = parseTin(await gunzipToString(bytes))
         if (!tin) { showToast(t.tinInvalid, { type: 'error' }); return }
         setTinModeRequest({ tin, targetFolderId: ROOT_FOLDER_ID })
      } catch (error) {
         reportError('launch.tin', error, { target: 'tin', trigger: 'launch' }, { shown: t.tinInvalid })
      }
   }, [showToast, t])

   // Import a launched `.mintplate` into the open Binder's templates: parse the file, then save it as a
   // FRESH template (new id + timestamps) so a copy never overwrites an existing template that shares its
   // id. A refresh token nudge re-reads the binder lists so the new template shows at once.
   const openLaunchedTemplate = useCallback(async (filePath: string) => {
      let parsed
      try {
         parsed = parseTemplateFile(await readLaunchFileText(filePath))
      } catch (error) {
         reportError('launch.template', error, { target: 'template', trigger: 'launch' }, {
            shown: fillShown(t.openFileFailed, { name: fileNameOf(filePath) }),
         })
         return
      }
      if (!parsed) { showToast(t.binderImportInvalid, { type: 'error' }); return }
      try {
         await backend.saveTemplate(freshTemplateCopy(parsed, crypto.randomUUID(), Date.now()))
         setBinderRefreshToken(token => token + 1)
         showToast(t.templateImported, { type: 'success' })
      } catch (error) {
         reportError('launch.template', error, { target: 'template', trigger: 'launch' }, { shown: t.templateImportFailed })
      }
   }, [showToast, t, backend])

   // Consume a launched file (set by the native host once a Binder is mounted): a `.tin` raises the import
   // dialog, a `.mint` opens its tab if the Binder indexes it, otherwise a loose scratch tab. The ref makes
   // it fire once per launch, since the host's controls object (and this effect's deps) change per render. It
   // waits for the hydration, which replaces the whole tab list, so a launched tab is never dropped by it.
   const handledLaunchRef = useRef<PendingLaunchOpen | null>(null)
   useEffect(() => {
      if (!hydrated) return
      const pending = nativeBinder?.pendingLaunchOpen ?? null
      if (pending === null || handledLaunchRef.current === pending) return
      handledLaunchRef.current = pending
      let cancelled = false

      // A `.tin` / `.mintplate` imports rather than opening a tab.
      if (pending.kind === 'tin' || pending.kind === 'template') {
         const runImport = pending.kind === 'tin' ? openLaunchedTin : openLaunchedTemplate
         const importPath = pending.filePath
         void settleAfter(() => runImport(importPath), () => { if (!cancelled) nativeBinder?.consumeLaunchOpen() })
         return () => { cancelled = true }
      }
      void settleAfter(async () => {
         try {
            let opened = false
            if (pending.kind === 'binder-doc') {
               const id = await launchedDocumentIdOf(backend, pending.binderRoot, pending.filePath)
               if (cancelled) return
               if (id !== null) { await handleOpenDocument(id); opened = true }
            }
            if (!opened) await openLooseFile(pending.filePath)
         } catch (error) {
            reportError('launch.open', error, { fileExtension: '.mint', trigger: 'launch' }, {
               shown: fillShown(t.openFileFailed, { name: fileNameOf(pending.filePath) }),
            })
         }
      }, () => { if (!cancelled) nativeBinder?.consumeLaunchOpen() })
      return () => { cancelled = true }
   }, [hydrated, nativeBinder, backend, handleOpenDocument, openLooseFile, openLaunchedTin, openLaunchedTemplate, t])

   // The one New-document entry point: a dialog offering Blank or a template with accent / theme / format
   // overrides. Opened from the header, File menu, the tab strip, Ctrl+N, Home (on a given type) and
   // the binder's empty-state CTA (which seeds its folder). The stored folder becomes the new tab's pending-save
   // folder. null = root.
   const [newDocumentDialog, setNewDocumentDialog] = useState<{ folderId: string | null; kind?: DocumentKind } | null>(null)
   const handleOpenNewDocument   = useCallback((folderId: string | null = null, kind?: DocumentKind) => setNewDocumentDialog({ folderId, kind }), [])
   const handleCancelNewDocument = useCallback(() => setNewDocumentDialog(null), [])

   // Create the document the dialog composed: Documint, a blank body wearing the blank defaults or the template's
   // chrome with the dialog's accent / theme / format on top; Typst, a blank page on the chosen paper or the
   // template's content moved to the chosen paper. Adds a tab, activates, leaves the Main menu.
   const handleCreateNewDocument = useCallback((request: NewDocumentRequest) => {
      const folderId = newDocumentDialog?.folderId ?? null
      setNewDocumentDialog(null)
      let newDocument: OpenDocument
      if (request.kind === 'typst') {
         newDocument = request.template === null
            ? createBlankTypstDocument(request.page, t.typstDefaultMasterName, folderId, lengthUnit)
            : createDocumentFromTypstTemplate(request.template, folderId, { page: request.page, scaleMargins: request.scaleMargins, lengthUnit })
         if (request.schema !== undefined && newDocument.kind === 'typst') newDocument = { ...newDocument, typst: takeSchema(newDocument.typst, request.schema) }
      } else {
         const base = request.template
            ? createDocumentFromTemplate(request.template, t.defaultSectionTitle, folderId)
            : createBlankDocument(t.defaultSectionTitle, folderId)
         const { accent, theme, format } = request.chrome
         newDocument = { ...base, kind: 'documint', docAccent: accent, docTheme: theme, format }
      }
      setOpenDocuments(documents => [...documents, newDocument])
      void activateTab(newDocument.tabKey)
      setViewState(backToWorkspace)
      showToast(t.binderDocumentCreated, { type: 'success' })
   }, [newDocumentDialog, t, activateTab, showToast, lengthUnit, setOpenDocuments])

   // New from template, direct: the Templates view's per-card "Use" button. Skips the dialog (the choice is
   // made) and creates straight from the template, filed into the current folder. A Typst template opens an
   // untitled Typst document holding its content.
   const handleNewFromTemplate = useCallback((template: LibraryTemplate, folderId?: string) => {
      const newDocument = isTypstTemplate(template)
         ? createDocumentFromTypstTemplate(template, folderId ?? null)
         : createDocumentFromTemplate(template, t.defaultSectionTitle, folderId ?? null)
      setOpenDocuments(documents => [...documents, newDocument])
      void activateTab(newDocument.tabKey)
      setViewState(backToWorkspace)
      showToast(t.binderDocumentCreated, { type: 'success' })
   }, [t, activateTab, showToast, setOpenDocuments])

   // Apply a template's chrome to the ACTIVE document, keeping its content. One undo step
   // (applyTemplateChrome runs inside commitActiveEdit), then the binder closes.
   const handleApplyTemplate = useCallback((template: DocumentTemplate) => {
      const activeTab = openDocumentsRef.current.find(document => document.tabKey === activeTabKeyRef.current)
      // From the Binder's Templates view with no document open: there is nothing to apply it to.
      if (activeTab === undefined) {
         showToast(t.panelNoDocument, { type: 'neutral' })
         return
      }
      if (activeTab.kind === 'typst') {
         showToast(t.templatesTypstUnavailable, { type: 'error' })
         return
      }
      commitActiveEdit('apply-template', document => withSnapshot(document, applyTemplateChrome(snapshotOf(document), template)))
      setViewState(backToWorkspace)
      showToast(t.templateApplied, { type: 'success' })
   }, [commitActiveEdit, t, showToast])

   // Duplicate a tab's document into a new tab. A BOUND tab is copied from its record: the active bound tab
   // flushes its edits first (persistNow's returned id, since its promotion hasn't synced to the ref here). A
   // non-active tab with no record no-ops.
   //
   // The active SCRATCH tab must not mint a record just to be duplicated: it is deep-cloned in memory into a
   // fresh scratch tab, the copy staying unsaved like its source until an explicit save.
   const handleDuplicateTab = useCallback(async (sourceTabKey: string) => {
      const sourceTab = openDocumentsRef.current.find(document => document.tabKey === sourceTabKey)
      if (!sourceTab || !canSaveTab(sourceTabKey, readOnlyTabsRef.current)) return
      if (sourceTab.tabKey === activeTabKeyRef.current && sourceTab.documentId === null) {
         const identity = {
            tabKey:                crypto.randomUUID(),
            meta:                  structuredClone(sourceTab.meta),
            docTheme:              sourceTab.docTheme,
            docAccent:             sourceTab.docAccent,
            documentId:            null,
            saveStatus:            'clean' as const,
            pendingNewDocFolderId: sourceTab.pendingNewDocFolderId,
            syncedUpdatedAt:       null,
         }
         const clonedTab: OpenDocument = sourceTab.kind === 'typst'
            ? { ...identity, kind: 'typst', typst: cloneTypstWithFreshIds(sourceTab.typst, () => crypto.randomUUID()) }
            : {
                 ...identity,
                 kind:         'documint',
                 sections:     structuredClone(sourceTab.sections),
                 presentation: sourceTab.presentation ? structuredClone(sourceTab.presentation) : undefined,
                 format:       sourceTab.format ? structuredClone(sourceTab.format) : undefined,
              }
         setOpenDocuments(documents => [...documents, clonedTab])
         copySkip(sourceTab.tabKey, clonedTab.tabKey)
         void activateTab(clonedTab.tabKey)
         return
      }
      const sourceDocumentId = sourceTab.tabKey === activeTabKeyRef.current
         ? (sourceTab.saveStatus !== 'clean' ? await persistNow() : sourceTab.documentId)
         : sourceTab.documentId
      if (!sourceDocumentId) return
      let duplicateId
      try {
         duplicateId = await backend.duplicateDocument(sourceDocumentId)
      } catch (error) {
         reportError('document.duplicate-tab', error, documentErrorContext(sourceTab), {
            shown: fillShown(t.duplicateFailed, { title: sourceTab.meta.title || t.untitledDoc }),
         })
         return
      }
      await handleOpenDocument(duplicateId)
   }, [persistNow, handleOpenDocument, activateTab, backend, t, readOnlyTabsRef, setOpenDocuments, copySkip])

   // Promote to Typst opens its dialog over the active Documint document; nothing is created before Promote.
   // The focused field is blurred first, so its latest text is in the source the dialog reads.
   const [promotionRequest, setPromotionRequest] = useState<{ source: DocumintSource; documentId: string | null } | null>(null)
   function handlePromoteToTypst(): void {
      const active = document.activeElement as HTMLElement | null
      if (active && (active.isContentEditable || active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) active.blur()
      // On the next tick, once a blur's commit has landed in the ref.
      setTimeout(() => {
         const sourceTab = openDocumentsRef.current.find(document => document.tabKey === activeTabKeyRef.current)
         if (!sourceTab || sourceTab.kind !== 'documint') return
         const { meta, sections, docTheme, docAccent, presentation, format } = sourceTab
         setPromotionRequest({ source: { meta, sections, docTheme, docAccent, presentation, format }, documentId: sourceTab.documentId })
      }, 0)
   }

   // Promote, like Duplicate: a saved original gets a saved copy "<title> (Typst)" in its own folder, opened in
   // a tab or announced by a toast; a never-saved original gets an unsaved tab. `previewed` is the copy the
   // dialog showed, else it is promoted here (image keys hash the bytes first). One-way: the original is
   // untouched and its history gains nothing.
   async function handleConfirmPromotion(previewed: PromotionResult | null, openNewDocument: boolean): Promise<void> {
      const request = promotionRequest
      if (request === null) return
      setPromotionRequest(null)
      const { source, documentId: originalId } = request
      async function promote(): Promise<void> {
         const promotion = previewed ?? promoteAsCopy(source, {
            assetKeyFor:       assetKeyLookup(await prepareAssetKeys(collectPromotionImageSources(source))),
            defaultMasterName: t.typstDefaultMasterName,
            generateId:        () => crypto.randomUUID(),
         })
         const promotedTab: OpenDocument = {
            tabKey:                crypto.randomUUID(),
            kind:                  'typst',
            meta:                  promotion.meta,
            typst:                 promotion.document,
            ...TYPST_DOCUMENT_LOOK,
            documentId:            null,
            saveStatus:            'clean',
            pendingNewDocFolderId: null,
            syncedUpdatedAt:       null,
         }
         if (originalId === null) {
            setOpenDocuments(documents => [...documents, promotedTab])
            void activateTab(promotedTab.tabKey)
            return
         }
         const folderId = await backend.getDocumentFolderId(originalId)
         const { state, presentation: chrome } = saveArgumentsOf(promotedTab)
         const savedId = await backend.saveDocument(state, chrome, undefined, folderId ?? undefined)
         setBinderRefreshToken(token => token + 1)
         if (openNewDocument) {
            // Read back what was written: a title taken in the folder was bumped to the next free one.
            const loaded = await backend.loadDocument(savedId)
            const savedTab = loaded ? tabFromLoaded(loaded, savedId) : { ...promotedTab, documentId: savedId }
            setOpenDocuments(documents => [...documents, savedTab])
            void activateTab(savedTab.tabKey)
            return
         }
         const savedRecord = await backend.getDocumentRecord(savedId)
         const savedTitle = savedRecord?.meta.title ?? promotion.meta.title
         showToast(t.documentPromotedToTypst.replace('{title}', () => savedTitle), { type: 'success' })
      }
      try {
         await promote()
      } catch (error) {
         reportError('document.promote', error, { documentKind: 'documint', documentId: originalId ?? undefined, documentTitle: source.meta.title }, {
            shown: fillShown(t.documentPromoteFailed, { title: source.meta.title || t.untitledDoc }),
         })
      }
   }

   // Save As opens a dialog to pick a destination folder; the fork happens on confirm (handleConfirmSaveAs).
   // The picker opens at the document's current folder (root for an unsaved doc).
   const [saveAsDialog, setSaveAsDialog] = useState<{ sourceTabKey: string; initialFolder: BinderFolderRecord | null } | null>(null)

   const handleSaveAs = useCallback(async () => {
      const sourceTabKey = activeTabKeyRef.current
      const activeTab = openDocumentsRef.current.find(document => document.tabKey === sourceTabKey)
      if (sourceTabKey === null || !activeTab || !canSaveTab(sourceTabKey, readOnlyTabsRef.current)) return
      let initialFolder: BinderFolderRecord | null = null
      if (activeTab.documentId) {
         try {
            initialFolder = await folderOfDocument(backend, activeTab.documentId)
         } catch (error) {
            // The folder picker opens at the root instead.
            reportError('binder.locate-document', error, documentErrorContext(activeTab), { kind: 'degraded' })
         }
      }
      setSaveAsDialog({ sourceTabKey, initialFolder })
   }, [backend, readOnlyTabsRef])

   // Fork & switch: persist the active document so the ORIGINAL is a frozen record, duplicate it, file the
   // copy into the chosen folder, then re-point the active tab to the copy. Further edits save to the copy;
   // the original is untouched. The title is unchanged here (it is part of the document).
   const handleConfirmSaveAs = useCallback(async (destinationFolderId: string) => {
      const dialog = saveAsDialog
      setSaveAsDialog(null)
      if (!dialog) return
      const activeTab = openDocumentsRef.current.find(document => document.tabKey === dialog.sourceTabKey)
      if (!activeTab) return
      // Use persistNow's returned id: its setOpenDocuments hasn't synced to openDocumentsRef at this await
      // boundary, so re-reading the ref would see a stale null and skip the fork.
      const sourceDocumentId = (activeTab.saveStatus !== 'clean' || activeTab.documentId === null)
         ? await persistNow()
         : activeTab.documentId
      if (!sourceDocumentId) return
      const context = documentErrorContext(activeTab)
      let copy
      try {
         copy = await saveCopyToFolder(backend, sourceDocumentId, destinationFolderId, context)
      } catch (error) {
         // No Try again: the dialog's choice is gone, and the writer picks the folder again from Save As.
         const title = activeTab.meta.title || t.untitledDoc
         reportError('document.save-as', error, context, {
            shown: fillShown(error instanceof SaveAsCopyLeftError ? t.saveAsCopyLeft : t.saveAsFailed, { title }),
         })
         return
      }
      // The tab now tracks the copy, so sync it to the copy's disk version (else the watcher would read the
      // still-old synced stamp as an external change against the fresh record).
      setOpenDocuments(documents => documents.map(document =>
         document.tabKey === dialog.sourceTabKey
            ? { ...document, documentId: copy.savedId, syncedUpdatedAt: copy.record?.updatedAt ?? document.syncedUpdatedAt, syncedTypst: undefined }
            : document))
      showToast(t.savedAsCopy, { type: 'success' })
   }, [saveAsDialog, persistNow, showToast, t, backend, setOpenDocuments])

   const handleCancelSaveAs = useCallback(() => setSaveAsDialog(null), [])

   // Save the active document's chrome as a reusable template (File -> Save as template). On confirm the
   // capture reads the active tab's live chrome (meta scaffold, theme, accent, presentation, format); no
   // content is captured. No binder list to refresh, so the toast is the only feedback.
   // A Typst document opens its own Save as template, which says what the template keeps.
   const [saveAsTemplateOpen, setSaveAsTemplateOpen] = useState(false)
   const typstTemplateSaving = useTypstTemplateSaving(t, () => setBinderRefreshToken(token => token + 1))
   const openTypstTemplateSave = typstTemplateSaving.open
   const handleOpenSaveAsTemplate = useCallback(() => {
      const activeTab = openDocumentsRef.current.find(document => document.tabKey === activeTabKeyRef.current)
      if (activeTab?.kind === 'typst') {
         openTypstTemplateSave({
            source: { typst: activeTab.typst, ...TYPST_DOCUMENT_LOOK },
            title:  activeTab.meta.title,
         })
         return
      }
      setSaveAsTemplateOpen(true)
   }, [openTypstTemplateSave])
   const handleCancelSaveAsTemplate = useCallback(() => setSaveAsTemplateOpen(false), [])
   const handleConfirmSaveAsTemplate = useCallback(async (name: string) => {
      setSaveAsTemplateOpen(false)
      const activeTab = openDocumentsRef.current.find(document => document.tabKey === activeTabKeyRef.current)
      if (!activeTab) return
      if (activeTab.kind === 'typst') { showToast(t.templatesTypstUnavailable, { type: 'error' }); return }
      try {
         const template = captureTemplate(name, {
            meta:         activeTab.meta,
            docTheme:     activeTab.docTheme,
            docAccent:    activeTab.docAccent,
            presentation: activeTab.presentation,
            format:       activeTab.format,
         }, crypto.randomUUID(), Date.now())
         await backend.saveTemplate(template)
         showToast(t.templateSaved, { type: 'success' })
      } catch (error) {
         reportError('template.save', error, documentErrorContext(activeTab), { shown: fillShown(t.templateSaveFailed, { name }) })
      }
   }, [showToast, t, backend])

   // Confirm the pending action (discard-and-close the dirty tab).
   const handleConfirmNavigation = useCallback(() => {
      const pending = pendingNavigation
      setPendingNavigation(null)
      if (pending?.kind === 'close-tab') performCloseTab(pending.tabKey)
   }, [pendingNavigation, performCloseTab])

   const handleCancelNavigation = useCallback(() => setPendingNavigation(null), [])

   // A document was deleted from the binder: close its tab if one is open (the close path's neighbor-activate
   // applies; the last tab leaves none). No-op if no tab has it.
   const handleDocumentDeleted = useCallback((id: string) => {
      const openTab = openDocumentsRef.current.find(document => document.documentId === id)
      if (openTab) closeTab(openTab.tabKey)
   }, [closeTab])

   const [mode, setMode] = useState<Mode>('wysiwyg')
   const modeRef = useRef(mode)
   useEffect(() => { modeRef.current = mode }, [mode])

   function handleSetMode(newMode: Mode) {
      if (newMode === mode) { setMode('wysiwyg'); return }
      setMode(newMode)
   }

   const pagedDocument = kind === 'documint' && !!format && format.kind !== 'infinite'

   // Which paragraph the editor is editing through its out-of-flow overlay (see WysiwygArea). A render-only
   // signal set on a fragment press, cleared on blur. It never feeds pagination (that would move the layout
   // on focus); it selects which split paragraph gets the overlay AND holds the page recompute steady while
   // typing, so the visible pages stay put mid-edit. Reset on tab switch (the id belongs to the outgoing flow).
   const [focusedParagraphId, setFocusedParagraphId] = useState<string | null>(null)
   // eslint-disable-next-line react-hooks/set-state-in-effect
   useEffect(() => { setFocusedParagraphId(null) }, [activeTabKey])

   // The block whose editor window (diagram / graph / image / ...) is open, lifted from WysiwygArea's
   // single-mode PopAWindow. Like focusedParagraphId it FREEZES pagination while set: an edit that changes
   // the block's height (a diagram that stops overflowing its page) would otherwise reflow the pages and
   // remount the block, unmounting the inline editor window mid-edit. The layout settles when it closes.
   const [editingBlockId, setEditingBlockId] = useState<string | null>(null)
   // eslint-disable-next-line react-hooks/set-state-in-effect
   useEffect(() => { setEditingBlockId(null) }, [activeTabKey])

   // The offscreen measure pass's HEIGHTS, refreshed on a typing pause below. Heights are the only thing that
   // needs the DOM; pagination is pure arithmetic, so the canvas paginates from these cached heights
   // SYNCHRONOUSLY every render. Per-block, id-keyed, width-stable: after a structural edit surviving blocks
   // keep their heights and re-paginate instantly; a new block measures 0 until the next pass. They reset when
   // the active tab OR the page kind changes: the kind is in the key because turning a document paged leaves the
   // tab key alone yet suddenly needs pages. The layout is FROZEN while a paragraph is focused: the in-progress
   // edit lives only in the contentEditable until blur, so re-paginating now would move the break under the caret.
   const { documentPages, setMeasuredHeights } = useDocumentPages({
      isPaged:  pagedDocument,
      isHeld:   !!focusedParagraphId || !!editingBlockId,
      resetKey: `${activeTabKey ?? NO_TAB_RESET_KEY}::${format?.kind ?? 'infinite'}`,
      sections,
      format,
      kind,
   })

   // Refresh the measured HEIGHTS on a typing pause. The offscreen pass is debounced and off the critical
   // path: the canvas keeps paginating from the last heights while typing, and fresh heights land on the
   // pause. HELD while a paragraph is focused: its length is not in the model until blur, so measuring now
   // would read a half-typed paragraph; the blur re-runs this. A superseded run is cancelled so a stale
   // promise never overwrites fresher heights.
   useEffect(() => {
      if (!pagedDocument) return                    // infinite: nothing to measure, keep the empty heights
      if (focusedParagraphId || editingBlockId) return   // hold heights steady while editing a paragraph or a block
      let cancelled = false
      const timer = window.setTimeout(() => {
         // A failed measure keeps the last heights; the next pause measures again.
         computeDocumentPages(meta, sections, { theme: docTheme, accent: docAccent, lang, presentation, format })
            .then(result => { if (!cancelled) setMeasuredHeights(result.heights) })
            .catch(error => reportError('pagination.measure', error, { documentKind: 'documint' }, { kind: 'degraded' }))
      }, PAGINATION_DEBOUNCE_MS)
      return () => { cancelled = true; clearTimeout(timer) }
   }, [pagedDocument, focusedParagraphId, editingBlockId, meta, sections, docTheme, docAccent, lang, presentation, format, setMeasuredHeights])

   // Export dialog: lifted here (not local to HeaderMenuBar) so the header's File -> Export... / Ctrl+E path
   // and the document background context menu's "Export..." item open the same modal instance.
   const [exportOpen, setExportOpen] = useState(false)
   const handleOpenExport  = useCallback(() => setExportOpen(true), [])
   const handleCloseExport = useCallback(() => setExportOpen(false), [])

   // Save as PDF: the browser print dialog over the paged export HTML. printDocument self-measures the layout
   // offscreen, so the PDF is the same in Preview or Edit regardless of what the editor measured. Commit any
   // active edit first (blur) so the print sees the committed model.
   const handleSaveAsPdf = useCallback(() => {
      function saveAsPdf(): void {
         const active = document.activeElement as HTMLElement | null
         if (active && active.isContentEditable) active.blur()
         printDocument(meta, sections, { theme: docTheme, accent: docAccent, lang, presentation, format })
            .catch(error => reportError('export.pdf.print', error, { documentKind: 'documint', documentTitle: meta.title, target: 'pdf' }, {
               shown: t.printFailed,
               retry: saveAsPdf,
            }))
      }
      saveAsPdf()
   }, [meta, sections, docTheme, docAccent, lang, presentation, format, t])

   // The document editors (Presentation, Navigation, Page setup) are dockable panels. Their menu launchers
   // reveal the panel through the dock, so they live just below the dock state.

   // ######################
   // # PANE LAYOUT SYSTEM #
   // ######################

   const { paneLayout, togglePanel, setPaneLayout } = useWorkspaceState(kind)

   // ############################
   // # DOCUMENT-LEVEL CALLBACKS #
   // ############################

   // Commit from the MarkdownPanel back into document state (live edit, autosaves normally).
   const handleMarkdownCommit = useCallback((newSections: Section[], newMeta: DocMeta) => {
      commitActiveEdit('markdown', document => document.kind === 'documint' ? { ...document, sections: newSections, meta: newMeta } : document)
   }, [commitActiveEdit])

   // Open freshly-loaded content (File -> Open: JSON backup / Markdown) in a NEW tab, activating it. The tab
   // is NOT a binder record and stays scratch: only an explicit Save binds it (Open is not Import), so it
   // reads as "Never saved" and closeTab warns before it is lost. A JSON backup restores its saved theme /
   // accent / extras; a plain Markdown import lands with the document defaults.
   const openLoadedInNewTab = useCallback((state: DocState, presentation?: DocPresentation) => {
      const identity = {
         tabKey:    crypto.randomUUID(),
         meta:      state.meta,
         docTheme:  presentation ? presentation.docTheme  : 'light',
         docAccent: presentation ? presentation.docAccent : DEFAULT_DOC_ACCENT,
         documentId:            null,   // not a binder record; stays scratch until an explicit Save binds it
         saveStatus:            'clean' as const,
         pendingNewDocFolderId: null,
         syncedUpdatedAt:       null,
      }
      const newTab: OpenDocument = state.kind === 'typst'
         ? { ...identity, kind: 'typst', typst: state.typst }
         : { ...identity, kind: 'documint', sections: state.sections, presentation: presentation?.presentation, format: presentation?.format }
      setOpenDocuments(documents => [...documents, newTab])
      void activateTab(newTab.tabKey)
   }, [activateTab, setOpenDocuments])

   // Import a Markdown file, parse it, open it in a new tab. Opening a file lands in the editor,
   // so leave the Main menu if it was shown.
   const handleImportMarkdown = useCallback((source: string): Promise<void> => {
      const { sections: newSections, meta: newMeta } = importMarkdownFile(source)
      openLoadedInNewTab({ kind: 'documint', meta: newMeta, sections: newSections })
      setViewState(backToWorkspace)
      return Promise.resolve()
   }, [openLoadedInNewTab])

   const handleMetaChange = useCallback((patch: Partial<DocMeta>) => {
      commitActiveEdit('meta', document => ({ ...document, meta: { ...document.meta, ...patch } }))
   }, [commitActiveEdit])

   // Load state from JSON (restoring its saved theme + accent) into a new tab. Opening lands in the
   // editor. Not added to the binder (Open is not Import); closeTab warns before it is lost unsaved.
   const handleLoad = useCallback((state: DocState, presentation: DocPresentation) => {
      openLoadedInNewTab(state, presentation)
      setViewState(backToWorkspace)
   }, [openLoadedInNewTab])

   // ===================================
   //  Header: New + the Main menu entries
   // ===================================

   // New from the header (and the File menu): open the New Document dialog. Same in both modes; on
   // Create the dialog's handler leaves the Main menu if it was shown.
   const handleHeaderNew = useCallback(() => handleOpenNewDocument(null), [handleOpenNewDocument])

   // Ctrl+O, Ctrl+, and the Main menu button: that section, or back to the documents when it already shows.
   function toggleMainMenuSection(section: MainMenuSection): void {
      const next = toggleSection(viewState, section, nothingOpen)
      if (next.view.kind === 'workspace') setViewState(next)
      else void enterMainMenu(section)
   }

   // Home's Open from the Binder: the Binder section, never a toggle.
   function showBinderSection(): void {
      if (shown.kind !== 'mainMenu' || shown.section !== 'binder') void enterMainMenu('binder')
   }

   // A click on the rail: that section, unless it is the one showing.
   function selectSection(section: MainMenuSection): void {
      if (shown.kind !== 'mainMenu' || shown.section !== section) void enterMainMenu(section)
   }

   // Home's open-document rows: that tab, then the workspace.
   function activateTabAndLeave(tabKey: string): void {
      void activateTab(tabKey).then(leaveMainMenu)
   }

   const homeOpenTabs: HomeOpenTab[] = openDocuments.map(document => ({
      tabKey: document.tabKey,
      title:  document.meta.title || t.untitledDoc,
      kind:   document.kind,
      press:  document.kind === 'typst' && isPressDocument(document.typst),
      active: document.tabKey === activeTabKey,
   }))

   // A Focused Typst document shows no code, no page template and no guides: the source pane, the way into template
   // mode and the guides are all left out of it (a source pane left open by another level can still be closed).
   const isFocused = activeDocument?.kind === 'typst' && densityOf(activeDocument.typst) === 'focused'

   // A workspace pane toggle (View menu, Ctrl+Shift+D/K/T/E): there is no pane to show with no document open.
   const handleTogglePane = (paneId: PaneId) => {
      if (!hasDocument) return
      if (isFocused && paneId === 'typst-source' && !isPaneVisible(paneLayout, paneId)) return
      togglePanel(paneId)
   }

   // The page zoom of a Typst tab, from the View menu and the zoom shortcuts while the page is shown; a step starts
   // from the percent the page shows, a fit mode included.
   const canZoom = hasDocument && kind === 'typst' && !mainMenuShown && isPaneVisible(paneLayout, 'typst-canvas')
   function runZoomCommand(command: ZoomCommand): void {
      canvasZoom.setZoom(zoomAfter(command, canvasZoom.zoom, typstEditingState.canvasFacts?.zoomPercent ?? 100))
   }

   // The rulers and guides toggles with the same reach as the zoom: a Typst page on screen.
   const toggleRulers = canZoom ? () => changeShowRulers(!showRulers) : null
   const toggleGuides = canZoom ? () => changeShowGuides(!showGuides) : null

   // The Data panel's way to a schema's page. Read through a ref, so a toast pressed later still saves the document
   // as it is then before the page is left.
   async function openSchemaPage(id: string, name: string): Promise<void> {
      const fail = (error: unknown): void => { reportError('schema.open', error, { target: 'schema' }, { shown: fillShown(t.schemaOpenFailed, { name }) }) }
      // No throw in here: the React Compiler would leave the whole of App uncompiled.
      try {
         if ((await schemaSession.open(id)) === 'missing') fail(new Error('The schema is gone, or its file cannot be read'))
         else {
            setSchemaReview(null)
            await enterMainMenu('schemas')
         }
      } catch (error) {
         fail(error)
      }
   }
   async function openNewSchemaPage(): Promise<void> {
      if ((await schemaSession.openNew()) !== 'open') return
      setSchemaReview(null)
      await enterMainMenu('schemas')
   }
   // The review of a schema's documents, on the document shown when `onThisDocument`.
   async function openReviewPage(schemaId: string, onThisDocument: boolean): Promise<void> {
      const tab = openDocumentsRef.current.find(document => document.tabKey === activeTabKeyRef.current)
      const target = onThisDocument && tab !== undefined ? tabReviewKey({ ...tab, isReadOnly: activeIsCopy }) : null
      setSchemaReview({ schemaId, target })
      await enterMainMenu('schemas')
   }
   function goToReviewedTab(tabKey: string): void {
      setSchemaReview(null)
      void activateTab(tabKey)
      leaveMainMenu()
   }
   function skipInActiveTab(revision: string): void {
      if (activeTabKeyRef.current !== null) tabSkips.skip(activeTabKeyRef.current, revision)
   }
   const openSchemaPageRef = useRef(openSchemaPage)
   const openNewSchemaPageRef = useRef(openNewSchemaPage)
   const openReviewPageRef = useRef(openReviewPage)
   const skipInActiveTabRef = useRef(skipInActiveTab)
   useEffect(() => {
      openSchemaPageRef.current = openSchemaPage
      openNewSchemaPageRef.current = openNewSchemaPage
      openReviewPageRef.current = openReviewPage
      skipInActiveTabRef.current = skipInActiveTab
   })

   // Esc leaves the review, then closes the open schema, before it leaves the Main menu.
   function leaveSchemas(): void {
      if (schemaReview !== null) setSchemaReview(null)
      else if (schemaSession.getOpen() !== null) void schemaSession.close()
      else if (hasDocument) leaveMainMenu()
   }

   useAppShortcuts({
      hasDocument,
      mainMenuShown,
      kind,
      zoom:        canZoom ? runZoomCommand : null,
      toggleRulers,
      toggleGuides,
      takesDuplicateKey: canZoom,
      togglePane:  handleTogglePane,
      undo,
      redo,
      save:        handleManualSave,
      openExport:  handleOpenExport,
      newDocument: handleHeaderNew,
      toggleBinder:   () => toggleMainMenuSection('binder'),
      toggleSettings: () => toggleMainMenuSection('settings'),
      leaveMainMenu:  shownSection === 'schemas' ? leaveSchemas : mainMenuShown && hasDocument ? leaveMainMenu : null,
      sectionHistory: shownSection === 'schemas' && schemaReview === null ? schemaSession : null,
      openBinderSwitcher: nativeBinder === null ? null : () => {
         setSwitcherRequested(true)
         void enterMainMenu('home')
      },
   })

   // Each tab's pane scroll, put back on a tab switch and when the workspace returns from the Main menu.
   useTabScrollMemory(activeTabKey, openDocuments.map(document => document.tabKey), !mainMenuShown)

   // Mutations, extracted into focused hooks
   const sectionMutations   = useSectionMutations(setActiveSections, t)
   const blockMutations     = useBlockMutations(setActiveSections, t)
   const containerMutations = useContainerMutations(setActiveSections, t)
   const blockClipboard     = useBlockClipboard({
      readSections: () => {
         const tab = openDocumentsRef.current.find(document => document.tabKey === activeTabKeyRef.current)
         return tab?.kind === 'documint' ? tab.sections : null
      },
      activeTabKey: () => activeTabKeyRef.current,
      readOnlyReason: () => modeRef.current === 'preview' ? 'preview'
         : activeTabKeyRef.current !== null && readOnlyTabsRef.current.has(activeTabKeyRef.current) ? 'recoveryCopy' : null,
      commit:       setActiveSectionsStructural,
      offerUndo,
      t,
   })

   // A block from the Blocks panel, built once outside the write so the id returned is the id stored.
   function insertNewBlock(place: NewBlockPlace, type: BlockType): string {
      const block = mkBlock(type, t)
      setActiveSectionsStructural(current => withNewBlock(current, place, block, t.defaultSectionTitle))
      return block.id
   }

   // ######################
   // # SIDE-PANEL DOCK    #
   // ######################

   // The dock owns the side panels' layout; applicability is driven by the active document's format (Pages
   // needs a paged doc) and mode (Pages needs edit mode). Pages data + handlers are derived here so the
   // App-level dock hosts the body directly.
   // With no document open the panels of the last document shown stay in place.
   const readOnlyReason: ReadOnlyReason | null = mode === 'preview' ? 'preview' : activeIsCopy ? 'recoveryCopy' : null
   const panelContext: PanelContext = { documentKind: kind, formatKind: hasDocument ? activeFormatKind : lastShown.formatKind, readOnly: mode === 'preview' || activeIsCopy }
   const dock      = useDockState(panelContext)
   const pagesData = usePagesPanelData(sections, format, commitSectionsAndFormat, t, documentPages.pages)

   // Menu launchers for the document-editor panels: reveal the panel (docking it if hidden). Presentation
   // also closes the Export dialog first, since one of its launch points is the dialog's HTML branch.
   const handleOpenPresentation = () => { setExportOpen(false); dock.revealPanel('presentation') }
   // The export question's Go to error: the dialogs close and the page runs its own Go to error.
   const handleGoToTypstError = (nodeId: NodeId) => { setExportOpen(false); typstEditingState.goToError(nodeId) }
   // The export warning about an image a sample names: the dialog closes, the Data panel shows and the sample's window opens on its problems.
   const handleShowInSample = (sampleId: string) => { setExportOpen(false); dock.revealPanel('data'); typstEditingState.requestSample(sampleId) }
   const handleOpenNav          = () => dock.revealPanel('documentnav')
   const handleOpenFormat       = () => dock.revealPanel('pagesetup')
   // A Typst document's page setup is its page template's settings: template mode with nothing selected, and the
   // Block panel showing them.
   const handleEditPageTemplate = () => {
      if (activeDocument?.kind !== 'typst') return
      typstEditingState.enterTemplate(activeDocument.typst.masters[0].id)
      dock.revealPanel('block')
   }

   // View > Guides: a category's check is the Guides section's eye (a view choice, never an undo step), and New guide
   // opens its window on the page template in view.
   const toggleGuideCategory = (categoryId: string | null) => applyTypstView(document =>
      setGuideCategoryShown(document, categoryId, !(resolvedGuideCategories(document).find(category => category.id === categoryId)?.isShown ?? true)))
   const openNewGuideInView = () => typstEditingState.openNewGuide(newGuideAtCenter(typstEditingState.readout.get().page?.masterId ?? null))

   // The Typst menus the header and the Typst page background both show, built once so the two cannot drift.
   const typstMenus: TypstShellMenus | null = kind !== 'typst' ? null : {
      documentMenu: {
         onEditPageTemplate:       isFocused ? undefined : handleEditPageTemplate,
         onOpenExport:             handleOpenExport,
         onManualSave:             handleManualSave,
         onSaveAs:                 handleSaveAs,
         documentLanguage:         activeDocument?.kind === 'typst' ? documentLanguageOf(activeDocument.typst) : null,
         onDocumentLanguageChange: setActiveDocumentLanguage,
      },
      pageView: !hasDocument ? null : {
         zoom:           canvasZoom.zoom,
         onZoomCommand:  canZoom ? runZoomCommand : null,
         showRulers,
         onToggleRulers: toggleRulers,
         showGuides,
         onToggleGuides: toggleGuides,
         guideCategories:       activeDocument?.kind === 'typst' ? resolvedGuideCategories(activeDocument.typst) : [],
         onToggleGuideCategory: canZoom ? toggleGuideCategory : null,
         onNewGuide:            canZoom ? openNewGuideInView : null,
      },
      highlightDataFields: { isOn: highlightDataFields, onToggle: toggleHighlightDataFields },
      hiddenPanes:         isFocused ? ['typst-source'] : [],
   }

   // The panel bodies fed to the docks, keyed by id (mirrors WorkspaceLayout's `panels` record). App
   // wires each body's data + handlers here; the dock hosts only the chrome. With no document open every panel
   // says so (the Typst panels read an editing seam that only a Typst tab provides), and says nothing until the
   // launch tabs are settled. The Typst panels read the document a step behind while text is typed on the page.
   const noDocumentBody = hydrated ? <NoDocumentPanel /> : null
   const panelBodies: Record<PanelId, ReactNode> = !hasDocument
      ? Object.fromEntries(ALL_PANEL_IDS.map(panelId => [panelId, noDocumentBody])) as Record<PanelId, ReactNode>
      : {
         structure: kind === 'typst' ? TYPST_PANEL_BODIES.structure : (
            <StructurePanelBody
               sections={sections}
               readOnly={readOnlyReason}
               onAddSection={sectionMutations.addSection}
               onToggleSec={sectionMutations.toggleSec}
               onDuplicateSec={sectionMutations.duplicateSec}
               onRemoveSec={sectionMutations.removeSec}
               onReorderSections={sectionMutations.reorderSections}
               onReorderBlocks={blockMutations.reorderBlocks}
            />
         ),
         pages: (
            <PagesPanelBody
               pages={pagesData.pages}
               meta={meta}
               sections={sections}
               docTheme={docTheme}
               docAccent={docAccent}
               margins={pagesData.margins}
               sheetWidthPx={pagesData.sheetWidthPx}
               sheetHeightPx={pagesData.sheetHeightPx}
               onReorder={pagesData.onReorder}
               onDuplicate={pagesData.onDuplicate}
               onDelete={pagesData.onDelete}
               onInsertAfter={pagesData.onInsertAfter}
               onRemoveBreak={pagesData.onRemoveBreak}
               onAddPage={pagesData.onAddPage}
               onSaveAsPdf={handleSaveAsPdf}
               onJump={pagesData.onJump}
            />
         ),
         anchors: (
            <AnchorsPanelBody sections={sections} />
         ),
         pagesetup: (
            <FormatPanelBody format={format} onChange={setActiveFormat} />
         ),
         presentation: (
            <PresentationPanelBody presentation={presentation} onChange={setActivePresentation} />
         ),
         documentnav: (
            <NavPanelBody presentation={presentation} sections={sections} onChange={setActivePresentation} />
         ),
         templates: kind === 'typst' ? (
            <TypstTemplatesPanelBody
               onSaveAsTemplate={handleOpenSaveAsTemplate}
               onUse={template => handleNewFromTemplate(template)}
               refreshToken={binderRefreshToken}
            />
         ) : (
            <TemplatesPanelBody
               currentChrome={{ meta, docTheme, docAccent, presentation, format }}
               onUse={template => handleNewFromTemplate(template)}
               onApply={handleApplyTemplate}
            />
         ),
         blocks:  kind === 'typst' ? TYPST_PANEL_BODIES.blocks : <DocumintBlocksPanel readOnly={readOnlyReason} />,
         block:   kind === 'typst' ? TYPST_PANEL_BODIES.block : null,
         outline: kind === 'typst' ? TYPST_PANEL_BODIES.outline : null,
         data:    kind === 'typst' ? TYPST_PANEL_BODIES.data : null,
         conditionals: kind === 'typst' ? TYPST_PANEL_BODIES.conditionals : null,
         styles:  kind === 'typst' ? TYPST_PANEL_BODIES.styles : null,
      }

   // The editing seam of a Typst tab: its document, the node-operation commit, and the selection / editor
   // window state. Null on a Documint tab, where nothing reads it.
   // A tab showing a recovery copy opens no editor window: nothing there can be edited.
   const typstEditing: TypstEditing | null = activeDocument?.kind === 'typst'
      ? {
         document: activeDocument.typst, commit: commitTypstEdit, offerUndo, applyView: applyTypstView, highlightDataFields, ...typstEditingState,
         zoom: canvasZoom.zoom, setZoom: canvasZoom.setZoom, showRulers, setShowRulers: changeShowRulers,
         showGuides: showGuides && !isFocused, setShowGuides: changeShowGuides,
         ...(isFocused ? { enterTemplate: () => {} } : {}),
         ...(activeIsCopy ? { openEditor: () => {} } : {}),
      }
      : null

   // The applicable dockable panels as View-menu toggles: on = visible (docked or floating), off =
   // hidden. Toggling routes through the dock's show/hide, which remembers the prior config.
   const dockPanels: DockPanelToggle[] = applicablePanels(panelContext).map(panelId => ({
      id:       panelId,
      label:    PANEL_REGISTRY[panelId].title(t),
      icon:     PANEL_REGISTRY[panelId].icon,
      visible:  isPanelVisible(dock.layout, dock.floatingPanels, panelId),
      onToggle: () => dock.togglePanelVisibility(panelId),
   }))

   // The recovery offer as the bar, the tab strip, the status item and the Recovery copies section use it.
   const recoveryControls = useRecoveryActions({
      recovery,
      openDocuments,
      openDocumentsRef,
      activeTabKey,
      ignoreCase:       RECOVERY_STORE !== null && binderPathsIgnoreCase(),
      knownBinders:     nativeBinder?.known ?? [],
      setOpenDocuments,
      activateTab,
      switchTabNow,
      performCloseTab,
      commitActiveEdit,
      openDocument:     handleOpenDocument,
      saveAs:           () => { void handleSaveAs() },
      leaveMainMenu,
      showCopies:       () => setViewState(openSection('recovery')),
      switchBinder:     nativeBinder?.switchBinder ?? null,
   })

   // What the surface boundaries below read: the active tab resets every crashed surface, and the page view's
   // card says where the work stands and offers Save now, undo and the Typst source.
   const surfaceRecovery: SurfaceRecovery = {
      resetKey:     activeTabKey ?? NO_TAB_RESET_KEY,
      errorContext: { documentKind: kind, documentTitle: meta.title, tabCount: openDocuments.length, binderOpen: mainMenuShown },
      page: {
         saveStatus,
         neverSaved:   activeNeverSaved,
         lastSavedAt:  lastSavedAt(activeDocument?.syncedUpdatedAt ?? null),
         changeCount:  activeTabKey === null ? 0 : mirroredChangeCount(activeTabKey),
         onSaveNow:    handleManualSave,
         onUndo:       canUndoActive ? undo : null,
         onShowSource: activeDocument?.kind === 'typst' && !isFocused && !isPaneVisible(paneLayout, 'typst-source') ? () => togglePanel('typst-source') : null,
      },
   }

   return (
      <LangProvider lang={lang} setLang={setLang}>
       <LengthUnitContext.Provider value={lengthUnitChoice}>
       <SurfaceRecoveryContext.Provider value={surfaceRecovery}>
        <RecoveryContext.Provider value={recoveryControls}>
         <UndoOfferContext.Provider value={offerUndo}>
         <AppBand
            rowOne={
         <HeaderBoundary saveStatus={saveStatus} neverSaved={activeNeverSaved}>
         <HeaderMenuBar
            mode={mainMenuShown ? 'binder' : 'document'}
            document={activeDocument === undefined ? null : mintBodyOf(activeDocument)}
            documentKey={activeDocument?.tabKey ?? null}
            kind={kind}
            docTheme={docTheme}
            docAccent={docAccent}
            previewMode={mode}
            paneLayout={paneLayout}
            saveStatus={saveStatus}
            neverSaved={activeNeverSaved}
            onLoad={handleLoad}
            onSetMode={handleSetMode}
            onTogglePanel={handleTogglePane}
            dockPanels={dockPanels}
            onManualSave={handleManualSave}
            onSaveAs={handleSaveAs}
            onSaveAsTemplate={handleOpenSaveAsTemplate}
            onPromoteToTypst={() => void handlePromoteToTypst()}
            canPromoteToTypst={hasDocument && kind === 'documint'}
            onUndo={undo}
            onRedo={redo}
            canUndo={canUndoActive}
            canRedo={canRedoActive}
            onNew={handleHeaderNew}
            onAddSection={sectionMutations.addSection}
            onToggleMainMenu={() => toggleMainMenuSection(viewState.lastSection)}
            onImportMarkdownFile={handleImportMarkdown}
            onDocumentImported={handleDocumentImported}
            onSaveTin={handleSaveBinderTin}
            onOpenTin={handleOpenTin}
            onDocThemeChange={setActiveDocTheme}
            onDocAccentChange={setActiveDocAccent}
            exportOpen={exportOpen}
            onOpenExport={handleOpenExport}
            onCloseExport={handleCloseExport}
            onOpenPresentation={handleOpenPresentation}
            onOpenNav={handleOpenNav}
            onOpenFormat={handleOpenFormat}
            onGoToTypstError={handleGoToTypstError}
            onShowInSample={handleShowInSample}
            typstOverflowSlots={typstEditingState.canvasFacts?.warnOverflowCount ?? 0}
            typstMenus={typstMenus}
         />
         </HeaderBoundary>
            }
            rowTwo={shown.kind === 'mainMenu' ? (
               <MainMenuRowTwo
                  section={shown.section}
                  back={hasDocument ? { tabTitle: meta.title || t.untitledDoc, tabCount: openDocuments.length, onBack: leaveMainMenu } : null}
                  actions={<MainMenuActions section={shown.section} asking={askState.asking} onAsk={setAsking} onNewDocument={handleHeaderNew} verbsRef={sectionVerbsRef} schemaSession={schemaSession} isReviewing={schemaReview !== null} />}
               />
            ) : (
               <TabStripBoundary>
               <DocumentTitleBar
                  openDocuments={openDocuments}
                  activeTabKey={activeTabKey}
                  onActivateTab={activateTab}
                  onCloseTab={closeTab}
                  onReorderTabs={reorderTabs}
                  onDuplicateTab={handleDuplicateTab}
                  onMetaChange={handleMetaChange}
                  onNewDocument={handleHeaderNew}
               />
               </TabStripBoundary>
            )}
         />

         <EditingAreaBoundary>
         {shown.kind === 'mainMenu' ? (
            <MainMenu
               section={shown.section}
               onSelectSection={selectSection}
               binderName={binderName || t.areaBinder}
               refreshToken={binderRefreshToken}
               openTabs={homeOpenTabs}
               asking={askState.asking}
               onAsk={setAsking}
               onNewDocument={documentKind => handleOpenNewDocument(null, documentKind)}
               onOpenBinder={showBinderSection}
               onOpenDocument={id => void handleOpenDocument(id)}
               onActivateTab={activateTabAndLeave}
               switcherRequested={switcherRequested}
               onSwitcherRequestHandled={() => setSwitcherRequested(false)}
               onManageBinders={() => { setSettingsCategory('binders'); selectSection('settings') }}
               settings={{
                  category:                    settingsCategory,
                  onCategoryChange:            setSettingsCategory,
                  theme,
                  onThemeChange:               setTheme,
                  showRulers,
                  onShowRulersChange:          changeShowRulers,
                  showGuides,
                  onShowGuidesChange:          changeShowGuides,
                  highlightDataFields,
                  onHighlightDataFieldsChange: changeHighlightDataFields,
               }}
               binderPage={
                  <BinderBoundary>
                  <Binder
                     key={`${binderRemountKey}-binder`}
                     openDocumentIds={openDocumentIds}
                     activeDocumentId={documentId}
                     initialFolder={binderInitialFolder}
                     refreshToken={binderRefreshToken}
                     onOpenDocument={handleOpenDocument}
                     onNewDocument={folderId => handleOpenNewDocument(folderId ?? null)}
                     onDocumentDeleted={handleDocumentDeleted}
                     onCurrentFolderChange={handleBinderFolderChange}
                     onTinDropped={handleTinDropped}
                     verbsRef={sectionVerbsRef}
                  />
                  </BinderBoundary>
               }
               // Use files the new document in the folder the Binder was last browsing, as the Templates tab of the
               // Binder did.
               templatesPage={
                  <TemplatesBoundary>
                  <TemplatesSection
                     key={`${binderRemountKey}-templates`}
                     onUse={template => handleNewFromTemplate(template, binderCurrentFolderIdRef.current)}
                     onApply={handleApplyTemplate}
                     refreshToken={binderRefreshToken}
                     verbsRef={sectionVerbsRef}
                  />
                  </TemplatesBoundary>
               }
               schemasPage={
                  <SchemasBoundary>
                  <SchemasSection
                     key={`${binderRemountKey}-schemas`}
                     session={schemaSession}
                     review={schemaReview}
                     reviewTabs={reviewTabs}
                     onReview={setSchemaReview}
                     onGoToTab={goToReviewedTab}
                     onSchemaWritten={handleSchemaWritten}
                     refreshToken={binderRefreshToken}
                     verbsRef={sectionVerbsRef}
                  />
                  </SchemasBoundary>
               }
            />
         ) : (
          <>
            {/* The active tab's recovery copy: offered here, under the tabs, while the document shows. */}
            <RecoveryBar />

            <DocumentMutationsContext.Provider value={{
               updateBlock:       blockMutations.updateBlock,
               addBlock:          blockMutations.addBlock,
               insertBlockAt:     blockMutations.insertBlockAt,
               insertNewBlock,
               insertBlockAfter:  blockMutations.insertBlockAfter,
               removeBlock:       blockMutations.removeBlk,
               duplicateBlock:    blockMutations.duplicateBlock,
               copyBlock:         blockClipboard.copy,
               cutBlock:          blockClipboard.cut,
               pasteBlockAfter:   blockClipboard.pasteAfter,
               pasteBlockInSection: blockClipboard.pasteInSection,
               reorderBlocks:     blockMutations.reorderBlocks,
               moveBlockAcross:   blockMutations.moveBlockAcross,
               addListItem:       blockMutations.addListItem,
               removeLastItem:    blockMutations.removeLastItem,
               addTableRow:       blockMutations.addTableRow,
               removeLastRow:     blockMutations.removeLastRow,
               addTableCol:       blockMutations.addTableCol,
               insertTableRowAt:  blockMutations.insertTableRowAt,
               deleteTableRowAt:  blockMutations.deleteTableRowAt,
               insertTableColAt:  blockMutations.insertTableColAt,
               deleteTableColAt:  blockMutations.deleteTableColAt,
               moveListItemUp:              blockMutations.moveListItemUp,
               moveListItemDown:            blockMutations.moveListItemDown,
               indentListItem:              blockMutations.indentListItem,
               unindentListItem:            blockMutations.unindentListItem,
               removeListItem:              blockMutations.removeListItem,
               insertListItemAfter:         blockMutations.insertListItemAfter,
               updateListItemRichText:      blockMutations.updateListItemRichText,
               reorderListItemsUnderParent: blockMutations.reorderListItemsUnderParent,
               toggleChecklistItem:         blockMutations.toggleChecklistItem,
               containerMutations,
               updateTitle:       sectionMutations.updateSecTitle,
               removeSection:     sectionMutations.removeSec,
               reorderSections:   sectionMutations.reorderSections,
               addSection:        sectionMutations.addSection,
               insertSectionAt:   sectionMutations.insertSectionAt,
               duplicateSec:      sectionMutations.duplicateSec,
               moveSecUp:         sectionMutations.moveSecUp,
               moveSecDown:       sectionMutations.moveSecDown,
               toggleSec:         sectionMutations.toggleSec,
            }}>
               <DocumintCanvasBridgeProvider>
               <DocumentSchemaProvider
                  isTypst={kind === 'typst'}
                  session={schemaSession}
                  documentId={documentId}
                  documentTitle={meta.title}
                  isReadOnly={mode === 'preview' || activeIsCopy}
                  activeTabKeyRef={activeTabKeyRef}
                  openSchemaRef={openSchemaPageRef}
                  newSchemaRef={openNewSchemaPageRef}
                  openReviewRef={openReviewPageRef}
                  skipInTabRef={skipInActiveTabRef}
                  skippedRevision={activeTabKey === null ? undefined : tabSkips.revisions.get(activeTabKey)}
                  refreshToken={binderRefreshToken}
                  onSchemaWritten={handleSchemaWritten}
               >
               <TypstShellProvider revealPanel={dock.revealPanel} menus={typstMenus}>
               <TypstWorkspace editing={typstEditing} showsFooter={isPaneVisible(paneLayout, 'typst-canvas')}>
               <DockedWorkspace dock={dock} panelBodies={panelBodies}>
                  {!hasDocument ? (
                     // Before the tabs are restored: the empty ground, so Home does not flash. Once they are, nothing
                     // open is the Main menu on Home, never this branch.
                     <div className="flex-1 bg-start" />
                  ) : (
                     <WorkspaceLayout
                        paneLayout={paneLayout}
                        onPaneLayoutChange={setPaneLayout}
                        kind={kind}
                        onTogglePane={handleTogglePane}
                        panels={{
                           wysiwyg: kind !== 'documint' ? null : (
                              <WysiwygArea
                                 meta={meta}
                                 sections={sections}
                                 docTheme={docTheme}
                                 docAccent={docAccent}
                                 presentation={presentation}
                                 format={format}
                                 activeTabKey={activeDocument.tabKey}
                                 onUpdateMeta={handleMetaChange}
                                 onAddSection={sectionMutations.addSection}
                                 readOnly={mode === 'preview' || activeIsCopy}
                                 onDocThemeChange={setActiveDocTheme}
                                 onDocAccentChange={setActiveDocAccent}
                                 onFormatChange={setActiveFormat}
                                 onPageBreakChange={setActivePageBreak}
                                 onReconcileFormat={setActiveFormatSilently}
                                 onCommitSectionsAndFormat={commitSectionsAndFormat}
                                 onOpenExport={handleOpenExport}
                                 onManualSave={handleManualSave}
                                 onSaveAs={handleSaveAs}
                                 onPromoteToTypst={() => void handlePromoteToTypst()}
                                 canPromoteToTypst={kind === 'documint'}
                                 onOpenPresentation={handleOpenPresentation}
                                 onOpenNav={handleOpenNav}
                                 onApplyTemplate={handleApplyTemplate}
                                 onOpenFormat={handleOpenFormat}
                                 previewMode={mode}
                                 onSetMode={handleSetMode}
                                 pages={documentPages.pages}
                                 tooTallPageIds={documentPages.tooTallPageIds}
                                 focusedParagraphId={focusedParagraphId}
                                 onParagraphFocusChange={setFocusedParagraphId}
                                 onBlockEditorOpenChange={setEditingBlockId}
                              />
                           ),
                           markdown: kind !== 'documint' ? null : (
                              <MarkdownPanel
                                 sections={sections}
                                 meta={meta}
                                 onCommit={handleMarkdownCommit}
                              />
                           ),
                           typst: kind !== 'documint' ? null : (
                              <TypstPreviewPanel
                                 documentKey={activeDocument.tabKey}
                                 source={{ meta, sections, docTheme, docAccent, presentation, format }}
                              />
                           ),
                           'typst-canvas': kind !== 'typst' ? null : (
                              <TypstCanvasEditor
                                 documentKey={activeDocument.tabKey}
                                 meta={meta}
                                 documentId={activeDocument.documentId}
                                 syncedUpdatedAt={activeDocument.syncedUpdatedAt}
                                 saveStatus={activeDocument.saveStatus}
                                 previewStore={backend}
                              />
                           ),
                           'typst-source': kind !== 'typst' ? null : (
                              <TypstSourcePane title={meta.title} />
                           ),
                        }}
                     />
                  )}
               </DockedWorkspace>
               </TypstWorkspace>
               </TypstShellProvider>
               </DocumentSchemaProvider>
               </DocumintCanvasBridgeProvider>
            </DocumentMutationsContext.Provider>
          </>
         )}

            {pendingNavigation && (
               <DialogBoundary onClose={handleCancelNavigation}>
               <ConfirmDialog
                  title={pendingNavigation.reason === 'unsaved-open' ? t.closeUnsavedOpenTitle : t.binderUnsavedTitle}
                  message={pendingNavigation.reason === 'unsaved-open' ? t.closeUnsavedOpenMessage : t.binderUnsavedMessage}
                  confirmLabel={pendingNavigation.reason === 'unsaved-open' ? t.closeUnsavedOpenConfirm : t.binderUnsavedProceed}
                  cancelLabel={t.binderUnsavedCancel}
                  danger
                  onConfirm={handleConfirmNavigation}
                  onCancel={handleCancelNavigation}
               />
               </DialogBoundary>
            )}

            {saveAsDialog && (
               <DialogBoundary onClose={handleCancelSaveAs}>
               <SaveAsDialog
                  initialFolder={saveAsDialog.initialFolder}
                  onConfirm={handleConfirmSaveAs}
                  onCancel={handleCancelSaveAs}
               />
               </DialogBoundary>
            )}

            {conflictQueue.length > 0 && (() => {
               const conflictTab = openDocuments.find(document => document.tabKey === conflictQueue[0])
               if (!conflictTab) return null
               const tabKey = conflictTab.tabKey
               // The conflict has no cancel: closing its card keeps this version, as Keep mine does.
               return (
                  <DialogBoundary onClose={() => void resolveConflictKeepMine(tabKey)}>
                  <DiskConflictDialog
                     title={conflictTab.meta.title || t.untitledDoc}
                     onKeepMine={() => void resolveConflictKeepMine(tabKey)}
                     onLoadDisk={() => void resolveConflictLoadDisk(tabKey)}
                  />
                  </DialogBoundary>
               )
            })()}

            <SchemaConflict session={schemaSession} />

            {saveAsTemplateOpen && (
               <DialogBoundary onClose={handleCancelSaveAsTemplate}>
               <PromptDialog
                  title={t.saveAsTemplateTitle}
                  label={t.saveAsTemplateLabel}
                  initialValue={meta.title}
                  confirmLabel={t.saveAsTemplateConfirm}
                  cancelLabel={t.binderUnsavedCancel}
                  onConfirm={name => void handleConfirmSaveAsTemplate(name)}
                  onCancel={handleCancelSaveAsTemplate}
               />
               </DialogBoundary>
            )}

            {typstTemplateSaving.request && (
               <DialogBoundary onClose={typstTemplateSaving.cancel}>
               <SaveTypstTemplateDialog
                  source={typstTemplateSaving.request.source}
                  title={typstTemplateSaving.request.title}
                  onSave={choice => void typstTemplateSaving.save(choice)}
                  onCancel={typstTemplateSaving.cancel}
               />
               </DialogBoundary>
            )}

            {newDocumentDialog && (
               <DialogBoundary onClose={handleCancelNewDocument}>
               <NewDocumentDialog
                  initialKind={newDocumentDialog.kind}
                  onCreate={handleCreateNewDocument}
                  onCancel={handleCancelNewDocument}
                  onOpenSchema={(id, name) => { handleCancelNewDocument(); void openSchemaPage(id, name) }}
                  onNewSchema={() => { handleCancelNewDocument(); void openNewSchemaPage() }}
               />
               </DialogBoundary>
            )}

            {promotionRequest && (
               <DialogBoundary onClose={() => setPromotionRequest(null)}>
               <PromoteToTypstDialog
                  source={promotionRequest.source}
                  isSourceSaved={promotionRequest.documentId !== null}
                  onPromote={(promotion, openNewDocument) => void handleConfirmPromotion(promotion, openNewDocument)}
                  onCancel={() => setPromotionRequest(null)}
               />
               </DialogBoundary>
            )}

            {tinModeRequest && (
               <DialogBoundary onClose={() => setTinModeRequest(null)}>
               <TinImportDialog
                  templates={tinModeRequest.tin.templates.length}
                  folders={tinModeRequest.tin.folders.length}
                  documents={tinModeRequest.tin.documents.length}
                  schemas={tinModeRequest.tin.schemas?.length ?? 0}
                  onMerge={() => void handleTinMerge()}
                  onReplace={handleTinReplaceStep}
                  onCancel={() => setTinModeRequest(null)}
               />
               </DialogBoundary>
            )}

            {tinSchemasRequest && (
               <DialogBoundary onClose={() => setTinSchemasRequest(null)}>
               <TinSchemasDialog
                  questions={tinSchemasRequest.questions}
                  schemaCount={tinSchemasRequest.tin.schemas?.length ?? 0}
                  onImport={handleTinSchemasChosen}
                  onCancel={handleTinSchemasCancel}
               />
               </DialogBoundary>
            )}

            {tinReplaceConfirm && (
               <DialogBoundary onClose={() => setTinReplaceConfirm(null)}>
               <ConfirmDialog
                  title={t.tinReplaceTitle}
                  message={t.tinReplaceWarning}
                  confirmLabel={t.tinReplaceConfirm}
                  cancelLabel={t.tinImportCancel}
                  danger
                  onConfirm={handleConfirmTinReplace}
                  onCancel={() => setTinReplaceConfirm(null)}
               />
               </DialogBoundary>
            )}
         </EditingAreaBoundary>

            {/* A failing toast shows nothing and never feeds the toasts again: its surface keeps it out. */}
            <SurfaceBoundary operation="render.toasts" context={{ surface: 'toast' }} fallback={() => null}>
               <ToastContainer />
            </SurfaceBoundary>

            <DialogBoundary onClose={dismissUpdatePrompt}>
               <UpdateDialog />
            </DialogBoundary>
         </UndoOfferContext.Provider>
        </RecoveryContext.Provider>
       </SurfaceRecoveryContext.Provider>
       </LengthUnitContext.Provider>
         </LangProvider>
   )
}

interface TypstWorkspaceProps {
   editing:     TypstEditing | null
   /** The position footer under the workspace, shown while the page pane is. */
   showsFooter: boolean
   children:    ReactNode
}

/** The workspace of a Typst tab: its editing seam for the page, the Structure panel and the node editor
 *  window, which it also hosts with the New guide window, and the position footer under it. A Documint tab passes through untouched. */
function TypstWorkspace({ editing, showsFooter, children }: TypstWorkspaceProps) {
   const { t } = useLang()
   if (editing === null) return <>{children}</>
   // The editor window's card is titled and placed as the editor it stands in for.
   const editorNode = editing.editor === null ? null : findNode(editing.document, editing.editor.nodeId)?.node ?? null
   const standIn = editing.editor === null || editorNode === null ? undefined : {
      title:      typstNodeLabel(editorNode, t),
      icon:       editorNode.kind === 'raw' ? <Code size={15} /> : <Pencil size={15} />,
      anchorRect: editing.editor.anchorRect,
   }
   return (
      <TypstEditingProvider value={editing}>
         <TypstPressHost>
            <div className="flex min-h-0 flex-1 flex-col">
               {children}
               {showsFooter && <TypstFooterBar />}
            </div>
            <FloatingWindowBoundary
               operation="render.typst-press"
               surface="typst-press"
               onClose={editing.closeEditor}
               resetKey={editing.editor?.nodeId}
               standIn={standIn}
            >
               <TypstLeafEditor />
            </FloatingWindowBoundary>
            <TypstNewGuideWindow />
            <TypstShapeLibrary />
         </TypstPressHost>
      </TypstEditingProvider>
   )
}
