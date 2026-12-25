/*
 * The words the Press chrome uses for data types, counts and the places a field is used, in the interface
 * language.
 */

// -- Utils Imports --
import { blockKindLabel, kindOfNode, nodeTextPreview } from '../blockKinds'
import { tableColumnCount } from '../model/bindingOperations'
import { fieldAt } from '../model/dataPath'
import { placedOwnName } from '../model/placedName'
import { hasTableHeader, tableBodyRowCount } from '../model/tableLines'
import { countedArrayOf, itemCountAt, sampleRoot, treeStats } from './sampleValues'
import { recursiveChildKey } from './treeOutline'

// -- Type Imports --
import type { T } from '../../i18n'
import type { BlockNode, DataFieldType, FlowNode, PressLayer } from '../model/types'

// Long enough to recognise a paragraph in a sentence ("Used in 2 places: Bill to, ..."), short enough to list.
const PLACE_NAME_LENGTH = 28

export function dataTypeLabel(type: DataFieldType, t: T): string {
   switch (type) {
      case 'string':  return t.typstDataTypeString
      case 'number':  return t.typstDataTypeNumber
      case 'boolean': return t.typstDataTypeBoolean
      case 'date':    return t.typstDataTypeDate
      case 'color':   return t.typstTypeColor
      case 'image':   return t.typstTypeImage
      case 'array':   return t.typstDataTypeArray
      case 'object':  return t.typstDataTypeObject
   }
}

export function itemCountLabel(count: number, t: T): string {
   return count === 1 ? t.typstDataItemCountOne : t.typstDataItemCount.replace('{count}', String(count))
}

/** What a sample holds, for the lists of samples: "18 items", or "23 items, 3 levels" when the counted array nests its
 *  own kind and the data goes more than one level down. Empty when the fields hold no array. */
export function sampleCountLabel(press: PressLayer, json: string, t: T): string {
   const counted = countedArrayOf(press.fields)
   if (counted === null) return ''
   const childKey = recursiveChildKey(fieldAt(press.fields, counted) ?? {})
   if (childKey !== null) {
      const stats = treeStats(sampleRoot(json), counted, childKey, 0)
      if (stats.levels > 1) return t.typstTreeSampleLevels.replace('{count}', String(stats.items)).replace('{levels}', String(stats.levels))
   }
   return itemCountLabel(itemCountAt(json, counted), t)
}

/** The start of a name too long to list, ended by an ellipsis. A chip ("{path}") is kept whole or left out, and kept
 *  when the name starts with it. */
function shortName(name: string): string {
   if (name.length <= PLACE_NAME_LENGTH) return name
   const end = PLACE_NAME_LENGTH - 1
   const cutChip = [...name.matchAll(/\{[^{}]*\}/g)].find(({ index, 0: chip }) => index < end && index + chip.length > end)
   const cut = cutChip === undefined ? end : cutChip.index === 0 ? cutChip[0].length : cutChip.index
   return cut === name.length ? name : `${name.slice(0, cut).trimEnd()}\u2026`
}

/** A node named in a list of places: the start of its text, a placed item's name, else its kind. */
export function placeName(node: FlowNode, t: T): string {
   const preview = nodeTextPreview(node, Infinity)
   if (preview !== '') return shortName(preview)
   const ownName = placedOwnName(node)
   return ownName !== '' ? shortName(ownName) : blockKindLabel(kindOfNode(node), t)
}

/** A data row as a person counts it in the table: from 1, the header row never counted. */
export function displayedRowNumber(row: number): number {
   return row + 1
}

/** A table's columns, its data rows and whether it prints a header row. */
export interface TableSize {
   columns:   number
   rows:      number
   hasHeader: boolean
}

export function tableSizeOf(table: BlockNode): TableSize {
   return { columns: tableColumnCount(table), rows: tableBodyRowCount(table), hasHeader: hasTableHeader(table) }
}

/** A table's size, "5 col x 1 row + header": its data rows counted, its header row named apart. */
export function tableSizeLabel(size: TableSize, t: T): string {
   const template = size.hasHeader
      ? (size.rows === 1 ? t.typstTableSizeHeaderOne : t.typstTableSizeHeader)
      : (size.rows === 1 ? t.typstTableSizeOne : t.typstTableSize)
   return template.replace('{columns}', String(size.columns)).replace('{rows}', String(size.rows))
}
