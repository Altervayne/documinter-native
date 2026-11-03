/*
 * The editing seam of the active Typst document, shared by the page canvas, the dock panels, the source pane
 * and the leaf editor window: the document itself, the one commit path for node operations (App routes it
 * through the undo choke point), the selected node, and the node whose editor window is open. Selection and
 * the open window are tab UI state, never part of the document.
 */

/* eslint-disable react-refresh/only-export-components -- context + hook co-location is intentional */
import { createContext, useContext } from 'react'
import type { ReactNode } from 'react'
import type { ToastAction } from './ToastContext'
import type { BindingTarget } from '../lib/typst/model/propertyBindings'
import type { NodeId, OperationResult, SampleId, TrackSize, TypstDocument } from '../lib/typst/model/types'
import type { HeldMarkShape } from '../lib/typst/heldMarks'
import type { CanvasZoom } from '../lib/typst/canvasZoom'
import type { CopyTrail } from '../lib/typst/copyRegions'
import type { CanvasReadoutStore } from '../lib/typst/canvasReadout'
import type { GuidePreview } from '../lib/typst/guideView'
import type { NewGuideAsk, NewGuideRequest } from '../lib/typst/newGuideDefaults'

/** How one commit is recorded in the undo history. `coalesce: false` for a structural edit. */
export interface TypstCommitOptions {
   coalesce?: boolean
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

export interface TypstEditing {
   document:      TypstDocument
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
   /** The dotted underline under the values that come from the data (View > Highlight data fields). */
   highlightDataFields: boolean
   /** The page's zoom: a view of this tab, kept for the session, never saved and never an undo step. */
   zoom:          CanvasZoom
   setZoom:       (zoom: CanvasZoom) => void
   /** The rulers on the page's edges (View > Page view > Rulers, Ctrl+R): a view setting for the app. */
   showRulers:    boolean
   setShowRulers: (shown: boolean) => void
   /** The page templates' guides on the page (View > Page view > Guides, Ctrl+;): a view setting for the app. */
   showGuides:    boolean
   setShowGuides: (shown: boolean) => void
   selectedId:    NodeId | null
   /** The page the selection was clicked on, whose instance of it gets the handles; null when it was made off the
    *  page (a panel, an undo), which shows them on its first page. */
   selectedPage:  number | null
   /** The copy of a repeat the selection was clicked in, whose region gets the selection's chrome (for a table
    *  printing a tree, the line clicked); null outside a repeat or when the selection was made off the page. View
    *  state: never part of an edit or an undo step. */
   selectedCopy:  CopyTrail | null
   /** Selects a node, on `page` and in `copy` when picked on the page. A copy left out is kept while the same node
    *  stays selected and cleared with another. A Repeat is selected as a whole, never in one of its copies. */
   select:        (nodeId: NodeId | null, page?: number, copy?: CopyTrail | null) => void
   /** Selects a node and asks the page to bring it into view, from a panel beside the page; one of its copies when
    *  `copy` is given. */
   reveal:        (nodeId: NodeId, copy?: CopyTrail) => void
   revealRequest: TypstRevealRequest | null
   /** A Go to error asked from outside the page (the export question), which the page runs once. */
   goToErrorRequest: TypstRevealRequest | null
   editor:        TypstEditorRequest | null
   openEditor:    (request: TypstEditorRequest) => void
   closeEditor:   () => void
   /** The insert the page is holding a mark for, until its page lands. */
   pendingInsert: TypstPendingInsert | null
   holdInsert:    (pending: TypstPendingInsert) => void
   /** Ends the hold of this insert; a newer one is left alone. */
   endInsertHold: (pending: TypstPendingInsert) => void
   /** The selected placed item when the page shows it covering text, for the Block panel's warning. */
   overlappingItem:     NodeId | null
   noteOverlappingItem: (nodeId: NodeId | null) => void
   /** The page template open in template mode, null in content mode. */
   templateMode:     NodeId | null
   /** Opens template mode on a template, with a node of it selected (on `page`), or nothing: its settings. */
   enterTemplate:    (masterId: NodeId, selectId?: NodeId | null, page?: number) => void
   leaveTemplate:    () => void
   /** The table in the Custom lines mode, null when the mode is off. */
   linesMode:        NodeId | null
   /** Opens the Custom lines mode on a table with custom lines, selecting it. */
   enterLines:       (tableId: NodeId) => void
   leaveLines:       () => void
   /** The template node a Delete outside template mode was refused on, for the Block panel's note. */
   deleteRefused:    NodeId | null
   noteDeleteRefused: (nodeId: NodeId | null) => void
   canvasFacts:      TypstCanvasFacts | null
   /** Updates the facts it is given, keeping the others. */
   noteCanvasFacts:  (facts: Partial<TypstCanvasFacts>) => void
   positionRequest:  TypstPositionRequest | null
   requestPosition:  (itemId: NodeId, to: 'page' | 'flow') => void
   positionNote:     TypstPositionNote | null
   notePosition:     (note: TypstPositionNote | null) => void
   /** The node whose name field in the Block panel header takes the focus the next time the panel shows it: a slot
    *  just made (its label), a placed item or a slot renamed from a menu. Keyed by the node the name is written on
    *  (placedName.ts nameTargetOf). */
   nameFocus:        NodeId | null
   focusName:        (nodeId: NodeId | null) => void
   /** The text block whose Content field in the Block panel takes the focus the next time the panel shows it: the
    *  first copy's paragraph of a Repeat whose array was just chosen (typing on the page waits for Phase 5). */
   contentFocus:     NodeId | null
   focusContent:     (nodeId: NodeId | null) => void
   /** The property whose field in the Block panel opens its field picker the next time the panel shows it: asked by
    *  a menu's Image from data... or Color from data..., which also selects the node. */
   bindRequest:      BindingTarget | null
   requestBind:      (target: BindingTarget | null) => void
   /** The sample whose Sample data window opens with its problems unfolded: asked from outside the workspace (the
    *  Export dialog's Show in the sample), spent by the window once it has opened. */
   sampleRequest:    SampleId | null
   requestSample:    (sampleId: SampleId | null) => void
   /** The Repeat whose array menu the page opens once its hairline shows: a Repeat just inserted, with no array. */
   arrayMenuFor:     NodeId | null
   requestArrayMenu: (repeatId: NodeId | null) => void
   /** The node a menu's Select entry previews: the page rings it, dashed, beside the selection. Never an undo step. */
   previewRingId:    NodeId | null
   previewRing:      (nodeId: NodeId | null) => void
   /** The selected guide, null when none is. A guide and a node are never selected together: selecting either
    *  clears the other. */
   selectedGuide:    TypstGuideRef | null
   selectGuide:      (guide: TypstGuideRef | null) => void
   /** The guide whose field in the Guides section takes the focus the next time it shows: a guide just added there. */
   guideFieldFocus:  string | null
   focusGuideField:  (guideId: string | null) => void
   /** What the page reads out to the position footer under the workspace, written by the page and read only by the
    *  footer, so a drag frame never renders anything above it. One store per tab. */
   readout:          CanvasReadoutStore
   /** The New guide window, open on the guide it was asked for; null while it is closed. */
   newGuideRequest:  NewGuideRequest | null
   openNewGuide:     (ask: NewGuideAsk) => void
   closeNewGuide:    () => void
   /** The guide the open New guide window would add, drawn dashed on the page. View only, never an undo step. */
   newGuidePreview:  GuidePreview | null
   previewNewGuide:  (preview: GuidePreview | null) => void
   /** The category the tab's last guide was added to, null for Uncategorized: where the next new guide goes. Kept for
    *  the session, never saved and never an undo step. */
   lastGuideCategory: string | null
   noteGuideCategory: (categoryId: string | null) => void
   /** The Shape library window, open while set. Opening it again changes the serial, which brings the open window
    *  forward. Tab UI state, never saved and never an undo step. */
   shapeLibrary:     ShapeLibraryRequest | null
   openShapeLibrary: () => void
   closeShapeLibrary: () => void
   /** The pen's mode: tab UI state, never saved and never an undo step. It goes off with a change of tab, of
    *  template mode or of the lines mode; point editing also ends with a change of selection. */
   pen:              TypstPenMode
   /** Moves the pen to a mode as a gesture runs it (a first point placed, a path cancelled or finished). */
   setPen:           (mode: TypstPenMode) => void
   armPen:           () => void
   disarmPen:        () => void
   /** The point picked on the path in point editing, by its index in the path; null when none is or point editing
    *  is off. Tab UI state, never saved and never an undo step: it goes with point editing. */
   selectedPoint:    number | null
   selectPoint:      (index: number | null) => void
}

const TypstEditingContext = createContext<TypstEditing | null>(null)

export function TypstEditingProvider({ value, children }: { value: TypstEditing; children: ReactNode }) {
   return <TypstEditingContext.Provider value={value}>{children}</TypstEditingContext.Provider>
}

/** The active Typst document's editing seam. Only mounted under a Typst document, so a consumer outside one
 *  is a wiring bug. */
export function useTypstEditing(): TypstEditing {
   const value = useContext(TypstEditingContext)
   if (value === null) throw new Error('useTypstEditing is read outside a Typst document')
   return value
}
