/*
 * The editing seam of the active Typst document, shared by the page canvas, the dock panels, the source pane and the
 * leaf editor window, in three contexts so a surface renders only for what it reads. The commands (the one commit path
 * through App's undo choke point, select, the modes, the pen) keep one identity for the provider's life: each calls the
 * same command of the seam App handed over last. The document changes with every edit. The tab state (selection,
 * modes, requests between surfaces, view settings) keeps its identity while every field does, so an edit alone leaves
 * its readers alone. Selection and the open window are tab UI state, never part of the document. useTypstEditing
 * merges the three for a surface that reads the document anyway.
 */

/* eslint-disable react-refresh/only-export-components -- context + hook co-location is intentional */
import { createContext, startTransition, useContext, useDeferredValue, useEffect, useInsertionEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { densityOf } from '../lib/typst/model/density'
import { shownStyles } from '../lib/typst/styles/accent'
import type { CatalogDensity } from '../lib/typst/blockKinds'
import type { ToastAction } from './ToastContext'
import type { BindingTarget } from '../lib/typst/model/propertyBindings'
import type { NodeId, OperationResult, PressLayer, SampleId, TrackSize, TypstDocument, TypstStyles } from '../lib/typst/model/types'
import type { HeldMarkShape } from '../lib/typst/heldMarks'
import type { QuarantineFact } from '../lib/typst/blockDiagnostics'
import type { CanvasZoom } from '../lib/typst/canvasZoom'
import type { CopyTrail } from '../lib/typst/copyRegions'
import type { CanvasReadoutStore } from '../lib/typst/canvasReadout'
import type { GuidePreview } from '../lib/typst/guideView'
import type { NewGuideAsk, NewGuideRequest } from '../lib/typst/newGuideDefaults'
import type { TextFieldRef } from '../lib/typst/model/textEdits'
import type { CaretSelection } from '../lib/typst/caretNavigation'
import type { TextCaretStore } from '../hooks/useTypstTextEditing'

/** Where the text caret stood: the field, the selection in it and the page it was drawn on. */
export interface TypstHistoryCaret {
   target:    TypstTextEditing
   selection: CaretSelection
   page:      number
}

/** How one commit is recorded in the undo history. `coalesce: false` for a structural edit. `defersRender` for a key
 *  typed on the page: the edit is committed at once (the undo history, the mirror the next edit composes on, the
 *  compile ahead of the render) and React renders it after the next paint, with the keys typed meanwhile. `opensStep`
 *  starts a step the next like edit merges into (a word's first letter). `caret` is
 *  the text caret before the edit, which an undo of it puts back. */
export interface TypstCommitOptions {
   coalesce?:     boolean
   opensStep?:    boolean
   defersRender?: boolean
   caret?:        TypstHistoryCaret
}

/** The node whose editor window is open, the screen rect it opens beside, and the source line to focus
 *  (a Go to error). */
export interface TypstEditorRequest {
   nodeId:     NodeId
   anchorRect: DOMRect
   focusLine?: number | null
}

/** A request to scroll a node into view on the page, told apart from an earlier one for the same node by
 *  `serial`; in one of its copies when `copy` is given (a Repeat's copy taller than a page). */
export interface TypstRevealRequest {
   nodeId: NodeId
   serial: number
   copy?:  CopyTrail
}

/** A block just inserted from the catalog, waiting for the page that shows it: the mark held on its page until
 *  then (the drop's insertion line, or the body it filled; none after a click), whether its editor window opens
 *  beside it then, and where that window opens when the page never shows it. */
export interface TypstPendingInsert {
   nodeId:       NodeId
   page:         number
   shape:        HeldMarkShape | null
   opensEditor:  boolean
   fallbackRect: DOMRect
   /** The document the insert was committed on. */
   before:       TypstDocument
   startedAtMs:  number
}

/** The selected grid's or table's columns as the page shows them: each column's width in points where the page
 *  knows it, and the tracks a divider drag is compiling as a preview (null while none runs). */
export interface TypstColumnFacts {
   nodeId:        NodeId
   widthsPt:      readonly (number | null)[]
   previewTracks: readonly TrackSize[] | null
}

/** A copy of a Repeat the page found taller than a page: the Repeat, the copy and the page it prints on. */
export interface TypstTooTallFact {
   holderId: NodeId
   copy:     CopyTrail
   page:     number
}

/** What the page found in its last good compile, for the panels beside it: the template each page is laid out
 *  with, by page index, how many slots set to Warn print past their boxes, the copies of Repeats taller than a page
 *  (absent: none), and the selected grid's or table's columns; and the percent its zoom shows the page at (a fit
 *  mode included), which the View menu and the zoom shortcuts step from. */
export interface TypstCanvasFacts {
   pageMasterIds:     readonly NodeId[]
   warnOverflowCount: number
   tooTallCopies?:    readonly TypstTooTallFact[]
   /** The blocks the last good compile held out, read by a raw node's source window for its failing-line mark
    *  (absent: none). */
   quarantined?:      readonly QuarantineFact[]
   /** The 0-based page each raw node starts on, by node id, for the meta row of its source window (absent: none). */
   rawPages?:         Readonly<Record<NodeId, number>>
   columns:           TypstColumnFacts | null
   zoomPercent:       number | null
}

/** A guide of a page template, by its template and its id within it. */
export interface TypstGuideRef {
   masterId: NodeId
   guideId:  string
}

/** The open Shape library window; `serial` changes each time it is asked for. */
export interface ShapeLibraryRequest {
   serial: number
}

/** The pen: off; armed, waiting for a first point; drawing a path; or editing a path's points. */
export type TypstPenMode = 'off' | 'armed' | 'drawing' | 'editing'

/** The text being typed on the page: the node, its field, and the copy of a repeat it is typed in (null outside one). */
export interface TypstTextEditing {
   nodeId: NodeId
   field:  TextFieldRef
   copy:   CopyTrail | null
   /** A cell of a repeated table row prints once per item within one copy: the print the caret is in, in page order.
    *  Absent for every other field. */
   print?: number
}

/** A Position switch asked from a panel, which the page runs since it holds the item's drawn geometry. */
export interface TypstPositionRequest {
   itemId: NodeId
   to:     'page' | 'flow'
   serial: number
}

/** What a Position switch just did to the selected item: it now stays on the page, or it moved with the text and
 *  shows only on `page`. Cleared when the selection moves on. */
export interface TypstPositionNote {
   itemId: NodeId
   kind:   'page' | 'flow'
   page:   number
}

/** The tab's editing state: the selection, the modes, the requests between surfaces, what the page found and the view
 *  settings. Never part of the document and never an undo step. */
export interface TypstTabState {
   /** The dotted underline under the values that come from the data (View > Highlight data fields). */
   highlightDataFields: boolean
   /** The page's zoom: a view of this tab, kept for the session, never saved. */
   zoom:          CanvasZoom
   /** The rulers on the page's edges (View > Page view > Rulers, Ctrl+R): a view setting for the app. */
   showRulers:    boolean
   /** The page templates' guides on the page (View > Page view > Guides, Ctrl+;): a view setting for the app. */
   showGuides:    boolean
   /** The document's density level, read here so a panel that only filters by it need not follow every edit. */
   density:       CatalogDensity
   selectedId:    NodeId | null
   /** The page the selection was clicked on, whose instance of it gets the handles; null when it was made off the
    *  page (a panel, an undo), which shows them on its first page. */
   selectedPage:  number | null
   /** The copy of a repeat the selection was clicked in, whose region gets the selection's chrome (for a table
    *  printing a tree, the line clicked); null outside a repeat or when the selection was made off the page. */
   selectedCopy:  CopyTrail | null
   revealRequest: TypstRevealRequest | null
   /** A Go to error asked from outside the page (the export question), which the page runs once. */
   goToErrorRequest: TypstRevealRequest | null
   editor:        TypstEditorRequest | null
   /** The insert the page is holding a mark for, until its page lands. */
   pendingInsert: TypstPendingInsert | null
   /** The selected placed item when the page shows it covering text, for the Block panel's warning. */
   overlappingItem:  NodeId | null
   /** The page template open in template mode, null in content mode. */
   templateMode:     NodeId | null
   /** The table in the Custom lines mode, null when the mode is off. */
   linesMode:        NodeId | null
   /** The template node a Delete outside template mode was refused on, for the Block panel's note. */
   deleteRefused:    NodeId | null
   canvasFacts:      TypstCanvasFacts | null
   positionRequest:  TypstPositionRequest | null
   positionNote:     TypstPositionNote | null
   /** The node whose name field in the Block panel header takes the focus the next time the panel shows it: a slot
    *  just made (its label), a placed item or a slot renamed from a menu. Keyed by the node the name is written on
    *  (placedName.ts nameTargetOf). */
   nameFocus:        NodeId | null
   /** The text block whose Content field in the Block panel takes the focus the next time the panel shows it: the
    *  first copy's paragraph of a Repeat whose array was just chosen. */
   contentFocus:     NodeId | null
   /** The property whose field in the Block panel opens its field picker the next time the panel shows it: asked by
    *  a menu's Image from data... or Color from data..., which also selects the node. */
   bindRequest:      BindingTarget | null
   /** The sample whose Sample data window opens with its problems unfolded: asked from outside the workspace (the
    *  Export dialog's Show in the sample), spent by the window once it has opened. */
   sampleRequest:    SampleId | null
   /** The Repeat whose array menu the page opens once its hairline shows: a Repeat just inserted, with no array. */
   arrayMenuFor:     NodeId | null
   /** The node a menu's Select entry previews: the page rings it, dashed, beside the selection. */
   previewRingId:    NodeId | null
   /** The selected guide, null when none is. A guide and a node are never selected together: selecting either
    *  clears the other. */
   selectedGuide:    TypstGuideRef | null
   /** The guide whose field in the Guides section takes the focus the next time it shows: a guide just added there. */
   guideFieldFocus:  string | null
   /** What the page reads out to the position footer under the workspace, written by the page and read only by the
    *  footer, so a drag frame never renders anything above it. One store per tab. */
   readout:          CanvasReadoutStore
   /** The New guide window, open on the guide it was asked for; null while it is closed. */
   newGuideRequest:  NewGuideRequest | null
   /** The guide the open New guide window would add, drawn dashed on the page. */
   newGuidePreview:  GuidePreview | null
   /** The category the tab's last guide was added to, null for Uncategorized: where the next new guide goes. Kept for
    *  the session, never saved. */
   lastGuideCategory: string | null
   /** The Shape library window, open while set. Opening it again changes the serial, which brings the open window
    *  forward. */
   shapeLibrary:     ShapeLibraryRequest | null
   /** The pen's mode. It goes off with a change of tab, of template mode or of the lines mode; point editing also
    *  ends with a change of selection. */
   pen:              TypstPenMode
   /** The point picked on the path in point editing, by its index in the path; null when none is or point editing
    *  is off. It goes with point editing. */
   selectedPoint:    number | null
   /** The text typed on the page, null when none is: the selected node is then only selected. It ends with a change
    *  of selection, of tab or of template mode, and once its field is no longer typed on the page (an undo). */
   textEditing:      TypstTextEditing | null
   /** The caret of the text typed on the page, a store of its own: a caret move never renders the tab. Where the
    *  seam holds none, the page's text editing makes its own. */
   textCaret?:       TextCaretStore
}

/** What the surfaces do to the document and to the tab's editing state. */
export interface TypstEditingCommands {
   /** Runs a pure node operation on the active document through the edit choke point and returns the ids
    *  it touched. An operation that changes nothing records nothing. The operation may run more than once
    *  (it composes on the freshest state), so it must be deterministic. */
   commit:        (undoKind: string, operation: (document: TypstDocument) => OperationResult, options?: TypstCommitOptions) => readonly NodeId[]
   /** Runs `edit` (one commit) and, when it recorded an undo step, hands `show` an Undo action (labelled `label`) that
    *  undoes that step and nothing else: pressed after anything else was committed, undone or redone, or on another
    *  tab, it does nothing, and the toast `show` returns (its id) is taken back at that moment. `show` gets undefined
    *  when the edit recorded nothing. */
   offerUndo?:    (label: string, edit: () => void, show: (action: ToastAction | undefined) => string) => void
   /** Runs a pure operation outside the undo history: a view choice saved with the document (which sample the
    *  page shows). */
   applyView:     (operation: (document: TypstDocument) => OperationResult) => void
   setZoom:       (zoom: CanvasZoom) => void
   setShowRulers: (shown: boolean) => void
   setShowGuides: (shown: boolean) => void
   /** Selects a node, on `page` and in `copy` when picked on the page. A copy left out is kept while the same node
    *  stays selected and cleared with another. A Repeat is selected as a whole, never in one of its copies. */
   select:        (nodeId: NodeId | null, page?: number, copy?: CopyTrail | null) => void
   /** Selects a node and asks the page to bring it into view, from a panel beside the page; one of its copies when
    *  `copy` is given. */
   reveal:        (nodeId: NodeId, copy?: CopyTrail) => void
   openEditor:    (request: TypstEditorRequest) => void
   closeEditor:   () => void
   holdInsert:    (pending: TypstPendingInsert) => void
   /** Ends the hold of this insert; a newer one is left alone. */
   endInsertHold: (pending: TypstPendingInsert) => void
   noteOverlappingItem: (nodeId: NodeId | null) => void
   /** Opens template mode on a template, with a node of it selected (on `page`), or nothing: its settings. */
   enterTemplate:    (masterId: NodeId, selectId?: NodeId | null, page?: number) => void
   leaveTemplate:    () => void
   /** Opens the Custom lines mode on a table with custom lines, selecting it. */
   enterLines:       (tableId: NodeId) => void
   leaveLines:       () => void
   noteDeleteRefused: (nodeId: NodeId | null) => void
   /** Updates the facts it is given, keeping the others. */
   noteCanvasFacts:  (facts: Partial<TypstCanvasFacts>) => void
   requestPosition:  (itemId: NodeId, to: 'page' | 'flow') => void
   notePosition:     (note: TypstPositionNote | null) => void
   focusName:        (nodeId: NodeId | null) => void
   focusContent:     (nodeId: NodeId | null) => void
   requestBind:      (target: BindingTarget | null) => void
   requestSample:    (sampleId: SampleId | null) => void
   requestArrayMenu: (repeatId: NodeId | null) => void
   previewRing:      (nodeId: NodeId | null) => void
   selectGuide:      (guide: TypstGuideRef | null) => void
   focusGuideField:  (guideId: string | null) => void
   openNewGuide:     (ask: NewGuideAsk) => void
   closeNewGuide:    () => void
   previewNewGuide:  (preview: GuidePreview | null) => void
   noteGuideCategory: (categoryId: string | null) => void
   openShapeLibrary: () => void
   closeShapeLibrary: () => void
   /** Moves the pen to a mode as a gesture runs it (a first point placed, a path cancelled or finished). */
   setPen:           (mode: TypstPenMode) => void
   armPen:           () => void
   disarmPen:        () => void
   selectPoint:      (index: number | null) => void
   /** Starts typing in a field on the page, selecting its node; refused where the field is not typed on the page in
    *  `document`, the one shown unless given (a split or a join just committed, ahead of its render). */
   startEditing:     (target: TypstTextEditing, document?: TypstDocument) => void
   /** Stops typing; the node stays selected. */
   stopEditing:      () => void
}

/** The whole editing seam, as App builds it for the provider. The density level is read off its document. */
export interface TypstEditing extends Omit<TypstTabState, 'density'>, TypstEditingCommands {
   document: TypstDocument
}

/** The commands with an identity that holds for the provider's life, so a surface that only acts never renders for
 *  an edit. `readDocument` hands an event handler the document as last rendered, for a surface that does not render
 *  with it. */
export interface TypstEditingActions extends TypstEditingCommands {
   readDocument: () => TypstDocument
}

// ############
// # CONTEXTS #
// ############

const TypstEditingActionsContext = createContext<TypstEditingActions | null>(null)
const TypstDocumentContext = createContext<TypstDocument | null>(null)
const TypstTabStateContext = createContext<TypstTabState | null>(null)
// What the Styles panel reads of the document: an edit of the content keeps each as it is.
const TypstStylesContext = createContext<TypstStyles | null>(null)
const TypstPressContext = createContext<PressLayer | undefined>(undefined)
const TypstDensityContext = createContext<CatalogDensity>('standard')

/** The stable commands over a seam that changes with each render: each one calls the same command of the seam last
 *  handed to `update`, so its own identity never changes. */
interface ForwardingSeam {
   actions: TypstEditingActions
   update:  (editing: TypstEditing) => void
}

function createForwardingSeam(initial: TypstEditing): ForwardingSeam {
   let latest = initial
   function forward<Name extends keyof TypstEditingCommands>(name: Name): NonNullable<TypstEditingCommands[Name]> {
      const run = (...args: unknown[]): unknown => (latest[name] as (...args: unknown[]) => unknown)(...args)
      return run as NonNullable<TypstEditingCommands[Name]>
   }
   return {
      actions: {
         commit:              forward('commit'),
         ...(initial.offerUndo === undefined ? {} : { offerUndo: forward('offerUndo') }),
         applyView:           forward('applyView'),
         setZoom:             forward('setZoom'),
         setShowRulers:       forward('setShowRulers'),
         setShowGuides:       forward('setShowGuides'),
         select:              forward('select'),
         reveal:              forward('reveal'),
         openEditor:          forward('openEditor'),
         closeEditor:         forward('closeEditor'),
         holdInsert:          forward('holdInsert'),
         endInsertHold:       forward('endInsertHold'),
         noteOverlappingItem: forward('noteOverlappingItem'),
         enterTemplate:       forward('enterTemplate'),
         leaveTemplate:       forward('leaveTemplate'),
         enterLines:          forward('enterLines'),
         leaveLines:          forward('leaveLines'),
         noteDeleteRefused:   forward('noteDeleteRefused'),
         noteCanvasFacts:     forward('noteCanvasFacts'),
         requestPosition:     forward('requestPosition'),
         notePosition:        forward('notePosition'),
         focusName:           forward('focusName'),
         focusContent:        forward('focusContent'),
         requestBind:         forward('requestBind'),
         requestSample:       forward('requestSample'),
         requestArrayMenu:    forward('requestArrayMenu'),
         previewRing:         forward('previewRing'),
         selectGuide:         forward('selectGuide'),
         focusGuideField:     forward('focusGuideField'),
         openNewGuide:        forward('openNewGuide'),
         closeNewGuide:       forward('closeNewGuide'),
         previewNewGuide:     forward('previewNewGuide'),
         noteGuideCategory:   forward('noteGuideCategory'),
         openShapeLibrary:    forward('openShapeLibrary'),
         closeShapeLibrary:   forward('closeShapeLibrary'),
         setPen:              forward('setPen'),
         armPen:              forward('armPen'),
         disarmPen:           forward('disarmPen'),
         selectPoint:         forward('selectPoint'),
         startEditing:        forward('startEditing'),
         stopEditing:         forward('stopEditing'),
         readDocument:        () => latest.document,
      },
      update: editing => { latest = editing },
   }
}

function tabStateOf(editing: TypstEditing): TypstTabState {
   return {
      highlightDataFields: editing.highlightDataFields,
      zoom:              editing.zoom,
      showRulers:        editing.showRulers,
      showGuides:        editing.showGuides,
      density:           densityOf(editing.document),
      selectedId:        editing.selectedId,
      selectedPage:      editing.selectedPage,
      selectedCopy:      editing.selectedCopy,
      revealRequest:     editing.revealRequest,
      goToErrorRequest:  editing.goToErrorRequest,
      editor:            editing.editor,
      pendingInsert:     editing.pendingInsert,
      overlappingItem:   editing.overlappingItem,
      templateMode:      editing.templateMode,
      linesMode:         editing.linesMode,
      deleteRefused:     editing.deleteRefused,
      canvasFacts:       editing.canvasFacts,
      positionRequest:   editing.positionRequest,
      positionNote:      editing.positionNote,
      nameFocus:         editing.nameFocus,
      contentFocus:      editing.contentFocus,
      bindRequest:       editing.bindRequest,
      sampleRequest:     editing.sampleRequest,
      arrayMenuFor:      editing.arrayMenuFor,
      previewRingId:     editing.previewRingId,
      selectedGuide:     editing.selectedGuide,
      guideFieldFocus:   editing.guideFieldFocus,
      readout:           editing.readout,
      newGuideRequest:   editing.newGuideRequest,
      newGuidePreview:   editing.newGuidePreview,
      lastGuideCategory: editing.lastGuideCategory,
      shapeLibrary:      editing.shapeLibrary,
      pen:               editing.pen,
      selectedPoint:     editing.selectedPoint,
      textEditing:       editing.textEditing,
      textCaret:         editing.textCaret,
   }
}

function sameTabState(first: TypstTabState, second: TypstTabState): boolean {
   return (Object.keys(second) as (keyof TypstTabState)[]).every(key => Object.is(first[key], second[key]))
}

// ############
// # PROVIDER #
// ############

export function TypstEditingProvider({ value, children }: { value: TypstEditing; children: ReactNode }) {
   const [seam] = useState(() => createForwardingSeam(value))
   // An insertion effect runs before every layout effect, so a surface's layout effect calling a command already
   // reaches this render's seam.
   useInsertionEffect(() => seam.update(value))
   // The tab state keeps its identity while each of its fields does, so an edit alone leaves its readers alone.
   const nextTabState = tabStateOf(value)
   const [tabState, setTabState] = useState(nextTabState)
   const shownTabState = sameTabState(tabState, nextTabState) ? tabState : nextTabState
   if (shownTabState !== tabState) setTabState(shownTabState)
   return (
      <TypstEditingActionsContext.Provider value={seam.actions}>
         <TypstDocumentContext.Provider value={value.document}>
            <TypstStylesContext.Provider value={value.document.styles}>
               <TypstPressContext.Provider value={value.document.press}>
                  <TypstDensityContext.Provider value={shownTabState.density}>
                     <TypstTabStateContext.Provider value={shownTabState}>{children}</TypstTabStateContext.Provider>
                  </TypstDensityContext.Provider>
               </TypstPressContext.Provider>
            </TypstStylesContext.Provider>
         </TypstDocumentContext.Provider>
      </TypstEditingActionsContext.Provider>
   )
}

// How long typing on the page pauses before the dock panels take the document as typed.
export const TYPING_SETTLE_MS = 400

/** Hands its children the document as it stood when typing on the page last paused, and the tab state a step
 *  behind, while text is typed on the page: a keystroke, or the press that starts typing, then renders the page
 *  without them, and they take the typed document once no key came for TYPING_SETTLE_MS, in a render that yields to
 *  the next key. Otherwise they read both as they are, so a field of theirs never shows a value older than the one
 *  just typed into it. For the dock panels. */
export function TypstDeferredDocument({ children }: { children: ReactNode }) {
   const document = useTypstDocument()
   const tabState = useTypstTabState()
   const deferredTabState = useDeferredValue(tabState)
   const isTyping = tabState.textEditing !== null
   const [settledDocument, setSettledDocument] = useState(document)
   // Outside typing the settled document follows every edit, so typing starts from the document as it is.
   if (!isTyping && settledDocument !== document) setSettledDocument(document)
   useEffect(() => {
      if (!isTyping) return
      const timer = setTimeout(() => startTransition(() => setSettledDocument(document)), TYPING_SETTLE_MS)
      return () => clearTimeout(timer)
   }, [isTyping, document])
   return (
      <TypstDocumentContext.Provider value={isTyping ? settledDocument : document}>
         <TypstTabStateContext.Provider value={isTyping ? deferredTabState : tabState}>{children}</TypstTabStateContext.Provider>
      </TypstDocumentContext.Provider>
   )
}

// #########
// # HOOKS #
// #########

export function useTypstEditingActions(): TypstEditingActions {
   const actions = useContext(TypstEditingActionsContext)
   if (actions === null) throw new Error('useTypstEditingActions is read outside a Typst document')
   return actions
}

/** The active Typst document: its reader renders with every edit. */
export function useTypstDocument(): TypstDocument {
   const document = useContext(TypstDocumentContext)
   if (document === null) throw new Error('useTypstDocument is read outside a Typst document')
   return document
}

/** The active document's styles alone: its reader renders when a style changes, never for an edit of the content. */
export function useTypstStyles(): TypstStyles {
   const styles = useContext(TypstStylesContext)
   if (styles === null) throw new Error('useTypstStyles is read outside a Typst document')
   return styles
}

/** The active document's data layer alone: its reader renders when a field or a sample changes, never for an edit of the
 *  content. Undefined for a document without data. */
export function useTypstPress(): PressLayer | undefined {
   return useContext(TypstPressContext)
}

/** The active document's styles as the page prints them: an accent read from the data shows the active sample's. */
export function useTypstShownStyles(): TypstStyles {
   return shownStyles(useTypstStyles(), useTypstPress())
}

/** The active document's density level alone. */
export function useTypstDensity(): CatalogDensity {
   return useContext(TypstDensityContext)
}

/** The active Typst tab's editing state: its reader renders when a field of it changes, never for an edit alone. */
export function useTypstTabState(): TypstTabState {
   const state = useContext(TypstTabStateContext)
   if (state === null) throw new Error('useTypstTabState is read outside a Typst document')
   return state
}

/** The whole seam in one object, for a surface that reads the document anyway: it renders with every edit and every
 *  change of the tab state. Only mounted under a Typst document, so a consumer outside one is a wiring bug. */
export function useTypstEditing(): TypstEditing & TypstEditingActions {
   const document = useTypstDocument()
   const state = useTypstTabState()
   const actions = useTypstEditingActions()
   return { document, ...state, ...actions }
}
