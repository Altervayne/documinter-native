/*
 * What the page chrome draws for data on one page: an underline mark per printed piece of a bound value, and the
 * bracket along the rows a selected table's repeat generated there. Read from the compile's atom boxes and node
 * boxes, matched to the document as it is now.
 */

// -- Utils Imports --
import { chipPathOfBox } from '../atomBoxes'
import { tableAt } from '../model/bindingOperations'
import { regionOf } from '../copyRegions'

// -- Type Imports --
import type { AtomBox } from '../atomBoxes'
import type { ClickRegion } from '../compilePreview'
import type { DataPath, NodeId, TypstDocument } from '../model/types'

export interface DataMark {
   nodeId: NodeId
   path:   DataPath
   x:      number
   y:      number
   width:  number
   height: number
   /** The copy of a repeat the value printed in. */
   copy?:  number[]
}

export interface RepeatBracket {
   /** The table's left edge and the generated rows' extent on this page, in points. */
   x:           number
   top:         number
   bottom:      number
   array:       DataPath
   /** The rows continue from the page before, or onto the page after. */
   opensTop:    boolean
   opensBottom: boolean
}

export function pageDataMarks(document: TypstDocument, atomBoxes: readonly AtomBox[], page: number): DataMark[] {
   const marks: DataMark[] = []
   for (const box of atomBoxes) {
      if (box.page !== page || box.width <= 0) continue
      const path = chipPathOfBox(document, box)
      if (path !== null) marks.push({ nodeId: box.nodeId, path, x: box.x, y: box.y, width: box.width, height: box.height, ...(box.copy === undefined ? {} : { copy: box.copy }) })
   }
   return marks
}

/** The bracket of a selected table whose row repeats, on one page: from the first to the last value its
 *  repeated rows printed there. Null when the table is not selected, does not repeat, or prints no repeated
 *  value on this page. */
export function repeatBracketOnPage(
   document:   TypstDocument,
   atomBoxes:  readonly AtomBox[],
   clickMap:   readonly ClickRegion[],
   page:       number,
   selectedId: NodeId | null,
): RepeatBracket | null {
   if (selectedId === null) return null
   const table = tableAt(document, selectedId)
   const binding = table?.rowBindings?.find(candidate => candidate.repeat !== undefined)
   if (table === null || binding === undefined || binding.repeat === undefined) return null
   const inRepeat = (box: AtomBox): boolean => box.nodeId === selectedId && box.field.kind === 'cell' && !box.field.header
      && box.field.row >= binding.row && box.field.row < binding.row + (binding.rowCount ?? 1)
   const repeated = atomBoxes.filter(inRepeat)
   const here = repeated.filter(box => box.page === page)
   const region = regionOf(clickMap, selectedId, page, null)
   if (here.length === 0 || region === undefined) return null
   return {
      x:           region.x,
      top:         Math.min(...here.map(box => box.y)),
      bottom:      Math.max(...here.map(box => box.y + box.height)),
      array:       binding.repeat,
      opensTop:    repeated.some(box => box.page < page),
      opensBottom: repeated.some(box => box.page > page),
   }
}
