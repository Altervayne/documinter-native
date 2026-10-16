/*
 * The sample values that follow a field when it moves or changes shape. Every edit goes through the in-place
 * JSON editors, so the rest of the developer's text keeps its bytes: a moved value keeps its own text, a removed
 * member takes its comma with it, and a member added to an object follows that object's layout. A location is
 * given as the container segments of a data path (the keys above the field, an array key stepping into each of
 * its items), so a field inside an array's items reaches every item of every sample. Where those items hold a
 * recursive field, the segments name it (sampleSegments) and the edit reaches the sub-items at every depth too, so a
 * field of a tree is renamed, moved or reshaped in the whole tree.
 */

// -- Utils Imports --
import { parseDataPath } from './dataPath'
import { jsonNodeAt, readJsonText, removeJsonMember, setJsonValue, withSubItems } from './jsonText'

// -- Type Imports --
import type { DataPathSegment } from './dataPath'
import type { JsonKeyStep, JsonNode, JsonObjectNode, JsonStep, SubItemRoute } from './jsonText'
import type { DataField, DataPath } from './types'

// #########
// # TYPES #
// #########

/** What a change of shape does to the field's value in a sample: wrap an object into a one-item list, keep the
 *  first item of a list of objects, or remove the value. */
export type SampleValueReshape = 'wrap' | 'firstItem' | 'clear'

interface ObjectLocation {
   steps: JsonStep[]
   node:  JsonObjectNode
}

/** Where a value lands: an existing object, and the keys of the objects to create under it on the way. */
interface InsertionPoint {
   steps:  JsonStep[]
   create: string[]
}

/** A container segment as the samples are walked: an array key may name the recursive fields its items hold
 *  (`nested`), through which the walk reaches their sub-items at every depth. */
export type SampleSegment = JsonKeyStep

// ############
// # SEGMENTS #
// ############

/** The routes from an item with these fields to its recursive fields: directly, or through objects. */
function recursiveRoutes(fields: readonly DataField[], above: readonly string[] = []): SubItemRoute[] {
   return fields.flatMap(field => {
      if (field.type === 'array' && field.recursive === true) return [[...above, field.key]]
      if (field.type === 'object') return recursiveRoutes(field.fields ?? [], [...above, field.key])
      return []
   })
}

/** The segments with each array key naming the recursive fields its items hold, read from the fields along the way.
 *  A segment without any keeps its plain form, so a document without a recursive field walks its samples as before. */
export function withNestedRoutes(fields: readonly DataField[], segments: readonly DataPathSegment[]): SampleSegment[] {
   let level: readonly DataField[] | null = fields
   return segments.map(segment => {
      const field: DataField | null = level?.find(candidate => candidate.key === segment.key) ?? null
      level = field?.fields ?? null
      const routes = segment.array && field?.type === 'array' && level !== null ? recursiveRoutes(level) : []
      return routes.length === 0 ? segment : { ...segment, nested: routes }
   })
}

/** The container segments of a field path (the keys above the field), each array key naming the recursive fields
 *  its items hold. */
export function sampleSegments(fields: readonly DataField[], path: DataPath): SampleSegment[] {
   return withNestedRoutes(fields, (parseDataPath(path) ?? []).slice(0, -1))
}

// ###########
// # HELPERS #
// ###########

/** The objects `segments` lead to from `node`, stepping into every item of an array met on the way, and into the
 *  sub-items of each at every depth where the segment names them; in reading order. */
function objectLocations(node: JsonNode, segments: readonly SampleSegment[], steps: JsonStep[] = []): ObjectLocation[] {
   if (node.kind !== 'object') return []
   if (segments.length === 0) return [{ steps, node }]
   const [first, ...rest] = segments
   const member = node.members.find(candidate => candidate.key === first.key)
   if (member === undefined) return []
   if (!first.array) return objectLocations(member.value, rest, [...steps, first.key])
   if (member.value.kind !== 'array') return []
   return member.value.items
      .flatMap((item, index) => withSubItems(item, [...steps, first.key, index], first.nested))
      .flatMap(found => objectLocations(found.node, rest, found.steps))
}

/** Where a value goes under `node`: every object `segments` lead to, the missing objects on the way created
 *  (an array's items are never created). */
function insertionPoints(node: JsonNode, segments: readonly SampleSegment[], steps: JsonStep[]): InsertionPoint[] {
   if (node.kind !== 'object') return []
   if (segments.length === 0) return [{ steps, create: [] }]
   const [first, ...rest] = segments
   const member = node.members.find(candidate => candidate.key === first.key)
   if (member === undefined) return segments.some(segment => segment.array) ? [] : [{ steps, create: segments.map(segment => segment.key) }]
   if (!first.array) return insertionPoints(member.value, rest, [...steps, first.key])
   if (member.value.kind !== 'array') return []
   return member.value.items
      .flatMap((item, index) => withSubItems(item, [...steps, first.key, index], first.nested))
      .flatMap(found => insertionPoints(found.node, rest, found.steps))
}

/** The text of the value under `key` in the object at `steps`, read from the text as it is now. */
function memberValueText(text: string, steps: readonly JsonStep[], key: string): string | null {
   const result = readJsonText(text)
   if (!result.ok) return null
   const object = jsonNodeAt(result.tree, steps)
   const member = object?.kind === 'object' ? object.members.find(candidate => candidate.key === key) : undefined
   return member === undefined ? null : text.slice(member.value.start, member.value.end)
}

function commonLength(first: readonly DataPathSegment[], second: readonly DataPathSegment[]): number {
   let length = 0
   while (length < first.length && length < second.length && first[length].key === second[length].key && first[length].array === second[length].array) length += 1
   return length
}

/** `valueText` under `key`, nested in new objects named by `create`: {"a": {"key": value}}. */
function nestedValueText(create: readonly string[], key: string, valueText: string): string {
   return create.slice(1).reduceRight((inner, outer) => `{${JSON.stringify(outer)}: ${inner}}`, `{${JSON.stringify(key)}: ${valueText}}`)
}

// #########
// # READS #
// #########

/** Whether an object the container segments lead to already holds `key`. */
export function sampleHoldsKey(json: string, containerSegments: readonly SampleSegment[], key: string): boolean {
   const result = readJsonText(json)
   if (!result.ok) return false
   return objectLocations(result.tree, containerSegments).some(location => location.node.members.some(member => member.key === key))
}

// #########
// # EDITS #
// #########

/** Moves the value under `key` from the objects `from` leads to into the objects `to` leads to, creating the
 *  missing objects on the way. Where the two share an array's items, each item keeps its own value. Moving into
 *  an array's items gives each item the value; moving out of them keeps the first item holding one. The text
 *  itself when nothing moves or it is not JSON. */
export function moveSampleValue(json: string, from: readonly SampleSegment[], key: string, to: readonly SampleSegment[]): string {
   const result = readJsonText(json)
   if (!result.ok) return json
   const shared = commonLength(from, to)
   const moves: { sources: JsonStep[][]; points: InsertionPoint[] }[] = []
   for (const scope of objectLocations(result.tree, from.slice(0, shared))) {
      const sources = objectLocations(scope.node, from.slice(shared), scope.steps)
         .filter(location => location.node.members.some(member => member.key === key))
      if (sources.length === 0) continue
      moves.push({ sources: sources.map(location => location.steps), points: insertionPoints(scope.node, to.slice(shared), scope.steps) })
   }
   // Each edit reads the text again; the locations stay valid since a removal never renumbers an array. The scopes go
   // last first, so a sub-item's value has moved before its parent's is read: a value holding sub-items carries them
   // moved already.
   let text = json
   for (const { sources, points } of moves.reverse()) {
      const valueText = memberValueText(text, sources[0], key)
      if (valueText === null) continue
      for (const steps of sources) text = removeJsonMember(text, steps, key) ?? text
      for (const point of points) {
         const next = point.create.length === 0
            ? setJsonValue(text, [...point.steps, key], valueText)
            : setJsonValue(text, [...point.steps, point.create[0]], nestedValueText(point.create, key, valueText))
         text = next ?? text
      }
   }
   return text
}

/** Reshapes the value under `key` in every object the container segments lead to. A value of another shape
 *  than the reshape expects is left as it is. The objects go last first, so a sub-item is reshaped before the parent
 *  whose value holds it is read. */
export function reshapeSampleValues(json: string, containerSegments: readonly SampleSegment[], key: string, reshape: SampleValueReshape): string {
   const result = readJsonText(json)
   if (!result.ok) return json
   let text = json
   for (const location of objectLocations(result.tree, containerSegments).reverse()) {
      const current = readJsonText(text)
      const object = current.ok ? jsonNodeAt(current.tree, location.steps) : null
      const member = object?.kind === 'object' ? object.members.find(candidate => candidate.key === key) : undefined
      if (member === undefined) continue
      const value = member.value
      let next: string | null = null
      if (reshape === 'clear') {
         next = removeJsonMember(text, location.steps, key)
      } else if (reshape === 'wrap' && value.kind === 'object') {
         next = setJsonValue(text, [...location.steps, key], `[${text.slice(value.start, value.end)}]`)
      } else if (reshape === 'firstItem' && value.kind === 'array') {
         const first = value.items[0]
         next = first === undefined
            ? removeJsonMember(text, location.steps, key)
            : setJsonValue(text, [...location.steps, key], text.slice(first.start, first.end))
      }
      text = next ?? text
   }
   return text
}

/** The steps to every object the container segments lead to in a sample, sub-items included where the segments
 *  name them, in reading order; none when the text is not JSON. */
export function sampleObjectSteps(json: string, containerSegments: readonly SampleSegment[]): JsonStep[][] {
   const result = readJsonText(json)
   return result.ok ? objectLocations(result.tree, containerSegments).map(location => location.steps) : []
}
