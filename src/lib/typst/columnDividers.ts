/*
 * The columns of a grid or a table on the rendered pages: its tracks in the model, its extent on every page it
 * shows on, and where each column boundary sits there (a table split across pages has a part on each). Also the
 * one write for a node's column widths, and the names the Block panel lists its columns by.
 */

// -- Type Imports --
import type { ClickRegion } from './compilePreview'
import type { ColumnLayout } from './columnLayout'
import type { HorizontalSide } from './model/placedAnchors'
import type { FlowNode, NodeId, OperationResult, TrackSize, TypstDocument } from './model/types'
import type { PageRect } from './pageContentArea'
import type { Span } from './widthResize'

// -- Utils Imports --
import { columnLayout, columnSpans } from './columnLayout'
import { nodeTextPreview } from './blockKinds'
import { tableColumnCount } from './model/bindingOperations'
import { sideOfAlign } from './model/leafBlock'
import { findNode } from './model/nodeIndex'
import { unchanged } from './model/pressLayer'
import { setGridColumnWidths, setTableColumnWidths } from './model/trackSizing'
import { lengthToPt } from './pageContentArea'

// #########
// # TYPES #
// #########

/** A grid or a table on one page: its box there, its gutter and where its columns sit. A grid also has its cells'
 *  extents as the page drew them, which trail an edit the page has not caught up with. */
export interface ColumnPart {
   nodeId:       NodeId
   kind:         'grid' | 'table'
   page:         number
   box:          PageRect
   gutterPt:     number
   tracks:       TrackSize[]
   layout:       ColumnLayout
   drawnColumns: Span[]
   /** What the layout was resolved from, so the tracks a drag writes resolve the same way. */
   span:         Span
   side:         HorizontalSide
   lines:        readonly number[] | null
}

// #############
// # CONSTANTS #
// #############

const NAME_LENGTH = 24

const ONE_SHARE: TrackSize = { kind: 'fr', value: 1 }

// ###########
// # HELPERS #
// ###########

function sameTracks(first: readonly TrackSize[] | null, second: readonly TrackSize[]): boolean {
   return first !== null && JSON.stringify(first) === JSON.stringify(second)
}

function gutterOf(node: FlowNode): number {
   return node.kind === 'grid' && node.columnGap !== undefined ? lengthToPt(node.columnGap) : 0
}

// ##############
// # PUBLIC API #
// ##############

/** A grid's tracks, or a table's (one share each where it stores none); null for a node without columns. */
export function columnTracksOf(node: FlowNode): TrackSize[] | null {
   if (node.kind === 'grid') return node.columns
   if (node.kind !== 'block' || node.type !== 'table') return null
   return Array.from({ length: tableColumnCount(node) }, (_unused, column) => node.columnWidths?.[column] ?? ONE_SHARE)
}

/** Writes every column width of a grid or a table at once. */
export function setColumnTracks(document: TypstDocument, nodeId: NodeId, tracks: readonly TrackSize[]): OperationResult {
   const node = findNode(document, nodeId)?.node
   if (node?.kind === 'grid') return setGridColumnWidths(document, nodeId, tracks)
   if (node?.kind === 'block' && node.type === 'table') return setTableColumnWidths(document, nodeId, tracks)
   return unchanged(document)
}

/** Every column one share: equal widths. */
export function equalColumnTracks(count: number): TrackSize[] {
   return Array.from({ length: count }, () => ({ ...ONE_SHARE }))
}

/** The tracks with column `index` back to fitting its content. */
export function fittedColumnTracks(tracks: readonly TrackSize[], index: number): TrackSize[] {
   return tracks.map((track, column) => (column === index ? { kind: 'auto' } : track))
}

/** What each column is called: a table's header text, a grid's first-row text, else `fallback(number)`. */
export function columnNamesOf(node: FlowNode, fallback: (number: number) => string): string[] {
   const tracks = columnTracksOf(node) ?? []
   return tracks.map((_track, column) => {
      let text = ''
      if (node.kind === 'grid') {
         const first = node.cells[column]?.body[0]
         text = first === undefined ? '' : nodeTextPreview(first, NAME_LENGTH)
      } else if (node.kind === 'block') {
         text = (node.richHeaders?.[column] ?? []).map(run => run.text).join('').trim().slice(0, NAME_LENGTH)
      }
      return text === '' ? fallback(column + 1) : text
   })
}

/**
 * The parts of the grid or table `nodeId` on the pages, one per region it has. Its tracks come from `document`; the
 * lines a table draws are trusted as they are when `drawnDocument` (the one the pages were drawn from) holds the
 * same tracks. A part whose extent only the compiler knows (inside a columns or placed body) and that draws no
 * lines is left out: the page cannot place its boundaries.
 */
export function columnPartsOf(document: TypstDocument, drawnDocument: TypstDocument | null, nodeId: NodeId, regions: readonly ClickRegion[]): ColumnPart[] {
   const node = findNode(document, nodeId)?.node
   const tracks = node === undefined ? null : columnTracksOf(node)
   if (node === undefined || tracks === null || tracks.length < 2) return []
   const drawnNode = drawnDocument === null ? undefined : findNode(drawnDocument, nodeId)?.node
   const drawnTracks = drawnNode === undefined ? null : columnTracksOf(drawnNode)
   const isDrawn = sameTracks(drawnTracks, tracks)
   const kind = node.kind === 'grid' ? 'grid' : 'table'
   const gutterPt = gutterOf(node)
   const side = node.kind === 'block' ? sideOfAlign(node.align) ?? 'left' : 'left'
   const parts: ColumnPart[] = []
   for (const region of regions) {
      if (region.id !== nodeId) continue
      const lines = kind === 'table' ? region.columnLines ?? null : null
      if (region.containerWidth === undefined && (lines === null || lines.length !== tracks.length + 1)) continue
      const span = { x: region.x, width: region.width }
      const drawnGutter = drawnNode === undefined ? gutterPt : gutterOf(drawnNode)
      const drawnColumns = kind !== 'grid' || drawnTracks === null
         ? []
         : columnSpans(columnLayout({ tracks: drawnTracks, span, gutterPt: drawnGutter, lines: null, isDrawn: true, side }), span, drawnGutter)
      parts.push({
         nodeId,
         kind,
         page:   region.page,
         box:    { x: region.x, y: region.y, width: region.width, height: region.height },
         gutterPt,
         tracks,
         layout: columnLayout({ tracks, span, gutterPt, lines, isDrawn, side }),
         drawnColumns,
         span,
         side,
         lines,
      })
   }
   return parts
}

/** The column edges of every other grid and table on page `page`, which a dragged boundary snaps to. */
export function columnEdgesOn(document: TypstDocument, drawnDocument: TypstDocument | null, regions: readonly ClickRegion[], page: number, excludeId: NodeId): number[] {
   const edges: number[] = []
   const seen = new Set<string>([excludeId])
   for (const region of regions) {
      if (region.page !== page || seen.has(region.id)) continue
      seen.add(region.id)
      for (const part of columnPartsOf(document, drawnDocument, region.id, regions.filter(other => other.page === page))) {
         edges.push(part.box.x, part.box.x + part.box.width)
         for (const boundary of part.layout.boundaries) if (boundary.resolved) edges.push(boundary.x)
      }
   }
   return edges
}
