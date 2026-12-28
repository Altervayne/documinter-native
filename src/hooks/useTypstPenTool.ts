/*
 * The pen on the Typst page: while it is armed the pages take the pointer for it, and a click places a corner, a drag
 * a smooth point. Nothing compiles while a path is drawn: the overlay draws the points over the page. Escape cancels
 * the path, then leaves the pen, before anything else hears it (a template open behind the pen stays open). Enter or a
 * double-click ends an open path, a click on the first point closes it, and Ctrl+Z takes the last point back. The
 * finished path is one commit, behind the text: on the open template, or on a document page anchored to the block
 * under it (a page item where no block starts on the page).
 */

// -- React Imports --
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'

// -- Context Imports --
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Type Imports --
import type { TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { PathNode, PageMaster } from '../lib/typst/model/types'
import type { PageRect } from '../lib/typst/pageContentArea'
import type { PenAim, PenAimOptions, PenView } from '../lib/typst/penGeometry'
import type { NewShape } from '../lib/typst/model/placedOperations'
import type { TypstHeldMarks } from './useTypstHeldMarks'

// -- Utils Imports --
import { pageFrameOf, pagePointOf } from '../lib/typst/canvasPages'
import { insertAnchoredShape, insertMasterShape } from '../lib/typst/model/placedOperations'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { contentAreaOfPage } from '../lib/typst/pageContentArea'
import { aimPoint, draggedNode, isNearPoint, pathFrameLength, penPath } from '../lib/typst/penGeometry'
import { planShapeDrop } from '../lib/typst/placedCommit'
import { unrotatedRect } from '../lib/typst/placedGeometry'
import { STARTING_FILL, STARTING_STROKE } from '../lib/typst/shapeDefaults'
import { isTypingTarget } from '../lib/typingTarget'
import { readRegions } from '../organisms/TypstBlocksPanel/canvasGeometry'

// #########
// # TYPES #
// #########

interface PenToolOptions {
   canvasRef:    RefObject<HTMLElement | null>
   pages:        readonly TypstPageDescriptor[]
   /** The page template of each shown page, by page index. */
   pageMasters:  readonly PageMaster[]
   /** The Snap toggle; Alt frees a point from snapping either way. */
   snapping:     boolean
   held:         TypstHeldMarks
   /** The guides shown on a page, as boxes with no thickness a point snaps to. */
   guideBoxesOn: (page: number) => readonly PageRect[]
}

export interface TypstPenTool {
   /** The pen is armed or drawing: every page takes the pointer for it. */
   isActive: boolean
   viewOn:   (page: number) => PenView | null
   press:    (page: number, event: ReactPointerEvent<HTMLElement>) => void
   hover:    (page: number, event: ReactPointerEvent<HTMLElement>) => void
   leave:    (page: number) => void
   /** A double-click: ends an open path. */
   end:      () => void
}

/** The path being drawn: the page it is on and its points there, in page points. */
interface PenDraft {
   page:  number
   nodes: PathNode[]
}

interface PenHover extends PenAim {
   page: number
}

// #############
// # CONSTANTS #
// #############

// How close on screen a point has to come to a line to be caught by it.
const SNAP_THRESHOLD_PX = 6

// How close on screen the pointer has to come to the first point to close the path on it.
const CLOSE_REACH_PX = 10

// How far on screen a press has to travel before it pulls handles out of its point.
const SMOOTH_DRAG_PX = 3

// A press this close to the last point adds none: the second press of a double-click.
const SAME_POINT_PX = 4

// ###########
// # HELPERS #
// ###########

function isUndoKey(event: KeyboardEvent): boolean {
   return (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'z'
}

// ########
// # HOOK #
// ########

export function useTypstPenTool({ canvasRef, pages, pageMasters, snapping, held, guideBoxesOn }: PenToolOptions): TypstPenTool {
   const editing = useTypstEditing()
   const { pen, setPen, templateMode: templateMasterId } = editing
   const isActive = pen === 'armed' || pen === 'drawing'
   const [draft, setDraft] = useState<PenDraft | null>(null)
   const [hover, setHover] = useState<PenHover | null>(null)
   // Ends the drag of a press still held, if one is.
   const stopPress = useRef<(() => void) | null>(null)

   // The path belongs to the drawing mode: once the pen leaves it from elsewhere (a tab, the template, Done), it goes.
   if (draft !== null && pen !== 'drawing') setDraft(null)
   if (hover !== null && !isActive) setHover(null)

   /** A page the pen can draw on: its size and template, never a page of another template than the open one. */
   function pageOf(page: number): { size: TypstPageDescriptor; master: PageMaster } | null {
      const size = pages[page]
      const master = pageMasters[page]
      if (size === undefined || master === undefined) return null
      if (templateMasterId !== null && master.id !== templateMasterId) return null
      return { size, master }
   }

   /** Where the pointer of `event` aims on `page`, after the points already placed there. */
   function aimOn(page: number, event: { clientX: number; clientY: number; shiftKey: boolean; altKey: boolean }): (PenAim & { pxPerPt: number }) | null {
      const facts = pageOf(page)
      const canvas = canvasRef.current
      const frame = canvas === null ? null : pageFrameOf(canvas, page)
      if (facts === null || frame === null) return null
      const { size, master } = facts
      const options: PenAimOptions = {
         shiftKey:     event.shiftKey,
         free:         event.altKey || !snapping,
         targets:      [contentAreaOfPage(master, page, size), { x: 0, y: 0, width: size.widthPt, height: size.heightPt }, ...guideBoxesOn(page)],
         thresholdPt:  SNAP_THRESHOLD_PX / frame.pxPerPt,
         closeReachPt: CLOSE_REACH_PX / frame.pxPerPt,
      }
      const nodes = draft !== null && draft.page === page ? draft.nodes : []
      return { ...aimPoint(nodes, pagePointOf(frame, event.clientX, event.clientY), options), pxPerPt: frame.pxPerPt }
   }

   function endPress(): void {
      stopPress.current?.()
      stopPress.current = null
   }

   function cancel(): void {
      endPress()
      setDraft(null)
      setPen('armed')
   }

   /** Commits the path drawn as one undo step, selects it and puts the pen away; under two points it only cancels. */
   function finish(current: PenDraft, closed: boolean): void {
      endPress()
      setDraft(null)
      setHover(null)
      const facts = pageOf(current.page)
      const framed = penPath(current.nodes, closed)
      const canvas = canvasRef.current
      if (facts === null || framed === null || canvas === null) {
         setPen('armed')
         return
      }
      const rect = unrotatedRect(framed.frame)
      const inTemplate = templateMasterId !== null
      const id = crypto.randomUUID()
      const before = editing.document
      const drop = planShapeDrop(before, {
         page: current.page, frameRect: rect, pageSize: facts.size, masterId: facts.master.id, inTemplate, regions: inTemplate ? [] : readRegions(canvas),
      })
      const path: NewShape = {
         shape:  { kind: 'path', closed: framed.closed, nodes: framed.nodes },
         at:     { dx: drop.dx, dy: drop.dy },
         width:  pathFrameLength(framed.frame.width),
         height: pathFrameLength(framed.frame.height),
         // An open path is a stroke, as a line is; a closed one is filled, as the other shapes are.
         frame:  closed ? { fill: STARTING_FILL } : { stroke: { ...STARTING_STROKE } },
      }
      const touched = editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => (drop.kind === 'anchored'
         ? insertAnchoredShape(document, drop.anchorId, id, path)
         : insertMasterShape(document, drop.masterId, drop.pages, id, drop.lock === null ? path : { ...path, lock: drop.lock })), { coalesce: false })
      if (touched.length === 0) {
         setPen('armed')
         return
      }
      editing.select(id, current.page)
      held.hold(`placed:${id}`, current.page, { kind: 'outline', box: rect, rotation: 0 }, before)
      setPen('off')
   }

   function press(page: number, event: ReactPointerEvent<HTMLElement>): void {
      event.stopPropagation()
      event.preventDefault()
      const canvas = canvasRef.current
      if (event.button !== 0 || !isActive || canvas === null || (draft !== null && draft.page !== page)) return
      const aim = aimOn(page, event)
      if (aim === null) return
      if (draft !== null && aim.closes) {
         finish(draft, true)
         return
      }
      const nodes = draft?.nodes ?? []
      const last = nodes[nodes.length - 1]
      if (last !== undefined && isNearPoint(last, aim.point, SAME_POINT_PX / aim.pxPerPt)) return
      const anchor = aim.point
      endPress()
      setDraft({ page, nodes: [...nodes, { x: anchor.x, y: anchor.y }] })
      setHover(null)
      setPen('drawing')

      const minimumPt = SMOOTH_DRAG_PX / aim.pxPerPt
      function handleMove(moveEvent: PointerEvent): void {
         const frame = canvas === null ? null : pageFrameOf(canvas, page)
         if (frame === null) return
         const node = draggedNode(anchor, pagePointOf(frame, moveEvent.clientX, moveEvent.clientY), moveEvent.shiftKey, minimumPt)
         setDraft(current => (current === null || current.page !== page ? current : { page, nodes: [...current.nodes.slice(0, -1), node] }))
      }
      function stop(): void {
         window.removeEventListener('pointermove', handleMove)
         window.removeEventListener('pointerup', endPress)
         window.removeEventListener('pointercancel', endPress)
      }
      stopPress.current = stop
      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', endPress)
      window.addEventListener('pointercancel', endPress)
   }

   function hoverOn(page: number, event: ReactPointerEvent<HTMLElement>): void {
      if (stopPress.current !== null) return
      const aim = aimOn(page, event)
      setHover(aim === null ? null : { page, point: aim.point, guides: aim.guides, closes: aim.closes })
   }

   // Escape, Enter and Ctrl+Z are the pen's while it is armed or drawing: taken in the capture phase, before the
   // template's Escape, the canvas keys or the app's undo can act on them.
   const handleKey = useEffectEvent((event: KeyboardEvent): void => {
      if (event.isComposing || isTypingTarget(event.target) || window.document.querySelector('[aria-modal="true"]') !== null) return
      const isEscape = event.key === 'Escape'
      const isEnter = event.key === 'Enter'
      const isUndo = isUndoKey(event)
      if (!isEscape && (draft === null || (!isEnter && !isUndo))) return
      event.preventDefault()
      event.stopPropagation()
      if (draft === null) {
         setHover(null)
         setPen(pen === 'drawing' ? 'armed' : 'off')
      } else if (isEscape) {
         cancel()
      } else if (isEnter) {
         finish(draft, false)
      } else {
         endPress()
         const nodes = draft.nodes.slice(0, -1)
         if (nodes.length === 0) cancel()
         else setDraft({ ...draft, nodes })
         // The close ring belongs to the points before the one taken back.
         setHover(current => (current === null ? null : { ...current, closes: current.closes && nodes.length > 1 }))
      }
   })

   useEffect(() => {
      if (!isActive) return
      function listener(event: KeyboardEvent): void { handleKey(event) }
      window.addEventListener('keydown', listener, true)
      return () => window.removeEventListener('keydown', listener, true)
   }, [isActive])

   // A press still held when the pen goes away stops with it.
   useEffect(() => {
      if (isActive) return
      stopPress.current?.()
      stopPress.current = null
   }, [isActive])

   return {
      isActive,
      viewOn: page => {
         const nodes = draft !== null && draft.page === page ? draft.nodes : []
         const aim = hover !== null && hover.page === page ? hover : null
         if (nodes.length === 0 && aim === null) return null
         return { nodes, cursor: aim?.point ?? null, closes: aim?.closes ?? false, guides: aim?.guides ?? [] }
      },
      press,
      hover: hoverOn,
      leave: page => setHover(current => (current !== null && current.page === page ? null : current)),
      end: () => {
         if (draft !== null) finish(draft, false)
      },
   }
}
