/*
 * What the column dividers of the selected grid or table draw on each page: a divider on every boundary (a handle
 * where the page resolves it; on a grid, a dimmed line where it cannot), the chips a divider shows while hovered or
 * dragged, and a grid's width chips under the row and its cells' outlines. The dividers and chips follow the model:
 * while a divider is dragged only its boundary moves and only its two columns change width, as the drag rules have
 * it, the rest staying as the drag found it. The dragged boundary sits where the tracks the drag writes put it, their
 * widths rounded as they are stored, so it lands on release where it was drawn. The cell outlines trace the page as it
 * was drawn, so they trail the drag.
 */

// -- Type Imports --
import type { ColumnChipWords } from './columnLayout'
import type { ColumnPart } from './columnDividers'
import type { TrackSize } from './model/types'
import type { PageRect } from './pageContentArea'
import type { Span } from './widthResize'

// -- Utils Imports --
import { columnChipText, columnLayout } from './columnLayout'

// #########
// # TYPES #
// #########

/** A divider being dragged: the parts of its node when the drag started, the boundary, where the pointer holds it
 *  (on `page`) and the tracks the drag would write. */
export interface ColumnDividerDrag {
   parts:  readonly ColumnPart[]
   page:   number
   index:  number
   x:      number
   y:      number
   tracks: readonly TrackSize[]
}

export interface ColumnDividerMark {
   index:      number
   x:          number
   resolved:   boolean
   isDragging: boolean
   leftChip:   string
   rightChip:  string
}

export interface ColumnChip {
   centerX: number
   text:    string
}

export interface ColumnDividersView {
   kind:        'grid' | 'table'
   box:         PageRect
   dividers:    ColumnDividerMark[]
   /** A grid's chips under its row, one per column; none for a table. */
   columnChips: ColumnChip[]
   /** A grid's cells as the page drew them; none for a table. */
   cellOutlines: Span[]
   /** Where the dragged divider's chips sit on this page (the pointer's height); null when none is dragged here. */
   chipY:       number | null
}

export interface ColumnViewWords extends ColumnChipWords {
   /** "{name}: {kind}", naming a table's column on its chip. */
   named: string
}

// ##############
// # PUBLIC API #
// ##############

/** The views of a node's parts by page, the dragged boundary and its two columns taken from `drag`. `names` are
 *  the columns' names, which a table's chips carry. */
export function columnDividerViews(parts: readonly ColumnPart[], drag: ColumnDividerDrag | null, names: readonly string[], words: ColumnViewWords): Map<number, ColumnDividersView> {
   const views = new Map<number, ColumnDividersView>()
   const shownParts = drag !== null ? drag.parts : parts
   for (const part of shownParts) {
      const { layout, gutterPt, box } = part
      const tracks = drag?.tracks ?? part.tracks
      const widths = [...layout.widthsPt]
      const estimates = [...layout.estimatesPt]
      const positions = layout.boundaries.map(boundary => boundary.x)
      if (drag !== null) {
         const written = columnLayout({ tracks: drag.tracks, span: part.span, gutterPt, lines: part.lines, isDrawn: false, side: part.side })
         const landing = written.boundaries[drag.index]?.x ?? drag.x
         const delta = landing - positions[drag.index]
         positions[drag.index] = landing
         for (const [column, sign] of [[drag.index, 1], [drag.index + 1, -1]] as const) {
            const width = widths[column]
            if (width !== null) widths[column] = width + sign * delta
            estimates[column] += sign * delta
         }
      }
      const chipOf = (column: number): string => {
         const text = columnChipText(tracks[column], widths[column], words)
         return part.kind === 'table' ? words.named.replace('{name}', () => names[column] ?? '').replace('{kind}', () => text) : text
      }
      // A table's boundaries resolve from the lines the preview probes on every edge; one that does not yet (the
      // page trailing a new column) shows nothing until it does.
      const dividers = layout.boundaries.map((boundary, position): ColumnDividerMark => ({
         index:      boundary.index,
         x:          positions[position],
         resolved:   boundary.resolved,
         isDragging: drag !== null && drag.index === boundary.index,
         leftChip:   chipOf(boundary.index),
         rightChip:  chipOf(boundary.index + 1),
      })).filter(divider => divider.resolved || part.kind === 'grid')
      const columnChips = part.kind !== 'grid' ? [] : tracks.map((_track, column): ColumnChip => {
         const centerX = column < positions.length
            ? positions[column] - gutterPt / 2 - estimates[column] / 2
            : positions[column - 1] + gutterPt / 2 + estimates[column] / 2
         return { centerX, text: chipOf(column) }
      })
      views.set(part.page, {
         kind:         part.kind,
         box,
         dividers,
         columnChips,
         cellOutlines: (parts.find(live => live.page === part.page) ?? part).drawnColumns,
         chipY:        drag !== null && drag.page === part.page ? drag.y : null,
      })
   }
   return views
}
