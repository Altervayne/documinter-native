/*
 * The data layer of a clipboard payload: which declarations the copied nodes need, which paths a pasted node reads
 * that the receiving document does not declare, and the operation that declares them. A path the target does not
 * declare is kept, never pruned (a paste is not the act that deletes a field), so it is counted for the author to
 * see, and declaring the missing fields is a step of its own.
 */

// -- Utils Imports --
import { childPath, fieldAt, formatDataPath, itemValueArray, parseDataPath, reservedFieldOf } from '../model/dataPath'
import { holdsFields } from '../model/pressFields'
import { pathUsages } from '../model/pressCascade'
import { pressOf, unchanged, withPress } from '../model/pressLayer'
import { serializeField } from '../model/serialize'
import { isDeclaredUsage } from '../model/validate'

// -- Type Imports --
import type { DataField, DataPath, FlowNode, OperationResult, PressLayer, TypstDocument } from '../model/types'

// #########
// # TYPES #
// #########

/** The data paths nodes read that a Press does not declare. */
export interface UnknownFields {
   /** The distinct fields to declare, in the order the nodes first read them. */
   paths: DataPath[]
   /** How many visibility rules read one: an undeclared field reads as missing data, so such a rule may hide its node. */
   rules: number
}

// ###########
// # HELPERS #
// ###########

const NO_DOCUMENT: TypstDocument = { styles: { base: 'plain' }, masters: [], flow: [], assets: {} }

/** The path of the field a usage of `path` reads: an array for a built-in field of its items (its row number, level
 *  or outline) or its item itself, else the path. */
export function declaringPath(path: DataPath): DataPath {
   return reservedFieldOf(path)?.array ?? itemValueArray(path) ?? path
}

/** `path` and every field above it, each as the path of the field itself ('items[].qty' gives 'items' and
 *  'items[].qty'). */
function fieldPathsUpTo(path: DataPath): DataPath[] {
   const segments = parseDataPath(path)
   if (segments === null) return []
   return segments.map((segment, index) => formatDataPath([...segments.slice(0, index), { key: segment.key, array: false }]))
}

function keepWanted(fields: readonly DataField[], wanted: ReadonlySet<DataPath>, parentPath: DataPath | null, parentIsArray: boolean): DataField[] {
   const kept: DataField[] = []
   for (const field of fields) {
      const path = childPath(parentPath, parentIsArray, field.key)
      if (!wanted.has(path)) continue
      const copy = serializeField(field)
      // A recursive field keeps its flag and holds no fields: its items are the enclosing array's, kept above it.
      if (holdsFields(field) && field.recursive !== true) copy.fields = keepWanted(field.fields ?? [], wanted, path, field.type === 'array')
      kept.push(copy)
   }
   return kept
}

// ################
// # DECLARATIONS #
// ################

/** The declarations of `press` that the paths read by `nodes` resolve to, with the fields above them and nothing
 *  else: a field the nodes read keeps its own properties, an object or array only the children they read. */
export function declarationsFor(nodes: readonly FlowNode[], press: PressLayer | undefined): DataField[] {
   if (press === undefined) return []
   const wanted = new Set<DataPath>()
   for (const usage of pathUsages(NO_DOCUMENT, () => true, nodes)) {
      for (const path of fieldPathsUpTo(declaringPath(usage.path))) wanted.add(path)
   }
   return keepWanted(press.fields, wanted, null, false)
}

// ###########
// # UNKNOWN #
// ###########

/** The fields `nodes` read that `press` does not declare, and how many visibility rules read one. */
export function unknownFieldsIn(nodes: readonly FlowNode[], press: PressLayer | undefined): UnknownFields {
   const paths = new Set<DataPath>()
   const rules = new Set<string>()
   for (const usage of pathUsages(NO_DOCUMENT, () => true, nodes)) {
      if (isDeclaredUsage(press, usage.kind, usage.path)) continue
      paths.add(declaringPath(usage.path))
      if (usage.kind === 'visibility') rules.add(`${usage.nodeId}:${JSON.stringify(usage.target)}`)
   }
   return { paths: [...paths], rules: rules.size }
}

// ###########
// # DECLARE #
// ###########

/** `fields` merged into `existing`: a field it lacks is added whole, an object or array of objects both hold is
 *  merged child by child, and one that exists keeps its own declaration (a recursive field on either side holds no
 *  children to merge). The list itself when nothing is added. */
function mergeMissing(existing: readonly DataField[], fields: readonly DataField[]): DataField[] {
   let merged = existing as DataField[]
   for (const field of fields) {
      const index = merged.findIndex(candidate => candidate.key === field.key)
      if (index === -1) {
         merged = [...merged, serializeField(field)]
         continue
      }
      const current = merged[index]
      if (current.type !== field.type || !holdsFields(current) || !holdsFields(field)) continue
      if (current.recursive === true || field.recursive === true) continue
      const children = mergeMissing(current.fields ?? [], field.fields ?? [])
      if (children === current.fields) continue
      merged = merged.slice()
      merged[index] = { ...current, fields: children }
   }
   return merged
}

/** Declares the fields a document lacks, from the declarations a payload carries: no sample value, no change to a
 *  field the document already declares. The document itself when nothing is missing. */
export function declareMissingFields(document: TypstDocument, fields: readonly DataField[]): OperationResult {
   const press = pressOf(document)
   const merged = mergeMissing(press.fields, fields)
   if (merged === press.fields) return unchanged(document)
   return { document: withPress(document, { ...press, fields: merged }), touched: [] }
}

/** How many of `paths` the document declared after an operation that it did not declare before: what "Declare them"
 *  tells the author, so a field declared in the meantime, or one the copy carried no declaration for, is not counted. */
export function newlyDeclared(before: TypstDocument, after: TypstDocument, paths: readonly DataPath[]): number {
   const wasDeclared = (document: TypstDocument, path: DataPath): boolean => fieldAt(document.press?.fields ?? [], path) !== null
   return paths.filter(path => !wasDeclared(before, path) && wasDeclared(after, path)).length
}
