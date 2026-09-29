/*
 * Dragging a field row of the Data panel, pointer-driven. One gesture, the target decides: over the panel the
 * field moves (an insertion line at the target level, or into an object's row), outside it a field that prints a
 * value becomes a chip on the text under the pointer and an array makes the table row under it repeat. Every
 * pointer move reads the rows' live boxes, so a spring-opened object, the settings opened under a row and the
 * panel's own scrolling are followed. A folded object held under the pointer opens after a dwell and folds again
 * unless the field lands in it; the panel scrolls near its edges; Escape cancels.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'

// -- Context Imports --
import { dispatchFieldDrop, fieldScopeOf } from '../../contexts/FieldChipContext'
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { isPastDragActivation } from '../../lib/dragActivation'
import { planFieldMove } from '../../lib/typst/model/pressFieldMoves'
import { isChipPath, isPathInScope } from '../../lib/typst/model/pressScope'
import { fieldDropSpot, FIELD_ROW_GUTTER_PX, FIELD_ROW_INDENT_PX } from '../../lib/typst/press/fieldDropTarget'
import { moveProblemMessage, newPathMessage, searchMoveMessage } from '../../lib/typst/press/fieldMoveText'

// -- Type Imports --
import type { FieldRowBox, FieldDropSpot } from '../../lib/typst/press/fieldDropTarget'
import type { FieldMessage } from '../../lib/typst/press/fieldMoveText'
import type { FieldMovePlan } from '../../lib/typst/model/pressFieldMoves'
import type { DataPath, TypstDocument } from '../../lib/typst/model/types'
import type { DataFieldRow } from '../../lib/typst/press/dataPanelRows'

// #############
// # CONSTANTS #
// #############

const SPRING_OPEN_MS = 600
const AUTOSCROLL_EDGE_PX = 28
const AUTOSCROLL_STEP_PX = 8
// Room above a line or a row for the pill; with less, it goes under.
const PILL_ROOM_PX = 26

// #########
// # TYPES #
// #########

/** What the list draws for the drop: the line at the target level, or the ring on the object it goes into. */
export type FieldDropMark =
   | { kind: 'line'; top: number; left: number; isRefused: boolean }
   | { kind: 'into'; rowPath: DataPath; newPath: DataPath; isRefused: boolean }

/** The note over the list: the new path, or why the drop is refused. */
export interface FieldDropPill {
   message:   FieldMessage
   isRefused: boolean
   /** In list coordinates: the pill's bottom edge, or its top edge when `isBelow`. */
   anchor:    number
   isBelow:   boolean
   left:      number | null
}

/** Over a text or a table row outside the panel, and whether it takes the field. */
export interface FieldTextTarget {
   isAccepted: boolean
   /** Where the chip would go, in the viewport. */
   caret:      { left: number; top: number; height: number } | null
}

export interface FieldRowDrag {
   path:        DataPath
   /** An object or an array: it never goes into a text. */
   isContainer: boolean
   pointerX:    number
   pointerY:    number
   isOverPanel: boolean
   mark:        FieldDropMark | null
   pill:        FieldDropPill | null
   textTarget:  FieldTextTarget | null
   isRefused:   boolean
}

/** How a drag in the panel ended. `sprung` lists the objects a dwell opened. */
export type FieldRowDragEnd =
   | { kind: 'move'; plan: FieldMovePlan; sprung: DataPath[] }
   | { kind: 'refused'; message: FieldMessage | null; sprung: DataPath[] }
   | { kind: 'cancel'; sprung: DataPath[] }

interface FieldRowDragOptions {
   document:     TypstDocument
   isSearching:  boolean
   listRef:      RefObject<HTMLDivElement | null>
   scrollRef:    RefObject<HTMLDivElement | null>
   onSpringOpen: (path: DataPath) => void
   onEnd:        (end: FieldRowDragEnd) => void
}

export interface FieldRowDragApi {
   drag:          FieldRowDrag | null
   beginDrag:     (row: DataFieldRow, event: ReactPointerEvent<HTMLElement>) => void
   /** True once for the click a drag release fires on the row itself, which must not also open it. */
   takeDragClick: () => boolean
}

// ###########
// # HELPERS #
// ###########

function attribute(element: Element, name: string): string {
   return element.getAttribute(name) ?? ''
}

/** The visible rows and their boxes, read from the list as it is now. */
function readRowBoxes(list: HTMLElement): FieldRowBox[] {
   return Array.from(list.querySelectorAll<HTMLElement>('[data-field-row]'), element => {
      const rect = element.getBoundingClientRect()
      const block = element.closest('[data-field-block]')?.getBoundingClientRect() ?? rect
      const parent = attribute(element, 'data-parent')
      return {
         path:        attribute(element, 'data-field-row'),
         parentPath:  parent === '' ? null : parent,
         depth:       Number(attribute(element, 'data-depth')),
         index:       Number(attribute(element, 'data-index')),
         holdsFields: element.hasAttribute('data-holds'),
         isCollapsed: element.hasAttribute('data-collapsed'),
         childCount:  Number(attribute(element, 'data-child-count')),
         top:         rect.top,
         rowBottom:   rect.bottom,
         blockBottom: Math.max(rect.bottom, block.bottom),
      }
   })
}

function isInside(element: HTMLElement | null, x: number, y: number): boolean {
   if (element === null) return false
   const rect = element.getBoundingClientRect()
   return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
}

function pillFor(message: FieldMessage, isRefused: boolean, top: number, bottom: number, left: number | null): FieldDropPill {
   const isBelow = top < PILL_ROOM_PX
   return { message, isRefused, anchor: isBelow ? bottom : top, isBelow, left }
}

// ########
// # HOOK #
// ########

export function useFieldRowDrag({ document: typstDocument, isSearching, listRef, scrollRef, onSpringOpen, onEnd }: FieldRowDragOptions): FieldRowDragApi {
   const { t } = useLang()
   const [drag, setDrag] = useState<FieldRowDrag | null>(null)
   const isDragClick = useRef(false)
   const endGesture = useRef<(() => void) | null>(null)

   // A drag still running when the panel goes away stops with it.
   useEffect(() => () => endGesture.current?.(), [])

   function beginDrag(row: DataFieldRow, event: ReactPointerEvent<HTMLElement>): void {
      if (event.button !== 0) return
      const { path } = row
      const isContainer = row.isContainer
      const isRootArray = row.field.type === 'array' && row.parentPath === null
      const startX = event.clientX
      const startY = event.clientY
      const press = typstDocument.press
      const plans = new Map<string, FieldMovePlan>()
      const sprung: DataPath[] = []
      let started = false
      let isCancelled = false
      let lastX = startX
      let lastY = startY
      let current: { spot: FieldDropSpot | null; plan: FieldMovePlan | null; isOverPanel: boolean; text: Element | null; isAccepted: boolean } =
         { spot: null, plan: null, isOverPanel: true, text: null, isAccepted: false }
      let springPath: DataPath | null = null
      let springTimer = 0
      let scrollFrame = 0

      // The document does not change during a drag, so a plan is worked out once per target.
      function planAt(spot: FieldDropSpot): FieldMovePlan {
         const key = `${spot.parentPath ?? ''}|${spot.index}`
         let plan = plans.get(key)
         if (plan === undefined) {
            plan = planFieldMove(typstDocument, path, spot.parentPath, spot.index)
            plans.set(key, plan)
         }
         return plan
      }

      function scheduleSpring(spot: FieldDropSpot | null, plan: FieldMovePlan | null): void {
         const target = spot !== null && spot.kind === 'into' && spot.row.isCollapsed && plan?.problem === null ? spot.row.path : null
         if (target === springPath) return
         window.clearTimeout(springTimer)
         springPath = target
         if (target === null) return
         springTimer = window.setTimeout(() => {
            sprung.push(target)
            onSpringOpen(target)
            springPath = null
            // The opened fields render on the next frame; read the rows again then.
            window.requestAnimationFrame(() => track(lastX, lastY))
         }, SPRING_OPEN_MS)
      }

      function panelState(clientX: number, clientY: number, list: HTMLElement): Omit<FieldRowDrag, 'path' | 'isContainer' | 'pointerX' | 'pointerY'> {
         const listRect = list.getBoundingClientRect()
         if (isSearching) {
            current = { ...current, spot: null, plan: null }
            return { isOverPanel: true, mark: null, pill: pillFor(searchMoveMessage(t), true, -1, 0, FIELD_ROW_GUTTER_PX), textTarget: null, isRefused: true }
         }
         const spot = fieldDropSpot(readRowBoxes(list), path, clientX - listRect.left, clientY)
         const plan = spot === null ? null : planAt(spot)
         current = { ...current, spot, plan }
         scheduleSpring(spot, plan)
         if (spot === null || plan === null || plan.isNoop) return { isOverPanel: true, mark: null, pill: null, textTarget: null, isRefused: false }
         const message = plan.problem === null ? null : moveProblemMessage(plan.problem, path, plan.parentPath, t)
         const isRefused = plan.problem !== null
         if (spot.kind === 'into') {
            const rowTop = spot.row.top - listRect.top
            const mark: FieldDropMark = { kind: 'into', rowPath: spot.row.path, newPath: plan.newPath, isRefused }
            const pill = isRefused && message !== null
               ? pillFor(message, true, rowTop - 4, spot.row.rowBottom - listRect.top + 4, FIELD_ROW_GUTTER_PX + spot.row.depth * FIELD_ROW_INDENT_PX)
               : null
            return { isOverPanel: true, mark, pill, textTarget: null, isRefused }
         }
         const lineTop = spot.lineY - listRect.top
         const indent = FIELD_ROW_GUTTER_PX + spot.depth * FIELD_ROW_INDENT_PX + 2
         const mark: FieldDropMark = { kind: 'line', top: lineTop, left: indent, isRefused }
         let pill: FieldDropPill | null = null
         if (isRefused && message !== null) pill = pillFor(message, true, lineTop - 6, lineTop + 6, Math.max(8, indent - 6))
         else if (!isRefused && plan.newPath !== path) pill = pillFor(newPathMessage(plan.newPath, t), false, lineTop - 6, lineTop + 6, null)
         return { isOverPanel: true, mark, pill, textTarget: null, isRefused }
      }

      function outsideState(clientX: number, clientY: number): Omit<FieldRowDrag, 'path' | 'isContainer' | 'pointerX' | 'pointerY'> {
         window.clearTimeout(springTimer)
         springPath = null
         const under = window.document.elementFromPoint(clientX, clientY)
         if (isContainer) {
            const row = isRootArray ? under?.closest('[data-array-drop]') ?? null : null
            current = { ...current, spot: null, plan: null, text: row, isAccepted: row !== null }
            return { isOverPanel: false, mark: null, pill: null, textTarget: row === null ? null : { isAccepted: true, caret: null }, isRefused: row === null }
         }
         const host = under?.closest('[data-rich="true"]') ?? null
         if (host === null) {
            current = { ...current, spot: null, plan: null, text: null, isAccepted: false }
            return { isOverPanel: false, mark: null, pill: null, textTarget: null, isRefused: false }
         }
         const isAccepted = isChipPath(press, path) && isPathInScope(path, fieldScopeOf(host))
         const range = isAccepted ? window.document.caretRangeFromPoint?.(clientX, clientY) ?? null : null
         const box = range !== null && host.contains(range.startContainer) ? range.getBoundingClientRect() : null
         const caret = box === null || box.height === 0 ? null : { left: box.left, top: box.top, height: box.height }
         current = { ...current, spot: null, plan: null, text: host, isAccepted }
         return { isOverPanel: false, mark: null, pill: null, textTarget: { isAccepted, caret }, isRefused: !isAccepted }
      }

      function track(clientX: number, clientY: number): void {
         const list = listRef.current
         const overPanel = isInside(scrollRef.current, clientX, clientY)
         current = { ...current, isOverPanel: overPanel }
         const state = overPanel && list !== null ? panelState(clientX, clientY, list) : outsideState(clientX, clientY)
         window.document.body.classList.toggle('field-move-refused', state.isRefused)
         setDrag({ path, isContainer, pointerX: clientX, pointerY: clientY, ...state })
      }

      function autoScroll(): void {
         scrollFrame = 0
         const scroller = scrollRef.current
         if (scroller === null || !current.isOverPanel) return
         const rect = scroller.getBoundingClientRect()
         const step = lastY < rect.top + AUTOSCROLL_EDGE_PX ? -AUTOSCROLL_STEP_PX : lastY > rect.bottom - AUTOSCROLL_EDGE_PX ? AUTOSCROLL_STEP_PX : 0
         if (step === 0) return
         const before = scroller.scrollTop
         scroller.scrollTop += step
         if (scroller.scrollTop === before) return
         track(lastX, lastY)
         scrollFrame = window.requestAnimationFrame(autoScroll)
      }

      function cleanup(): void {
         window.removeEventListener('pointermove', handleMove)
         window.removeEventListener('pointerup', handleUp)
         window.removeEventListener('keydown', handleKeyDown, true)
         window.clearTimeout(springTimer)
         window.cancelAnimationFrame(scrollFrame)
         window.document.body.classList.remove('field-moving', 'field-move-refused')
         window.document.body.style.userSelect = ''
         endGesture.current = null
      }

      function handleMove(moveEvent: PointerEvent): void {
         if (isCancelled) return
         lastX = moveEvent.clientX
         lastY = moveEvent.clientY
         if (!started) {
            if (!isPastDragActivation(startX, startY, lastX, lastY)) return
            started = true
            window.document.body.classList.add('field-moving')
            window.document.body.style.userSelect = 'none'
         }
         track(lastX, lastY)
         if (scrollFrame === 0) scrollFrame = window.requestAnimationFrame(autoScroll)
      }

      function handleUp(upEvent: PointerEvent): void {
         cleanup()
         if (!started) return
         // A release over the row fires its click right after this; that click belongs to the drag.
         isDragClick.current = true
         window.setTimeout(() => { isDragClick.current = false }, 0)
         if (isCancelled) return
         setDrag(null)
         if (!current.isOverPanel) {
            if (current.text !== null && current.isAccepted) dispatchFieldDrop(current.text, { path, clientX: upEvent.clientX, clientY: upEvent.clientY })
            onEnd({ kind: 'cancel', sprung })
            return
         }
         if (isSearching) {
            onEnd({ kind: 'refused', message: searchMoveMessage(t), sprung })
            return
         }
         const { plan } = current
         if (plan === null || plan.isNoop) onEnd({ kind: 'cancel', sprung })
         else if (plan.problem !== null) onEnd({ kind: 'refused', message: moveProblemMessage(plan.problem, path, plan.parentPath, t), sprung })
         else onEnd({ kind: 'move', plan, sprung })
      }

      function handleKeyDown(keyEvent: KeyboardEvent): void {
         if (keyEvent.key !== 'Escape' || !started || isCancelled) return
         keyEvent.preventDefault()
         keyEvent.stopPropagation()
         // Nothing moves; the release that follows still belongs to the drag, not to a click on the row.
         isCancelled = true
         window.clearTimeout(springTimer)
         window.cancelAnimationFrame(scrollFrame)
         window.document.body.classList.remove('field-moving', 'field-move-refused')
         setDrag(null)
         onEnd({ kind: 'cancel', sprung })
      }

      endGesture.current = cleanup
      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', handleUp)
      window.addEventListener('keydown', handleKeyDown, true)
   }

   function takeDragClick(): boolean {
      const wasDragClick = isDragClick.current
      isDragClick.current = false
      return wasDragClick
   }

   return { drag, beginDrag, takeDragClick }
}

