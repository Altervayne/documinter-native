/*
 * Point editing on the Typst page: the selected path's points, with the picked point's handles, dragged where the
 * path is drawn. A point carries its handles with it; a handle of a smooth point mirrors the other one through the
 * point. A click on a segment adds a point there, and Delete takes the picked point out with the path kept joined,
 * never below two points. Nothing compiles while a point moves: the chrome draws the path as it goes, and the release
 * is one commit, renormalized so the frame keeps to the curve and every point stays where it is drawn. Escape and
 * Enter leave point editing before anything else hears them (a template open behind stays open); a drag running takes
 * the first Escape and drops its edit.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react'

// -- Context Imports --
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Type Imports --
import type { ClickRegion, OrientedFrame } from '../lib/typst/compilePreview'
import type { CopyTrail } from '../lib/typst/copyRegions'
import type { CanvasMode } from '../lib/typst/editPermissions'
import type { FramedPath, PathHandleSide } from '../lib/typst/model/pathModel'
import type { NodeId, PathNode, PathPoint, PathShape, TypstDocument } from '../lib/typst/model/types'
import type { PathPointView } from '../molecules/TypstPathPointChrome'

// -- Utils Imports --
import { pageFrameOf, pagePointOf } from '../lib/typst/canvasPages'
import { isTypingTarget } from '../lib/typingTarget'
import { regionOf } from '../lib/typst/copyRegions'
import { canResize } from '../lib/typst/editPermissions'
import { findNode } from '../lib/typst/model/nodeIndex'
import {
   editablePath, movePathHandle, movePathNode, nearestSegmentTime, pagePointToFrame, pathNodesOnPage, pathSegments,
   removePathNode, segmentPointAt, splitPathSegment,
} from '../lib/typst/model/pathModel'
import { placedPathOf, setPlacedPath } from '../lib/typst/model/placedOperations'
import { typstPropertyUndoKind } from '../lib/typst/model/undoKinds'
import { lengthToPt } from '../lib/typst/pageContentArea'
import { drawnReference, placedFrameRect, placedLayoutBox } from '../lib/typst/placedGeometry'

// #########
// # TYPES #
// #########

interface PathPointGestureOptions {
   document:      TypstDocument
   /** The document the shown pages were compiled from. */
   drawnDocument: TypstDocument | null
   regions:       readonly ClickRegion[]
   canvasRef:     RefObject<HTMLElement | null>
   mode:          CanvasMode
}

export interface TypstPathPointGesture {
   /** Point editing runs on the selected path, drawn on a page. */
   isActive:     boolean
   /** A point or a handle is being dragged. */
   isDragging:   boolean
   viewOn:       (page: number) => PathPointView | null
   pressPoint:   (index: number, event: ReactPointerEvent<Element>) => void
   pressHandle:  (index: number, side: PathHandleSide, event: ReactPointerEvent<Element>) => void
   pressSegment: (segment: number, event: ReactPointerEvent<Element>) => void
   hoverSegment: (segment: number, event: ReactPointerEvent<Element>) => void
   leaveSegment: () => void
   /** A double-click on a node of the page: point editing on it when it is a path whose points may be edited; false
    *  when the double-click is not point editing's. */
   takeDoubleClick: (nodeId: NodeId, page: number) => boolean
   /** Enter on the selected path enters point editing; true when it took the key. */
   handleKey:    (event: KeyboardEvent<HTMLElement>) => boolean
}

/** The path whose points are edited, as the current document has it, placed where the page draws its item. */
interface PointTarget {
   id:     NodeId
   page:   number
   /** The path in a frame it can be edited in, in the item's own points (what setPlacedPath commits). */
   local:  FramedPath
   /** That frame on the page, in page points. */
   onPage: OrientedFrame
}

// #############
// # CONSTANTS #
// #############

// Pointer travel before a press on a point or a handle becomes a drag.
const ACTIVATION_PX = 3

// A click this close to a segment's end, in its own time, adds its point just inside it.
const SPLIT_MARGIN = 0.01

// ###########
// # HELPERS #
// ###########

/** The selected path item `nodeId`, when its points may be edited in `mode` and the page draws it: its path in an
 *  editable frame, and that frame on the page, placed from the drawn item's reference point and the current offsets,
 *  so an edit committed ahead of the page's compile is drawn where it will land. */
function pointTargetOf(
   document:      TypstDocument,
   drawnDocument: TypstDocument | null,
   nodeId:        NodeId | null,
   page:          number | null,
   copy:          CopyTrail | null,
   regions:       readonly ClickRegion[],
   mode:          CanvasMode,
): PointTarget | null {
   if (nodeId === null || drawnDocument === null) return null
   const node = findNode(document, nodeId)?.node
   const drawn = findNode(drawnDocument, nodeId)?.node
   if (node?.kind !== 'placed' || drawn?.kind !== 'placed' || !canResize(document, nodeId, mode)) return null
   const path = placedPathOf(node)
   const region = regionOf(regions, nodeId, page, copy) ?? regionOf(regions, nodeId, null, copy)
   if (path === null || region === undefined) return null
   const reference = drawnReference(drawnDocument, nodeId, placedLayoutBox(drawn, region))
   if (reference === null) return null
   const rect = placedFrameRect(reference, lengthToPt(node.dx), lengthToPt(node.dy), path.frame.width, path.frame.height)
   const local = editablePath(path)
   return {
      id:     nodeId,
      page:   region.page,
      local,
      onPage: { ...local.frame, centerX: rect.x + local.frame.centerX, centerY: rect.y + local.frame.centerY },
   }
}

function shapeOf(path: FramedPath): PathShape {
   return { kind: 'path', closed: path.closed, nodes: path.nodes }
}

// ########
// # HOOK #
// ########

export function useTypstPathPointGesture({ document, drawnDocument, regions, canvasRef, mode }: PathPointGestureOptions): TypstPathPointGesture {
   const editing = useTypstEditing()
   const { pen, setPen, selectedId, selectedPage, selectedCopy, selectedPoint, selectPoint } = editing
   const target = pointTargetOf(document, drawnDocument, selectedId, selectedPage, selectedCopy, regions, mode)
   const isActive = pen === 'editing' && target !== null
   // The nodes a drag has moved to, drawn until its release commits them.
   const [draft, setDraft] = useState<PathNode[] | null>(null)
   const [hover, setHover] = useState<{ segment: number; point: PathPoint } | null>(null)
   const documentRef = useRef(document)
   // Ends the drag running, if one is; with `commits` false its edit is dropped.
   const stopDrag = useRef<((commits: boolean) => void) | null>(null)

   useEffect(() => {
      documentRef.current = document
   })

   if (!isActive && draft !== null) setDraft(null)
   if (!isActive && hover !== null) setHover(null)

   /** Commits `edit` of the target's path as one undo step; false when it changed nothing. */
   function commitEdit(item: PointTarget, edit: (shape: PathShape) => PathShape | null): boolean {
      const edited = edit(shapeOf(item.local))
      if (edited === null) return false
      const touched = editing.commit(typstPropertyUndoKind(item.id, 'shape'), current => setPlacedPath(current, item.id, { ...item.local, closed: edited.closed, nodes: edited.nodes }), { coalesce: false })
      return touched.length > 0
   }

   /** The pointer of `event` in fractions of the target's frame. */
   function framePointOf(item: PointTarget, event: { clientX: number; clientY: number }): PathPoint | null {
      const canvas = canvasRef.current
      const frame = canvas === null ? null : pageFrameOf(canvas, item.page)
      return frame === null ? null : pagePointToFrame(item.onPage, pagePointOf(frame, event.clientX, event.clientY))
   }

   /** Runs a drag from a press until release or Escape: `editAt` reshapes the path for the pointer, in fractions of the
    *  frame, and the release commits the last shape once. An undo that changes the path meanwhile drops the drag. */
   function runDrag(item: PointTarget, event: ReactPointerEvent<Element>, editAt: (point: PathPoint) => PathShape | null): void {
      const startX = event.clientX
      const startY = event.clientY
      const startNode = findNode(documentRef.current, item.id)?.node
      let last: PathShape | null = null
      function handleMove(moveEvent: PointerEvent): void {
         if (last === null && Math.abs(moveEvent.clientX - startX) + Math.abs(moveEvent.clientY - startY) < ACTIVATION_PX) return
         const point = framePointOf(item, moveEvent)
         const edited = point === null ? null : editAt(point)
         if (edited === null) return
         last = edited
         setDraft(edited.nodes)
      }
      function stop(commits: boolean): void {
         window.removeEventListener('pointermove', handleMove)
         window.removeEventListener('pointerup', release)
         window.removeEventListener('pointercancel', cancel)
         stopDrag.current = null
         setDraft(null)
         const edited = last
         if (commits && edited !== null && findNode(documentRef.current, item.id)?.node === startNode) commitEdit(item, () => edited)
      }
      function release(): void { stop(true) }
      function cancel(): void { stop(false) }
      stopDrag.current?.(false)
      stopDrag.current = stop
      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', release)
      window.addEventListener('pointercancel', cancel)
   }

   function pressPoint(index: number, event: ReactPointerEvent<Element>): void {
      event.stopPropagation()
      event.preventDefault()
      if (event.button !== 0 || !isActive) return
      const item = target
      const node = item.local.nodes[index]
      const from = framePointOf(item, event)
      if (node === undefined || from === null) return
      selectPoint(index)
      setHover(null)
      const shape = shapeOf(item.local)
      runDrag(item, event, point => movePathNode(shape, index, { x: node.x + point.x - from.x, y: node.y + point.y - from.y }))
   }

   function pressHandle(index: number, side: PathHandleSide, event: ReactPointerEvent<Element>): void {
      event.stopPropagation()
      event.preventDefault()
      if (event.button !== 0 || !isActive) return
      const item = target
      const handle = item.local.nodes[index]?.[side]
      const from = framePointOf(item, event)
      if (handle === undefined || from === null) return
      setHover(null)
      const shape = shapeOf(item.local)
      runDrag(item, event, point => movePathHandle(shape, index, side, { x: handle.x + point.x - from.x, y: handle.y + point.y - from.y }))
   }

   /** The point of `segment` nearest the pointer, in page points, and its time along the segment. */
   function segmentAim(item: PointTarget, segment: number, event: { clientX: number; clientY: number }): { t: number; point: PathPoint } | null {
      const canvas = canvasRef.current
      const frame = canvas === null ? null : pageFrameOf(canvas, item.page)
      const onPage = pathSegments(pathNodesOnPage({ ...item.local, frame: item.onPage }), item.local.closed)[segment]
      if (frame === null || onPage === undefined) return null
      const t = Math.min(Math.max(nearestSegmentTime(onPage, pagePointOf(frame, event.clientX, event.clientY)), SPLIT_MARGIN), 1 - SPLIT_MARGIN)
      return { t, point: segmentPointAt(onPage, t) }
   }

   function pressSegment(segment: number, event: ReactPointerEvent<Element>): void {
      event.stopPropagation()
      event.preventDefault()
      if (event.button !== 0 || !isActive || stopDrag.current !== null) return
      const aim = segmentAim(target, segment, event)
      if (aim === null) return
      setHover(null)
      if (commitEdit(target, shape => splitPathSegment(shape, segment, aim.t))) selectPoint(segment + 1)
   }

   function hoverSegment(segment: number, event: ReactPointerEvent<Element>): void {
      if (!isActive || stopDrag.current !== null) return
      const aim = segmentAim(target, segment, event)
      setHover(aim === null ? null : { segment, point: aim.point })
   }

   function leave(): void {
      stopDrag.current?.(false)
      setPen('off')
   }

   function removeSelected(): void {
      if (!isActive || selectedPoint === null) return
      const index = selectedPoint
      if (commitEdit(target, shape => removePathNode(shape, index))) selectPoint(null)
   }

   // Escape, Enter and Delete are point editing's while it runs: taken in the capture phase, before the template's
   // Escape, the canvas keys or the item's own Delete can act on them.
   const handleWindowKey = useEffectEvent((event: globalThis.KeyboardEvent): void => {
      if (event.isComposing || isTypingTarget(event.target) || window.document.querySelector('[aria-modal="true"]') !== null) return
      const isRemoval = event.key === 'Delete' || event.key === 'Backspace'
      if (event.key !== 'Escape' && event.key !== 'Enter' && !isRemoval) return
      event.preventDefault()
      event.stopPropagation()
      if (isRemoval) removeSelected()
      else if (event.key === 'Escape' && stopDrag.current !== null) stopDrag.current(false)
      else leave()
   })

   const isEditing = pen === 'editing'
   useEffect(() => {
      if (!isEditing) return
      function listener(event: globalThis.KeyboardEvent): void { handleWindowKey(event) }
      window.addEventListener('keydown', listener, true)
      return () => window.removeEventListener('keydown', listener, true)
   }, [isEditing])

   // A drag still running when point editing goes away stops with it, its edit dropped.
   useEffect(() => {
      if (isActive) return
      stopDrag.current?.(false)
   }, [isActive])

   function canEdit(nodeId: NodeId): boolean {
      return pointTargetOf(document, drawnDocument, nodeId, null, null, regions, mode) !== null
   }

   return {
      isActive,
      isDragging: isActive && draft !== null,
      viewOn: page => {
         if (!isActive || target.page !== page) return null
         const nodes = draft ?? target.local.nodes
         return {
            nodes:    pathNodesOnPage({ frame: target.onPage, closed: target.local.closed, nodes }),
            closed:   target.local.closed,
            selected: selectedPoint !== null && selectedPoint < nodes.length ? selectedPoint : null,
            hover:    draft === null ? hover : null,
         }
      },
      pressPoint,
      pressHandle,
      pressSegment,
      hoverSegment,
      leaveSegment: () => setHover(null),
      takeDoubleClick: (nodeId, page) => {
         if (pen === 'editing' || !canEdit(nodeId)) return false
         if (selectedId !== nodeId) editing.select(nodeId, page)
         setPen('editing')
         return true
      },
      handleKey: event => {
         if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.repeat) return false
         if (pen !== 'off' || selectedId === null || isTypingTarget(event.target) || !canEdit(selectedId)) return false
         const element = event.target as Element
         if (element !== event.currentTarget && element.closest('[data-region-id]') === null) return false
         event.preventDefault()
         setPen('editing')
         return true
      },
   }
}
