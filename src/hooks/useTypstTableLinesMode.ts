/*
 * The Custom lines mode on the Typst page, on the one table it is open on. Select cells (drag, Shift-click extends)
 * and apply lines from the menu, or draw and erase single edges with the pen and the eraser (Shift held with the pen
 * erases; a press dragged along a line takes every edge of that direction it passes). Weight and color are chosen
 * first and stay for the session. A range touching a repeated row covers every item; the hover shows every printed
 * copy of the edge under the pointer, with a chip saying what a click sets. Each apply and each stroke is one undo
 * step; the lines it draws are held as chrome in their own style until the compile that prints them lands. Escape
 * closes the menu or the color popover, then clears the range, then leaves.
 */

// -- React Imports --
import { useEffect, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { pageFrameOf, pagePointOf } from '../lib/typst/canvasPages'
import { columnNamesOf } from '../lib/typst/columnDividers'
import { tableAt } from '../lib/typst/model/bindingOperations'
import { edgePositionKey, editTableLineEdges, positionOf, printedEdges, sameLineStyle } from '../lib/typst/model/tableLines'
import { typstPropertyUndoKind } from '../lib/typst/model/undoKinds'
import { nodeDisplayName } from '../lib/typst/blockKinds'
import {
   cellAt, cellTextsOf, edgeAt, edgeSegments, printedItemCount, rangeBoxes, rangeEdges, rangeFrom, sameRange, tableLinesParts, tableLinesShapeOf,
} from '../lib/typst/tableLinesGeometry'
import { edgeLabel, rangeLabel } from '../lib/typst/tableLinesWords'
import { regionsOfCopy } from '../lib/typst/copyRegions'
import { wholeNodeCopy } from '../lib/typst/press/repeatChrome'

// -- Type Imports --
import type { AtomBox } from '../lib/typst/atomBoxes'
import type { ClickRegion } from '../lib/typst/compilePreview'
import type { PageRect } from '../lib/typst/pageContentArea'
import type { NodeId, TableEdgePosition, TableLineColor, TableLineEdge, TableLineStyle, TableLineWeight, TypstDocument } from '../lib/typst/model/types'
import type {
   BorderAction, CellRange, EdgeSegment, PrintedCell, RangeBox, TableLinesPart, TableLinesShape,
} from '../lib/typst/tableLinesGeometry'

// #########
// # TYPES #
// #########

export type LinesTool = 'select' | 'pen' | 'eraser'

/** A line drawn as chrome: a hover ghost, an eraser's mark, or a line waiting for its compile. */
export interface LinesMark {
   segment: EdgeSegment
   style:   TableLineStyle
   erase:   boolean
}

/** A chip on the page, in page points, and the side of its point it sits on. */
export interface LinesChip {
   x:     number
   y:     number
   text:  string
   icon:  'range' | 'pen' | 'eraser'
   side:  'above' | 'left' | 'right'
}

/** What the mode draws on one page. */
export interface LinesPageView {
   /** The table's part on the page, which stays unveiled and takes the pointer. */
   bounds:    PageRect
   ranges:    RangeBox[]
   hoverCell: PageRect | null
   ghosts:    LinesMark[]
   held:      LinesMark[]
   chip:      LinesChip | null
}

interface ModeOptions {
   canvasRef:     RefObject<HTMLDivElement | null>
   /** The document the shown pages were compiled from. */
   drawnDocument: TypstDocument | null
   regions:       readonly ClickRegion[]
   atomBoxes:     readonly AtomBox[]
   /** How many items an array holds in the active sample. */
   itemCount:     (array: string) => number
}

export interface TypstTableLinesMode {
   tableId:     NodeId | null
   tableName:   string
   viewOn:      (page: number) => LinesPageView | null
   tool:        LinesTool
   setTool:     (tool: LinesTool) => void
   weight:      TableLineWeight
   setWeight:   (weight: TableLineWeight) => void
   color:       TableLineColor
   /** Picks a color; Custom opens the color popover beside `anchor`. */
   pickColor:   (color: TableLineColor, anchor: DOMRect | null) => void
   /** The color a Custom line takes: the one picked, else the popover's starting value. */
   customHex:   string
   /** The color picked in the popover, null before the first pick. */
   pickedHex:   string | null
   setCustomHex: (hex: string) => void
   swatchAnchor: DOMRect | null
   closeSwatch: () => void
   canApply:    boolean
   rangeText:   string | null
   applyMenu:   { x: number; y: number } | null
   openApplyMenu:  (x: number, y: number) => void
   closeApplyMenu: () => void
   apply:       (action: BorderAction) => void
   clearRange:  () => void
   leave:       () => void
   onPointerDown:  (page: number, event: ReactPointerEvent<HTMLElement>) => void
   onPointerMove:  (page: number, event: ReactPointerEvent<HTMLElement>) => void
   onPointerLeave: () => void
   onContextMenu:  (page: number, event: ReactMouseEvent<HTMLElement>) => void
}

// #############
// # CONSTANTS #
// #############

// How close on screen the pointer has to come to an edge for the pen to take it.
const EDGE_REACH_PX = 5

// How far a range drag may stray above or below a part and still pick its cells.
const PART_SLACK_PX = 20

const DEFAULT_CUSTOM_HEX = '#b5673f'

// ###########
// # HELPERS #
// ###########

function styleWith(weight: TableLineWeight, color: TableLineColor, hex: string): TableLineStyle {
   return color === 'custom' ? { weight, color, hex } : { weight, color }
}

function partBounds(part: TableLinesPart): PageRect {
   const x = part.columns[0]
   const y = part.rows[0]?.top ?? 0
   return { x, y, width: part.columns[part.columns.length - 1] - x, height: (part.rows[part.rows.length - 1]?.bottom ?? y) - y }
}

function sameCell(first: PrintedCell | null, second: PrintedCell | null): boolean {
   return first?.page === second?.page && first?.rowIndex === second?.rowIndex && first?.column === second?.column
}

// ########
// # HOOK #
// ########

export function useTypstTableLinesMode({ canvasRef, drawnDocument, regions, atomBoxes, itemCount }: ModeOptions): TypstTableLinesMode {
   const { t } = useLang()
   const editing = useTypstEditing()
   const { document, linesMode: tableId, leaveLines } = editing
   const [tool, setTool] = useState<LinesTool>('select')
   const [weight, setWeight] = useState<TableLineWeight>('thin')
   const [color, setColor] = useState<TableLineColor>('rule')
   const [pickedHex, setPickedHex] = useState<string | null>(null)
   const customHex = pickedHex ?? DEFAULT_CUSTOM_HEX
   const [swatchAnchor, setSwatchAnchor] = useState<DOMRect | null>(null)
   const [range, setRange] = useState<CellRange | null>(null)
   const [applyMenu, setApplyMenu] = useState<{ x: number; y: number } | null>(null)
   const [hoverCell, setHoverCell] = useState<PrintedCell | null>(null)
   const [hoverEdge, setHoverEdge] = useState<{ position: TableEdgePosition; page: number; x: number; y: number; erase: boolean } | null>(null)
   const [stroke, setStroke] = useState<{ marks: TableEdgePosition[]; erase: boolean } | null>(null)
   const [owner, setOwner] = useState<NodeId | null>(tableId)
   // The cell a Shift-click extends the range from.
   const [anchor, setAnchor] = useState<PrintedCell | null>(null)

   // A mode opened on another table, or closed, starts clean.
   if (owner !== tableId) {
      setOwner(tableId)
      setRange(null)
      setApplyMenu(null)
      setHoverCell(null)
      setHoverEdge(null)
      setStroke(null)
      setSwatchAnchor(null)
      setAnchor(null)
   }

   const table = tableId === null ? null : tableAt(document, tableId)
   const drawnTable = tableId === null || drawnDocument === null ? null : tableAt(drawnDocument, tableId)
   const shape: TableLinesShape | null = drawnTable === null ? null : tableLinesShapeOf(drawnTable, drawnDocument?.press !== undefined)
   const repeatArray = drawnTable?.rowBindings?.find(binding => binding.repeat !== undefined)?.repeat
   const parts = shape === null || tableId === null
      ? []
      : tableLinesParts(shape, regionsOfCopy(regions, tableId, wholeNodeCopy(document, tableId, editing.selectedCopy)), cellTextsOf(atomBoxes, tableId), repeatArray === undefined ? 0 : itemCount(repeatArray))
   const style = styleWith(weight, color, customHex)
   const breaks = parts.length > 1
   const columnNames = table === null ? [] : columnNamesOf(table, number => t.typstColumnFallbackName.replace('{number}', String(number)))
   const items = printedItemCount(parts)

   // Escape: the menu or the popover first, then the range, then the mode. Taken before template mode's own.
   const isOpen = tableId !== null
   const hasRange = range !== null
   const hasMenu = applyMenu !== null || swatchAnchor !== null
   useEffect(() => {
      if (!isOpen) return
      function handleKey(event: KeyboardEvent): void {
         if (event.key !== 'Escape' || event.defaultPrevented) return
         if (editing.editor !== null || window.document.querySelector('[aria-modal="true"]') !== null) return
         // An open context menu takes its own Escape (its apply menu included, which closes through its onClose).
         if (window.document.querySelector('[data-context-menu]') !== null) return
         event.preventDefault()
         if (hasMenu) {
            setApplyMenu(null)
            setSwatchAnchor(null)
         } else if (hasRange) {
            setRange(null)
         } else {
            leaveLines()
         }
      }
      window.addEventListener('keydown', handleKey, true)
      return () => window.removeEventListener('keydown', handleKey, true)
   }, [isOpen, hasMenu, hasRange, editing.editor, leaveLines])

   function commitEdges(set: readonly TableLineEdge[], remove: readonly TableEdgePosition[]): void {
      if (tableId === null) return
      const id = tableId
      editing.commit(typstPropertyUndoKind(id, 'lines'), current => editTableLineEdges(current, id, set, remove), { coalesce: false })
   }

   function apply(action: BorderAction): void {
      if (range === null || shape === null) return
      const positions = rangeEdges(shape, range, action)
      if (action === 'clear') commitEdges([], positions)
      else commitEdges(positions.map((position): TableLineEdge => ({ ...position, ...style })), [])
      setApplyMenu(null)
   }

   function pointOn(page: number, clientX: number, clientY: number): { x: number; y: number; pxPerPt: number } | null {
      const canvas = canvasRef.current
      const frame = canvas === null ? null : pageFrameOf(canvas, page)
      return frame === null ? null : { ...pagePointOf(frame, clientX, clientY), pxPerPt: frame.pxPerPt }
   }

   /** The cell under a screen point on whichever part of the table it is over: a range can run across a break. */
   function cellAtClient(clientX: number, clientY: number): PrintedCell | null {
      for (const part of parts) {
         const point = pointOn(part.page, clientX, clientY)
         if (point === null) continue
         const bounds = partBounds(part)
         const slack = PART_SLACK_PX / point.pxPerPt
         if (point.y >= bounds.y - slack && point.y <= bounds.y + bounds.height + slack) return cellAt(parts, part.page, point.x, point.y, true)
      }
      return null
   }

   function edgeAtClient(clientX: number, clientY: number): { position: TableEdgePosition; page: number; x: number; y: number } | null {
      if (shape === null) return null
      for (const part of parts) {
         const point = pointOn(part.page, clientX, clientY)
         if (point === null) continue
         const hit = edgeAt(parts, shape, part.page, point.x, point.y, EDGE_REACH_PX / point.pxPerPt)
         if (hit !== null) return { position: hit.position, page: part.page, x: point.x, y: point.y }
      }
      return null
   }

   function beginRange(page: number, event: ReactPointerEvent<HTMLElement>): void {
      const point = pointOn(page, event.clientX, event.clientY)
      const cell = point === null ? null : cellAt(parts, page, point.x, point.y, true)
      if (cell === null) return
      const from = event.shiftKey && anchor !== null ? anchor : cell
      setAnchor(from)
      setRange(rangeFrom(from, cell))
      setHoverCell(null)
      function handleMove(moveEvent: PointerEvent): void {
         const current = cellAtClient(moveEvent.clientX, moveEvent.clientY)
         if (current === null) return
         const next = rangeFrom(from, current)
         setRange(previous => (sameRange(previous, next) ? previous : next))
      }
      function handleUp(): void {
         window.removeEventListener('pointermove', handleMove)
         window.removeEventListener('pointerup', handleUp)
      }
      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', handleUp)
   }

   function beginStroke(page: number, event: ReactPointerEvent<HTMLElement>): void {
      if (shape === null) return
      const point = pointOn(page, event.clientX, event.clientY)
      const first = point === null ? null : edgeAt(parts, shape, page, point.x, point.y, EDGE_REACH_PX / point.pxPerPt)
      if (first === null) return
      const erase = tool === 'eraser' || (tool === 'pen' && event.shiftKey)
      const strokeStyle = style
      const marks = new Map<string, TableEdgePosition>([[edgePositionKey(first.position), first.position]])
      setStroke({ marks: [...marks.values()], erase })
      setHoverEdge(null)
      function handleMove(moveEvent: PointerEvent): void {
         const hit = edgeAtClient(moveEvent.clientX, moveEvent.clientY)
         if (first === null || hit === null || hit.position.axis !== first.position.axis || marks.has(edgePositionKey(hit.position))) return
         marks.set(edgePositionKey(hit.position), hit.position)
         setStroke({ marks: [...marks.values()], erase })
      }
      function handleUp(): void {
         window.removeEventListener('pointermove', handleMove)
         window.removeEventListener('pointerup', handleUp)
         setStroke(null)
         const positions = [...marks.values()]
         if (erase) commitEdges([], positions)
         else commitEdges(positions.map((position): TableLineEdge => ({ ...position, ...strokeStyle })), [])
      }
      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', handleUp)
   }

   function onPointerDown(page: number, event: ReactPointerEvent<HTMLElement>): void {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      setApplyMenu(null)
      if (tool === 'select') beginRange(page, event)
      else beginStroke(page, event)
   }

   function onPointerMove(page: number, event: ReactPointerEvent<HTMLElement>): void {
      if (stroke !== null || event.buttons !== 0 || shape === null) return
      const point = pointOn(page, event.clientX, event.clientY)
      if (point === null) return
      if (tool === 'select') {
         const cell = cellAt(parts, page, point.x, point.y, false)
         setHoverCell(current => (sameCell(current, cell) ? current : cell))
         return
      }
      const hit = edgeAt(parts, shape, page, point.x, point.y, EDGE_REACH_PX / point.pxPerPt)
      const erase = tool === 'eraser' || event.shiftKey
      setHoverEdge(hit === null ? null : { position: hit.position, page, x: point.x, y: point.y, erase })
   }

   function onContextMenu(page: number, event: ReactMouseEvent<HTMLElement>): void {
      event.preventDefault()
      event.stopPropagation()
      if (tool !== 'select') return
      const point = pointOn(page, event.clientX, event.clientY)
      const cell = point === null ? null : cellAt(parts, page, point.x, point.y, true)
      if (cell === null) return
      const rank = cell.row === 'header' ? -1 : cell.row
      const isInside = range !== null && rank >= range.firstRow && rank <= range.lastRow && cell.column >= range.firstColumn && cell.column <= range.lastColumn
      if (!isInside) {
         setAnchor(cell)
         setRange(rangeFrom(cell, cell))
      }
      setApplyMenu({ x: event.clientX, y: event.clientY })
   }

   // The lines the model has and the page has not printed yet, in their own style.
   const drawnEdges = new Map((drawnTable === null ? [] : printedEdges(drawnTable)).map(edge => [edgePositionKey(edge), edge]))
   const pendingEdges = (table === null || table.lines !== 'custom' ? [] : table.lineEdges ?? []).filter(edge => {
      const drawn = drawnEdges.get(edgePositionKey(edge))
      return drawn === undefined || !sameLineStyle(drawn, edge)
   })
   const currentEdges = new Map((table === null ? [] : printedEdges(table)).map(edge => [edgePositionKey(edge), edge]))


   function viewOn(page: number): LinesPageView | null {
      const partIndex = parts.findIndex(part => part.page === page)
      const part = parts[partIndex]
      if (part === undefined || shape === null) return null
      const onPage = (segments: EdgeSegment[]): EdgeSegment[] => segments.filter(segment => segment.page === page)
      const held: LinesMark[] = pendingEdges.flatMap(edge => onPage(edgeSegments(parts, shape, positionOf(edge))).map(segment => ({ segment, style: edge, erase: false })))
      const ghosts: LinesMark[] = []
      let chip: LinesChip | null = null
      if (stroke !== null) {
         for (const position of stroke.marks) {
            const existing = currentEdges.get(edgePositionKey(position))
            if (stroke.erase && existing === undefined) continue
            for (const segment of onPage(edgeSegments(parts, shape, position))) ghosts.push({ segment, style: stroke.erase && existing !== undefined ? existing : style, erase: stroke.erase })
         }
      } else if (hoverEdge !== null && tool !== 'select') {
         const existing = currentEdges.get(edgePositionKey(hoverEdge.position))
         const all = edgeSegments(parts, shape, hoverEdge.position)
         if (!hoverEdge.erase || existing !== undefined) {
            for (const segment of onPage(all)) ghosts.push({ segment, style: hoverEdge.erase && existing !== undefined ? existing : style, erase: hoverEdge.erase })
            if (hoverEdge.page === page) {
               const text = edgeLabel(shape, hoverEdge.position, all.length, breaks, t)
               const icon = hoverEdge.erase ? 'eraser' : 'pen'
               if (hoverEdge.position.axis === 'horizontal') {
                  const column = hoverEdge.position.column
                  const middle = (part.columns[column] + part.columns[column + 1]) / 2
                  const nearest = onPage(all).reduce<EdgeSegment | null>((best, segment) => (best === null || Math.abs(segment.at - hoverEdge.y) < Math.abs(best.at - hoverEdge.y) ? segment : best), null)
                  chip = { x: middle, y: nearest?.at ?? hoverEdge.y, text, icon, side: 'above' }
               } else {
                  const x = part.columns[hoverEdge.position.boundary]
                  chip = { x, y: hoverEdge.y, text, icon, side: hoverEdge.position.boundary <= 1 ? 'left' : 'right' }
               }
            }
         }
      }
      const ranges = range === null || tool !== 'select' ? [] : rangeBoxes(parts, range).filter(box => box.page === page)
      if (range !== null && chip === null && partIndex === 0 && ranges.length > 0) {
         chip = { x: ranges[0].x, y: part.rows[0].top, text: rangeLabel(shape, range, columnNames, items, t), icon: 'range', side: 'above' }
      }
      let hover: PageRect | null = null
      if (tool === 'select' && hoverCell !== null && hoverCell.page === page) {
         const printed = part.rows[hoverCell.rowIndex]
         if (printed !== undefined) hover = { x: part.columns[hoverCell.column], y: printed.top, width: part.columns[hoverCell.column + 1] - part.columns[hoverCell.column], height: printed.bottom - printed.top }
      }
      return { bounds: partBounds(part), ranges, hoverCell: hover, ghosts, held, chip }
   }

   return {
      tableId,
      tableName:  table === null ? '' : nodeDisplayName(table, t, 32),
      viewOn,
      tool,
      setTool:    next => {
         setTool(next)
         setHoverCell(null)
         setHoverEdge(null)
      },
      weight,
      setWeight,
      color,
      pickColor:  (next, anchor) => {
         setColor(next)
         setSwatchAnchor(next === 'custom' ? anchor : null)
      },
      customHex,
      pickedHex,
      setCustomHex: setPickedHex,
      swatchAnchor,
      closeSwatch: () => setSwatchAnchor(null),
      canApply:   range !== null && tool === 'select',
      rangeText:  range === null || shape === null ? null : rangeLabel(shape, range, columnNames, items, t),
      applyMenu,
      openApplyMenu:  (x, y) => { if (range !== null) setApplyMenu({ x, y }) },
      closeApplyMenu: () => setApplyMenu(null),
      apply,
      clearRange: () => {
         setRange(null)
         setApplyMenu(null)
      },
      leave:      leaveLines,
      onPointerDown,
      onPointerMove,
      onPointerLeave: () => {
         setHoverCell(null)
         setHoverEdge(null)
      },
      onContextMenu,
   }
}
