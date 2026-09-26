// -- React Imports --
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { PointerEvent, ReactNode } from 'react'

// -- Icon Imports --
import { RefreshCw, ScanEye } from 'lucide-react'

// -- Type Imports --
import type { DocMeta } from '../types'
import type { NodeId, ParentRef } from '../lib/typst/model/types'

// -- Lib / Context / Hook Imports --
import { NOT_TAURI_SENTINEL } from '../lib/typst/compilePreview'
import { diagnosticLines, errorStripOf, quarantineById } from '../lib/typst/blockDiagnostics'
import { createPageLoadScheduler } from '../lib/typst/pageLoadScheduler'
import { findNode } from '../lib/typst/model/nodeIndex'
import { mastersOfPages, pageBreakMarkers } from '../lib/typst/pageBreakMarkers'
import { scrollToCenterWithin } from '../lib/treeNavigation'
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstCompile } from '../hooks/useTypstCompile'
import { useTypstNodeOperations, type NodeOperations } from '../hooks/useTypstNodeOperations'
import { useTypstDeleteKey } from '../hooks/useTypstDeleteKey'
import { usePressActions } from '../hooks/usePressActions'
import { useSampleWindow } from '../contexts/SampleWindowContext'
import { useToast } from '../contexts/ToastContext'
import { itemCountLabel } from '../lib/typst/press/dataLabels'
import { countedArrayOf, itemCountAt } from '../lib/typst/press/sampleValues'
import { pageDataMarks, repeatBracketOnPage, type DataMark } from '../lib/typst/press/pageDataMarks'
import { emptyNodeMarks } from '../lib/typst/emptyNodeMarks'
import { useFieldChips } from '../contexts/FieldChipContext'

// -- Component Imports --
import { TypstCanvasPage } from '../molecules/TypstCanvasPage'
import { TypstCompileStatus } from '../molecules/TypstCompileStatus'
import { TypstDiagnosticsStrip } from '../molecules/TypstDiagnosticsStrip'
import { TypstFloatingToolbar, type ToolbarEditAction } from '../molecules/TypstFloatingToolbar'
import { SampleSetSwitcher } from '../molecules/SampleSetSwitcher'
import { TypstDataMarks } from '../molecules/TypstDataMarks'
import { TypstRuleChrome } from '../molecules/TypstRuleChrome'
import { TypstEmptyNodeMarks } from '../molecules/TypstEmptyNodeMarks'

// #########
// # TYPES #
// #########

interface TypstCanvasEditorProps {
   /** The open tab's key, so compiled pages stay with the document they came from. */
   documentKey: string
   meta:        DocMeta
   docTheme:    'light' | 'dark'
   docAccent:   string
}

/** A candidate drop position while reordering: a sibling of the dragged node and its on-screen vertical
 *  extent, in viewport coordinates captured at drag start. */
interface DropTarget {
   nodeId:     NodeId
   midY:       number
   rectTop:    number
   rectBottom: number
}

/** An in-progress reorder: the dragged node, its parent list, the drop candidates, the canvas column's
 *  horizontal extent (for the drop line), the live indicator y, and the resolved landing spot (the sibling
 *  it lands before, null for the end of the list). */
interface ReorderDrag {
   nodeId:      NodeId
   parent:      ParentRef
   targets:     DropTarget[]
   canvasLeft:  number
   canvasWidth: number
   indicatorY:  number | null
   drop:        { beforeId: NodeId | null } | null
}

// #############
// # COMPONENT #
// #############

/** The Typst page: the authoring surface of a Typst document, where the compiled render itself is the editing
 *  surface. Selecting a node on the page (top-level or inside a grid cell) draws a selection ring, floats a
 *  contextual toolbar above it and fills the Block panel; double-click or the toolbar's edit button opens the
 *  node's editor window. A node revealed from a panel scrolls into view, once its region exists. Every edit is
 *  a node operation through the one commit path. Native-only: off-desktop the compiler is absent and a
 *  desktop-only note stands in. */
export function TypstCanvasEditor({ documentKey, meta, docTheme, docAccent }: TypstCanvasEditorProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const { document: typst, selectedId } = editing
   const { result, lastGoodResult, isCompileSlow, recompile } = useTypstCompile(
      documentKey,
      { kind: 'typst', document: typst, title: meta.title, docTheme, docAccent },
   )
   const operations = useTypstNodeOperations(selectedId)
   const pressActions = usePressActions()
   const sampleWindow = useSampleWindow()
   const { showToast } = useToast()
   const press = typst.press
   const countedArray = countedArrayOf(press?.fields ?? [])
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

   // The scrolling canvas column (for the reorder drop line's horizontal extent) and the active reorder.
   const scrollRef = useRef<HTMLDivElement>(null)
   const [reorder, setReorder] = useState<ReorderDrag | null>(null)

   // The canvas column holds focus while a node is selected on the page, so Delete reaches its key handler: a
   // click on a region button does not focus it on every platform, and the button goes away with its node.
   function selectOnPage(nodeId: NodeId): void {
      scrollRef.current?.focus({ preventScroll: true })
      editing.select(nodeId)
   }
   const handleDeleteKey = useTypstDeleteKey(editing.select)

   // Which page images load now and which wait for idle, measured against the scrolling column.
   const [pageLoads] = useState(createPageLoadScheduler)
   useEffect(() => {
      const scroller = scrollRef.current
      if (scroller === null) return
      pageLoads.attach(scroller)
      return () => pageLoads.detach()
   }, [pageLoads])

   // Bring a node revealed from a panel into view. A node inserted a moment ago has no region until its compile
   // lands, so the request stays pending until then, and lapses once another node is selected.
   const { revealRequest } = editing
   const handledRevealSerial = useRef(0)
   useEffect(() => {
      if (revealRequest === null || revealRequest.serial === handledRevealSerial.current) return
      if (revealRequest.nodeId !== selectedId) return
      const scroller = scrollRef.current
      const id = CSS.escape(revealRequest.nodeId)
      const region = scroller?.querySelector(`[data-region-id="${id}"], [data-break-marker-id="${id}"]`) ?? null
      if (scroller === null || region === null) return
      handledRevealSerial.current = revealRequest.serial
      scrollToCenterWithin(scroller, region)
   }, [revealRequest, selectedId, lastGoodResult])

   /** Opens a node's editor window beside `anchorRect`, for a node that has one. */
   function openEditor(nodeId: NodeId, anchorRect: DOMRect, focusLine: number | null = null): void {
      const node = findNode(typst, nodeId)?.node
      if (node === undefined || (node.kind !== 'block' && node.kind !== 'raw')) return
      editing.openEditor({ nodeId, anchorRect, focusLine })
   }

   function regionRect(nodeId: NodeId): DOMRect | null {
      return scrollRef.current?.querySelector(`[data-region-id="${nodeId}"]`)?.getBoundingClientRect() ?? null
   }

   // A node missing from the last good render (added since) has no region, so its window opens at the
   // canvas corner instead of beside it.
   function handleGoToError(nodeId: NodeId): void {
      const scroller = scrollRef.current
      const region   = scroller?.querySelector(`[data-region-id="${nodeId}"]`) ?? null
      editing.select(nodeId)
      if (scroller && region !== null) scrollToCenterWithin(scroller, region)
      const anchor = region?.getBoundingClientRect() ?? scroller?.getBoundingClientRect() ?? new DOMRect()
      openEditor(nodeId, anchor, quarantineById(lastGoodResult).get(nodeId)?.blockLine ?? null)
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

   // Drag-to-reorder from the toolbar grip: snapshot the siblings' on-screen positions at grab time, track a
   // drop line between them as the pointer moves, and move once on release (the render recompiles then, not
   // per frame). A node moves within its own list: the flow, a cell, or a body.
   function beginReorder(event: PointerEvent): void {
      if (operations === null) return
      event.stopPropagation()
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      const canvas = scrollRef.current?.getBoundingClientRect()
      setReorder({
         nodeId:      operations.location.node.id,
         parent:      operations.location.parent,
         targets:     buildDropTargets(operations),
         canvasLeft:  canvas?.left ?? 0,
         canvasWidth: canvas?.width ?? 0,
         indicatorY:  null,
         drop:        null,
      })
   }

   function moveReorder(event: PointerEvent): void {
      const pointerY = event.clientY
      setReorder(current => {
         if (current === null) return current
         const index = current.targets.findIndex(target => pointerY < target.midY)
         if (index === -1) {
            const last = current.targets[current.targets.length - 1]
            return { ...current, indicatorY: last?.rectBottom ?? null, drop: last ? { beforeId: null } : null }
         }
         const target = current.targets[index]
         return { ...current, indicatorY: target.rectTop, drop: { beforeId: target.nodeId } }
      })
   }

   function endReorder(event: PointerEvent): void {
      event.currentTarget.releasePointerCapture?.(event.pointerId)
      if (reorder !== null && reorder.drop !== null && operations !== null) {
         const remaining = operations.siblings.filter(sibling => sibling.id !== reorder.nodeId)
         const beforeIndex = reorder.drop.beforeId === null ? -1 : remaining.findIndex(sibling => sibling.id === reorder.drop?.beforeId)
         operations.moveTo(reorder.parent, beforeIndex === -1 ? remaining.length : beforeIndex)
      }
      setReorder(null)
   }

   const isDesktopOnly = result !== null && result.errors.length === 1 && result.errors[0] === NOT_TAURI_SENTINEL
   const errorStrip   = result !== null && !isDesktopOnly ? errorStripOf(result, t) : null
   const warningLines = result !== null && !isDesktopOnly && result.warnings.length > 0 ? diagnosticLines(result, 'warning') : null
   // Frames follow the compile the pages come from, so each one sits over the stand-in it was compiled with.
   const quarantine   = quarantineById(lastGoodResult)
   const breakMarkers = lastGoodResult === null ? [] : pageBreakMarkers(typst, lastGoodResult.clickMap, lastGoodResult.pages)
   const pageMasters  = lastGoodResult === null ? [] : mastersOfPages(typst, lastGoodResult.clickMap, lastGoodResult.pages)

   const selectedNode = operations?.location.node ?? null
   const editAction: ToolbarEditAction | undefined = selectedNode !== null && (selectedNode.kind === 'block' || selectedNode.kind === 'raw')
      ? {
           variant: selectedNode.kind === 'raw' ? 'source' : 'edit',
           onEdit:  () => openEditor(selectedNode.id, regionRect(selectedNode.id) ?? new DOMRect()),
        }
      : undefined

   const toolbar: ReactNode = operations !== null && selectedNode !== null
      ? (
         <TypstFloatingToolbar
            onMoveUp={operations.moveUp}
            onMoveDown={operations.moveDown}
            onDuplicate={operations.duplicate}
            onDelete={operations.remove}
            edit={editAction}
            imageAlign={selectedNode.kind === 'block' && selectedNode.type === 'image'
               ? { value: selectedNode.align ?? 'center', onChange: align => operations.patchLeaf({ align }, 'align') }
               : undefined}
            reorder={{ onPointerDown: beginReorder, onPointerMove: moveReorder, onPointerUp: endReorder }}
         />
      )
      : null

   // Width the resize handles start from, and where they commit to; null disables them for a node that is not
   // a leaf.
   const selectedWidthPct = selectedNode?.kind === 'block' ? (selectedNode.blockWidth ?? 100) : null
   function handleResizeWidth(percent: number): void {
      operations?.patchLeaf({ blockWidth: percent >= 100 ? undefined : percent }, 'blockWidth')
   }

   return (
      <div className="flex h-full overflow-hidden">
         <div className="flex min-w-0 flex-1 flex-col">
            <div className="shrink-0 flex items-center justify-between gap-2 border-b border-border px-2 py-1.5">
               <button
                  type="button"
                  onClick={recompile}
                  className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs font-medium text-muted transition-colors hover:bg-accent/8 hover:text-accent cursor-pointer"
               >
                  <RefreshCw size={13} />
                  {t.typstPreviewCompile}
               </button>
               <div className="flex min-w-0 items-center gap-2">
                  {press !== undefined && press.fields.length > 0 && (
                     <SampleSetSwitcher
                        samples={press.samples.map(sample => ({
                           id:        sample.id,
                           name:      sample.name,
                           countText: countedArray === null ? '' : itemCountLabel(itemCountAt(sample.json, countedArray), t),
                        }))}
                        activeId={press.activeSample ?? null}
                        onShow={pressActions.showSample}
                        onEdit={() => { if (press.activeSample !== undefined) sampleWindow.open(press.activeSample) }}
                        onNewFromJson={() => void importSample()}
                     />
                  )}
                  {!isDesktopOnly && (
                     <TypstCompileStatus result={result} hasLastGoodResult={lastGoodResult !== null} isCompileSlow={isCompileSlow} />
                  )}
               </div>
            </div>

            <div
               ref={scrollRef}
               // Found by the Blocks panel while a card is dragged over the page.
               data-typst-canvas=""
               tabIndex={-1}
               className="min-h-0 flex-1 overflow-y-auto bg-canvas px-6 py-8 outline-none"
               onClick={() => editing.select(null)}
               onKeyDown={handleDeleteKey}
            >
               {isDesktopOnly ? (
                  <EmptyNote icon={<ScanEye size={20} className="text-accent/35" />} text={t.typstPreviewDesktopOnly} />
               ) : lastGoodResult !== null && lastGoodResult.pages.length > 0 ? (
                  // Pages and click-map come from the newest good compile (one that quarantined nodes included),
                  // so a failed one never blanks the canvas; its errors sit in a strip above the pages.
                  <div className="flex flex-col items-center gap-8">
                     {(errorStrip !== null || warningLines !== null) && (
                        <div className="flex w-full max-w-[760px] flex-col gap-2">
                           {errorStrip !== null && <TypstDiagnosticsStrip tone="error" title={errorStrip.title} lines={errorStrip.lines} onGoToError={handleGoToError} />}
                           {warningLines !== null && <TypstDiagnosticsStrip tone="warning" title={t.typstPreviewWarnings} lines={warningLines} />}
                        </div>
                     )}
                     {lastGoodResult.pages.map((page, pageIndex) => (
                        <TypstCanvasPage
                           key={`${documentKey}:${pageIndex}`}
                           pageIndex={pageIndex}
                           masterId={(pageMasters[pageIndex] ?? typst.masters[0]).id}
                           page={page}
                           docTheme={docTheme}
                           pageLoads={pageLoads}
                           regions={lastGoodResult.clickMap.filter(region => region.page === pageIndex)}
                           breakMarkers={breakMarkers.filter(marker => marker.page === pageIndex)}
                           selectedId={selectedId}
                           onSelect={selectOnPage}
                           onEdit={openEditor}
                           toolbar={toolbar}
                           selectedWidthPct={selectedWidthPct}
                           onResizeWidth={handleResizeWidth}
                           quarantine={quarantine}
                           onGoToError={handleGoToError}
                           overlay={(scale, hoveredId) => {
                              const bracket = repeatBracketOnPage(typst, atomBoxes, lastGoodResult.clickMap, pageIndex, selectedId)
                              return (
                                 <>
                                    <TypstEmptyNodeMarks marks={emptyNodeMarks(typst, lastGoodResult.clickMap, pageIndex)} scale={scale} />
                                    <TypstRuleChrome
                                       page={pageIndex}
                                       scale={scale}
                                       clickMap={lastGoodResult.clickMap}
                                       atomBoxes={atomBoxes}
                                       rangeBoxes={lastGoodResult.rangeBoxes ?? []}
                                       selectedId={selectedId}
                                       hoveredId={hoveredId}
                                    />
                                    <TypstDataMarks
                                       // View > Highlight data fields hides the underline for a clean proof; the repeat bracket
                                       // is selection chrome and stays.
                                       marks={editing.highlightDataFields ? pageDataMarks(typst, atomBoxes, pageIndex) : []}
                                       titleOf={markTitle}
                                       bracket={bracket}
                                       bracketLabel={bracket === null ? '' : `${bracket.array} (${chips?.itemCount(bracket.array) ?? 0})`}
                                       scale={scale}
                                       selectedId={selectedId}
                                       onSelect={selectOnPage}
                                    />
                                 </>
                              )
                           }}
                        />
                     ))}
                  </div>
               ) : errorStrip !== null ? (
                  <div className="flex flex-col gap-2">
                     <TypstDiagnosticsStrip tone="error" title={errorStrip.title} lines={errorStrip.lines} onGoToError={handleGoToError} />
                  </div>
               ) : (
                  <EmptyNote icon={<ScanEye size={20} className="text-accent/35" />} text={t.typstPreviewEmpty} />
               )}
            </div>
         </div>

         {/* Reorder drop line, spanning the canvas column at the landing gap (viewport coordinates). */}
         {reorder !== null && reorder.indicatorY !== null && (
            <div
               className="pointer-events-none fixed z-50 h-0.5 bg-accent"
               style={{ top: reorder.indicatorY, left: reorder.canvasLeft, width: reorder.canvasWidth }}
            >
               <span className="absolute left-0 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent" />
            </div>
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
      <div className="mt-1 flex flex-col items-center gap-2 rounded-lg border border-dashed border-accent/25 bg-accent/[0.03] px-3 py-6 text-center">
         {icon}
         <span className="text-xs font-medium text-muted/60">{text}</span>
      </div>
   )
}

// ###########
// # HELPERS #
// ###########

/** The reorder drop candidates: every sibling of the dragged node, paired with its on-screen rect read from
 *  its region overlay in the DOM. A sibling that draws nothing has no region and is skipped. Viewport
 *  coordinates, captured once at drag start (the render does not change mid-drag). */
function buildDropTargets(operations: NodeOperations): DropTarget[] {
   const draggedId = operations.location.node.id
   const targets: DropTarget[] = []
   for (const sibling of operations.siblings) {
      if (sibling.id === draggedId) continue
      const element = document.querySelector(`[data-region-id="${sibling.id}"]`)
      if (element === null) continue
      const rect = element.getBoundingClientRect()
      targets.push({ nodeId: sibling.id, midY: rect.top + rect.height / 2, rectTop: rect.top, rectBottom: rect.bottom })
   }
   return targets
}
