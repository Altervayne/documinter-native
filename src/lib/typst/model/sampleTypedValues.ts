/*
 * The values of one type a sample holds, located: every Color value or every Image value of a sample's data, in
 * field order, the items of an array in their order. The sample images (an Image value names one) and the Sample data
 * window's color swatches (a Color value is one) both read a sample this way.
 */

// -- Utils Imports --
import { childPath } from './dataPath'
import { isJsonObject } from './jsonText'

// -- Type Imports --
import type { JsonObject, JsonStep, JsonValue } from './jsonText'
import type { DataField, DataPath } from './types'

// #########
// # TYPES #
// #########

/** The field types whose values are read by their type alone. */
export type TypedValueKind = 'image' | 'color'

/** One value of a sample: its location from the root, its value path with item indices ('exhibitors[1].logo'), the
 *  field it belongs to (an array of such values for one of its items) and the value. */
export interface TypedValue {
   steps:     JsonStep[]
   path:      string
   fieldPath: DataPath
   value:     JsonValue
}

// ###########
// # HELPERS #
// ###########

function collect(kind: TypedValueKind, fields: readonly DataField[], object: JsonObject, steps: JsonStep[], valuePath: string | null, parentPath: DataPath | null, parentIsArray: boolean, found: TypedValue[]): void {
   for (const field of fields) {
      if (!Object.hasOwn(object, field.key)) continue
      const value = object[field.key]
      const fieldPath = childPath(parentPath, parentIsArray, field.key)
      const path = valuePath === null ? field.key : `${valuePath}.${field.key}`
      const here = [...steps, field.key]
      if (field.type === kind) found.push({ steps: here, path, fieldPath, value })
      else if (field.type === 'object' && isJsonObject(value)) collect(kind, field.fields ?? [], value, here, path, fieldPath, false, found)
      else if (field.type === 'array' && Array.isArray(value)) {
         value.forEach((item, index) => {
            const itemPath = `${path}[${index}]`
            if (field.itemType === kind) found.push({ steps: [...here, index], path: itemPath, fieldPath, value: item })
            else if (field.itemType === 'object' && isJsonObject(item)) collect(kind, field.fields ?? [], item, [...here, index], itemPath, fieldPath, true, found)
         })
      }
   }
}

// ##############
// # PUBLIC API #
// ##############

/** Every value of `kind` in a sample's data, in field order, items in their order. */
export function typedValues(kind: TypedValueKind, fields: readonly DataField[], data: JsonObject): TypedValue[] {
   const found: TypedValue[] = []
   collect(kind, fields, data, [], null, null, false, found)
   return found
}
