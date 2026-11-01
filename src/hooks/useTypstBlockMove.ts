/*
 * Moving the selected block by its toolbar grip. The press lifts the block once the pointer has travelled the
 * activation distance, so a click on the grip moves nothing. While it is carried, the landing spot is read off the
 * live page on every move, the way a catalog card's is: a line between two blocks of the flow, a grid cell outlined
 * around its line, or a placed item's body filled, so a block goes into a cell or a body, out of one, or from one to
 * another. The two gaps touching the block leave it where it is, so they draw nothing. The release moves it once, as
 * one undo step, and the page holds the mark until the render carrying the move lands; Escape puts it down unmoved.
 */

// -- React Imports --
import { useEffect, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'

// -- Context Imports --
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Type Imports --
import type { CanvasMode } from '../lib/typst/editPermissions'
import type { ListGap, MoveDropTarget } from '../lib/typst/moveDropTarget'
import type { ListOrBodyDrop } from '../organisms/TypstBlocksPanel/dropMarkLook'
import type { NodeOperations } from './useTypstNodeOperations'
import type { TypstHeldMarks } from './useTypstHeldMarks'
import type { NodeId, TypstDocument } from '../lib/typst/model/types'

// -- Utils Imports --
import { isPastDragActivation } from '../lib/dragActivation'
import { pageAtY } from '../lib/typst/canvasPages'
import { insertionGaps, nearestInsertionGap, pageBreakIndices } from '../lib/typst/insertionGap'
import { isStayingMove, moveDestination, resolveMoveDrop } from '../lib/typst/moveDropTarget'
import { findNode } from '../lib/typst/model/nodeIndex'
import { hiddenFlowIndices } from '../lib/typst/press/hiddenNodes'
import { holdOfDrop, readBodiesOf, readDropBodies, readFlowBoxes, readListGap, readPageAreas } from '../organisms/TypstBlocksPanel/canvasGeometry'
import { isInTemplate } from '../lib/typst/model/repeatPlacement'

// #########
// # TYPES #
// #########

interface BlockMoveOptions {
   operations: NodeOperations | null
   canvasRef:  RefObject<HTMLDivElement | null>
   mode:       CanvasMode
   held:       TypstHeldMarks
}

/** A block carried by its grip: the pointer where the press passed the activation distance. */
export interface BlockLift {
   nodeId: NodeId
   x:      number
   y:      number
}

export interface TypstBlockMove {
   /** Where the carried block would land, as its mark draws it; null while no block is carried, or where it would
    *  land nowhere or stay where it is. */
   drop:          ListOrBodyDrop | null
   /** The block being carried; null until the press passes the activation distance. */
   lift:          BlockLift | null
   /** True from the release of a move until the page carrying it is on screen, while the moved block stays selected. */
   isLanding:     boolean
   onPointerDown: (event: ReactPointerEvent) => void
   onPointerMove: (event: ReactPointerEvent) => void
   onPointerUp:   (event: ReactPointerEvent) => void
}

// #############
// # CONSTANTS #
// #############

// The key the release's mark is held under.
const MOVE_HOLD_KEY = 'reorder'

// ###########
// # HELPERS #
// ###########

/** A move target as a drop mark and a held mark draw it: a gap of a band draws like a gap of the flow. */
function asDrop(target: MoveDropTarget): ListOrBodyDrop {
   return target.kind === 'list' ? { kind: 'flow', gap: target.gap } : target
}

/** The gap outside any body a block may land in: of the flow in content mode, of the band it sits in in template
 *  mode (on the page under the pointer). */
function listGapAt(document: TypstDocument, canvas: Element, nodeId: NodeId, mode: CanvasMode, pointerY: number): ListGap | null {
   if (mode === 'content') {
      const gaps = insertionGaps(readFlowBoxes(document, canvas, true), document.flow.length, readPageAreas(document, canvas), 0, hiddenFlowIndices(document), pageBreakIndices(document.flow))
      const gap = nearestInsertionGap(gaps, pointerY)
      return gap === null ? null : { parent: { kind: 'flow' }, gap }
   }
   const parent = findNode(document, nodeId)?.parent
   const page = pageAtY(canvas, pointerY)
   if (parent?.kind !== 'masterRegion' || page === null) return null
   const gap = readListGap(document, canvas, parent, page, pointerY)
   return gap === null ? null : { parent, gap }
}

/** Where a block held at the pointer lands, read off the live page: the cells, bodies and Repeat templates of the
 *  mode, and the columns body the block sits in, which it may be reordered within. */
function targetAt(document: TypstDocument, canvas: Element, nodeId: NodeId, mode: CanvasMode, pointerX: number, pointerY: number): MoveDropTarget | null {
   const parent = findNode(document, nodeId)?.parent
   const bodies = readDropBodies(document, canvas, mode === 'template' ? 'template' : 'flow')
   const container = parent?.kind === 'body' ? findNode(document, parent.nodeId) : null
   if (container?.node.kind === 'columns') bodies.push(...readBodiesOf(canvas, container.node, isInTemplate(document, container.ancestors)))
   return resolveMoveDrop(document, nodeId, mode, pointerX, pointerY, bodies, listGapAt(document, canvas, nodeId, mode, pointerY))
}

// ########
// # HOOK #
// ########

export function useTypstBlockMove({ operations, canvasRef, mode, held }: BlockMoveOptions): TypstBlockMove {
   const editing = useTypstEditing()
   const [move, setMove] = useState<{ nodeId: NodeId; startX: number; startY: number; lift: BlockLift | null; target: MoveDropTarget | null } | null>(null)
   const isLifted = move !== null && move.lift !== null
   // The block the last release moved, whose selection waits for the page carrying the move.
   const [landedId, setLandedId] = useState<NodeId | null>(null)

   // While a block is carried the cursor grabs everywhere, and Escape puts it down where it was.
   useEffect(() => {
      if (!isLifted) return
      function cancelOnEscape(event: KeyboardEvent): void {
         if (event.key !== 'Escape') return
         event.preventDefault()
         event.stopPropagation()
         setMove(null)
      }
      window.addEventListener('keydown', cancelOnEscape, true)
      window.document.body.classList.add('block-moving')
      return () => {
         window.removeEventListener('keydown', cancelOnEscape, true)
         window.document.body.classList.remove('block-moving')
      }
   }, [isLifted])

   /** Where the block lands for the pointer; null where it may land nowhere or would stay where it is. */
   function targetOf(nodeId: NodeId, event: ReactPointerEvent): MoveDropTarget | null {
      const canvas = canvasRef.current
      if (canvas === null) return null
      const target = targetAt(editing.document, canvas, nodeId, mode, event.clientX, event.clientY)
      return target === null || isStayingMove(editing.document, nodeId, target) ? null : target
   }

   function onPointerDown(event: ReactPointerEvent): void {
      if (operations === null || event.button !== 0) return
      event.stopPropagation()
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      setMove({ nodeId: operations.location.node.id, startX: event.clientX, startY: event.clientY, lift: null, target: null })
   }

   function onPointerMove(event: ReactPointerEvent): void {
      if (move === null) return
      if (move.lift === null && !isPastDragActivation(move.startX, move.startY, event.clientX, event.clientY)) return
      const lift = move.lift ?? { nodeId: move.nodeId, x: event.clientX, y: event.clientY }
      setMove({ ...move, lift, target: targetOf(move.nodeId, event) })
   }

   function onPointerUp(event: ReactPointerEvent): void {
      event.currentTarget.releasePointerCapture?.(event.pointerId)
      setMove(null)
      const canvas = canvasRef.current
      if (move === null || move.lift === null || operations === null || canvas === null || operations.location.node.id !== move.nodeId) return
      const target = targetOf(move.nodeId, event)
      if (target === null) return
      const before = editing.document
      const { parent, index, replaces } = moveDestination(before, move.nodeId, target)
      const touched = operations.moveInto(parent, index, replaces)
      const hold = holdOfDrop(canvas, asDrop(target))
      if (touched.length === 0 || hold === null) return
      held.hold(MOVE_HOLD_KEY, hold.page, hold.shape, before)
      setLandedId(move.nodeId)
   }

   return {
      drop:      move === null || move.target === null ? null : asDrop(move.target),
      lift:      move?.lift ?? null,
      isLanding: landedId !== null && landedId === operations?.location.node.id && held.holds(MOVE_HOLD_KEY),
      onPointerDown,
      onPointerMove,
      onPointerUp,
   }
}
