/*
 * What a property read from the data reads right now, for the line under its chip in the Block panel: the value in
 * the copy picked on the page ("This copy: #6a4c93") for a field of the item a Repeat's template or a repeated row
 * prints, the value in the active sample ("In this sample: #1f3b5c") for any other field, and "empty, prints the
 * fallback" when the value is missing or is not one the page can use (not a hex color, not a path to an image or an
 * image data URI). A data URI shows only its type.
 */

// -- Utils Imports --
import { arrayAncestors, itemValueArray } from '../model/dataPath'
import { hexColorOf, imageValueLabel, safeImagePath } from '../model/dataValues'
import { isJsonObject } from '../model/jsonText'
import { valueAtPath } from '../model/pressData'
import { activeSampleOf, firstValueAt, sampleRoot } from './sampleValues'
import { copyItemOf } from './repeatChrome'

// -- Type Imports --
import type { JsonValue } from '../model/jsonText'
import type { CopyTrail } from '../copyRegions'
import type { DataPath, NodeId, TypstDocument } from '../model/types'
import type { T } from '../../i18n'

// ###########
// # HELPERS #
// ###########

/** The value at `relative` ("brand", "style.accent") inside an item. */
function valueInItem(item: JsonValue | undefined, relative: string): JsonValue | undefined {
   let value: JsonValue | undefined = item
   for (const key of relative.split('.')) {
      value = isJsonObject(value) && Object.hasOwn(value, key) ? value[key] : undefined
   }
   return value
}

/** Whether the page can use a value for a property of `type`. */
function isUsable(value: JsonValue | undefined, type: 'color' | 'image'): boolean {
   return type === 'color' ? hexColorOf(value) !== null : safeImagePath(value) !== null
}

// ##############
// # PUBLIC API #
// ##############

/** The value `path` reads for a property of the node `nodeId`, as the line under its chip says it. */
export function boundValueLine(document: TypstDocument, nodeId: NodeId, path: DataPath, type: 'color' | 'image', copy: CopyTrail | null, t: T): string {
   const arrays = arrayAncestors(path)
   const itemArray = itemValueArray(path)
   let value: JsonValue | undefined
   let inCopy = false
   if (arrays.length === 0) {
      const root = sampleRoot(activeSampleOf(document.press)?.json ?? '')
      value = root !== null && isJsonObject(root) ? valueAtPath(root, path) : undefined
   } else {
      const picked = copyItemOf(document, nodeId, copy)
      const array = arrays[arrays.length - 1]
      if (picked !== null && picked.array === array) {
         inCopy = true
         value = itemArray !== null ? picked.item : valueInItem(picked.item, path.slice(`${array}[].`.length))
      } else {
         const root = sampleRoot(activeSampleOf(document.press)?.json ?? '')
         value = firstValueAt(root, path)
      }
   }
   const shown = isUsable(value, type) && typeof value === 'string' ? imageValueLabel(value.trim()) : t.typstNoValue
   return (inCopy ? t.typstThisCopyValue : t.typstThisDocumentValue).replace('{value}', () => shown)
}
