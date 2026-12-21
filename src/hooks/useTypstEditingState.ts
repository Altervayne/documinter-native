// -- React Imports --
import { useState } from 'react'

// -- Hook Imports --
import { createTextCaretStore, type TextCaretStore } from './useTypstTextEditing'

// -- Utils Imports --
import { activeTemplate, canvasModeOf, leavesTemplateMode, showsEditorWindow } from '../lib/typst/templateMode'
import { createCanvasReadoutStore } from '../lib/typst/canvasReadout'
import { tableAt } from '../lib/typst/model/bindingOperations'
import { isGuideShown } from '../lib/typst/model/guideCategories'
import { findNode } from '../lib/typst/model/nodeIndex'
import { isTypableField } from '../lib/typst/typableFields'

// -- Type Imports --
import type {
   ShapeLibraryRequest, TypstCanvasFacts, TypstEditorRequest, TypstGuideRef, TypstPendingInsert, TypstPenMode, TypstPositionNote,
   TypstPositionRequest, TypstRevealRequest, TypstTextEditing,
} from '../contexts/TypstEditingContext'
import type { BindingTarget } from '../lib/typst/model/propertyBindings'
import type { NodeId, SampleId, TypstDocument } from '../lib/typst/model/types'
import type { CopyTrail } from '../lib/typst/copyRegions'
import type { CanvasReadoutStore } from '../lib/typst/canvasReadout'
import type { GuidePreview } from '../lib/typst/guideView'
import type { NewGuideAsk, NewGuideRequest } from '../lib/typst/newGuideDefaults'

export interface TypstEditingState {
   selectedId:       NodeId | null
   /** The page the selection was clicked on; null when it was made elsewhere (a panel, an undo). */
   selectedPage:     number | null
   /** The copy of a repeat the selection was clicked in (for a table printing a tree, the line clicked); null outside
    *  a repeat or when made off the page. */
   selectedCopy:     CopyTrail | null
   select:           (nodeId: NodeId | null, page?: number, copy?: CopyTrail | null) => void
   reveal:           (nodeId: NodeId, copy?: CopyTrail) => void
   revealRequest:    TypstRevealRequest | null
   goToError:        (nodeId: NodeId) => void
   goToErrorRequest: TypstRevealRequest | null
   editor:           TypstEditorRequest | null
   openEditor:       (request: TypstEditorRequest) => void
   closeEditor:      () => void
   pendingInsert:    TypstPendingInsert | null
   holdInsert:       (pending: TypstPendingInsert) => void
   endInsertHold:    (pending: TypstPendingInsert) => void
   overlappingItem:     NodeId | null
   noteOverlappingItem: (nodeId: NodeId | null) => void
   templateMode:     NodeId | null
   enterTemplate:    (masterId: NodeId, selectId?: NodeId | null, page?: number) => void
   leaveTemplate:    () => void
   linesMode:        NodeId | null
   enterLines:       (tableId: NodeId) => void
   leaveLines:       () => void
   deleteRefused:    NodeId | null
   noteDeleteRefused: (nodeId: NodeId | null) => void
   canvasFacts:      TypstCanvasFacts | null
   noteCanvasFacts:  (facts: Partial<TypstCanvasFacts>) => void
   positionRequest:  TypstPositionRequest | null
   requestPosition:  (itemId: NodeId, to: 'page' | 'flow') => void
   positionNote:     TypstPositionNote | null
   notePosition:     (note: TypstPositionNote | null) => void
   nameFocus:        NodeId | null
   focusName:        (nodeId: NodeId | null) => void
   contentFocus:     NodeId | null
   focusContent:     (nodeId: NodeId | null) => void
   bindRequest:      BindingTarget | null
   requestBind:      (target: BindingTarget | null) => void
   sampleRequest:    SampleId | null
   requestSample:    (sampleId: SampleId | null) => void
   arrayMenuFor:     NodeId | null
   requestArrayMenu: (repeatId: NodeId | null) => void
   previewRingId:    NodeId | null
   previewRing:      (nodeId: NodeId | null) => void
   selectedGuide:    TypstGuideRef | null
   selectGuide:      (guide: TypstGuideRef | null) => void
   guideFieldFocus:  string | null
   focusGuideField:  (guideId: string | null) => void
   readout:          CanvasReadoutStore
   newGuideRequest:  NewGuideRequest | null
   openNewGuide:     (ask: NewGuideAsk) => void
   closeNewGuide:    () => void
   newGuidePreview:  GuidePreview | null
   previewNewGuide:  (preview: GuidePreview | null) => void
   lastGuideCategory: string | null
   noteGuideCategory: (categoryId: string | null) => void
   shapeLibrary:     ShapeLibraryRequest | null
   openShapeLibrary: () => void
   closeShapeLibrary: () => void
   pen:              TypstPenMode
   setPen:           (mode: TypstPenMode) => void
   armPen:           () => void
   disarmPen:        () => void
   selectedPoint:    number | null
   selectPoint:      (index: number | null) => void
   textEditing:      TypstTextEditing | null
   startEditing:     (target: TypstTextEditing, inDocument?: TypstDocument) => void
   stopEditing:      () => void
   textCaret:        TextCaretStore
}

const NO_FACTS: TypstCanvasFacts = { pageMasterIds: [], warnOverflowCount: 0, tooTallCopies: [], columns: null, zoomPercent: null }

function sameFacts(first: TypstCanvasFacts | null, second: TypstCanvasFacts): boolean {
   return first !== null && first.warnOverflowCount === second.warnOverflowCount
      && JSON.stringify(first.tooTallCopies ?? []) === JSON.stringify(second.tooTallCopies ?? [])
      && JSON.stringify(first.quarantined ?? []) === JSON.stringify(second.quarantined ?? [])
      && first.zoomPercent === second.zoomPercent
      && first.pageMasterIds.length === second.pageMasterIds.length
      && first.pageMasterIds.every((id, index) => id === second.pageMasterIds[index])
      && JSON.stringify(first.columns) === JSON.stringify(second.columns)
}

/** How many points the path `nodeId` draws, or null when it is not a path item. */
function pathPointCount(document: TypstDocument, nodeId: NodeId): number | null {
   const node = findNode(document, nodeId)?.node
   return node?.kind === 'placed' && node.shape?.kind === 'path' ? node.shape.nodes.length : null
}

/** Whether two copy trails name the same copy. */
function sameCopy(first: CopyTrail | null, second: CopyTrail | null): boolean {
   return JSON.stringify(first) === JSON.stringify(second)
}

/** Whether the guide exists and is drawn: one of a hidden category cannot stay selected. */
function hasGuide(document: TypstDocument, guide: TypstGuideRef): boolean {
   return document.masters.some(master => master.id === guide.masterId
      && master.guides?.some(entry => entry.id === guide.guideId && isGuideShown(document, entry)) === true)
}

/** The selected node and the page it was clicked on, the pending reveal or Go to error, the open editor window,
 *  the insert waiting for its page, the placed item the page finds covering text, the page template open in
 *  template mode, a refused Delete, what the page last found (the template of each page, the slots printing past
 *  their boxes), a Position switch asked from a panel, the name to focus, the ring a menu previews, the New guide
 *  window with its guide and the category the last guide went to, the pen's mode and the point picked in point editing, of the active tab, cleared when the tab changes: node ids belong to one document. Template mode reads as off once its
 *  template is gone, and selecting a node of the main flow leaves it. The editor window shows only where the mode
 *  lets its node be typed. The Custom lines mode is on one table while that table stays selected and keeps custom lines. A selected guide
 *  and a selected node exclude each other; the guide's selection ends with template mode and when the guide goes
 *  (an undo). Point editing runs on the selected path and ends when another node is selected or the path goes; the
 *  point picked goes with it. Typing on the page runs in a typable field of the selected node, in the copy it was
 *  started in: it ends with the selection, with template mode, when the pen arms, and for good once its field is no
 *  longer typed on the page. */
export function useTypstEditingState(tabKey: string | null, document: TypstDocument | null): TypstEditingState {
   const [owner, setOwner]                       = useState(tabKey)
   const [selectedId, setSelectedId]             = useState<NodeId | null>(null)
   const [selectedPage, setSelectedPage]         = useState<number | null>(null)
   const [selectedCopy, setSelectedCopy]         = useState<CopyTrail | null>(null)
   const [revealRequest, setRevealRequest]       = useState<TypstRevealRequest | null>(null)
   const [goToErrorRequest, setGoToErrorRequest] = useState<TypstRevealRequest | null>(null)
   const [editor, setEditor]                     = useState<TypstEditorRequest | null>(null)
   const [pendingInsert, setPendingInsert]       = useState<TypstPendingInsert | null>(null)
   const [overlappingItem, setOverlappingItem]   = useState<NodeId | null>(null)
   const [templateMasterId, setTemplateMasterId] = useState<NodeId | null>(null)
   const [linesTableId, setLinesTableId]         = useState<NodeId | null>(null)
   const [deleteRefused, setDeleteRefused]       = useState<NodeId | null>(null)
   const [canvasFacts, setCanvasFacts]           = useState<TypstCanvasFacts | null>(null)
   const [positionRequest, setPositionRequest]   = useState<TypstPositionRequest | null>(null)
   const [positionNote, setPositionNote]         = useState<TypstPositionNote | null>(null)
   const [nameFocus, setNameFocus]               = useState<NodeId | null>(null)
   const [contentFocus, setContentFocus]         = useState<NodeId | null>(null)
   const [bindRequest, setBindRequest]           = useState<BindingTarget | null>(null)
   const [sampleRequest, setSampleRequest]       = useState<SampleId | null>(null)
   const [arrayMenuFor, setArrayMenuFor]         = useState<NodeId | null>(null)
   const [previewRingId, setPreviewRingId]       = useState<NodeId | null>(null)
   const [selectedGuide, setSelectedGuide]       = useState<TypstGuideRef | null>(null)
   const [guideFieldFocus, setGuideFieldFocus]   = useState<string | null>(null)
   const [newGuideRequest, setNewGuideRequest]   = useState<NewGuideRequest | null>(null)
   const [newGuidePreview, setNewGuidePreview]   = useState<GuidePreview | null>(null)
   const [lastGuideCategory, setLastGuideCategory] = useState<string | null>(null)
   const [shapeLibrary, setShapeLibrary]         = useState<ShapeLibraryRequest | null>(null)
   const [pen, setPen]                           = useState<TypstPenMode>('off')
   const [selectedPoint, setSelectedPoint]       = useState<number | null>(null)
   const [textEditing, setTextEditing]           = useState<TypstTextEditing | null>(null)
   // The position footer's readout: a store of its own per tab, so a new tab never shows the last tab's numbers.
   const [readout, setReadout]                   = useState(createCanvasReadoutStore)
   // The caret of the text typed on the page: one store for the app, which the page's text editing and a restored
   // undo step both write.
   const [textCaret]                             = useState(createTextCaretStore)

   // Adjust-state-on-prop-change: the new tab never sees the outgoing tab's selection, not even for a frame.
   if (owner !== tabKey) {
      setOwner(tabKey)
      setSelectedId(null)
      setSelectedPage(null)
      setSelectedCopy(null)
      setRevealRequest(null)
      setGoToErrorRequest(null)
      setEditor(null)
      setPendingInsert(null)
      setOverlappingItem(null)
      setTemplateMasterId(null)
      setLinesTableId(null)
      setDeleteRefused(null)
      setCanvasFacts(null)
      setPositionRequest(null)
      setPositionNote(null)
      setNameFocus(null)
      setContentFocus(null)
      setBindRequest(null)
      setSampleRequest(null)
      setArrayMenuFor(null)
      setPreviewRingId(null)
      setSelectedGuide(null)
      setGuideFieldFocus(null)
      setReadout(createCanvasReadoutStore())
      setNewGuideRequest(null)
      setNewGuidePreview(null)
      setLastGuideCategory(null)
      setShapeLibrary(null)
      setPen('off')
      setSelectedPoint(null)
      setTextEditing(null)
   }

   const isOwner = owner === tabKey
   const templateMode = isOwner && document !== null ? activeTemplate(document, templateMasterId) : null
   const linesTable = isOwner && document !== null && linesTableId !== null && linesTableId === selectedId ? tableAt(document, linesTableId) : null
   const linesMode = linesTable?.lines === 'custom' ? linesTable.id : null
   // The mode ends for good once its table is no longer selected or no longer custom (an undo), so a redo never
   // brings it back.
   if (isOwner && linesTableId !== null && linesMode === null) setLinesTableId(null)
   // Like the lines mode, a guide's selection ends for good once the guide is gone, so a redo never brings it back.
   const shownGuide = isOwner && document !== null && selectedGuide !== null && hasGuide(document, selectedGuide) ? selectedGuide : null
   if (isOwner && selectedGuide !== null && shownGuide === null) setSelectedGuide(null)
   // Point editing ends for good once its path is no longer selected or no longer a path (an undo), and the point
   // picked once point editing ends or the point is gone.
   const pointCount = isOwner && document !== null && selectedId !== null ? pathPointCount(document, selectedId) : null
   if (isOwner && pen === 'editing' && pointCount === null) setPen('off')
   const isEditingPoints = pen === 'editing' && pointCount !== null
   if (selectedPoint !== null && (!isEditingPoints || selectedPoint >= (pointCount ?? 0))) setSelectedPoint(null)
   // Typing ends for good once its node is no longer selected or its field no longer typed on the page (an undo, a
   // lock), so a redo never brings it back.
   const shownTextEditing = isOwner && document !== null && textEditing !== null && textEditing.nodeId === selectedId
      && isTypableField(document, textEditing.nodeId, textEditing.field, canvasModeOf(templateMode))
      ? textEditing
      : null
   if (isOwner && textEditing !== null && shownTextEditing === null) setTextEditing(null)
   // Read at render, so a window asked for on the way into template mode opens there, and one left open over
   // header or footer text when a flow selection ends template mode goes.
   const shownEditor = isOwner && editor !== null && (document === null || showsEditorWindow(document, editor.nodeId, canvasModeOf(templateMode)))
      ? editor
      : null
   // A copy picked on the page stays while its node stays selected from elsewhere (a panel row): only another node
   // or a pick in another copy changes it. A Repeat is not part of its own template, so it is selected whole (the
   // group ringed), even from a click inside one of its copies. A table printing a tree is its own template, as a
   // repeated grid row is: a click in one of its lines keeps the line's trail.
   const selectOn = (nodeId: NodeId | null, page: number | null, copy?: CopyTrail | null): void => {
      const isRepeat = nodeId !== null && document !== null && findNode(document, nodeId)?.node.kind === 'repeat'
      setSelectedGuide(null)
      if (nodeId !== selectedId) setPen(current => (current === 'editing' ? 'off' : current))
      setTextEditing(current => (current !== null && current.nodeId === nodeId && (copy === undefined || sameCopy(current.copy, copy)) ? current : null))
      setSelectedId(nodeId)
      setSelectedPage(nodeId === null ? null : page)
      if (isRepeat) setSelectedCopy(null)
      else if (copy !== undefined || nodeId !== selectedId) setSelectedCopy(nodeId === null ? null : copy ?? null)
      setDeleteRefused(null)
      setPositionNote(current => (current !== null && current.itemId === nodeId ? current : null))
      if (document !== null && leavesTemplateMode(document, nodeId)) setTemplateMasterId(null)
   }
   return {
      selectedId:    isOwner ? selectedId : null,
      selectedPage:  isOwner ? selectedPage : null,
      selectedCopy:  isOwner ? selectedCopy : null,
      select:        (nodeId, page, copy) => selectOn(nodeId, page ?? null, copy),
      reveal:        (nodeId, copy) => {
         selectOn(nodeId, null)
         setRevealRequest(current => ({ nodeId, serial: (current?.serial ?? 0) + 1, ...(copy === undefined ? {} : { copy }) }))
      },
      revealRequest: isOwner ? revealRequest : null,
      goToError:     nodeId => {
         selectOn(nodeId, null)
         setGoToErrorRequest(current => ({ nodeId, serial: (current?.serial ?? 0) + 1 }))
      },
      goToErrorRequest: isOwner ? goToErrorRequest : null,
      editor:        shownEditor,
      openEditor:    request => {
         if (request.nodeId !== selectedId) selectOn(request.nodeId, null)
         setEditor(request)
      },
      closeEditor:   () => setEditor(null),
      pendingInsert: isOwner ? pendingInsert : null,
      holdInsert:    setPendingInsert,
      endInsertHold: pending => setPendingInsert(current => (current === pending ? null : current)),
      overlappingItem:     isOwner ? overlappingItem : null,
      noteOverlappingItem: setOverlappingItem,
      templateMode,
      // Entering and leaving are never undo steps; the flow's selection and its editor window go.
      enterTemplate: (masterId, selectId = null, page) => {
         setTemplateMasterId(masterId)
         setPen('off')
         setTextEditing(null)
         setSelectedGuide(null)
         setEditor(null)
         setSelectedId(selectId)
         setSelectedPage(selectId === null ? null : page ?? null)
         setSelectedCopy(null)
         setDeleteRefused(null)
         setPositionNote(current => (current !== null && current.itemId === selectId ? current : null))
      },
      leaveTemplate: () => {
         setTemplateMasterId(null)
         setPen('off')
         setTextEditing(null)
         setSelectedGuide(null)
         setEditor(null)
         setSelectedId(null)
         setSelectedPage(null)
         setSelectedCopy(null)
         setDeleteRefused(null)
      },
      linesMode,
      // Entering and leaving are never undo steps; the table's editor window goes.
      enterLines: tableId => {
         if (tableId !== selectedId) selectOn(tableId, null)
         setLinesTableId(tableId)
         setEditor(null)
         setPen('off')
      },
      leaveLines: () => setLinesTableId(null),
      deleteRefused:     isOwner ? deleteRefused : null,
      noteDeleteRefused: setDeleteRefused,
      canvasFacts:       isOwner ? canvasFacts : null,
      noteCanvasFacts:   facts => setCanvasFacts(current => {
         const next = { ...(current ?? NO_FACTS), ...facts }
         return sameFacts(current, next) ? current : next
      }),
      positionRequest:   isOwner ? positionRequest : null,
      requestPosition:   (itemId, to) => setPositionRequest(current => ({ itemId, to, serial: (current?.serial ?? 0) + 1 })),
      positionNote:      isOwner ? positionNote : null,
      notePosition:      setPositionNote,
      nameFocus:         isOwner ? nameFocus : null,
      focusName:         setNameFocus,
      contentFocus:      isOwner ? contentFocus : null,
      focusContent:      setContentFocus,
      bindRequest:       isOwner ? bindRequest : null,
      requestBind:       setBindRequest,
      sampleRequest:     isOwner ? sampleRequest : null,
      requestSample:     setSampleRequest,
      arrayMenuFor:      isOwner ? arrayMenuFor : null,
      requestArrayMenu:  setArrayMenuFor,
      previewRingId:     isOwner ? previewRingId : null,
      previewRing:       setPreviewRingId,
      selectedGuide:     shownGuide,
      selectGuide:       guide => {
         setSelectedGuide(guide)
         if (guide === null) return
         setSelectedId(null)
         setSelectedPage(null)
         setSelectedCopy(null)
         setDeleteRefused(null)
         setPositionNote(null)
      },
      guideFieldFocus:   isOwner ? guideFieldFocus : null,
      focusGuideField:   setGuideFieldFocus,
      readout,
      newGuideRequest:   isOwner ? newGuideRequest : null,
      openNewGuide:      ask => setNewGuideRequest(current => ({ ...ask, serial: (current?.serial ?? 0) + 1 })),
      closeNewGuide:     () => {
         setNewGuideRequest(null)
         setNewGuidePreview(null)
      },
      newGuidePreview:   isOwner ? newGuidePreview : null,
      previewNewGuide:   setNewGuidePreview,
      lastGuideCategory: isOwner ? lastGuideCategory : null,
      noteGuideCategory: setLastGuideCategory,
      shapeLibrary:      isOwner ? shapeLibrary : null,
      openShapeLibrary:  () => setShapeLibrary(current => ({ serial: (current?.serial ?? 0) + 1 })),
      closeShapeLibrary: () => setShapeLibrary(null),
      pen:               isOwner ? pen : 'off',
      setPen,
      armPen:            () => {
         setPen('armed')
         setTextEditing(null)
      },
      disarmPen:         () => setPen('off'),
      selectedPoint:     isOwner && isEditingPoints ? selectedPoint : null,
      selectPoint:       setSelectedPoint,
      textEditing:       shownTextEditing,
      startEditing:      (target, inDocument = document ?? undefined) => {
         if (inDocument === undefined || !isTypableField(inDocument, target.nodeId, target.field, canvasModeOf(templateMode))) return
         // Typing in another copy of the selected node (an undo back to the copy it was typed in) moves the ring there.
         if (target.nodeId !== selectedId || !sameCopy(target.copy, selectedCopy)) selectOn(target.nodeId, null, target.copy)
         setTextEditing(target)
      },
      stopEditing:       () => setTextEditing(null),
      textCaret,
   }
}
