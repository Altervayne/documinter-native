/*
 * The column dividers of the selected grid or table on the Typst page. A divider the page resolves drags the
 * boundary between its two columns: the divider and its chips follow the pointer, snapped to a third, a half and
 * two thirds of the pair and to the other column edges on the page, never letting a column under 8 mm. The cell
 * text trails: the dragged widths are compiled as a preview (not an edit) once the pointer rests or the page has
 * trailed long enough, and the release commits them as one undo step. Escape cancels and the page goes back. A
 * double-click gives a grid equal widths and fits a table's left column to its content.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Hook Imports --
import { useLengthFormat } from './useLengthFormat'

// -- Type Imports --
import type { ClickRegion } from '../lib/typst/compilePreview'
import type { TypstColumnFacts } from '../contexts/TypstEditingContext'
import type { ColumnDividerDrag, ColumnDividersView } from '../lib/typst/columnDividerView'
import type { NodeId, TrackSize, TypstDocument } from '../lib/typst/model/types'

// -- Utils Imports --
import { pageFrameOf, pagePointOf } from '../lib/typst/canvasPages'
import { columnDividerViews } from '../lib/typst/columnDividerView'
import {
   columnEdgesOn, columnNamesOf, columnPartsOf, equalColumnTracks, fittedColumnTracks, setColumnTracks,
} from '../lib/typst/columnDividers'
import { pairStops, snapBoundary } from '../lib/typst/columnLayout'
import { regionsOfCopy } from '../lib/typst/copyRegions'
import { wholeNodeCopy } from '../lib/typst/press/repeatChrome'
import { findNode } from '../lib/typst/model/nodeIndex'
import { resizeAdjacentTracks } from '../lib/typst/model/trackSizing'
import { typstColumnWidthsUndoKind } from '../lib/typst/model/undoKinds'
import { PT_PER_MM } from '../lib/typst/pageContentArea'

// #########
// # TYPES #
// #########

interface ColumnDividerOptions {
   /** The selected grid or table, when its dividers may be dragged; null draws nothing. */
   nodeId:        NodeId | null
   document:      TypstDocument
   /** The document the shown pages were compiled from. */
   drawnDocument: TypstDocument | null
   regions:       readonly ClickRegion[]
   canvasRef:     RefObject<HTMLDivElement | null>
   /** The Snap toggle; Alt frees a drag from snapping either way. */
   snapping:      boolean
   /** The document the page compiles while a divider is dragged, null when it compiles the document itself. */
   onPreview:     (document: TypstDocument | null) => void
}

export interface TypstColumnDividers {
   viewOn:       (page: number) => ColumnDividersView | null
   isActive:     boolean
   /** What the status line says while a divider is dragged. */
   activity:     string | null
   beginDrag:    (index: number, page: number, event: ReactPointerEvent<HTMLElement>) => void
   /** A double-click on a divider: equal widths for a grid, the left column fitted to its content for a table. */
   resetDivider: (index: number) => void
   /** True once for the click that ends a drag, which must not change the selection. */
   takeClick:    () => boolean
}

// #############
// # CONSTANTS #
// #############

const MIN_COLUMN_PT = 8 * PT_PER_MM

// How close on screen a dragged divider has to come to a stop to be caught by it.
const SNAP_THRESHOLD_PX = 8

// The preview compiles once the pointer rests this long, or once the page has trailed the drag this long.
const POINTER_PAUSE_MS = 40
const TRAIL_MS = 140

// ###########
// # HELPERS #
// ###########

function sameTracks(first: readonly TrackSize[], second: readonly TrackSize[]): boolean {
   return JSON.stringify(first) === JSON.stringify(second)
}

// ########
// # HOOK #
// ########

export function useTypstColumnDividers({ nodeId, document, drawnDocument, regions, canvasRef, snapping, onPreview }: ColumnDividerOptions): TypstColumnDividers {
   const { t } = useLang()
   const lengthFormat = useLengthFormat()
   const editing = useTypstEditing()
   const [drag, setDrag] = useState<ColumnDividerDrag | null>(null)
   const [previewTracks, setPreviewTracks] = useState<readonly TrackSize[] | null>(null)
   const clickTaken = useRef(false)
   const nodeIdRef = useRef(nodeId)

   useEffect(() => {
      nodeIdRef.current = nodeId
   })

   const node = nodeId === null ? undefined : findNode(document, nodeId)?.node
   // A grid or table in a repeat's template has dividers in the selected copy only; a table picked in one of its lines
   // has them over the whole table.
   const columnsCopy = nodeId === null ? null : wholeNodeCopy(document, nodeId, editing.selectedCopy)
   const parts = nodeId === null ? [] : columnPartsOf(document, drawnDocument, nodeId, regionsOfCopy(regions, nodeId, columnsCopy))
   const names = node === undefined ? [] : columnNamesOf(node, number => t.typstColumnFallbackName.replace('{number}', String(number)))
   const views = nodeId === null ? new Map<number, ColumnDividersView>() : columnDividerViews(parts, drag, names, {
      share:            t.typstColumnKindShare,
      percent:          t.typstColumnKindPercent,
      auto:             t.typstColumnKindAuto,
      fixed:            t.typstColumnKindFixed,
      chip:             t.typstColumnChip,
      named:            t.typstColumnChipNamed,
      lengthFormat,
   })

   // The Block panel reads the columns off the page: their widths, for a column set to Fixed, and the widths a drag
   // is previewing.
   const factsPart = parts.find(part => part.page === editing.selectedPage) ?? parts[0]
   const columnFacts: TypstColumnFacts | null = nodeId === null || factsPart === undefined
      ? null
      : { nodeId, widthsPt: factsPart.layout.widthsPt, previewTracks }
   const factsKey = JSON.stringify(columnFacts)
   const { noteCanvasFacts } = editing
   const noteColumns = useEffectEvent(() => noteCanvasFacts({ columns: columnFacts }))
   useEffect(() => noteColumns(), [factsKey])

   // A drag outlived by its node (an undo, another selection) ends with nothing written.
   const isDragStale = drag !== null && (nodeId === null || drag.parts[0]?.nodeId !== nodeId)
   useEffect(() => {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (isDragStale) setDrag(null)
   }, [isDragStale])

   function beginDrag(index: number, page: number, event: ReactPointerEvent<HTMLElement>): void {
      const canvas = canvasRef.current
      if (event.button !== 0 || canvas === null || nodeId === null) return
      const part = parts.find(candidate => candidate.page === page)
      const boundary = part?.layout.boundaries.find(candidate => candidate.index === index)
      if (part === undefined || boundary === undefined || !boundary.resolved) return
      event.preventDefault()
      event.stopPropagation()
      const draggedId = nodeId
      const startDocument = document
      const startParts = parts
      const { layout, tracks, gutterPt } = part
      const startX = boundary.x
      const leftWidth = layout.widthsPt[index]
      const rightWidth = layout.widthsPt[index + 1]
      const leftStart = startX - gutterPt / 2 - (leftWidth ?? layout.estimatesPt[index])
      const stops = [
         ...(leftWidth !== null && rightWidth !== null ? pairStops(leftStart, leftWidth, rightWidth, gutterPt) : []),
         ...columnEdgesOn(document, drawnDocument, regions, page, draggedId),
      ]
      // The pointer never takes either column under the minimum; a width the page does not know bounds nothing.
      const lowest = startX - Math.max(0, (leftWidth ?? layout.estimatesPt[index]) - MIN_COLUMN_PT)
      const highest = startX + Math.max(0, (rightWidth ?? layout.estimatesPt[index + 1]) - MIN_COLUMN_PT)
      let latest: readonly TrackSize[] = tracks
      let behindSince: number | null = null
      let pauseTimer: ReturnType<typeof setTimeout> | null = null
      let moved = false

      function flushPreview(): void {
         if (pauseTimer !== null) clearTimeout(pauseTimer)
         pauseTimer = null
         behindSince = null
         setPreviewTracks(latest)
         onPreview(setColumnTracks(startDocument, draggedId, latest).document)
      }
      function requestPreview(): void {
         const now = performance.now()
         if (behindSince === null) behindSince = now
         if (pauseTimer !== null) clearTimeout(pauseTimer)
         if (now - behindSince >= TRAIL_MS) flushPreview()
         else pauseTimer = setTimeout(flushPreview, POINTER_PAUSE_MS)
      }
      function stop(): void {
         if (pauseTimer !== null) clearTimeout(pauseTimer)
         pauseTimer = null
         window.removeEventListener('pointermove', handleMove)
         window.removeEventListener('pointerup', handleUp)
         window.removeEventListener('pointercancel', cancel)
         window.removeEventListener('keydown', handleEscape, true)
         window.document.body.style.userSelect = ''
         // The click the release fires lands on whatever is under the pointer then; it belongs to the drag.
         window.setTimeout(() => { clickTaken.current = false }, 0)
      }
      function cancel(): void {
         stop()
         setDrag(null)
         setPreviewTracks(null)
         if (moved) onPreview(null)
      }
      const isStale = (): boolean => nodeIdRef.current !== draggedId
      function handleMove(moveEvent: PointerEvent): void {
         if (isStale()) {
            cancel()
            return
         }
         const frame = canvas === null ? null : pageFrameOf(canvas, page)
         if (frame === null) return
         const pointer = pagePointOf(frame, moveEvent.clientX, moveEvent.clientY)
         const free = moveEvent.altKey || !snapping
         const snapped = snapBoundary(pointer.x, stops, SNAP_THRESHOLD_PX / frame.pxPerPt, free)
         const x = Math.min(highest, Math.max(lowest, snapped.x))
         const next = resizeAdjacentTracks(tracks, index, x - startX, layout.widthsPt, MIN_COLUMN_PT)
         moved = true
         clickTaken.current = true
         setDrag({ parts: startParts, page, index, x, y: pointer.y, tracks: next })
         if (!sameTracks(next, latest)) {
            latest = next
            requestPreview()
         }
      }
      function handleUp(): void {
         stop()
         setDrag(null)
         setPreviewTracks(null)
         if (!moved) return
         onPreview(null)
         if (isStale()) return
         const written = latest
         if (sameTracks(written, tracks)) return
         editing.commit(typstColumnWidthsUndoKind(draggedId), current => setColumnTracks(current, draggedId, written), { coalesce: false })
      }
      function handleEscape(keyEvent: KeyboardEvent): void {
         if (keyEvent.key !== 'Escape') return
         keyEvent.preventDefault()
         keyEvent.stopPropagation()
         cancel()
      }
      window.document.body.style.userSelect = 'none'
      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', handleUp)
      window.addEventListener('pointercancel', cancel)
      window.addEventListener('keydown', handleEscape, true)
   }

   function resetDivider(index: number): void {
      const tracks = parts[0]?.tracks
      if (nodeId === null || tracks === undefined) return
      const next = parts[0].kind === 'grid' ? equalColumnTracks(tracks.length) : fittedColumnTracks(tracks, index)
      const resetId = nodeId
      editing.commit(typstColumnWidthsUndoKind(resetId), current => setColumnTracks(current, resetId, next), { coalesce: false })
   }

   function takeClick(): boolean {
      if (!clickTaken.current) return false
      clickTaken.current = false
      return true
   }

   const activity = drag === null ? null : t.typstColumnsCompiling.replace('{page}', String(drag.page + 1))

   return {
      viewOn:   page => views.get(page) ?? null,
      isActive: drag !== null,
      activity,
      beginDrag,
      resetDivider,
      takeClick,
   }
}
