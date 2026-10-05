/*
 * The words the Press chrome uses for data types, counts and the places a field is used, in the interface
 * language.
 */

// -- Utils Imports --
import { blockKindLabel, kindOfNode, nodeTextPreview } from '../blockKinds'
import { placedOwnName } from '../model/placedName'

// -- Type Imports --
import type { T } from '../../i18n'
import type { BlockNode, DataFieldType, FlowNode } from '../model/types'

// Long enough to recognise a paragraph in a sentence ("Used in 2 places: Bill to, ..."), short enough to list.
const PLACE_NAME_LENGTH = 28

export function dataTypeLabel(type: DataFieldType, t: T): string {
   switch (type) {
      case 'string':  return t.typstDataTypeString
      case 'number':  return t.typstDataTypeNumber
      case 'boolean': return t.typstDataTypeBoolean
      case 'date':    return t.typstDataTypeDate
      case 'array':   return t.typstDataTypeArray
      case 'object':  return t.typstDataTypeObject
   }
}

export function itemCountLabel(count: number, t: T): string {
   return count === 1 ? t.typstDataItemCountOne : t.typstDataItemCount.replace('{count}', String(count))
}

/** A node named in a list of places: the start of its text, a placed item's name, else its kind. */
export function placeName(node: FlowNode, t: T): string {
   const preview = nodeTextPreview(node, PLACE_NAME_LENGTH)
   if (preview !== '') return preview
   const ownName = placedOwnName(node)
   return ownName !== '' ? ownName.slice(0, PLACE_NAME_LENGTH) : blockKindLabel(kindOfNode(node), t)
}

/** A body row as a person counts it in the table: the header row is row 1 when there is one. */
export function displayedRowNumber(table: BlockNode, row: number): number {
   return row + 1 + ((table.richHeaders?.length ?? 0) > 0 ? 1 : 0)
}
