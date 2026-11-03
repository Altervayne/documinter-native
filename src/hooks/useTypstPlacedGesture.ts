/*
 * Moving, resizing, turning and nudging a placed item on the Typst page. A press on the item (or on anything in
 * it) becomes a move past a few pixels; the handles resize and turn it. While a gesture runs nothing compiles: the
 * item's own pixels, lifted off the page when it was selected, follow the pointer over the page drawn without it,
 * with its frame's ring (the ring alone, the item staying drawn in place, when the lift is not there), snapped to
 * the boxes around it. The release commits once, and the item's pixels stay where they were released until the
 * page carrying the edit is on screen. Escape cancels, and an undo during a gesture ends it. Boxes and pixels are
 * taken when the gesture starts, so a compile landing in between moves nothing under the pointer. The page
 * template's guides join the boxes a move or a resize snaps to. A line's ends are dragged by their own gesture
 * (useTypstLineEndGesture), drawn through the same chrome.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Hook Imports --
import { useLengthFormat } from './useLengthFormat'
import { useTypstLineEndGesture } from './useTypstLineEndGesture'

// -- Type Imports --
import type { ClickRegion, OrientedFrame, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { TypstHeldMarks } from './useTypstHeldMarks'
import type { HeldMarkShape } from '../lib/typst/heldMarks'
import type { FlowNode, Length, NodeId, PlacedNode, TypstDocument } from '../lib/typst/model/types'
import type { PageRect } from '../lib/typst/pageContentArea'
import type { LiftedPixels } from '../lib/typst/pageLift'
import type { PageFrame } from '../lib/typst/canvasPages'
import type { PlacedCanvasTarget } from '../lib/typst/placedCanvasTarget'
import type { CopyTrail } from '../lib/typst/copyRegions'
import type { PlacedChromeView, PlacedGestureState } from '../lib/typst/placedChromeView'
import type { PlacedGeometry } from '../lib/typst/model/placedOperations'
import type { BaselineSnap, FrameHandle } from '../lib/typst/placedTransform'
import type { CanvasMode } from '../lib/typst/editPermissions'
import type { LineEnd } from '../lib/typst/lineEnds'

// -- Utils Imports --
import { nodeDisplayName } from '../lib/typst/blockKinds'
import { canMove, canResize, canRotate, effectiveLock, movableTargetOf } from '../lib/typst/editPermissions'
import { findNode } from '../lib/typst/model/nodeIndex'
import { fitFrameToImage, repositionPlaced, setPlacedGeometry } from '../lib/typst/model/placedOperations'
import { TYPST_STRUCTURE_UNDO_KIND, typstPlacedFrameUndoKind } from '../lib/typst/model/undoKinds'
import { contentAreasOfPages } from '../lib/typst/pageBreakMarkers'
import { pageAtY, pageFrameOf, pagePointOf } from '../lib/typst/canvasPages'
import { lengthToPt, ptToMm } from '../lib/typst/pageContentArea'
import { liftPixelsPerPt, pagePixelsPerPt } from '../lib/typst/pageImage'
import { liftPlacedItem } from '../lib/typst/pageLift'
import { keepsItsAnchor, planPlacedMove, planPlacedResize } from '../lib/typst/placedCommit'
import { placedCanvasTarget } from '../lib/typst/placedCanvasTarget'
import { placedChromeViews, resizedLayer } from '../lib/typst/placedChromeView'
import {
   firstBaselineOffset, orientedFrameOf, placedRingFrame, reanchorTarget, snapBaselines, snapTargets, unrotatedRect,
} from '../lib/typst/placedGeometry'
import {
   heldNudgeShift, keptOnPaper, localDelta, nudgedOffsets, paperLimitOf, resizeStep, rotationToward, snapMove, translatedFrame,
} from '../lib/typst/placedTransform'

// #########
// # TYPES #
// #########

interface PlacedGestureOptions {
   document:      TypstDocument
   /** The document the shown pages were compiled from. */
   drawnDocument: TypstDocument | null
   pages:         readonly TypstPageDescriptor[]
   regions:       readonly ClickRegion[]
   canvasRef:     RefObject<HTMLDivElement | null>
   /** The Snap toggle; Alt frees a gesture from snapping either way. */
   snapping:      boolean
   held:          TypstHeldMarks
   /** Content mode, or template mode, where page template items move whatever their lock. */
   mode:          CanvasMode
   /** A press on an item its lock keeps in place, which a drag must refuse out loud. */
   onRefusedPress: (itemId: NodeId, lock: NonNullable<PlacedNode['lock']>, page: number, event: ReactPointerEvent<HTMLElement>) => void
   /** The page zoom once it has come to rest: the selected item is lifted again at its density. */
   zoomPercent?:   number
   /** The guides shown on a page, as boxes with no thickness a gesture snaps to as well. */
   guideBoxesOn?:  (page: number) => readonly PageRect[]
}

export interface TypstPlacedGesture {
   /** The selected item's frame, when there is one the handles act on. */
   target:      PlacedCanvasTarget | null
   isActive:    boolean
   /** What the status line says while a gesture runs. */
   activity:    string | null
   /** The chrome drawn on a page, null when it draws nothing there. */
   viewOn:      (page: number) => PlacedChromeView | null
   /** A press on a region of the page (in a repeat's `copy`): it becomes a move of the item the region belongs to,
    *  once it travels. */
   beginPress:  (regionId: NodeId, page: number, event: ReactPointerEvent<HTMLElement>, copy?: CopyTrail | null) => void
   beginResize: (handle: FrameHandle, event: ReactPointerEvent<HTMLElement>) => void
   beginRotate: (event: ReactPointerEvent<HTMLElement>) => void
   /** A press on one end of the selected line. */
   beginLineEnd: (end: LineEnd, event: ReactPointerEvent<HTMLElement>) => void
   /** A double-click on a handle: the axis it drags goes back to fitting the content, or an image frame fits its
    *  picture. */
   resetAxis:   (handle: FrameHandle) => void
   /** Arrow keys nudge the item; returns true when it took the key. */
   handleKey:   (event: KeyboardEvent<HTMLElement>) => boolean
   /** True once for the click that ends a move, which must not select what is under the pointer. */
   takeClick:   () => boolean
}

/** The lift of one item off one page image. */
interface LiftEntry {
   pageHash:    string
   itemId:      NodeId
   pixelsPerPt: number
   pixels:      LiftedPixels | null
}

/** The gesture as it runs, with what it started from. */
interface ActiveGesture {
   target: PlacedCanvasTarget
   state:  PlacedGestureState
}

// #############
// # CONSTANTS #
// #############

// Pointer travel before a press on an item becomes a move.
const ACTIVATION_PX = 3

// How close on screen an edge has to come to a line to be caught by it.
const SNAP_THRESHOLD_PX = 6

const ANCHOR_NAME_LENGTH = 32

// ###########
// # HELPERS #
// ###########

/** A rect in one page's points, in another page's points. */
function rectOnPage(rect: PageRect, from: PageFrame, to: PageFrame): PageRect {
   const ratio = from.pxPerPt / to.pxPerPt
   return {
      x:      (from.left + rect.x * from.pxPerPt - to.left) / to.pxPerPt,
      y:      (from.top + rect.y * from.pxPerPt - to.top) / to.pxPerPt,
      width:  rect.width * ratio,
      height: rect.height * ratio,
   }
}

/** Stops the page's text from being selected while a gesture drags over it. */
function setTextSelectable(isSelectable: boolean): void {
   window.document.body.style.userSelect = isSelectable ? '' : 'none'
}

function isTypingTarget(target: EventTarget | null): boolean {
   if (!(target instanceof Element)) return false
   return target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]') !== null
}

// ########
// # HOOK #
// ########

export function useTypstPlacedGesture({
   document, drawnDocument, pages, regions, canvasRef, snapping, held, mode, onRefusedPress, zoomPercent = 0, guideBoxesOn = noGuides,
}: PlacedGestureOptions): TypstPlacedGesture {
   const { t } = useLang()
   const lengthFormat = useLengthFormat()
   const { showToast } = useToast()
   const editing = useTypstEditing()
   const [active, setActive] = useState<ActiveGesture | null>(null)
   const [lift, setLift] = useState<LiftEntry | null>(null)
   const documentRef = useRef(document)
   const liftRef = useRef<LiftEntry | null>(null)
   const clickTaken = useRef(false)
   const lineEnd = useTypstLineEndGesture({ document, drawnDocument, pages, regions, canvasRef, snapping, held, mode, guideBoxesOn })

   useEffect(() => {
      documentRef.current = document
      liftRef.current = lift
   })

   const target = placedCanvasTarget(document, drawnDocument, editing.selectedId, editing.selectedPage, regions, mode, editing.selectedCopy)
   const pageHash = target === null ? null : pages[target.page]?.hash ?? null

   // The selected item's pixels are lifted off its page as soon as it is selected, so they are there when a drag
   // starts; a new page image, or a zoom that asks another density, lifts again.
   const targetId = target?.id ?? null
   const targetPage = target?.page ?? null
   useEffect(() => {
      const canvas = canvasRef.current
      if (targetId === null || targetPage === null || pageHash === null || canvas === null) return
      const element = canvas.querySelector(`[data-page-index="${targetPage}"]`)
      const size = pages[targetPage]
      if (element === null || size === undefined) return
      const pagePixels = pagePixelsPerPt(size, element.getBoundingClientRect().width, window.devicePixelRatio)
      if (pagePixels === null) return
      const pixelsPerPt = liftPixelsPerPt(pagePixels)
      const current = liftRef.current
      const isLifted = current !== null && current.pixels !== null && current.pageHash === pageHash && current.itemId === targetId
      if (isLifted && current.pixelsPerPt === pixelsPerPt) return
      let isCurrent = true
      void liftPlacedItem(pageHash, targetId, pixelsPerPt).then(pixels => {
         if (isCurrent) setLift({ pageHash, itemId: targetId, pixelsPerPt, pixels })
      })
      return () => { isCurrent = false }
   }, [targetId, targetPage, pageHash, pages, canvasRef, zoomPercent])

   const pixelsFor = (entry: LiftEntry | null, item: PlacedCanvasTarget): LiftedPixels | null =>
      entry !== null && entry.itemId === item.id && entry.pageHash === pages[item.page]?.hash ? entry.pixels : null

   // ==== Shared by every gesture ====

   /** Runs a gesture from a pointer press until release, Escape, or an undo that takes its node away. */
   function track(onMove: (event: PointerEvent) => void, onRelease: (event: PointerEvent) => void, startNode: FlowNode | undefined, itemId: NodeId): void {
      const isStale = (): boolean => findNode(documentRef.current, itemId)?.node !== startNode
      function stop(): void {
         window.removeEventListener('pointermove', handleMove)
         window.removeEventListener('pointerup', handleUp)
         window.removeEventListener('pointercancel', cancel)
         window.removeEventListener('keydown', handleEscape, true)
         setTextSelectable(true)
         // The click the release fires lands on whatever is under the pointer then; it belongs to the gesture.
         window.setTimeout(() => { clickTaken.current = false }, 0)
      }
      function cancel(): void {
         stop()
         setActive(null)
      }
      function handleMove(event: PointerEvent): void {
         if (isStale()) cancel()
         else onMove(event)
      }
      function handleUp(event: PointerEvent): void {
         stop()
         if (isStale()) setActive(null)
         else onRelease(event)
      }
      function handleEscape(event: globalThis.KeyboardEvent): void {
         if (event.key !== 'Escape') return
         event.preventDefault()
         event.stopPropagation()
         cancel()
      }
      setTextSelectable(false)
      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', handleUp)
      window.addEventListener('pointercancel', cancel)
      window.addEventListener('keydown', handleEscape, true)
   }

   /** Holds what an edit of the item ended on until the page carrying it lands: its frame's outline, and the lifted
    *  pixels when there are any. The lifted base hides the page's own marks, so the frame is held with the pixels
    *  too: an item with no ink of its own (an empty one) would show nothing else. */
   function holdReleased(
      item:    PlacedCanvasTarget,
      lifted:  Extract<HeldMarkShape, { kind: 'lifted' }> | null,
      outline: { page: number; box: PageRect; rotation: number },
      before:  TypstDocument,
   ): void {
      const key = `placed:${item.id}`
      // Held around the box the compile will give the frame, where the page's ring lands with it.
      const ring = placedRingFrame(item.drawn, orientedFrameOf(outline.box, outline.rotation))
      const frame: HeldMarkShape = { kind: 'outline', box: unrotatedRect(ring), rotation: outline.rotation }
      if (lifted === null) {
         held.hold(key, outline.page, frame, before)
         return
      }
      held.hold(key, item.page, lifted, before)
      held.hold(`${key}:frame`, outline.page, frame, before)
   }

   /** Commits a released gesture as one undo step and holds what it ended on until the page carrying it lands. */
   function commitReleased(
      item:     PlacedCanvasTarget,
      undoKind: string,
      edit:     (document: TypstDocument) => ReturnType<typeof setPlacedGeometry>,
      lifted:   Extract<HeldMarkShape, { kind: 'lifted' }> | null,
      outline:  { page: number; box: PageRect; rotation: number },
   ): void {
      const before = documentRef.current
      const touched = editing.commit(undoKind, edit, { coalesce: false })
      setActive(null)
      if (touched.length > 0) holdReleased(item, lifted, outline, before)
   }

   // ==== Move ====

   function beginPress(regionId: NodeId, page: number, event: ReactPointerEvent<HTMLElement>, copy: CopyTrail | null = null): void {
      const canvas = canvasRef.current
      if (event.button !== 0 || canvas === null || drawnDocument === null) return
      const itemId = movableTargetOf(document, regionId)
      if (itemId === null) return
      if (!canMove(document, itemId, mode)) {
         const lock = effectiveLock(document, itemId)
         if (lock !== null) onRefusedPress(itemId, lock, page, event)
         return
      }
      const startX = event.clientX
      const startY = event.clientY
      const startNode = findNode(document, itemId)?.node
      const snapshot = { drawnDocument, regions, pages, snapping, guideBoxesOn }
      const contentAreas = contentAreasOfPages(drawnDocument, regions, pages)
      const targetsByPage = new Map<number, { boxes: readonly PageRect[]; baselines: readonly number[] }>()
      let item: PlacedCanvasTarget | null = null
      let baselineOffset: number | null = null
      let startPoint = { x: 0, y: 0 }
      let last: { dropPage: number; rect: PageRect; shift: { x: number; y: number } } | null = null

      const targetsOn = (dropPage: number, id: NodeId): { boxes: readonly PageRect[]; baselines: readonly number[] } => {
         const known = targetsByPage.get(dropPage)
         if (known !== undefined) return known
         const size = snapshot.pages[dropPage]
         const area = contentAreas[dropPage]
         const computed = size === undefined || area === undefined
            ? { boxes: [], baselines: [] }
            : {
               boxes:     [...snapTargets(snapshot.drawnDocument, id, dropPage, size, area, snapshot.regions, mode), ...snapshot.guideBoxesOn(dropPage)],
               baselines: snapBaselines(snapshot.drawnDocument, id, dropPage, snapshot.regions, mode),
            }
         targetsByPage.set(dropPage, computed)
         return computed
      }

      function onMove(moveEvent: PointerEvent): void {
         if (item === null) {
            if (Math.abs(moveEvent.clientX - startX) + Math.abs(moveEvent.clientY - startY) < ACTIVATION_PX) return
            const found = placedCanvasTarget(documentRef.current, snapshot.drawnDocument, itemId, page, snapshot.regions, mode, copy)
            const frame = canvas === null ? null : pageFrameOf(canvas, page)
            if (found === null || frame === null) return
            item = found
            baselineOffset = firstBaselineOffset(found.region, found.box)
            startPoint = pagePointOf(frame, startX, startY)
            clickTaken.current = true
            // The click that would focus the canvas is taken by the move, so arrow keys reach it from here.
            canvas?.focus({ preventScroll: true })
            editing.select(itemId, page, copy)
         }
         const sourceFrame = canvas === null ? null : pageFrameOf(canvas, item.page)
         if (sourceFrame === null || canvas === null) return
         const pointer = pagePointOf(sourceFrame, moveEvent.clientX, moveEvent.clientY)
         const start = unrotatedRect(item.box)
         const movedOnSource = { ...start, x: start.x + pointer.x - startPoint.x, y: start.y + pointer.y - startPoint.y }
         const dropPage = pageAtY(canvas, moveEvent.clientY) ?? item.page
         const dropFrame = pageFrameOf(canvas, dropPage) ?? sourceFrame
         const onDrop = rectOnPage(movedOnSource, sourceFrame, dropFrame)
         const free = moveEvent.altKey || !snapshot.snapping
         const targets = targetsOn(dropPage, item.id)
         const baselines: BaselineSnap | null = baselineOffset === null
            ? null
            : { offset: baselineOffset * sourceFrame.pxPerPt / dropFrame.pxPerPt, lines: targets.baselines }
         const caught = snapMove(onDrop, targets.boxes, SNAP_THRESHOLD_PX / dropFrame.pxPerPt, free, baselines)
         const dropSize = snapshot.pages[dropPage]
         const snapped = dropSize === undefined ? caught : keptOnPaper(caught, item.box.rotation, dropSize)
         const backOnSource = rectOnPage(snapped.rect, dropFrame, sourceFrame)
         const shift = { x: backOnSource.x - start.x, y: backOnSource.y - start.y }
         // An item of a repeat's template moves in every copy and keeps its anchor.
         const isFlowItem = findNode(snapshot.drawnDocument, item.id)?.region === 'flow' && !keepsItsAnchor(snapshot.drawnDocument, item.id)
         const underTop = isFlowItem ? reanchorTarget(snapshot.drawnDocument, dropPage, snapped.rect.y, snapshot.regions) : null
         const wouldAnchor = underTop ?? (dropPage === item.page ? item.anchorId : null)
         last = { dropPage, rect: snapped.rect, shift }
         setActive({ target: item, state: { kind: 'move', shift, dropPage, dropRect: snapped.rect, guides: snapped.guides, wouldAnchor } })
      }

      function onRelease(): void {
         if (item === null || last === null) return
         const moved = item
         const released = last
         const plan = planPlacedMove(snapshot.drawnDocument, moved.id, {
            droppedRect:      released.rect,
            dropPage:         released.dropPage,
            currentPage:      moved.page,
            currentReference: moved.reference,
            regions:          snapshot.regions,
         })
         if (plan.kind === 'refused') {
            setActive(null)
            showToast(t.typstPlacedNoAnchorHere, { type: 'warning' })
            return
         }
         const pixels = pixelsFor(liftRef.current, moved)
         const lifted: Extract<HeldMarkShape, { kind: 'lifted' }> | null = pixels === null ? null : {
            kind:     'lifted',
            pixels,
            layer:    { ...pixels.layer, x: pixels.layer.x + released.shift.x, y: pixels.layer.y + released.shift.y },
            rotation: 0,
            pivot:    { x: moved.box.centerX, y: moved.box.centerY },
         }
         const outline = { page: released.dropPage, box: released.rect, rotation: moved.box.rotation }
         if (plan.kind === 'geometry') {
            commitReleased(moved, typstPlacedFrameUndoKind(moved.id), current => setPlacedGeometry(current, moved.id, plan.geometry), lifted, outline)
         } else {
            commitReleased(moved, TYPST_STRUCTURE_UNDO_KIND, current => repositionPlaced(current, moved.id, plan.target, plan.position), lifted, outline)
         }
         editing.select(moved.id, released.dropPage)
      }

      track(onMove, onRelease, startNode, itemId)
   }

   // ==== Resize ====

   function beginResize(handle: FrameHandle, event: ReactPointerEvent<HTMLElement>): void {
      event.stopPropagation()
      event.preventDefault()
      const canvas = canvasRef.current
      const selected = target
      if (canvas === null || selected === null || !canResize(document, selected.id, mode)) return
      const item: PlacedCanvasTarget = selected
      const frame = pageFrameOf(canvas, item.page)
      if (frame === null) return
      const startPoint = pagePointOf(frame, event.clientX, event.clientY)
      const snapshot = { regions, snapping, drawnDocument }
      clickTaken.current = true
      const size = pages[item.page]
      const area = drawnDocument === null ? undefined : contentAreasOfPages(drawnDocument, regions, pages)[item.page]
      const snapBoxes = size === undefined || area === undefined || snapshot.drawnDocument === null
         ? []
         : [...snapTargets(snapshot.drawnDocument, item.id, item.page, size, area, snapshot.regions, mode), ...guideBoxesOn(item.page)]
      const inset = item.drawn.frame?.inset
      const picture = item.isImage
         ? { aspect: item.imageAspect, insetPt: inset === undefined ? 0 : lengthToPt(inset), follows: item.drawn.height === undefined }
         : null
      const limit = size === undefined ? null : paperLimitOf(item.box, size)
      let last: { frame: OrientedFrame; followsPicture: boolean } | null = null

      function onMove(moveEvent: PointerEvent): void {
         const live = canvas === null ? null : pageFrameOf(canvas, item.page)
         if (live === null) return
         const pointer = pagePointOf(live, moveEvent.clientX, moveEvent.clientY)
         const local = localDelta(item.box.rotation, pointer.x - startPoint.x, pointer.y - startPoint.y)
         const free = moveEvent.altKey || !snapshot.snapping
         const step = resizeStep(item.box, handle, local.x, local.y, moveEvent.shiftKey, picture, snapBoxes, SNAP_THRESHOLD_PX / live.pxPerPt, free, limit)
         last = { frame: step.frame, followsPicture: step.followsPicture }
         setActive({ target: item, state: { kind: 'resize', handle, frame: step.frame, guides: step.guides, followsPicture: step.followsPicture } })
      }

      function onRelease(): void {
         if (last === null) {
            setActive(null)
            return
         }
         const resized = last.frame
         const resizedItem = item
         const pixels = pixelsFor(liftRef.current, resizedItem)
         // Pixels that cannot show the new shape leave the dashed frame alone until the compile lands.
         const layer = pixels === null ? null : resizedLayer(pixels.layer, resizedItem.box, resized, resizedItem.isImage)
         const lifted: Extract<HeldMarkShape, { kind: 'lifted' }> | null = pixels === null || layer === null ? null : {
            kind:     'lifted',
            pixels,
            layer,
            rotation: 0,
            pivot:    { x: resized.centerX, y: resized.centerY },
         }
         const geometry = planPlacedResize(resizedItem, handle, resized, last.followsPicture)
         commitReleased(resizedItem, typstPlacedFrameUndoKind(resizedItem.id), current => setPlacedGeometry(current, resizedItem.id, geometry), lifted,
            { page: resizedItem.page, box: unrotatedRect(resized), rotation: resized.rotation })
      }

      track(onMove, onRelease, findNode(document, item.id)?.node, item.id)
   }

   // ==== Rotate ====

   function beginRotate(event: ReactPointerEvent<HTMLElement>): void {
      event.stopPropagation()
      event.preventDefault()
      const canvas = canvasRef.current
      const selected = target
      if (canvas === null || selected === null || !canRotate(document, selected.id, mode)) return
      const item: PlacedCanvasTarget = selected
      const center = { x: item.box.centerX, y: item.box.centerY }
      let last: number | null = null
      clickTaken.current = true

      function onMove(moveEvent: PointerEvent): void {
         const live = canvas === null ? null : pageFrameOf(canvas, item.page)
         if (live === null) return
         last = rotationToward(center, pagePointOf(live, moveEvent.clientX, moveEvent.clientY), moveEvent)
         setActive({ target: item, state: { kind: 'rotate', rotation: last } })
      }

      function onRelease(): void {
         if (last === null || last === item.box.rotation) {
            setActive(null)
            return
         }
         const turned = item
         const rotation = last
         const pixels = pixelsFor(liftRef.current, turned)
         const lifted: Extract<HeldMarkShape, { kind: 'lifted' }> | null = pixels === null
            ? null
            : { kind: 'lifted', pixels, layer: pixels.layer, rotation: rotation - turned.box.rotation, pivot: center }
         commitReleased(turned, typstPlacedFrameUndoKind(turned.id), current => setPlacedGeometry(current, turned.id, { rotation }), lifted,
            { page: turned.page, box: unrotatedRect(turned.box), rotation })
      }

      track(onMove, onRelease, findNode(document, item.id)?.node, item.id)
   }

   // ==== Handles double-clicked, nudges ====

   function resetAxis(handle: FrameHandle): void {
      if (target === null || !canResize(document, target.id, mode)) return
      if (target.isImage || target.holdsEmptyImage) {
         const frameId = target.id
         editing.commit(typstPlacedFrameUndoKind(frameId), current => fitFrameToImage(current, frameId), { coalesce: false })
         return
      }
      const clearsWidth = handle.includes('e') || handle.includes('w')
      const clearsHeight = handle.includes('n') || handle.includes('s')
      const geometry: PlacedGeometry = { ...(clearsWidth ? { width: null } : {}), ...(clearsHeight ? { height: null } : {}) }
      const id = target.id
      editing.commit(typstPlacedFrameUndoKind(id), current => setPlacedGeometry(current, id, geometry), { coalesce: false })
   }

   function handleKey(event: KeyboardEvent<HTMLElement>): boolean {
      if (target === null || active !== null || lineEnd.drag !== null || !event.key.startsWith('Arrow')) return false
      if (event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return false
      if (!canMove(document, target.id, mode)) return false
      const live = findNode(document, target.id)?.node
      if (live === undefined || live.kind !== 'placed') return false
      const nudged = nudgedOffsets(live, event.key, event.shiftKey)
      if (nudged === null) return false
      event.preventDefault()
      const size = pages[target.page]
      const offsets = size === undefined ? nudged : offsetsOnPaper(target.drawn, target.box, nudged, paperLimitOf(target.box, size))
      const id = target.id
      const before = document
      const touched = editing.commit(typstPlacedFrameUndoKind(id), current => setPlacedGeometry(current, id, offsets))
      if (touched.length === 0) return true
      const shift = shiftFromDrawn(target.drawn, offsets)
      const pixels = pixelsFor(lift, target)
      const rect = unrotatedRect(translatedFrame(target.box, shift.x, shift.y))
      holdReleased(target, pixels === null
         ? null
         : { kind: 'lifted', pixels, layer: { ...pixels.layer, x: pixels.layer.x + shift.x, y: pixels.layer.y + shift.y }, rotation: 0, pivot: { x: target.box.centerX, y: target.box.centerY } },
      { page: target.page, box: rect, rotation: target.box.rotation }, before)
      return true
   }

   function takeClick(): boolean {
      const wasLineEnd = lineEnd.takeClick()
      const wasTaken = clickTaken.current
      clickTaken.current = false
      return wasTaken || wasLineEnd
   }

   function beginLineEnd(end: LineEnd, event: ReactPointerEvent<HTMLElement>): void {
      if (target !== null) lineEnd.beginEnd(target, end, event)
   }

   // ==== The chrome ====

   const shown = active ?? lineEnd.drag
   const shownTarget = shown?.target ?? target
   let views: Map<number, PlacedChromeView> = new Map()
   // While the page still holds a released gesture's pixels, the handles wait for the page that carries it.
   const isHeld = shown === null && shownTarget !== null && held.holds(`placed:${shownTarget.id}`)
   if (shownTarget !== null && drawnDocument !== null && !isHeld) {
      views = placedChromeViews({
         drawnDocument,
         target:       shownTarget,
         gesture:      shown?.state ?? null,
         pixels:       pixelsFor(lift, shownTarget),
         regions,
         pages,
         contentAreas: contentAreasOfPages(drawnDocument, regions, pages),
         canResize:    canResize(document, shownTarget.id, mode),
         canRotate:    canRotate(document, shownTarget.id, mode),
         mode,
         isInner:      editing.selectedId !== shownTarget.id,
         words:        {
            anchorChip:        t.typstPlacedAnchorChip,
            offsetsReadout:    t.typstPlacedOffsetsReadout,
            gapReadout:        t.typstPlacedGapReadout,
            sizeReadout:       t.typstPlacedSizeReadout,
            pictureReadout:    t.typstImageShapeReadout,
            angleReadout:      t.typstPlacedAngleReadout,
            imageCornerHandle: t.typstImageCornerHandle,
            imageSideHandle:   t.typstImageSideHandle,
            lengthFormat,
         },
         nameOf:       nodeId => {
            const node = findNode(drawnDocument, nodeId)?.node
            return node === undefined ? '' : nodeDisplayName(node, t, ANCHOR_NAME_LENGTH)
         },
      })
   }

   // The Block panel warns while the selected item covers text on its page; a gesture or a held release keeps the
   // last answer until the page settles.
   const isSettled = shown === null && !isHeld
   const isOverlapping = target !== null && (views.get(target.page)?.overlaps.length ?? 0) > 0
   const { noteOverlappingItem } = editing
   useEffect(() => {
      if (isSettled) noteOverlappingItem(isOverlapping ? targetId : null)
   }, [isSettled, isOverlapping, targetId, noteOverlappingItem])
   useEffect(() => () => noteOverlappingItem(null), [noteOverlappingItem])

   const activity = shown?.state.kind === 'move' ? t.typstPlacedMoving : shown?.state.kind === 'rotate' ? t.typstPlacedTurning : null

   return {
      target,
      isActive: shown !== null,
      activity,
      viewOn:   page => views.get(page) ?? null,
      beginPress,
      beginResize,
      beginRotate,
      beginLineEnd,
      resetAxis,
      handleKey,
      takeClick,
   }
}

function noGuides(): readonly PageRect[] {
   return []
}

/** How far new offsets move an item from where the page draws it, in points. */
function shiftFromDrawn(drawn: PlacedNode, offsets: { dx: Length; dy: Length }): { x: number; y: number } {
   return { x: lengthToPt(offsets.dx) - lengthToPt(drawn.dx), y: lengthToPt(offsets.dy) - lengthToPt(drawn.dy) }
}

/** Nudged offsets held so the frame the page draws at `box` stops at the edge of `limit`. */
function offsetsOnPaper(drawn: PlacedNode, box: OrientedFrame, offsets: { dx: Length; dy: Length }, limit: PageRect): { dx: Length; dy: Length } {
   const shift = shiftFromDrawn(drawn, offsets)
   const held = heldNudgeShift(box, shift, limit)
   return {
      dx: held.x === shift.x ? offsets.dx : { unit: 'mm', value: ptToMm(lengthToPt(drawn.dx) + held.x) },
      dy: held.y === shift.y ? offsets.dy : { unit: 'mm', value: ptToMm(lengthToPt(drawn.dy) + held.y) },
   }
}
