/*
 * The boxes a catalog card's drop is resolved against, read off the live Documint canvas on every pointer move, so a
 * scroll or a reflow during the drag is followed. Reads only: nothing here writes to the page.
 */

// -- Lib Imports --
import { endLineKey, type CanvasDropBoxes, type DropListBoxes, type ScreenArea } from '../../lib/documintCatalog/dropTarget'
import { topLevelBoxes } from './cardClickInsert'

// -- Type Imports --
import type { BlockLoc } from '../../lib/document'
import type { BlockBox } from '../../lib/documintCatalog/clickPlace'

// ###########
// # HELPERS #
// ###########

function areaOf(element: Element): ScreenArea {
   const box = element.getBoundingClientRect()
   return { left: box.left, top: box.top, right: box.right, bottom: box.bottom }
}

/** The top of the list's Add block row (or empty card) inside `within`, or null when none is shown there. */
function endTopIn(within: Element, loc: BlockLoc): number | null {
   const row = within.querySelector(`[data-drop-end="${endLineKey(loc)}"]`)
   return row === null ? null : row.getBoundingClientRect().top
}

/** Every section of the canvas, its page slices gathered into one list. */
function readSections(host: HTMLElement): DropListBoxes[] {
   const lists = new Map<string, { areas: ScreenArea[]; blocks: BlockBox[]; endTop: number | null }>()
   for (const slice of host.querySelectorAll<HTMLElement>('[data-section-id]')) {
      const sectionId = slice.getAttribute('data-section-id')
      if (sectionId === null) continue
      const list = lists.get(sectionId) ?? { areas: [], blocks: [], endTop: null }
      list.areas.push(areaOf(slice))
      list.blocks.push(...topLevelBoxes(slice))
      list.endTop = endTopIn(slice, { kind: 'section', sectionId }) ?? list.endTop
      lists.set(sectionId, list)
   }
   return Array.from(lists, ([sectionId, list]) => ({ loc: { kind: 'section', sectionId }, ...list }))
}

/** Every container column of the canvas. */
function readColumns(host: HTMLElement): DropListBoxes[] {
   return Array.from(host.querySelectorAll<HTMLElement>('[data-column-of]')).flatMap(column => {
      const blockId = column.getAttribute('data-column-of')
      const side = column.getAttribute('data-column-side')
      const sectionId = column.closest('[data-section-id]')?.getAttribute('data-section-id')
      if (blockId === null || (side !== 'left' && side !== 'right') || sectionId == null) return []
      const loc: BlockLoc = { kind: 'column', sectionId, blockId, side }
      const blocks = Array.from(column.querySelectorAll('[data-block-id]'), wrapper => {
         const box = wrapper.getBoundingClientRect()
         return { blockId: wrapper.getAttribute('data-block-id') ?? '', top: box.top, bottom: box.bottom }
      })
      return [{ loc, areas: [areaOf(column)], blocks, endTop: endTopIn(column, loc) }]
   })
}

// ##############
// # PUBLIC API #
// ##############

export function readCanvasDropBoxes(host: HTMLElement): CanvasDropBoxes {
   return { sections: readSections(host), columns: readColumns(host) }
}

/** Whether the pointer is over the canvas scroll element, where a dragged card travels as the puck. */
export function isOverCanvasHost(host: HTMLElement, pointerX: number, pointerY: number): boolean {
   const box = host.getBoundingClientRect()
   return pointerX >= box.left && pointerX <= box.right && pointerY >= box.top && pointerY <= box.bottom
}
