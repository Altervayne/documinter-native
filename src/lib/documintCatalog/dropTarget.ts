/*
 * Where a Documint catalog card dropped at the pointer lands, from the boxes the canvas shows. Every list (a section
 * body, a container column) has a gap before each of its blocks and one at its end, on its Add block row. A pointer
 * inside a column takes that column's nearest gap; anywhere else on the sheets it takes the nearest gap of the
 * sections, across page breaks. A container counts as one block of its section, and a block split across pages is one
 * block, its gap on top of its first fragment. A Two columns card over a column is refused. Framework free.
 */

// -- Lib Imports --
import { isNestRefused, type BlockLoc } from '../document'

// -- Type Imports --
import type { BlockType } from '../../types'
import type { BlockBox, NewBlockPlace } from './clickPlace'

// #########
// # TYPES #
// #########

export interface ScreenArea {
   left:   number
   top:    number
   right:  number
   bottom: number
}

/** One list as the canvas shows it. */
export interface DropListBoxes {
   loc:    BlockLoc
   /** Its screen areas: one per page slice for a section, one for a column. */
   areas:  readonly ScreenArea[]
   /** Its blocks' wrappers in document order; a block split across pages has one per fragment. */
   blocks: readonly BlockBox[]
   /** The top of its Add block row, where the end line sits; null when the row is not shown. */
   endTop: number | null
}

export interface CanvasDropBoxes {
   sections: readonly DropListBoxes[]
   columns:  readonly DropListBoxes[]
}

/** A drop between two blocks of a list or at its end, or a spot where the card cannot land. */
export type DocumintDropTarget =
   | Extract<NewBlockPlace, { kind: 'list' }>
   | { kind: 'refused'; reason: 'nest' }

interface Gap {
   y:             number
   beforeBlockId: string | null
}

// ###########
// # HELPERS #
// ###########

function holds(area: ScreenArea, pointerX: number, pointerY: number): boolean {
   return pointerX >= area.left && pointerX <= area.right && pointerY >= area.top && pointerY <= area.bottom
}

/** The gaps of a list: on top of each block's first fragment, then its end. */
function gapsOf(list: DropListBoxes): Gap[] {
   const seen = new Set<string>()
   const gaps: Gap[] = []
   let lastBottom: number | null = null
   for (const box of list.blocks) {
      lastBottom = box.bottom
      if (seen.has(box.blockId)) continue
      seen.add(box.blockId)
      gaps.push({ y: box.top, beforeBlockId: box.blockId })
   }
   const endY = list.endTop ?? lastBottom
   if (endY !== null) gaps.push({ y: endY, beforeBlockId: null })
   return gaps
}

function nearestPlace(lists: readonly DropListBoxes[], pointerY: number): DocumintDropTarget | null {
   let best: { distance: number; place: DocumintDropTarget } | null = null
   for (const list of lists) {
      for (const gap of gapsOf(list)) {
         const distance = Math.abs(gap.y - pointerY)
         if (best !== null && distance >= best.distance) continue
         best = { distance, place: { kind: 'list', loc: list.loc, beforeBlockId: gap.beforeBlockId } }
      }
   }
   return best?.place ?? null
}

/** Whether the pointer is on the sheets: across the sections' width, from the top of the first to the bottom of the
 *  last, page gaps included. */
function isOnSheets(sections: readonly DropListBoxes[], pointerX: number, pointerY: number): boolean {
   const areas = sections.flatMap(list => list.areas)
   if (areas.length === 0) return false
   const top = Math.min(...areas.map(area => area.top))
   const bottom = Math.max(...areas.map(area => area.bottom))
   return pointerY >= top && pointerY <= bottom && areas.some(area => pointerX >= area.left && pointerX <= area.right)
}

// ##############
// # PUBLIC API #
// ##############

/** Where a card of `type` dropped at the pointer lands, or null off the sheets. */
export function documintDropAt(boxes: CanvasDropBoxes, type: BlockType, pointerX: number, pointerY: number): DocumintDropTarget | null {
   const column = boxes.columns.find(list => list.areas.some(area => holds(area, pointerX, pointerY)))
   if (column !== undefined) {
      if (isNestRefused(type, column.loc)) return { kind: 'refused', reason: 'nest' }
      return nearestPlace([column], pointerY)
   }
   if (!isOnSheets(boxes.sections, pointerX, pointerY)) return null
   return nearestPlace(boxes.sections, pointerY)
}

/** The key of the line at the end of a list, on its Add block row. */
export function endLineKey(loc: BlockLoc): string {
   return loc.kind === 'section' ? `end:${loc.sectionId}` : `end:${loc.blockId}:${loc.side}`
}

/** The key of the line a drop shows: the block it goes before, or the end of its list. */
export function dropLineKey(place: Extract<NewBlockPlace, { kind: 'list' }>): string {
   return place.beforeBlockId ?? endLineKey(place.loc)
}
