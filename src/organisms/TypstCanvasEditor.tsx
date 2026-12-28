// -- React Imports --
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, PointerEvent, ReactNode } from 'react'

// -- Icon Imports --
import { ScanEye } from 'lucide-react'

// -- Type Imports --
import type { DocMeta, SaveStatus } from '../types'
import type { FlowNode, NodeId, TypstDocument } from '../lib/typst/model/types'
import type { PageRect } from '../lib/typst/pageContentArea'
import type { GuideLineView } from '../lib/typst/guideView'
import type { ServedCompile } from '../lib/typst/heldMarks'
import type { PagePoint, SelectedWidth, SelectionChrome } from '../molecules/TypstCanvasPage'
import type { TableLineStyle } from '../lib/typst/model/types'
import type { ClickRegion, OrientedFrame, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { CopyTrail } from '../lib/typst/copyRegions'
import type { NoCopyReason } from '../lib/typst/press/hiddenNodes'
import type { PageRepeatChrome } from '../lib/typst/press/repeatChrome'
import type { ClientCandidates } from '../lib/typst/candidatesAtClient'
import type { CandidateContext } from '../lib/typst/selectionCandidates'
import type { PreviewStore } from '../lib/typst/cardPreview/previewWriter'

// -- Lib / Context / Hook Imports --
import { NOT_TAURI_SENTINEL } from '../lib/typst/compilePreview'
import { diagnosticLines, errorStripOf, quarantineById, quarantineFacts, rawPageFacts } from '../lib/typst/blockDiagnostics'
import { createPageLoadScheduler } from '../lib/typst/pageLoadScheduler'
import { createPageHostStore } from '../lib/typst/pageHosts'
import { createPageFrameStore, type PageFrameFacts } from '../lib/typst/pageFrames'
import { createDrawnPageElements } from '../lib/typst/drawnPageElements'
import { useTypstPageWindow } from '../hooks/useTypstPageWindow'
import { findNode, regionNodeId } from '../lib/typst/model/nodeIndex'
import { mastersOfPages, pageBreakMarkers } from '../lib/typst/pageBreakMarkers'
import { scrollToCenterWithin } from '../lib/treeNavigation'
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstCompile } from '../hooks/useTypstCompile'
import { useTypstPreviewCapture } from '../hooks/useTypstPreviewCapture'
import { useTypstNodeCommands } from '../hooks/useTypstNodeCommands'
import { useTypstNodeOperations } from '../hooks/useTypstNodeOperations'
import { useTypstDeleteKey } from '../hooks/useTypstDeleteKey'
import { usePressActions } from '../hooks/usePressActions'
import { useSampleWindow } from '../contexts/SampleWindowContext'
import { useToast } from '../contexts/ToastContext'
import { sampleCountLabel } from '../lib/typst/press/dataLabels'
import { pageDataMarks, repeatBracketOnPage, type DataMark } from '../lib/typst/press/pageDataMarks'
import { emptyNodeMarks } from '../lib/typst/emptyNodeMarks'
import { selectedCellBox } from '../lib/typst/cellOutline'
import { useFieldChips } from '../contexts/FieldChipContext'
import { useTypstHeldMarks } from '../hooks/useTypstHeldMarks'
import { useTypstBlockMove } from '../hooks/useTypstBlockMove'
import { dropMarkLook } from './TypstBlocksPanel/dropMarkLook'
import { FIGURE_TYPES } from '../lib/typst/emitBlock'
import { sideOfNode } from '../lib/typst/model/placedAnchors'
import { sideOfAlign } from '../lib/typst/model/leafBlock'
import { storedWidthPercent } from '../lib/typst/widthResize'
import { canEditContent, canResize, movableTargetOf } from '../lib/typst/editPermissions'
import { stackRegions } from '../lib/typst/placedGeometry'
import { useTypstPlacedGesture } from '../hooks/useTypstPlacedGesture'
import { useTypstTemplateCanvas } from '../hooks/useTypstTemplateCanvas'
import { useTypstColumnDividers } from '../hooks/useTypstColumnDividers'
import { useTypstTableLinesMode } from '../hooks/useTypstTableLinesMode'
import { useTypstCanvasZoom } from '../hooks/useTypstCanvasZoom'
import { useSettledNumber } from '../hooks/useSettledNumber'
import { resolveColors } from '../lib/typst/documintStyle'
import { TYPST_DOCUMENT_LOOK } from '../lib/typst/emitDocument'
import { documentAccent, shownStyles, styleColorHex } from '../lib/typst/styles/accent'
import { tableAt } from '../lib/typst/model/bindingOperations'
import { sameTableLines } from '../lib/typst/model/tableLines'
import { columnTracksOf } from '../lib/typst/columnDividers'
import { anchorOf } from '../lib/typst/model/placedAnchors'
import { nodeDisplayName, type CatalogDensity } from '../lib/typst/blockKinds'
import { imageFrameHolding } from '../lib/typst/model/placedOperations'
import { frameFitRefusalText, isVectorImage } from '../lib/typst/imageFrameWords'
import { windowTargetOf } from '../lib/typst/blockPanelSections'
import { veilRect } from '../lib/typst/templateVeil'
import { contentAreaOfPage } from '../lib/typst/pageContentArea'
import { masterOfNode } from '../lib/typst/templateMode'
import { lockLabel, nextLock } from '../lib/typst/templateWords'
import { nodePuckLabel } from '../lib/typst/dragPuckLabel'
import { rulerBodiesOf, rulerSelectionOf } from '../lib/typst/rulerLayout'
import { shownGuides } from '../lib/typst/model/guideCategories'
import { guidesOf } from '../lib/typst/model/guideOperations'
import { densityOf, setDensity } from '../lib/typst/model/density'
import { guideSnapBoxes, pageGuideLayer, splitLitGuides } from '../lib/typst/guideView'
import { useTypstGuideDrag } from '../hooks/useTypstGuideDrag'
import { useTypstGuideKeys } from '../hooks/useTypstGuideKeys'
import { useTypstCanvasMenu } from '../hooks/useTypstCanvasMenu'
import { useTypstCanvasKeys } from '../hooks/useTypstCanvasKeys'
import { useTypstTextKeys } from '../hooks/useTypstTextKeys'
import { useTypstTextStructureKeys } from '../hooks/useTypstTextStructure'
import { useTypstFieldCrossing } from '../hooks/useTypstFieldCrossing'
import { historyCaretOf, liveFieldOf, resolvedCaretState, useTypstTextEditing } from '../hooks/useTypstTextEditing'
import { useTypstTextFormat } from '../hooks/useTypstTextFormat'
import { turnedCaretOf, turnLeafInto, type TurnIntoKind } from '../lib/typst/model/turnInto'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { replaceRawPageBreak } from '../lib/typst/model/rawOperations'
import { endFieldOf } from '../lib/typst/typableFields'
import { useTypstEcho } from './TypstEcho/useTypstEcho'
import { useTypstSelectionPicker } from '../hooks/useTypstSelectionPicker'
import { candidatesAtClient } from '../lib/typst/candidatesAtClient'
import { useTypstCanvasReadoutPublisher } from '../hooks/useTypstCanvasReadoutPublisher'
import { regionElementOf, regionOf } from '../lib/typst/copyRegions'
import { repeatsPrintingNoCopy } from '../lib/typst/press/hiddenNodes'
import { groupTagText, isTreeHolder, repeatChromeByPage, repeatChromeOn, tooTallCopies } from '../lib/typst/press/repeatChrome'
import { treeChromeByPage, treeChromeOn, treeColumnAt } from '../lib/typst/press/treeChrome'
import { useCopySelectionFollow, useLinkedRingPulse } from '../hooks/useTypstCopySelection'
import { useTypstArrayMenu } from '../hooks/useTypstArrayMenu'
import { useTypstTreeCell } from '../hooks/useTypstTreeCell'
import { useTypstPenTool } from '../hooks/useTypstPenTool'
import { useTypstPathPointGesture } from '../hooks/useTypstPathPointGesture'

// -- Component Imports --
import { TypstCanvasPage } from '../molecules/TypstCanvasPage'
import { TypstPageFrame } from '../molecules/TypstPageFrame'
import { TypstDiagnosticsStrip } from '../molecules/TypstDiagnosticsStrip'
import {
   TypstFloatingToolbar, type ToolbarEditAction, type ToolbarFitFrameAction, type ToolbarLockAction, type ToolbarPositionAction,
} from '../molecules/TypstFloatingToolbar'
import { TypstDataMarks } from '../molecules/TypstDataMarks'
import { TypstMenuTargetMarks } from '../molecules/TypstMenuTargetMarks'
import { TypstRuleChrome } from '../molecules/TypstRuleChrome'
import { TypstEmptyNodeMarks } from '../molecules/TypstEmptyNodeMarks'
import { TypstCellOutline } from '../molecules/TypstCellOutline'
import { TypstPlacedChrome } from '../molecules/TypstPlacedChrome'
import { TypstColumnDividers } from '../molecules/TypstColumnDividers'
import { TypstTemplateBanner } from '../molecules/TypstTemplateBanner'
import { TypstLinesBanner } from '../molecules/TypstLinesBanner'
import { TypstTableLinesChrome } from '../molecules/TypstTableLinesChrome'
import { TypstPenOverlay } from '../molecules/TypstPenOverlay'
import { TypstPathPointChrome } from '../molecules/TypstPathPointChrome'
import { TypstTemplateVeil } from '../molecules/TypstTemplateVeil'
import { TypstTemplatePageChrome } from './TypstTemplatePageChrome'
import { TypstPageMark } from '../molecules/TypstPageMark'
import { TypstBlockPuck } from '../molecules/TypstBlockPuck'
import { TypstRuledArea, TypstRulers } from './TypstRulers'
import { TypstGuideDragLabels } from '../molecules/TypstGuideDragLabels'
import { TypstSelectionPicker } from '../molecules/TypstSelectionPicker'
import { TypstCanvasMenus } from './TypstCanvasMenus'
import { TypstCanvasBar } from './TypstCanvasBar'
import { TypstRepeatChrome } from '../molecules/TypstRepeatChrome'
import { TypstTreeChrome } from '../molecules/TypstTreeChrome'
import { TypstRepeatArrayMenu } from './TypstRepeatArrayMenu'
import { TypstCaret } from '../molecules/TypstCaret'
import { TypstPendingChip } from '../molecules/TypstPendingChip'
import { TypstStyleOutlines } from '../molecules/TypstStyleOutlines'
import { TypstTextSelection } from '../molecules/TypstTextSelection'
import { TypstTextInput } from '../molecules/TypstTextInput'
import { TypstFormatBar } from '../molecules/TypstFormatBar'
import { TypstLinkEditor } from '../molecules/TypstLinkEditor'
import { TypstKindLabel } from '../molecules/TypstKindLabel'
import { TypstPagePicker } from '../molecules/TypstPagePicker'

// #############
// # CONSTANTS #
// #############

const NO_REGIONS: readonly ClickRegion[] = []
const NO_REGIONS_ON_PAGE: ClickRegion[] = []
const NO_PAGES: readonly TypstPageDescriptor[] = []

/** The regions of each page, by page index, in their stacking order. */
function regionsOnPages(regions: readonly ClickRegion[], pageCount: number): ClickRegion[][] {
   const byPage: ClickRegion[][] = Array.from({ length: pageCount }, () => [])
   for (const region of regions) byPage[region.page]?.push(region)
   return byPage
}

// How much higher the toolbar floats over a selected placed item, clear of its rotation handle.
const ROTATION_HANDLE_CLEARANCE_PX = 26

// How much lower the toolbar floats under a selected placed item when it sits below, clear of its bottom handles.
const FRAME_HANDLE_CLEARANCE_PX = 6

// How long a zoom rests before a selected placed item is lifted again at the new density.
const LIFT_SETTLE_MS = 200

// #########
// # TYPES #
// #########

/** What a drawn page's element calls on the canvas, through the handlers of its last render (drawnPageElements.ts). */
interface CanvasPageEvents {
   selectOnPage:        (nodeId: NodeId, page?: number, copy?: CopyTrail | null, point?: PagePoint) => void
   selectRegion:        (regionId: string, page: number, copy?: CopyTrail | null, point?: PagePoint) => void
   editRegion:          (regionId: string, page: number, anchorRect: DOMRect) => void
   pressRegion:         (regionId: string, page: number, event: PointerEvent<HTMLElement>, copy: CopyTrail | null) => void
   pressText:           (regionId: string, copy: CopyTrail | null, event: MouseEvent<HTMLElement>) => boolean
   resizeWidth:         (page: number, percent: number, outline: PageRect) => void
   goToError:           (nodeId: NodeId) => void
   replacePageBreak:    (nodeId: NodeId) => void
   retargetContextMenu: (target: Element, event: MouseEvent<HTMLElement>) => void
   pressGuide:          (masterId: string, line: GuideLineView, event: PointerEvent<HTMLElement>) => void
   doubleClickGuide:    (masterId: string, line: GuideLineView) => void
   openGuideMenu:       (masterId: string, line: GuideLineView, event: MouseEvent<HTMLElement>) => void
}

interface TypstCanvasEditorProps {
   /** The open tab's key, so compiled pages stay with the document they came from. */
   documentKey: string
   meta:        DocMeta
   /** The tab's record and save state, and the Binder that stores its page one for the card; without a store
    *  nothing is captured. */
   documentId?:      string | null
   syncedUpdatedAt?: string | null
   saveStatus?:      SaveStatus
   previewStore?:    PreviewStore | null
}

// #############
// # COMPONENT #
// #############

/** The Typst page: the authoring surface of a Typst document, where the compiled render itself is the editing
 *  surface. Selecting a node on the page (top-level or inside a grid cell) draws a selection ring, floats a
 *  contextual toolbar above it and fills the Block panel; the toolbar's edit button opens the node's editor window,
 *  as a double-click does except on text typed on the page, where it starts typing. A node revealed from a panel
 *  scrolls into view, once its region exists. Every edit is a node operation through the one commit path.
 *  Native-only: off-desktop the compiler is absent and a desktop-only note stands in. */
export function TypstCanvasEditor({
   documentKey, meta, documentId = null, syncedUpdatedAt = null, saveStatus = 'clean', previewStore = null,
}: TypstCanvasEditorProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const { document: typst, selectedId, selectedCopy } = editing
   // While a column divider is dragged the page compiles the dragged widths, not the document: a preview, which
   // the release commits or Escape drops.
   const [columnPreview, setColumnPreview] = useState<TypstDocument | null>(null)
   const { result, resultDocument, resultTitle, lastGoodResult, lastGoodDocument, progress, recompile } = useTypstCompile(
      documentKey,
      { kind: 'typst', document: columnPreview ?? typst, title: meta.title },
   )
   useTypstPreviewCapture(
      { result, resultDocument, resultTitle },
      { documentId, syncedUpdatedAt, saveStatus, typst, title: meta.title },
      previewStore,
   )
   const operations = useTypstNodeOperations(selectedId)
   const commands = useTypstNodeCommands()
   const pressActions = usePressActions()
   const sampleWindow = useSampleWindow()
   const { showToast } = useToast()
   const press = typst.press
   const activeSampleId = press?.activeSample
   const chips = useFieldChips()
   const atomBoxes = lastGoodResult?.atomBoxes ?? []

   /** A data underline's tooltip: the field, and its value where one value prints (not for an item field). */
   function markTitle(mark: DataMark): string {
      const value = mark.path.includes('[]') ? '' : chips?.valueOf(mark.path) ?? ''
      const shown = chips?.chipView(mark.path)
      const path = shown === undefined ? mark.path : shown.prefix + shown.name
      return t.typstFieldChipTitle.replace('{path}', () => path).replace('{value}', () => value).replace(/ - $/, '')
   }

   async function importSample(): Promise<void> {
      const result = await pressActions.importSampleFile(false)
      if (result === 'refused') showToast(t.typstDataImportFailed, { type: 'error' })
      else if (result !== null) sampleWindow.open(result, { problemsOpen: true })
   }

   // The scrolling canvas column, where the page's regions are read.
   const scrollRef = useRef<HTMLDivElement>(null)
   // The scroll area with its rulers, where the rulers' pointer marks follow the pointer.
   const rulerAreaRef = useRef<HTMLDivElement>(null)

   const [snapping, setSnapping] = useState(true)
   // The cell clicked in a line of a table printing a tree, and what the page does with a line picked.
   const treeCell = useTypstTreeCell(typst, selectedId, selectedCopy)

   // The zoom is the tab's, kept by App; the page reports the percent it shows for the View menu and the shortcuts.
   const zoom = useTypstCanvasZoom({
      documentKey,
      scrollRef,
      zoom:   editing.zoom,
      onZoom: editing.setZoom,
      pages:  lastGoodResult?.pages ?? [],
   })
   const shownZoomPercent = zoom.shownPercent === null ? null : Math.round(zoom.shownPercent)
   const noteZoom = useEffectEvent(() => editing.noteCanvasFacts({ zoomPercent: shownZoomPercent }))
   useEffect(() => { noteZoom() }, [documentKey, shownZoomPercent])

   // The blocks the page holds out, for a raw node's source window: its failing line follows them. Told once per
   // good compile that changes them, never on a failed one.
   const quarantineFactsKey = lastGoodResult === null ? null : JSON.stringify(quarantineFacts(lastGoodResult))
   const noteQuarantine = useEffectEvent(() => {
      if (lastGoodResult !== null) editing.noteCanvasFacts({ quarantined: quarantineFacts(lastGoodResult) })
   })
   useEffect(() => { if (quarantineFactsKey !== null) noteQuarantine() }, [quarantineFactsKey])

   // The page each raw node starts on, for the same window's meta row.
   const rawPagesKey = lastGoodResult === null || lastGoodDocument === null ? null : JSON.stringify(rawPageFacts(lastGoodResult, lastGoodDocument))
   const noteRawPages = useEffectEvent(() => {
      if (lastGoodResult !== null && lastGoodDocument !== null) editing.noteCanvasFacts({ rawPages: rawPageFacts(lastGoodResult, lastGoodDocument) })
   })
   useEffect(() => { if (rawPagesKey !== null) noteRawPages() }, [rawPagesKey])
   const settledZoomPercent = useSettledNumber(shownZoomPercent ?? 0, LIFT_SETTLE_MS)

   // The page template of each shown page, and the template mode around the page.
   const pageMasters = lastGoodResult === null ? [] : mastersOfPages(typst, lastGoodResult.clickMap, lastGoodResult.pages)
   const template = useTypstTemplateCanvas({
      canvasRef:     scrollRef,
      drawnDocument: lastGoodDocument,
      pages:         lastGoodResult?.pages ?? [],
      regions:       lastGoodResult?.clickMap ?? [],
      pageMasters,
   })
   const { mode } = template
   // The caret and the selection of text typed on the page: view state of their own, out of the canvas's renders.
   const text = useTypstTextEditing({ scrollRef, mode, shownResult: lastGoodResult, shownDocument: lastGoodDocument })
   const refusal = template.refusal.refusal
   // The echo of typed text, drawn by the text input in each key's task.
   const echo = useTypstEcho(scrollRef, lastGoodResult?.clickMap ?? NO_REGIONS)

   // The page templates' guides: dragged out of the rulers and moved on the page, their keys, and their menu.
   const showRefusedGuides = (page: number, point: { x: number; y: number }): void => template.refusal.show({ kind: 'guides' }, page, point)
   const guideDrag = useTypstGuideDrag({ scrollRef, regions: lastGoodResult?.clickMap ?? [], snapping, onRefused: showRefusedGuides })
   const guideKeys = useTypstGuideKeys({ scrollRef, onRefused: showRefusedGuides })

   // The canvas column holds focus while a node is selected on the page, so Delete reaches its key handler: a
   // click on a region button does not focus it on every platform, and the button goes away with its node. A
   // placed item is an object: a first click on anything in it selects the item, a second one what was clicked.
   // A right-click selects the same way, without the gestures' clicks to give back.
   function selectOnPage(nodeId: NodeId, page?: number, copy?: CopyTrail | null, point?: PagePoint): void {
      if (placed.takeClick() || columns.takeClick() || text.takeClick()) return
      canvasMenu.selectFromPage(nodeId, page, copy)
      // A line of a table printing a tree is picked in the cell clicked: which one is view state, kept with the line.
      if (copy !== undefined && copy !== null && point !== undefined && page !== undefined && lastGoodResult !== null && isTreeHolder(typst, nodeId)) {
         treeCell.remember(nodeId, copy, treeColumnAt(lastGoodResult.clickMap, typst, nodeId, page, point.x))
      }
   }
   const handleDeleteKey = useTypstDeleteKey(editing.select)
   const crossKeys = useTypstFieldCrossing({ text, mode, shownResult: lastGoodResult, shownDocument: lastGoodDocument, documentKey })
   const structureKeys = useTypstTextStructureKeys(text)
   const format = useTypstTextFormat({ store: text.store, field: text.field, scrollRef })
   const textKeys = useTypstTextKeys({ scrollRef, caretKeys: text.caretKeys, crossKeys, structureKeys, formatKeys: format.formatKeys })

   /** Turns the block typed in into another text kind. Typing goes on in it, the caret on the same line and at the same
    *  place in it, in the list item a line became or the text the items became. */
   function turnTypedInto(kind: TurnIntoKind): void {
      const target = editing.textEditing
      if (target === null || text.field === null) return
      const live = liveFieldOf(text.field, text.store.get())
      const state = resolvedCaretState(live, text.store.get())
      const ids: string[] = []
      const outcome: { before: FlowNode | null; turned: TypstDocument | null } = { before: null, turned: null }
      const turn = (document: TypstDocument) => {
         let next = 0
         const nextId = (): string => {
            if (next === ids.length) ids.push(crypto.randomUUID())
            next += 1
            return ids[next - 1]
         }
         const result = turnLeafInto(document, target.nodeId, kind, nextId)
         outcome.before = findNode(document, target.nodeId)?.node ?? null
         outcome.turned = result.document
         return result
      }
      if (editing.commit(TYPST_STRUCTURE_UNDO_KIND, turn, { coalesce: false, caret: historyCaretOf(live, text.store.get()) }).length === 0) return
      const { before, turned } = outcome
      const after = turned === null ? undefined : findNode(turned, target.nodeId)?.node
      const caret = before?.kind === 'block' && after?.kind === 'block' ? turnedCaretOf(before, after, { field: target.field, offset: state.selection.caret.offset }) : null
      if (caret !== null && turned !== null) {
         const moved = { ...target, field: caret.field }
         editing.startEditing(moved, turned)
         text.store.set({ target: moved, selection: { anchor: caret.offset, caret: { offset: caret.offset, prefersEnd: false, goalX: null } }, page: state.page, serial: state.serial + 1, isStructural: true })
      }
      text.inputRef.current?.focus({ preventScroll: true })
   }
   // In the lines mode the keys are the mode's: Delete never removes the table under it, and the canvas shortcuts only
   // keep the webview's own menu away.
   function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
      if (isLinesMode) {
         canvasKeys(event)
         return
      }
      if (textKeys(event)) return
      if (guideKeys.handleKey(event)) return
      if (points.handleKey(event)) return
      if (canvasKeys(event)) return
      if (placed.handleKey(event)) return
      handleDeleteKey(event)
   }

   // Which page images load now and which wait for idle, measured against the scrolling column.
   const [pageLoads] = useState(createPageLoadScheduler)
   // The drawn pages, for the one caret and the one text selection layer of the canvas.
   const [textHosts] = useState(createPageHostStore)
   // Every page's frame and image, written after each render; a frame renders only when its own facts change.
   const [pageFrames] = useState(createPageFrameStore)
   // The pages drawn in full: those near the view, the first two (their frames place the others), and the
   // selection's page.
   const drawnPages = useTypstPageWindow(scrollRef, lastGoodResult?.pages ?? NO_PAGES, editing.selectedPage)
   useEffect(() => {
      const scroller = scrollRef.current
      if (scroller === null) return
      pageLoads.attach(scroller)
      return () => pageLoads.detach()
   }, [pageLoads])

   // Bring a node revealed from a panel into view, in the copy asked for (a Repeat's copy taller than a page). A node
   // inserted a moment ago has no region until its compile lands, so the request stays pending until then, and lapses
   // once another node is selected.
   const { revealRequest } = editing
   const handledRevealSerial = useRef(0)
   const shownRegions = lastGoodResult?.clickMap ?? NO_REGIONS
   useEffect(() => {
      if (revealRequest === null || revealRequest.serial === handledRevealSerial.current) return
      if (revealRequest.nodeId !== selectedId) return
      const scroller = scrollRef.current
      const region = scroller === null
         ? null
         : regionElementOf(scroller, revealRequest.nodeId, revealRequest.copy ?? selectedCopy) ?? scroller.querySelector(`[data-break-marker-id="${CSS.escape(revealRequest.nodeId)}"]`)
      if (scroller === null) return
      if (region === null) {
         // On a page not drawn in full: its frame comes into view first, and its region once the page is drawn.
         const shownRegion = regionOf(shownRegions, revealRequest.nodeId, null, revealRequest.copy ?? selectedCopy)
         if (shownRegion === undefined || drawnPages.has(shownRegion.page)) return
         const frame = scroller.querySelector<HTMLElement>(`[data-page-index="${shownRegion.page}"]`)
         if (frame !== null) scrollToCenterWithin(scroller, frame, { horizontal: true })
         return
      }
      handledRevealSerial.current = revealRequest.serial
      scrollToCenterWithin(scroller, region, { horizontal: true })
   }, [revealRequest, selectedId, selectedCopy, lastGoodResult, shownRegions, drawnPages])

   /** Opens a node's editor window beside `anchorRect`, for a node that has one. A placed item holding one block
    *  opens that block's. */
   function openEditor(nodeId: NodeId, anchorRect: DOMRect, focusLine: number | null = null): void {
      const node = findNode(typst, nodeId)?.node
      const opened = node === undefined ? null : windowTargetOf(node)
      if (opened !== null) editing.openEditor({ nodeId: opened, anchorRect, focusLine })
   }

   function regionRect(nodeId: NodeId): DOMRect | null {
      const scroller = scrollRef.current
      return scroller === null ? null : regionElementOf(scroller, nodeId, nodeId === selectedId ? selectedCopy : null)?.getBoundingClientRect() ?? null
   }

   // What the page holds after an edit made on it, until the page carrying the edit is on screen.
   const served: ServedCompile | null = result !== null && resultDocument !== null
      ? { document: resultDocument, ok: result.ok, pageHashes: result.pages.map(page => page.hash) }
      : null
   const held = useTypstHeldMarks(documentKey, typst, served, editing, regionRect)
   // A copy that no longer prints gives the selection back to its repeat; an edit landing flashes the linked rings.
   useCopySelectionFollow(result !== null && resultDocument !== null ? { document: resultDocument, ok: result.ok, clickMap: result.clickMap } : null, typst)
   const ringPulse = useLinkedRingPulse(lastGoodDocument, selectedId, editing.textEditing !== null)
   const blockMove = useTypstBlockMove({ operations, canvasRef: scrollRef, mode, held })
   // The guides shown on a page, as boxes with no thickness a gesture snaps to.
   const guideBoxesOn = (page: number): readonly PageRect[] => {
      const size = lastGoodResult?.pages[page]
      return size === undefined ? [] : guideSnapBoxes(shownGuides(typst, guidesOf(pageMasters[page] ?? typst.masters[0])), size, editing.showGuides)
   }
   const placed = useTypstPlacedGesture({
      document:       typst,
      drawnDocument:  lastGoodDocument,
      pages:          lastGoodResult?.pages ?? [],
      regions:        lastGoodResult?.clickMap ?? [],
      canvasRef:      scrollRef,
      snapping,
      held,
      mode,
      onRefusedPress: template.refusal.watch,
      zoomPercent:    settledZoomPercent,
      guideBoxesOn,
   })
   const pen = useTypstPenTool({ canvasRef: scrollRef, pages: lastGoodResult?.pages ?? [], pageMasters, snapping, held, guideBoxesOn })
   // Point editing on the selected path: its frame's handles, ring and toolbar give way to its points.
   const points = useTypstPathPointGesture({ document: typst, drawnDocument: lastGoodDocument, regions: lastGoodResult?.clickMap ?? [], canvasRef: scrollRef, mode })

   // The table whose lines are being edited: every click on it is about lines, so its dividers, toolbar and width
   // handles step aside.
   const lines = useTypstTableLinesMode({
      canvasRef:     scrollRef,
      drawnDocument: lastGoodDocument,
      regions:       lastGoodResult?.clickMap ?? [],
      atomBoxes,
      itemCount:     array => chips?.itemCount(array) ?? 0,
   })
   const isLinesMode = lines.tableId !== null
   const documentColors = resolveColors(TYPST_DOCUMENT_LOOK.docTheme)
   const styles = shownStyles(typst.styles, typst.press)
   const textColor = styleColorHex(styles, styles.text?.color ?? documentColors.text)
   function paintOf(style: TableLineStyle): string {
      switch (style.color) {
         case 'rule':   return `color-mix(in srgb, ${textColor} 20%, ${documentColors.pageFill})`
         case 'text':   return textColor
         case 'accent': return documentAccent(styles)
         case 'custom': return style.hex ?? textColor
      }
   }

   // The selected grid's or table's column dividers, where its columns may be resized in the current mode.
   const selectedFlowNode = selectedId === null ? undefined : findNode(typst, selectedId)?.node
   const hasColumns = selectedFlowNode !== undefined && columnTracksOf(selectedFlowNode) !== null
   const columns = useTypstColumnDividers({
      nodeId:        hasColumns && selectedId !== null && canResize(typst, selectedId, mode) && !template.isFilledSelection && !isLinesMode ? selectedId : null,
      document:      typst,
      drawnDocument: lastGoodDocument,
      regions:       lastGoodResult?.clickMap ?? [],
      canvasRef:     scrollRef,
      snapping,
      onPreview:     setColumnPreview,
   })

   const isDesktopOnly = result !== null && result.errors.length === 1 && result.errors[0] === NOT_TAURI_SENTINEL

   // What a click on empty canvas does: clears the selection, or in the lines mode only its range.
   function clickEmpty(): void {
      if (isLinesMode) lines.clearRange()
      else editing.select(null)
   }

   // The right-click and Shift+F10: the menu of what a click there selects (of the selection, from the keys), of the
   // page, or of the canvas around the pages. None of them, nor the canvas keys, while a gesture or the pen holds the page.
   const isPageBusy = placed.isActive || columns.isActive || guideDrag.drag !== null || blockMove.lift !== null || pen.isActive || points.isDragging

   // The array menu of a Repeat with no array: from its hairline's button, or by itself for a Repeat just inserted.
   const arrayMenu = useTypstArrayMenu(scrollRef, lastGoodResult)
   const canvasMenu = useTypstCanvasMenu({
      scrollRef,
      isEnabled:    !isDesktopOnly,
      isBusy:       isPageBusy,
      onEmptyClick: clickEmpty,
      drawn:        { document: lastGoodDocument, clickMap: lastGoodResult?.clickMap ?? [], atomBoxes },
      itemCount:    array => chips?.itemCount(array) ?? 0,
      candidatesOf,
   })
   const canvasKeys = useTypstCanvasKeys({ scrollRef, canvasMenu, isBusy: isPageBusy || isLinesMode })
   const picker = useTypstSelectionPicker({
      scrollRef,
      candidatesOf,
      takeDragClick: () => placed.takeClick() || columns.takeClick() || guideDrag.takeClick(),
      isBusy:        isPageBusy || isLinesMode,
      commands,
   })

   // A node missing from the last good render (added since) has no region, so its window opens at the
   // canvas corner instead of beside it. Page template content read-only here opens in template mode.
   function handleGoToError(nodeId: NodeId): void {
      const scroller = scrollRef.current
      const region   = scroller === null ? null : regionElementOf(scroller, nodeId, null)
      const masterId = masterOfNode(typst, nodeId)
      if (masterId !== null && !canEditContent(typst, nodeId, mode)) editing.enterTemplate(masterId, nodeId)
      else editing.select(nodeId)
      if (scroller && region !== null) scrollToCenterWithin(scroller, region, { horizontal: true })
      // Focused shows no code: a raw node is selected, its error stays in the strip, and no window opens.
      if (findNode(typst, nodeId)?.node.kind === 'raw' && densityOf(typst) === 'focused') return
      const anchor = region?.getBoundingClientRect() ?? scroller?.getBoundingClientRect() ?? new DOMRect()
      openEditor(nodeId, anchor, quarantineById(lastGoodResult).get(nodeId)?.blockLine ?? null)
   }

   // The refused page break moves out of a raw node into a Page break block: one undo step.
   function handleReplacePageBreak(nodeId: NodeId): void {
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => replaceRawPageBreak(document, nodeId, () => crypto.randomUUID()), { coalesce: false })
   }

   // A Go to error asked from outside the page (the export question) runs here, where the regions are, once
   // per request.
   const { goToErrorRequest } = editing
   const handledGoToErrorSerial = useRef(0)
   const runGoToError = useEffectEvent((nodeId: NodeId) => handleGoToError(nodeId))
   useEffect(() => {
      if (goToErrorRequest === null || goToErrorRequest.serial === handledGoToErrorSerial.current) return
      handledGoToErrorSerial.current = goToErrorRequest.serial
      runGoToError(goToErrorRequest.nodeId)
   }, [goToErrorRequest])

   // A table's lines changed and the page does not print them yet.
   const selectedTable = selectedId === null ? null : tableAt(typst, selectedId)
   const drawnTable = selectedId === null || lastGoodDocument === null ? null : tableAt(lastGoodDocument, selectedId)
   const tablePage = (selectedId === null ? undefined : regionOf(lastGoodResult?.clickMap ?? [], selectedId, null, selectedCopy))?.page ?? 0
   const linesActivity = selectedTable !== null && drawnTable !== null && !sameTableLines(selectedTable, drawnTable)
      ? t.typstTableLinesCompiling.replace('{page}', String(tablePage + 1))
      : null

   const errorStrip   = result !== null && !isDesktopOnly ? errorStripOf(result, t, typst) : null
   const warningLines = result !== null && !isDesktopOnly && result.warnings.length > 0 ? diagnosticLines(result, 'warning') : null
   // Frames follow the compile the pages come from, so each one sits over the stand-in it was compiled with.
   const quarantine   = quarantineById(lastGoodResult, { document: typst, t })
   const breakMarkers = lastGoodResult === null || mode === 'template' ? [] : pageBreakMarkers(typst, lastGoodResult.clickMap, lastGoodResult.pages)
   // Regions stack in the page's paint order, so the one drawn on top takes the click.
   const stackedRegions = lastGoodResult === null ? [] : stackRegions(lastGoodDocument ?? typst, lastGoodResult.clickMap, selectedId)

   // What a click on a shape's region and the Ctrl+click picker read to find what lies under a point.
   const candidateContext: CandidateContext = { document: typst, drawnDocument: lastGoodDocument, mode, selectedId, showGuides: editing.showGuides }
   function candidatesOf(target: EventTarget | null, clientX: number, clientY: number): ClientCandidates | null {
      return candidatesAtClient(target, clientX, clientY, { ...candidateContext, regions: template.regionsOf(stackedRegions) })
   }

   const selectedNode = operations?.location.node ?? null
   const windowTarget = selectedNode === null ? null : windowTargetOf(selectedNode)
   // Text typed on the page leads with Edit text; any other node with its window (an image's pencil, raw Typst's source).
   const typedField = selectedNode === null ? null : endFieldOf(typst, selectedNode.id, mode)
   const windowNode = windowTarget === null ? undefined : findNode(typst, windowTarget)?.node
   const editAction: ToolbarEditAction | undefined = selectedNode !== null && typedField !== null
      ? { variant: 'text', onEdit: () => editing.startEditing({ nodeId: selectedNode.id, field: typedField, copy: editing.selectedCopy }) }
      : selectedNode !== null && windowTarget !== null && canEditContent(typst, windowTarget, mode)
         ? {
              variant: windowNode?.kind === 'raw' ? 'source' : windowNode?.kind === 'block' && windowNode.type === 'image' ? 'image' : 'edit',
              onEdit:  () => commands.openEditor(selectedNode.id, regionRect(selectedNode.id) ?? new DOMRect()),
           }
         : undefined

   // A placed item moves on the page, so it has no grip and no Move up or down but its Position switch; the toolbar
   // steps aside during a gesture, and rises over a placed item's rotation handle. Page template content seen from
   // content mode has no toolbar: it is filled there, not built.
   const isPlacedSelected = selectedNode?.kind === 'placed'
   const isFlowPlaced = isPlacedSelected && operations?.location.region === 'flow'
   const isPageItem = isPlacedSelected && operations?.location.parent.kind === 'masterRegion'
   const anchorId = selectedNode !== null && isFlowPlaced ? anchorOf(typst, selectedNode.id) : null
   const anchorNode = anchorId === null ? undefined : findNode(typst, anchorId)?.node
   const positionAction: ToolbarPositionAction | undefined = selectedNode === null || (!isFlowPlaced && !isPageItem) ? undefined : {
      isOnPage: isPageItem,
      title:    isPageItem
         ? t.typstPlacedStaysButton
         : t.typstPlacedAnchoredButton.replace('{name}', () => (anchorNode === undefined ? '' : nodeDisplayName(anchorNode, t, 32))),
      onToggle: () => commands.switchPosition(selectedNode.id, isPageItem ? 'flow' : 'page'),
   }
   const lockValue = selectedNode?.kind === 'placed' ? selectedNode.lock ?? 'free' : 'free'
   const lockAction: ToolbarLockAction | undefined = selectedNode === null || !isPageItem || mode !== 'template' ? undefined : {
      isLocked: lockValue !== 'free',
      title:    t.typstTemplateLockButton.replace('{state}', lockLabel(lockValue, t)),
      onCycle:  () => commands.setLock(selectedNode.id, nextLock(lockValue)),
   }
   // An image frame, selected by itself or by its image, offers Fit frame to image, disabled with its reason while
   // it has nothing to do.
   const imageFrame = selectedNode === null ? null : imageFrameHolding(typst, selectedNode.id)
   const fitFrameAction: ToolbarFitFrameAction | undefined = imageFrame === null || !canResize(typst, imageFrame.id, mode) ? undefined : {
      refusal: frameFitRefusalText(imageFrame, t),
      onFit:   () => commands.fitFrame(imageFrame.id),
   }
   // Text typed on the page shows a hairline and nothing else: no toolbar, no handles, no frame to drag.
   const isTyping = editing.textEditing !== null
   const editedField = text.field
   const toolbar: ReactNode = operations !== null && selectedNode !== null && !isTyping && !placed.isActive && !columns.isActive && !template.isFilledSelection && !isLinesMode && !points.isActive
      ? (
         <TypstFloatingToolbar
            onMoveUp={isPlacedSelected ? undefined : () => commands.move(selectedNode.id, 'up')}
            onMoveDown={isPlacedSelected ? undefined : () => commands.move(selectedNode.id, 'down')}
            onDuplicate={() => commands.duplicate(selectedNode.id)}
            onDelete={() => commands.remove(selectedNode.id)}
            edit={editAction}
            position={positionAction}
            lock={lockAction}
            fitFrame={fitFrameAction}
            imageAlign={selectedNode.kind === 'block' && selectedNode.type === 'image' && movableTargetOf(typst, selectedNode.id) === null
               ? { value: sideOfAlign(selectedNode.align) ?? 'center', onChange: align => commands.setImageAlign(selectedNode.id, align) }
               : undefined}
            reorder={isPlacedSelected ? undefined : blockMove}
         />
      )
      : null
   const isPlacedTargetSelected = placed.target !== null && placed.target.id === selectedId
   const toolbarClearance = isPlacedTargetSelected ? ROTATION_HANDLE_CLEARANCE_PX : 0
   // A block carried by its grip travels as the puck: its selection steps aside until its move lands.
   const selectionChrome: SelectionChrome = blockMove.lift !== null ? 'moving' : blockMove.isLanding ? 'landing' : 'shown'
   const liftedNode = blockMove.lift === null ? undefined : findNode(typst, blockMove.lift.nodeId)?.node

   // A table printing a tree is picked in a line: the page rings the cell clicked (or the line); the toolbar, the width
   // handles and the rulers stay on the table whole.
   const { isTreeSelected, isLinePicked: isTreeLinePicked, pageCopy } = treeCell
   const treeChrome = lastGoodResult === null || mode !== 'content'
      ? new Map()
      : treeChromeByPage({
         document:     typst,
         clickMap:     lastGoodResult.clickMap,
         atomBoxes,
         selectedId:   selectionChrome === 'shown' ? selectedId : null,
         selectedCopy,
         column:       treeCell.column,
         isWindowOpen: sampleWindow.request !== null,
      })

   // What the width handles start from; null disables them for a node that is not a leaf, and inside a placed item,
   // whose frame has its own handles.
   const selectedWidth: SelectedWidth | null = selectedNode?.kind === 'block' && movableTargetOf(typst, selectedNode.id) === null && !template.isFilledSelection && !isLinesMode && !isTyping
      ? { percent: selectedNode.blockWidth ?? 100, side: sideOfNode(selectedNode), scalesHeight: FIGURE_TYPES.has(selectedNode.type) }
      : null
   // One undo step on release; the outline the drag ended on stays until the page shows the new width.
   function handleResizeWidth(page: number, percent: number, outline: PageRect): void {
      if (operations === null) return
      const before = typst
      const touched = operations.patchLeaf({ blockWidth: storedWidthPercent(percent) }, 'blockWidth')
      if (touched.length > 0) held.hold(`width:${operations.location.node.id}`, page, { kind: 'outline', box: outline }, before)
   }

   // The rulers: the margins shaded from each page's template in the current document, and the selection's boxes
   // (the frame a placed item is moving to while it moves).
   const shownPages = lastGoodResult?.pages ?? []
   const showsRulers = editing.showRulers && !isDesktopOnly
   const movingFrames = new Map<number, OrientedFrame>()
   if (placed.isActive) {
      shownPages.forEach((_page, pageIndex) => {
         const view = placed.viewOn(pageIndex)
         const frame = view?.outline ?? view?.ring ?? null
         if (frame !== null) movingFrames.set(pageIndex, frame)
      })
   }
   const rulerSelection = rulerSelectionOf({
      selectedId:   selectionChrome === 'shown' ? selectedId : null,
      selectedPage: editing.selectedPage,
      selectedCopy: pageCopy,
      regions:      lastGoodResult?.clickMap ?? [],
      movingFrames,
   })
   const rulerBodies = rulerBodiesOf(shownPages, pageMasters, mode === 'template' ? template.firstTop.draggedMm : null)
   // The position footer's readout, written to the tab's store: the footer follows a drag without App rendering.
   useTypstCanvasReadoutPublisher({
      scrollRef,
      drawnDocument: lastGoodDocument,
      pages:         shownPages,
      regions:       lastGoodResult?.clickMap ?? [],
      pageMasters,
      mode,
      movingFrames,
      zoomPercent:   shownZoomPercent,
      isSettling:    isPageBusy || resultDocument !== typst,
   })

   // The repeats' brackets, copy outlines and linked rings, and the hairline of each repeat printing no copy. The flow
   // is veiled while a page template is open: its repeats show nothing then.
   const noCopy: ReadonlyMap<NodeId, NoCopyReason> = mode === 'content' ? repeatsPrintingNoCopy(typst) : new Map()
   const noCopyIds: ReadonlySet<NodeId> = new Set(noCopy.keys())
   const repeatChrome: ReadonlyMap<number, PageRepeatChrome> = lastGoodResult === null || mode !== 'content'
      ? new Map()
      : repeatChromeByPage(typst, lastGoodResult.clickMap, selectionChrome === 'shown' ? selectedId : null, selectedCopy)
   const tooTall = lastGoodResult === null || mode !== 'content' ? [] : tooTallCopies(typst, lastGoodResult.clickMap)
   // A placed item of a template carried by a gesture, or held until its page lands, moves in every copy: its echoes
   // stand for the other copies, so their linked rings step aside.
   const carriesPlaced = placed.target !== null && (placed.isActive || held.holds(`placed:${placed.target.id}`))

   // Each page's guides, lit where a placed item or the pen snaps to them (those snap lines are not drawn dashed then).
   const pageGuides = shownPages.map((page, pageIndex) => {
      const master = pageMasters[pageIndex] ?? typst.masters[0]
      const guides = shownGuides(typst, guidesOf(master))
      const split = splitLitGuides(placed.viewOn(pageIndex)?.guides ?? [], guides, page, editing.showGuides)
      const penSplit = splitLitGuides(pen.viewOn(pageIndex)?.guides ?? [], guides, page, editing.showGuides)
      const layer = pageGuideLayer({
         document:      typst,
         master,
         page,
         isShown:       editing.showGuides,
         drag:          guideDrag.drag,
         selectedGuide: editing.selectedGuide,
         flashGuide:    guideDrag.flash,
         litIds:        new Set([...split.litIds, ...penSplit.litIds]),
         preview:       editing.newGuidePreview,
      })
      return { layer, dashedSnaps: split.rest, penSnaps: penSplit.rest }
   })

   // How the regions of a drawn page take the pointer and show the selection.
   const refusedId = refusal?.reason.kind === 'item' ? refusal.reason.itemId : null
   const isRingHidden = isTreeLinePicked || points.isActive
   const isVectorRegionId = (regionId: string): boolean => {
      const node = findNode(typst, regionNodeId(typst, regionId))?.node
      return node !== undefined && isVectorImage(typst, node)
   }

   // What a drawn page's element calls: the handlers of the canvas's last render, so an element kept while typing
   // never acts on the document of the render that made it.
   const pageEvents: CanvasPageEvents = {
      selectOnPage,
      // An empty grid cell's region stands for its grid.
      selectRegion: (regionId, pageIndex, copy, point) => selectOnPage(regionNodeId(typst, regionId), pageIndex, copy, point),
      editRegion:   (regionId, pageIndex, anchorRect) => {
         const nodeId = regionNodeId(typst, regionId)
         if (text.takesDoubleClick(nodeId)) return
         if (!template.takeDoubleClick(nodeId, pageIndex) && !points.takeDoubleClick(nodeId, pageIndex)) openEditor(nodeId, anchorRect)
      },
      pressRegion:  (regionId, pageIndex, event, copy) => {
         const nodeId = regionNodeId(typst, regionId)
         if (!points.isActive && nodeId !== editing.textEditing?.nodeId) placed.beginPress(nodeId, pageIndex, event, copy)
      },
      pressText:           (regionId, copy, event) => {
         if (event.type !== 'click') return text.pressText(regionId, copy, event)
         // Offered on its click: a drag that ended here keeps it, and a caret placed now has no later click to take.
         if (placed.takeClick()) return true
         const isPlaced = text.pressText(regionId, copy, event)
         if (isPlaced) text.takeClick()
         return isPlaced
      },
      resizeWidth:         handleResizeWidth,
      goToError:           handleGoToError,
      replacePageBreak:    handleReplacePageBreak,
      retargetContextMenu: canvasMenu.handleContextMenuOn,
      pressGuide:          (masterId, line, event) => guideDrag.beginFromGuide({ masterId, guideId: line.id }, line.axis, event),
      doubleClickGuide:    (masterId, line) => {
         editing.selectGuide({ masterId, guideId: line.id })
         editing.focusGuideField(line.id)
      },
      openGuideMenu:       (masterId, line, event) => canvasMenu.openGuideMenu({ masterId, guideId: line.id }, event),
   }
   // The drawn pages' elements, kept while typing until what a page draws changes.
   const [drawnPageElements] = useState(() => createDrawnPageElements<CanvasPageEvents>())

   // Every other page than the drawn ones is its frame and its image, an element made once per page count.
   const regionsByPage = regionsOnPages(stackedRegions, shownPages.length)
   const frameKeyOf = (pageIndex: number): string => `${documentKey}:${pageIndex}`
   const pageFrameElements = pageFrames.elements(shownPages.length, documentKey, pageIndex => (
      <TypstPageFrame key={frameKeyOf(pageIndex)} pageIndex={pageIndex} frames={pageFrames} docTheme={TYPST_DOCUMENT_LOOK.docTheme} pageLoads={pageLoads} textHosts={textHosts} fieldDocument={documentKey} />
   ))
   const frameFacts: PageFrameFacts[] = shownPages.map((page, pageIndex) => ({
      page,
      masterId:       (pageMasters[pageIndex] ?? typst.masters[0]).id,
      displayWidthPx: zoom.widthOf(page),
      standbyWidthPx: zoom.standbyWidthPx,
   }))
   useLayoutEffect(() => {
      pageFrames.setOnShown(held.noteShown)
      pageFrames.update(frameFacts)
      drawnPageElements.setEvents(pageEvents)
   })

   // Focused has no page template to be in, so choosing it leaves template mode.
   const changeDensity = (level: CatalogDensity): void => {
      if (level === 'focused') editing.leaveTemplate()
      editing.applyView(document => setDensity(document, level))
   }

   return (
      <div className="flex h-full overflow-hidden">
         <div className="flex min-w-0 flex-1 flex-col">
            <TypstCanvasBar
               documentKey={documentKey}
               isTemplate={mode === 'template'}
               onCompile={recompile}
               samples={press !== undefined && press.fields.length > 0
                  ? {
                     entries: press.samples.map(sample => ({
                        id:        sample.id,
                        name:      sample.name,
                        countText: sampleCountLabel(press, sample.json, t),
                     })),
                     activeId:      activeSampleId ?? null,
                     onShow:        pressActions.showSample,
                     onEdit:        activeSampleId === undefined ? null : () => sampleWindow.open(activeSampleId),
                     onNewFromJson: () => void importSample(),
                  }
                  : null}
               isSnapping={snapping}
               onToggleSnap={() => setSnapping(current => !current)}
               density={{ value: densityOf(typst), onChange: changeDensity }}
               zoom={isDesktopOnly ? null : { zoom: editing.zoom, shownPercent: zoom.shownPercent, onCommand: zoom.run }}
               status={isDesktopOnly ? null : { result, hasLastGoodResult: lastGoodResult !== null, isCompileSlow: false, activity: placed.activity ?? columns.activity ?? linesActivity }}
               progress={progress}
            />

            {mode === 'template' && <TypstTemplateBanner pen={editing.pen} onDone={editing.leaveTemplate} />}
            {isLinesMode && <TypstLinesBanner mode={lines} paintOf={paintOf} />}

            <TypstRuledArea
               areaRef={rulerAreaRef}
               showsRulers={showsRulers}
               rulers={(
                  <TypstRulers
                     areaRef={rulerAreaRef}
                     scrollRef={scrollRef}
                     bodies={rulerBodies}
                     pages={shownPages}
                     selection={rulerSelection}
                     zoomPercent={shownZoomPercent}
                     onHide={() => editing.setShowRulers(false)}
                     guides={pageGuides.map(entry => entry.layer)}
                     showGuides={editing.showGuides}
                     onToggleGuides={() => editing.setShowGuides(!editing.showGuides)}
                     onGuidePress={guideDrag.beginFromRuler}
                     onNewGuide={editing.openNewGuide}
                  />
               )}
            >
               <div
                  ref={scrollRef}
                  // Found by the Blocks panel while a card is dragged over the page.
                  data-typst-canvas=""
                  // Its scroll is kept per tab (useTabScrollMemory).
                  data-scroll-memory="typst-page"
                  tabIndex={-1}
                  className="min-h-0 flex-1 overflow-auto bg-canvas px-6 py-8 outline-none"
                  // In the lines mode a click off the table clears the range; only Done, Escape or another selection leave.
                  onClick={() => {
                     if (isLinesMode || (!placed.takeClick() && !columns.takeClick() && !guideDrag.takeClick() && !text.takeClick())) clickEmpty()
                  }}
                  onContextMenu={canvasMenu.handleContextMenu}
                  onKeyDown={handleKeyDown}
                  {...picker.handlers}
               >
                  <TypstTextInput store={text.store} field={text.field} inputRef={text.inputRef} canvasRef={scrollRef} documentKey={documentKey} echo={echo} takeText={format.takeText} />
                  {!isDesktopOnly && <TypstStyleOutlines document={typst} regions={lastGoodResult?.clickMap ?? NO_REGIONS} hosts={textHosts} isFlowVeiled={mode === 'template'} />}
                  {editedField !== null && !isDesktopOnly && (
                     <>
                        <TypstTextSelection store={text.store} field={editedField} hosts={textHosts} />
                        <TypstCaret store={text.store} field={editedField} hosts={textHosts} echo={echo} />
                        <TypstPendingChip store={text.store} field={editedField} hosts={textHosts} echo={echo} progress={progress} />
                        <TypstKindLabel
                           store={text.store}
                           field={editedField}
                           hosts={textHosts}
                           regions={lastGoodResult?.clickMap ?? NO_REGIONS}
                           onSelectBlock={editing.stopEditing}
                           onTurnInto={turnTypedInto}
                        />
                        <TypstFormatBar
                           store={text.store}
                           field={editedField}
                           hosts={textHosts}
                           hasFields={chips?.hasFields === true}
                           onToggleMark={format.toggleMark}
                           onColor={format.setColor}
                           onLink={format.openLinkEditor}
                           onInsertField={format.openPicker}
                        />
                        <TypstLinkEditor store={text.store} field={editedField} hosts={textHosts} onApply={format.applyLink} onRemove={format.removeLink} onCancel={format.closeLinkEditor} />
                        <TypstPagePicker store={text.store} format={format} />
                     </>
                  )}
                  {isDesktopOnly ? (
                     <EmptyNote icon={<ScanEye size={20} className="text-muted" />} text={t.typstPreviewDesktopOnly} />
                  ) : lastGoodResult !== null && lastGoodResult.pages.length > 0 ? (
                     // Pages and click-map come from the newest good compile (one that quarantined nodes included),
                     // so a failed one never blanks the canvas; its errors sit in a strip above the pages.
                     // A page wider than the pane widens the column, so it scrolls sideways instead of being cut on its left.
                     <div className="flex flex-col items-center gap-8" style={{ minWidth: zoom.columnMinWidth }}>
                        {(errorStrip !== null || warningLines !== null) && (
                           <div className="flex w-full max-w-[760px] flex-col gap-2">
                              {errorStrip !== null && <TypstDiagnosticsStrip tone="error" title={errorStrip.title} lines={errorStrip.lines} onGoToError={handleGoToError} onReplacePageBreak={handleReplacePageBreak} />}
                              {warningLines !== null && <TypstDiagnosticsStrip tone="warning" title={t.typstPreviewWarnings} lines={warningLines} />}
                           </div>
                        )}
                        {lastGoodResult.pages.map((page, pageIndex) => {
                           // A page far from view is its frame alone, the element made once per page count, so it does
                           // not render with the canvas.
                           if (!drawnPages.has(pageIndex)) return pageFrameElements[pageIndex]
                           const pageMaster = pageMasters[pageIndex] ?? typst.masters[0]
                           const pageRegions = regionsByPage[pageIndex] ?? NO_REGIONS_ON_PAGE
                           const { layer: guideLayer, dashedSnaps, penSnaps } = pageGuides[pageIndex]
                           const regions = template.regionsOf(pageRegions)
                           const placedView = points.isActive || isTyping ? null : placed.viewOn(pageIndex)
                           const columnView = columns.viewOn(pageIndex)
                           const linesView = lines.viewOn(pageIndex)
                           const penView = pen.isActive ? pen.viewOn(pageIndex) : null
                           const pointsView = !pen.isActive && points.isActive ? points.viewOn(pageIndex) : null
                           const bracket = isTreeSelected ? null : repeatBracketOnPage(typst, atomBoxes, lastGoodResult.clickMap, pageIndex, selectedId)
                           const cellBox = selectionChrome === 'shown' ? selectedCellBox(typst, selectedId, pageRegions, selectedCopy) : null
                           const isTemplateCell = findNode(typst, selectedId ?? '')?.region !== 'flow'
                           // The flow is veiled while its page template is open: only the template's empty nodes say so.
                           const emptyMarks = emptyNodeMarks(typst, lastGoodResult.clickMap, pageIndex).filter(mark => mode === 'content' || findNode(typst, regionNodeId(typst, mark.nodeId))?.region !== 'flow')
                           // View > Highlight data fields hides the underline for a clean proof; the repeat bracket is
                           // selection chrome and stays.
                           const dataMarks = editing.highlightDataFields ? pageDataMarks(typst, atomBoxes, pageIndex) : []
                           const bracketLabel = bracket === null ? '' : `${bracket.array} (${chips?.itemCount(bracket.array) ?? 0})`
                           const pageRepeatChrome = repeatChromeOn(repeatChrome, pageIndex)
                           const pageTreeChrome = treeChromeOn(treeChrome, pageIndex)
                           const subTargetMarks = canvasMenu.subTargetMarksOn(pageIndex)
                           const heldMarks = held.shapesOn(pageIndex)
                           const pageBreaks = breakMarkers.filter(marker => marker.page === pageIndex)
                           const isFullGuides = editing.templateMode === guideLayer.masterId
                           const toolbarClearanceBelow = isPlacedTargetSelected ? FRAME_HANDLE_CLEARANCE_PX : 0
                           // What the page's chrome draws from, beside the documents: typing changes their text, which
                           // nothing over the page prints, so while typing the page keeps its element until these change.
                           const facts = {
                              documentKey, master: pageMaster, widthPt: page.widthPt, heightPt: page.heightPt, regions,
                              tones:         regions.map(region => template.toneOf(region.id)),
                              textRegions:   regions.map(region => text.isTextRegion(region.id)),
                              vectorRegions: regions.map(region => isVectorRegionId(region.id)),
                              refusedId, selectionChrome, guideLayer, isFullGuides, pageBreaks, selectedId, pageCopy, isRingHidden, isTyping,
                              previewId: editing.previewRingId, mode, showGuides: editing.showGuides, toolbar, toolbarClearance,
                              toolbarClearanceBelow, selectedWidth, snapping, refusal, draggedMm: template.firstTop.draggedMm,
                              templateMasterId: template.templateMasterId, placedView, dashedSnaps, columnView, linesView,
                              linesTool: lines.tool, textColor, penView, penSnaps, pointsView, heldMarks, quarantine, bracket, cellBox,
                              isTemplateCell, hasDrawnDocument: lastGoodDocument !== null, emptyMarks,
                              pageAtomBoxes:  atomBoxes.filter(box => box.page === pageIndex),
                              pageRangeBoxes: (lastGoodResult.rangeBoxes ?? []).filter(box => box.page === pageIndex),
                              noCopy, pageRepeatChrome, ringPulse, carriesPlaced, tooTall, pageTreeChrome, dataMarks, bracketLabel,
                              subTargetMarks, t, chips,
                           }
                           return drawnPageElements.elementOf(pageIndex, facts, isTyping, () => (
                              <TypstPageFrame key={frameKeyOf(pageIndex)} pageIndex={pageIndex} frames={pageFrames} docTheme={TYPST_DOCUMENT_LOOK.docTheme} pageLoads={pageLoads} textHosts={textHosts} fieldDocument={documentKey}>
                              {frameScale => (
                              <TypstCanvasPage
                                 pageIndex={pageIndex}
                                 masterId={pageMaster.id}
                                 page={page}
                                 scale={frameScale}
                                 regions={regions}
                                 toneOf={template.toneOf}
                                 refusedId={refusedId}
                                 selectionChrome={selectionChrome}
                                 pageFill={documentColors.pageFill}
                                 guides={{
                                    layer:         guideLayer,
                                    isFull:        isFullGuides,
                                    onPress:       (line, event) => drawnPageElements.events().pressGuide(guideLayer.masterId, line, event),
                                    onDoubleClick: line => drawnPageElements.events().doubleClickGuide(guideLayer.masterId, line),
                                    onContextMenu: (line, event) => drawnPageElements.events().openGuideMenu(guideLayer.masterId, line, event),
                                 }}
                                 breakMarkers={pageBreaks}
                                 selectedId={selectedId}
                                 selectedCopy={pageCopy}
                                 isRingHidden={isRingHidden}
                                 isTyping={isTyping}
                                 onTextPress={(regionId, copy, event) => drawnPageElements.events().pressText(regionId, copy, event)}
                                 isTextRegion={text.isTextRegion}
                                 previewId={editing.previewRingId}
                                 candidates={candidateContext}
                                 onRetargetedContextMenu={(target, event) => drawnPageElements.events().retargetContextMenu(target, event)}
                                 onSelect={(regionId, copy, point) => drawnPageElements.events().selectRegion(regionId, pageIndex, copy, point)}
                                 onEdit={(regionId, anchorRect) => drawnPageElements.events().editRegion(regionId, pageIndex, anchorRect)}
                                 underlay={mode === 'template'
                                    ? scale => (
                                       <TypstTemplateVeil
                                          rect={veilRect(pageMaster, pageIndex, page, template.firstTop.draggedMm)}
                                          scale={scale}
                                          title={t.typstTemplateVeilTitle}
                                          onLeave={editing.leaveTemplate}
                                       />
                                    )
                                    : undefined}
                                 onRegionPointerDown={(regionId, event, copy) => drawnPageElements.events().pressRegion(regionId, pageIndex, event, copy)}
                                 toolbar={toolbar}
                                 toolbarClearance={toolbarClearance}
                                 toolbarClearanceBelow={toolbarClearanceBelow}
                                 selectedWidth={selectedWidth}
                                 onResizeWidth={(percent, outline) => drawnPageElements.events().resizeWidth(pageIndex, percent, outline)}
                                 snapping={snapping}
                                 placedChrome={scale => placedView === null ? null : (
                                    <TypstPlacedChrome
                                       view={{ ...placedView, guides: dashedSnaps }}
                                       scale={scale}
                                       pageWidthPt={page.widthPt}
                                       pageHeightPt={page.heightPt}
                                       rotateTitle={t.typstPlacedRotateHandle}
                                       onResizeStart={placed.beginResize}
                                       onRotateStart={placed.beginRotate}
                                       onLineEndStart={placed.beginLineEnd}
                                       onHandleReset={placed.resetAxis}
                                    />
                                 )}
                                 columnChrome={scale => columnView === null ? null : (
                                    <TypstColumnDividers
                                       view={columnView}
                                       scale={scale}
                                       dividerTitle={columnView.kind === 'grid' ? t.typstGridDividerTitle : t.typstTableDividerTitle}
                                       unresolvedHint={t.typstColumnUnresolved}
                                       onDragStart={(index, event) => columns.beginDrag(index, pageIndex, event)}
                                       onReset={columns.resetDivider}
                                    />
                                 )}
                                 linesChrome={scale => linesView === null ? null : (
                                    <TypstTableLinesChrome
                                       view={linesView}
                                       scale={scale}
                                       pageWidthPt={page.widthPt}
                                       pageHeightPt={page.heightPt}
                                       tool={lines.tool}
                                       paintOf={paintOf}
                                       onPointerDown={event => lines.onPointerDown(pageIndex, event)}
                                       onPointerMove={event => lines.onPointerMove(pageIndex, event)}
                                       onPointerLeave={lines.onPointerLeave}
                                       onContextMenu={event => lines.onContextMenu(pageIndex, event)}
                                    />
                                 )}
                                 penChrome={pen.isActive
                                    ? scale => (
                                       <TypstPenOverlay
                                          view={penView}
                                          scale={scale}
                                          pageWidthPt={page.widthPt}
                                          pageHeightPt={page.heightPt}
                                          snaps={penSnaps}
                                          onPointerDown={event => pen.press(pageIndex, event)}
                                          onPointerMove={event => pen.hover(pageIndex, event)}
                                          onPointerLeave={() => pen.leave(pageIndex)}
                                          onDoubleClick={pen.end}
                                       />
                                    )
                                    : points.isActive
                                       ? scale => pointsView === null ? null : (
                                          <TypstPathPointChrome
                                             view={pointsView}
                                             scale={scale}
                                             pageWidthPt={page.widthPt}
                                             pageHeightPt={page.heightPt}
                                             onPointDown={points.pressPoint}
                                             onHandleDown={points.pressHandle}
                                             onSegmentDown={points.pressSegment}
                                             onSegmentMove={points.hoverSegment}
                                             onSegmentLeave={points.leaveSegment}
                                          />
                                       )
                                       : undefined}
                                 isVectorRegion={isVectorRegionId}
                                 heldMarks={heldMarks}
                                 quarantine={quarantine}
                                 onGoToError={nodeId => drawnPageElements.events().goToError(nodeId)}
                                 onReplacePageBreak={nodeId => drawnPageElements.events().replacePageBreak(nodeId)}
                                 overlay={(scale, hoveredId) => (
                                    <>
                                       {cellBox !== null && (
                                          <TypstCellOutline box={cellBox} scale={scale} isTemplate={isTemplateCell} />
                                       )}
                                       {lastGoodDocument !== null && (
                                          <TypstTemplatePageChrome
                                             pageIndex={pageIndex}
                                             page={page}
                                             scale={scale}
                                             master={pageMaster}
                                             regions={pageRegions}
                                             drawnDocument={lastGoodDocument}
                                             hoveredId={hoveredId}
                                             template={template}
                                          />
                                       )}
                                       <TypstEmptyNodeMarks
                                          marks={emptyMarks}
                                          scale={scale}
                                          pageWidthPt={page.widthPt}
                                          pageHeightPt={page.heightPt}
                                       />
                                       <TypstRuleChrome
                                          page={pageIndex}
                                          scale={scale}
                                          clickMap={lastGoodResult.clickMap}
                                          atomBoxes={atomBoxes}
                                          rangeBoxes={lastGoodResult.rangeBoxes ?? []}
                                          selectedId={selectedId}
                                          hoveredId={hoveredId}
                                          noCopyIds={noCopyIds}
                                       />
                                       {mode === 'content' && (
                                          <TypstRepeatChrome
                                             page={pageIndex}
                                             scale={scale}
                                             pageHeightPt={page.heightPt}
                                             contentArea={contentAreaOfPage(pageMaster, pageIndex, page)}
                                             clickMap={lastGoodResult.clickMap}
                                             chrome={pageRepeatChrome}
                                             noCopy={noCopy}
                                             tagOf={holderId => groupTagText(typst, holderId, t)}
                                             pulse={ringPulse}
                                             showsLinked={!carriesPlaced}
                                             tooTall={tooTall}
                                             onSelect={holderId => drawnPageElements.events().selectOnPage(holderId, pageIndex, null)}
                                             onChooseArray={arrayMenu.open}
                                          />
                                       )}
                                       {mode === 'content' && (
                                          <TypstTreeChrome scale={scale} pageWidthPt={page.widthPt} chrome={pageTreeChrome} pulse={ringPulse} />
                                       )}
                                       <TypstDataMarks
                                          marks={dataMarks}
                                          titleOf={markTitle}
                                          bracket={bracket}
                                          bracketLabel={bracketLabel}
                                          scale={scale}
                                          selectedId={selectedId}
                                          onSelect={(nodeId, copy, point) => drawnPageElements.events().selectOnPage(nodeId, pageIndex, copy, point)}
                                       />
                                       <TypstMenuTargetMarks marks={subTargetMarks} scale={scale} />
                                    </>
                                 )}
                              />
                              )}
                              </TypstPageFrame>
                           ))
                        })}
                     </div>
                  ) : errorStrip !== null ? (
                     <div className="flex flex-col gap-2">
                        <TypstDiagnosticsStrip tone="error" title={errorStrip.title} lines={errorStrip.lines} onGoToError={handleGoToError} onReplacePageBreak={handleReplacePageBreak} />
                     </div>
                  ) : (
                     <EmptyNote icon={<ScanEye size={20} className="text-muted" />} text={t.typstPreviewEmpty} />
                  )}
               </div>
            </TypstRuledArea>
         </div>

         {guideDrag.drag !== null && <TypstGuideDragLabels drag={guideDrag.drag} />}
         <TypstCanvasMenus canvasMenu={canvasMenu} zoomPercent={shownZoomPercent} onAddGuide={guideDrag.addAt} />
         {picker.request !== null && <TypstSelectionPicker request={picker.request} onPick={picker.pick} onRing={picker.ring} onClose={picker.close} />}
         {arrayMenu.menu !== null && (
            <TypstRepeatArrayMenu repeatId={arrayMenu.menu.repeatId} position={{ x: arrayMenu.menu.x, y: arrayMenu.menu.y }} onClose={arrayMenu.close} />
         )}
         {/* Where the block held by its grip lands: a line in the flow, a cell outlined around its line, or a filled body. */}
         {blockMove.drop !== null && <TypstPageMark look={dropMarkLook(blockMove.drop)} position="fixed" />}
         {blockMove.lift !== null && liftedNode !== undefined && (
            <TypstBlockPuck label={nodePuckLabel(liftedNode, t)} isShown startX={blockMove.lift.x} startY={blockMove.lift.y} />
         )}
      </div>
   )
}

interface EmptyNoteProps {
   icon: ReactNode
   text: string
}

function EmptyNote({ icon, text }: EmptyNoteProps) {
   return (
      <div className="mt-1 flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-3 py-6 text-center">
         {icon}
         <span className="text-xs font-medium text-muted">{text}</span>
      </div>
   )
}
