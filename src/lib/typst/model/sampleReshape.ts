/*
 * The sample values that follow a field when it moves or changes shape. Every edit goes through the in-place
 * JSON editors, so the rest of the developer's text keeps its bytes: a moved value keeps its own text, a removed
 * member takes its comma with it, and a member added to an object follows that object's layout. A location is
 * given as the container segments of a data path (the keys above the field, an array key stepping into each of
 * its items), so a field inside an array's items reaches every item of every sample.
 */

// -- Utils Imports --
import { readJsonText, removeJsonMember, setJsonValue } from './jsonText'

// -- Type Imports --
import type { DataPathSegment } from './dataPath'
import type { JsonNode, JsonObjectNode, JsonStep } from './jsonText'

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

// ###########
// # HELPERS #
// ###########

/** The objects `segments` lead to from `node`, stepping into every item of an array met on the way. */
function objectLocations(node: JsonNode, segments: readonly DataPathSegment[], steps: JsonStep[] = []): ObjectLocation[] {
   if (node.kind !== 'object') return []
   if (segments.length === 0) return [{ steps, node }]
   const [first, ...rest] = segments
   const member = node.members.find(candidate => candidate.key === first.key)
   if (member === undefined) return []
   if (!first.array) return objectLocations(member.value, rest, [...steps, first.key])
   if (member.value.kind !== 'array') return []
   return member.value.items.flatMap((item, index) => objectLocations(item, rest, [...steps, first.key, index]))
}

/** Where a value goes under `node`: every object `segments` lead to, the missing objects on the way created
 *  (an array's items are never created). */
function insertionPoints(node: JsonNode, segments: readonly DataPathSegment[], steps: JsonStep[]): InsertionPoint[] {
   if (node.kind !== 'object') return []
   if (segments.length === 0) return [{ steps, create: [] }]
   const [first, ...rest] = segments
   const member = node.members.find(candidate => candidate.key === first.key)
   if (member === undefined) return segments.some(segment => segment.array) ? [] : [{ steps, create: segments.map(segment => segment.key) }]
   if (!first.array) return insertionPoints(member.value, rest, [...steps, first.key])
   if (member.value.kind !== 'array') return []
   return member.value.items.flatMap((item, index) => insertionPoints(item, rest, [...steps, first.key, index]))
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
export function sampleHoldsKey(json: string, containerSegments: readonly DataPathSegment[], key: string): boolean {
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
export function moveSampleValue(json: string, from: readonly DataPathSegment[], key: string, to: readonly DataPathSegment[]): string {
   const result = readJsonText(json)
   if (!result.ok) return json
   const shared = commonLength(from, to)
   const removals: JsonStep[][] = []
   const insertions: { point: InsertionPoint; valueText: string }[] = []
   for (const scope of objectLocations(result.tree, from.slice(0, shared))) {
      const sources = objectLocations(scope.node, from.slice(shared), scope.steps)
         .filter(location => location.node.members.some(member => member.key === key))
      if (sources.length === 0) continue
      const member = sources[0].node.members.find(candidate => candidate.key === key)
      if (member === undefined) continue
      const valueText = json.slice(member.value.start, member.value.end)
      removals.push(...sources.map(location => location.steps))
      for (const point of insertionPoints(scope.node, to.slice(shared), scope.steps)) insertions.push({ point, valueText })
   }
   // Each edit reads the text again; the locations stay valid since a removal never renumbers an array.
   let text = json
   for (const steps of removals) text = removeJsonMember(text, steps, key) ?? text
   for (const { point, valueText } of insertions) {
      const next = point.create.length === 0
         ? setJsonValue(text, [...point.steps, key], valueText)
         : setJsonValue(text, [...point.steps, point.create[0]], nestedValueText(point.create, key, valueText))
      text = next ?? text
   }
   return text
}

/** Reshapes the value under `key` in every object the container segments lead to. A value of another shape
 *  than the reshape expects is left as it is. */
export function reshapeSampleValues(json: string, containerSegments: readonly DataPathSegment[], key: string, reshape: SampleValueReshape): string {
   const result = readJsonText(json)
   if (!result.ok) return json
   let text = json
   for (const location of objectLocations(result.tree, containerSegments)) {
      const member = location.node.members.find(candidate => candidate.key === key)
      if (member === undefined) continue
      const value = member.value
      let next: string | null = null
      if (reshape === 'clear') {
         next = removeJsonMember(text, location.steps, key)
      } else if (reshape === 'wrap' && value.kind === 'object') {
         next = setJsonValue(text, [...location.steps, key], `[${json.slice(value.start, value.end)}]`)
      } else if (reshape === 'firstItem' && value.kind === 'array') {
         const first = value.items[0]
         next = first === undefined
            ? removeJsonMember(text, location.steps, key)
            : setJsonValue(text, [...location.steps, key], json.slice(first.start, first.end))
      }
      text = next ?? text
   }
   return text
}
