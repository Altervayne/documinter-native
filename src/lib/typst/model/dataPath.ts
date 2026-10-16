/*
 * Data paths and the field tree they address. A path is the developer's key names joined by '.', each array
 * key followed by '[]' where the path steps into its items: 'client.name', 'items[].qty'. A path ending with
 * '[]' reads the item itself, for an array of plain values ('tags[]'). The path is the contract with the data,
 * so chips, rules and row bindings all hold paths, and one rename rewrites every copy (pressCascade.ts). Keys
 * are restricted so a path always splits back into its keys.
 */

// -- Type Imports --
import type { DataField, DataPath } from './types'

// #########
// # TYPES #
// #########

export interface DataPathSegment {
   key:   string
   /** The path steps into the items of this array key ('[]' follows it). */
   array: boolean
}

// #############
// # CONSTANTS #
// #############

const DATA_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_-]*$/
const SEGMENT_PATTERN = /^([A-Za-z_][A-Za-z0-9_-]*|#|#level|#outline)(\[\])?$/

/** The key of the row-number pseudo-field of an array item: 'items[].#' prints 1, 2, 3... (in a tree, its number
 *  under its parent). */
export const ROW_NUMBER_KEY = '#'

/** The key of an item's level: 1 for an item of the array itself, 2 for its children in a tree, and so on. */
export const LEVEL_KEY = '#level'

/** The key of an item's outline number in a tree: its own number after its parent's, '1.2.1'. */
export const OUTLINE_KEY = '#outline'

/** The keys of the built-in fields of an array item, written after its '[]' as the last segment. A data key
 *  never starts with '#', so none collides with a field of the data. */
export type ReservedKey = typeof ROW_NUMBER_KEY | typeof LEVEL_KEY | typeof OUTLINE_KEY

const RESERVED_KEYS: ReadonlySet<string> = new Set([ROW_NUMBER_KEY, LEVEL_KEY, OUTLINE_KEY])

// ########
// # KEYS #
// ########

/** Whether a string can be a data key. `__proto__` is refused so a key never collides with the object
 *  prototype when data is rebuilt from keys. */
export function isDataKey(key: string): boolean {
   return DATA_KEY_PATTERN.test(key) && key !== '__proto__'
}

// #########
// # PATHS #
// #########

/** The segments of a path, or null when it is not a valid path. A built-in field ('#', '#level', '#outline') only
 *  follows an array's '[]', as the last segment. */
export function parseDataPath(path: string): DataPathSegment[] | null {
   if (path === '') return null
   const segments: DataPathSegment[] = []
   const parts = path.split('.')
   for (let index = 0; index < parts.length; index += 1) {
      const match = SEGMENT_PATTERN.exec(parts[index])
      if (match === null) return null
      const key = match[1]
      const array = match[2] !== undefined
      const isLast = index === parts.length - 1
      const reserved = RESERVED_KEYS.has(key)
      if (reserved && (!isLast || array || index === 0 || !segments[index - 1].array)) return null
      if (!reserved && !isDataKey(key)) return null
      segments.push({ key, array })
   }
   return segments
}

export function isDataPath(path: string): boolean {
   return parseDataPath(path) !== null
}

export function formatDataPath(segments: readonly DataPathSegment[]): DataPath {
   return segments.map(segment => segment.array ? `${segment.key}[]` : segment.key).join('.')
}

/** The path of a field's child: `parent` is the field's own path, `parentIsArray` whether it is an array. */
export function childPath(parent: DataPath | null, parentIsArray: boolean, key: string): DataPath {
   if (parent === null) return key
   return parentIsArray ? `${parent}[].${key}` : `${parent}.${key}`
}

/** Whether `path` is `prefix` itself or a path below it (through an object, through an array's items, or an
 *  array's item itself). */
export function isPathAtOrUnder(path: DataPath, prefix: DataPath): boolean {
   return path === prefix || path === `${prefix}[]` || path.startsWith(`${prefix}.`) || path.startsWith(`${prefix}[].`)
}

/** `path` with its `prefix` part replaced by `replacement`, or `path` itself when it is not at or under
 *  `prefix`. */
export function replacePathPrefix(path: DataPath, prefix: DataPath, replacement: DataPath): DataPath {
   return isPathAtOrUnder(path, prefix) ? replacement + path.slice(prefix.length) : path
}

/** The array paths a path steps into, outermost first: 'sections[].rows[].amount' gives 'sections' and
 *  'sections[].rows'. A path with none reads from the root of the data. */
export function arrayAncestors(path: DataPath): DataPath[] {
   const segments = parseDataPath(path)
   if (segments === null) return []
   const arrays: DataPath[] = []
   segments.forEach((segment, index) => {
      if (segment.array) arrays.push(formatDataPath([...segments.slice(0, index), { key: segment.key, array: false }]))
   })
   return arrays
}

/** Whether a repeat can read the array at `path`: a path stepping into no array, so its items are read from the
 *  root of the data. Every repeat (a table row range, a Repeat, a repeated grid row) goes through this one check. */
export function isRootRepeatPath(path: DataPath): boolean {
   return isDataPath(path) && arrayAncestors(path).length === 0
}

/** The innermost array a path steps into and the path inside one of its items (null when the path reads the item
 *  itself), or null for a path through no array: 'sections[].rows[].amount' gives 'sections[].rows' and 'amount'. */
export function itemPathOf(path: DataPath): { array: DataPath; inItem: DataPath | null } | null {
   const segments = parseDataPath(path)
   if (segments === null) return null
   const last = segments.findLastIndex(segment => segment.array)
   if (last === -1) return null
   const array = formatDataPath([...segments.slice(0, last), { key: segments[last].key, array: false }])
   const rest = segments.slice(last + 1)
   return { array, inItem: rest.length === 0 ? null : formatDataPath(rest) }
}

/** The path of the array whose item itself `path` reads ('tags' for 'tags[]'), or null. */
export function itemValueArray(path: DataPath): DataPath | null {
   return path.endsWith('[]') && isDataPath(path) ? path.slice(0, -2) : null
}

/** The built-in field a path reads and the array whose items carry it ('lines[].#level' gives 'lines' and '#level'),
 *  or null for a path to a field of the data. */
export function reservedFieldOf(path: DataPath): { array: DataPath; key: ReservedKey } | null {
   const marker = path.lastIndexOf('[].#')
   if (marker === -1) return null
   const key = path.slice(marker + 3)
   if (!RESERVED_KEYS.has(key) || !isDataPath(path)) return null
   return { array: path.slice(0, marker), key: key as ReservedKey }
}

export function isRowNumberPath(path: DataPath): boolean {
   return reservedFieldOf(path)?.key === ROW_NUMBER_KEY
}

/** The path of the array a row-number path counts, or null. */
export function rowNumberArray(path: DataPath): DataPath | null {
   const reserved = reservedFieldOf(path)
   return reserved?.key === ROW_NUMBER_KEY ? reserved.array : null
}

// ##############
// # FIELD TREE #
// ##############

/** Called for every field, parents before their children. */
export type FieldVisitor = (field: DataField, path: DataPath, parentPath: DataPath | null) => void

export function walkFields(fields: readonly DataField[], visit: FieldVisitor, parentPath: DataPath | null = null, parentIsArray = false): void {
   for (const field of fields) {
      const path = childPath(parentPath, parentIsArray, field.key)
      visit(field, path, parentPath)
      if (field.fields) walkFields(field.fields, visit, path, field.type === 'array')
   }
}

/** The field a path names, or null. An array is named by its bare path ('items'), its item fields through
 *  '[]' ('items[].qty'); a row-number path and an item-itself path ('tags[]') name no field. A path stepping into
 *  the items of a recursive field reads the fields of the enclosing array's items: 'lines[].sub_lines[].label'
 *  names the field 'lines[].label' names. */
export function fieldAt(fields: readonly DataField[], path: DataPath): DataField | null {
   const segments = parseDataPath(path)
   if (segments === null || segments[segments.length - 1].array) return null
   let level: readonly DataField[] = fields
   let itemFields: readonly DataField[] | null = null
   let found: DataField | null = null
   for (let index = 0; index < segments.length; index += 1) {
      const segment = segments[index]
      found = level.find(field => field.key === segment.key) ?? null
      if (found === null) return null
      const isLast = index === segments.length - 1
      if (isLast) return found
      if (segment.array ? found.type !== 'array' : found.type !== 'object') return null
      if (segment.array && found.recursive === true && itemFields !== null) {
         level = itemFields
         continue
      }
      level = found.fields ?? []
      if (segment.array) itemFields = level
   }
   return found
}

/** The canonical form of a path, the one every chip, rule and binding holds: each step into the items of a
 *  recursive field folded back to the enclosing array's items, so one path serves every depth of the tree.
 *  'lines[].sub_lines[].label' gives 'lines[].label'; the child array itself stays 'lines[].sub_lines'. A path
 *  through no recursive field, or not a path, comes back as it is (the same string). */
export function canonicalPath(fields: readonly DataField[], path: DataPath): DataPath {
   const segments = parseDataPath(path)
   if (segments === null) return path
   const kept: DataPathSegment[] = []
   let level: readonly DataField[] | null = fields
   let enclosing: { fields: readonly DataField[]; length: number } | null = null
   let folded = false
   for (const segment of segments) {
      const found: DataField | null = level?.find(field => field.key === segment.key) ?? null
      if (found !== null && segment.array && found.type === 'array' && found.recursive === true && enclosing !== null) {
         kept.length = enclosing.length
         level = enclosing.fields
         folded = true
         continue
      }
      kept.push(segment)
      if (found === null) level = null
      else if (segment.array) {
         level = found.type === 'array' ? found.fields ?? null : null
         enclosing = level === null ? enclosing : { fields: level, length: kept.length }
      } else {
         level = found.type === 'object' ? found.fields ?? null : null
      }
   }
   return folded ? formatDataPath(kept) : path
}

/** The path of the field holding `path`, and whether it is an array; null for a top-level path. */
export function parentOf(path: DataPath): { path: DataPath; isArray: boolean } | null {
   const segments = parseDataPath(path)
   if (segments === null || segments.length < 2) return null
   const parent = segments[segments.length - 2]
   return { path: formatDataPath([...segments.slice(0, -2), { key: parent.key, array: false }]), isArray: parent.array }
}

/** The last key of a path. */
export function lastKey(path: DataPath): string {
   const dot = path.lastIndexOf('.')
   return dot === -1 ? path : path.slice(dot + 1)
}
