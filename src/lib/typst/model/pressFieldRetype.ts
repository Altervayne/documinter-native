/*
 * A field's new properties, and what a change of shape takes with it. A field holds one value (a string, a
 * number, a date, a boolean), a list of values, an object, or a list of objects; a type change within one shape
 * only drops the formats the new type cannot print. A change of shape is applied with its cascade, in one step:
 * an object and a list of objects turn into each other keeping their fields (the chips reading an object's fields
 * go, since one value becomes one per item; a list's item chips read the object once and its repeat stops, each
 * sample keeping its first item or wrapping its object into a one-item list); any other change of shape drops the
 * child fields and every chip and repeat that can no longer read the field. A rule reading it keeps its
 * comparison, flagged incomplete on read when the new type does not take it. A change of shape clears the field's
 * recursive flag, and the flag of a recursive field it leaves outside every array of objects. Setting the flag on an
 * array of objects ("Same as the enclosing array") drops the fields it held of its own with the chips reading them and leaves the samples alone;
 * clearing it gives the array an empty list of fields. A table nesting through a field whose flag goes stops nesting,
 * counted. retypeConsequences counts all of this first, for the confirm.
 */

// -- Utils Imports --
import { arrayAncestors, canonicalPath, fieldAt, isPathAtOrUnder, lastKey } from './dataPath'
import { mapCondition, mapDocumentPaths, pathUsages, stopNestingThrough, withStoppedNesting } from './pressCascade'
import { clearMisplacedRecursion, formatsForField, holdsFields, printedType, updateFieldAt } from './pressFields'
import { pressOf, unchanged, withPress } from './pressLayer'
import { isChipPath } from './pressScope'
import { bindingUsageProblem } from './propertyBindings'
import { comparisonProblem, conditionComparisons } from './ruleChecks'
import { documentRuleSites } from './ruleSites'
import { reshapeSampleValues, sampleSegments } from './sampleReshape'

// -- Type Imports --
import type { FieldUsage, PathMap } from './pressCascade'
import type { RuleScope } from './ruleChecks'
import type { RuleTarget } from './ruleSites'
import type { Comparison, Condition } from './ruleTypes'
import type { SampleValueReshape } from './sampleReshape'
import type { DataField, DataPath, OperationResult, PressLayer, TypstDocument } from './types'

// #########
// # TYPES #
// #########

/** The field properties a patch may set; a key given as undefined clears that property. */
export type FieldPropertiesPatch = Partial<Pick<DataField, 'type' | 'itemType' | 'label' | 'format' | 'required' | 'digits' | 'currency' | 'note' | 'recursive'>>

/** What a field holds: one value, a list of values, an object, or a list of objects. */
export type FieldShape = 'value' | 'values' | 'object' | 'objects'

export interface RetypeConsequences {
   before:         FieldShape
   after:          FieldShape
   /** Child fields dropped with the change, at every depth. */
   removedFields:  number
   /** Child fields kept (an object and a list of objects turned into each other), at every depth. */
   keptFields:     number
   removedChips:   FieldUsage[]
   removedRepeats: FieldUsage[]
   /** Rule targets whose conditions stop reading the field, or a field under it. */
   flaggedRules:   RuleTarget[]
   /** Properties reading the field, or under it, that the change stops: they print their own value again. */
   bindings:       FieldUsage[]
   /** Recursive flags cleared with the change: the field's own, and those it leaves outside every array of objects. */
   clearedRecursive: number
   /** Table ranges that stop nesting their items because the field they nest through goes, changes shape or loses its flag. */
   stoppedNesting: number
   /** What happens to the field's value in the samples; null leaves it. */
   samples:        SampleValueReshape | null
   /** Something goes: the change asks before it applies. */
   asks:           boolean
}

// ###########
// # HELPERS #
// ###########

type OptionalFieldKey = 'label' | 'format' | 'required' | 'digits' | 'currency' | 'note'

const OPTIONAL_KEYS: readonly OptionalFieldKey[] = ['label', 'format', 'required', 'digits', 'currency', 'note']

function withProperty<Key extends OptionalFieldKey>(field: DataField, key: Key, value: DataField[Key] | undefined): DataField {
   const next = { ...field }
   if (value === undefined || value === '') delete next[key]
   else next[key] = value
   return next
}

export function fieldShape(field: Pick<DataField, 'type' | 'itemType'>): FieldShape {
   if (field.type === 'object') return 'object'
   if (field.type === 'array') return field.itemType === 'object' ? 'objects' : 'values'
   return 'value'
}

function isListShape(shape: FieldShape): boolean {
   return shape === 'values' || shape === 'objects'
}

function descendantCount(field: DataField): number {
   return (field.fields ?? []).reduce((count, child) => count + 1 + descendantCount(child), 0)
}

/** The field `patch` makes of `current`, before any rule check. An array made from another type holds objects
 *  unless the patch names its item type; an object and a list of objects keep their fields through a change
 *  into each other; a format the new type cannot print, and decimals or a currency that no longer apply, go. */
export function patchedField(current: DataField, patch: FieldPropertiesPatch): DataField {
   let next = current
   const type = patch.type ?? current.type
   const itemType = type !== 'array' ? undefined : patch.itemType ?? current.itemType ?? 'object'
   if (type !== current.type || itemType !== current.itemType) {
      const shape = { type, itemType }
      next = { ...next, type }
      delete next.recursive
      if (itemType === undefined) delete next.itemType
      else next.itemType = itemType
      if (holdsFields(shape)) next.fields = holdsFields(current) ? current.fields ?? [] : []
      else delete next.fields
   }
   for (const key of OPTIONAL_KEYS) {
      if (key in patch) next = withProperty(next, key, patch[key])
   }
   if (printedType(next) !== printedType(current)) {
      if (next.format !== undefined && !formatsForField(next).includes(next.format)) delete next.format
      if (printedType(next) !== 'number') delete next.digits
   }
   if (next.format !== 'money') delete next.currency
   if ('recursive' in patch) next = withRecursive(next, patch.recursive === true)
   return next
}

/** The field with its recursive flag set (an array of objects, its own fields dropped) or cleared (an array of
 *  objects gets an empty list of fields). Any other field comes back as it is. */
function withRecursive(field: DataField, recursive: boolean): DataField {
   if (field.type !== 'array') return field
   if (recursive) {
      const { fields: _own, ...rest } = field
      return { ...rest, itemType: 'object', recursive: true }
   }
   if (field.recursive !== true) return field
   const { recursive: _cleared, ...rest } = field
   return holdsFields(rest) && rest.fields === undefined ? { ...rest, fields: [] } : rest
}

/** The property usages among `usages` that read their field before the change and no longer do once the fields are
 *  `press`'s and the paths follow `mapPath`. */
function stoppedBindings(document: TypstDocument, press: PressLayer, usages: readonly FieldUsage[], mapPath: PathMap): FieldUsage[] {
   const reading = usages.flatMap(usage => {
      const { nodeId, cellId, row, property, path } = usage
      if (usage.kind !== 'property' || property === undefined) return []
      return bindingUsageProblem(document, { nodeId, cellId, row, property, path }) === null ? [{ usage, binding: { nodeId, cellId, row, property, path: mapPath(path) ?? path } }] : []
   })
   if (reading.length === 0) return []
   const after = withPress(mapDocumentPaths(document, mapPath, { keepBindings: true }).document, press)
   return reading.filter(({ binding }) => bindingUsageProblem(after, binding) !== null).map(({ usage }) => usage)
}

/** The rule targets with a comparison on the field at `path`, or under it, that reads now and no longer does once the
 *  fields are `fields` and the paths follow `mapPath`. One testing only that the field is there reads any type. */
function stoppedRules(document: TypstDocument, fields: readonly DataField[], path: DataPath, mapPath: PathMap): RuleTarget[] {
   const before = pressOf(document).fields
   const reads = ({ path: left, operand }: Comparison): boolean =>
      isPathAtOrUnder(left, path) || (operand !== undefined && 'field' in operand && isPathAtOrUnder(operand.field, path))
   // Where a repeat stops, the rule reads the items of the one around it.
   const scopeAfter = ({ array, numbered }: RuleScope): RuleScope =>
      ({ array: array === null ? null : mapPath(array) ?? arrayAncestors(array).at(-1) ?? null, numbered })
   const stops = (condition: Condition, scope: RuleScope): boolean => {
      const mapped = conditionComparisons(mapCondition(condition, mapPath))
      return conditionComparisons(condition).some((comparison, index) => reads(comparison)
         && comparisonProblem(before, comparison, scope) === null && comparisonProblem(fields, mapped[index], scopeAfter(scope)) !== null)
   }
   return documentRuleSites(document).filter(({ rules, scope, visibilityScope }) =>
      (rules.visibility !== undefined && stops(rules.visibility.condition, visibilityScope))
      || (rules.styles ?? []).some(rule => stops(rule.condition, scope))).map(site => site.target)
}

// ########
// # PLAN #
// ########

interface RetypePlan {
   fields:       DataField[]
   mapPath:      PathMap
   consequences: RetypeConsequences
}

/** The field tree with `next` at `path`, the path map applying the change to chips, repeats and conditions,
 *  and what it takes with it. Null when no field sits at `path`. */
function planRetype(document: TypstDocument, path: DataPath, next: DataField): RetypePlan | null {
   const press = pressOf(document)
   const current = fieldAt(press.fields, path)
   const updated = updateFieldAt(press.fields, path, () => next)
   if (current === null || updated === null) return null
   const { fields, cleared } = clearMisplacedRecursion(updated)
   const unflagging = current.recursive === true && next.recursive !== true
   const flagging = next.recursive === true && current.recursive !== true
   const clearedRecursive = cleared.length + (unflagging ? 1 : 0)
   const before = fieldShape(current)
   const after = fieldShape(next)
   const nextPress = { ...press, fields }
   const collapses = before === 'objects' && after === 'object'
   const keepsFields = collapses || (before === 'object' && after === 'objects')
   // A repeat over the field survives a change between two kinds of list, except into plain values: the row
   // then has no item fields left to print.
   const keepsRepeat = isListShape(before) && isListShape(after) && after !== 'values'
   const mapPath: PathMap = candidate => {
      // The fields a flagged array held of its own are gone: what read them goes.
      if (flagging && candidate.startsWith(`${path}[].`)) return null
      if (before === after || !isPathAtOrUnder(candidate, path)) return candidate
      if (candidate === path) return keepsRepeat ? candidate : null
      // Without its repeat, nothing reads an item any more, the row number included.
      if (!collapses && !keepsRepeat && candidate.startsWith(`${path}[]`)) return null
      const moved = collapses && candidate.startsWith(`${path}[].`) ? `${path}.${candidate.slice(path.length + 3)}` : candidate
      return isChipPath(nextPress, moved) ? moved : null
   }
   const usages = pathUsages(document, candidate => isPathAtOrUnder(candidate, path))
   const removed = (kind: FieldUsage['kind']): FieldUsage[] => usages.filter(usage => usage.kind === kind && mapPath(usage.path) === null)
   const flaggedRules = stoppedRules(document, fields, path, mapPath)
   const descendants = descendantCount(current)
   // A table nesting through the field stops when the field goes, changes shape or loses its flag.
   const stoppedNesting = usages.filter(usage => usage.kind === 'nested' && (mapPath(usage.path) === null || (unflagging && usage.path === path))).length
   const consequences: RetypeConsequences = {
      before,
      after,
      removedFields:  flagging ? descendants : before === after || keepsFields ? 0 : descendants,
      keptFields:     keepsFields ? descendants : 0,
      removedChips:   removed('chip'),
      removedRepeats: removed('repeat'),
      flaggedRules,
      bindings:       stoppedBindings(document, nextPress, usages, mapPath),
      clearedRecursive,
      stoppedNesting,
      samples:        null,
      asks:           false,
   }
   // A change of shape that clears a flag or stops a tree asks too; turning the flag off alone is its own control's step.
   const losesTree = before !== after && (clearedRecursive > 0 || stoppedNesting > 0)
   consequences.asks = consequences.removedFields > 0 || consequences.removedChips.length > 0 || consequences.removedRepeats.length > 0
      || flaggedRules.length > 0 || consequences.bindings.length > 0 || losesTree
   // A plain value and a list of values keep their samples; any other change of shape clears them when it asks
   // (the confirm says so). One that asks nothing leaves them for the sample window to flag.
   const valueToValues = (before === 'value' && after === 'values') || (before === 'values' && after === 'value')
   if (keepsFields) consequences.samples = collapses ? 'firstItem' : 'wrap'
   else if (before !== after && !valueToValues && consequences.asks) consequences.samples = 'clear'
   return { fields, mapPath, consequences }
}

// ##########
// # PUBLIC #
// ##########

/** What changing the field at `path` by `patch` takes with it, or null when no field sits there. */
export function retypeConsequences(document: TypstDocument, given: DataPath, patch: FieldPropertiesPatch): RetypeConsequences | null {
   const fields = pressOf(document).fields
   const path = canonicalPath(fields, given)
   const current = fieldAt(fields, path)
   if (current === null) return null
   return planRetype(document, path, patchedField(current, patch))?.consequences ?? null
}

/** Replaces the field at `path` by `next`, a change of shape applied with its cascade (retypeConsequences
 *  lists it). `next` has been checked by the caller. */
export function applyRetype(document: TypstDocument, path: DataPath, next: DataField): OperationResult {
   const plan = planRetype(document, path, next)
   if (plan === null) return unchanged(document)
   const press = pressOf(document)
   const reshape = plan.consequences.samples
   const segments = sampleSegments(press.fields, path)
   const samples = reshape === null ? press.samples : press.samples.map(sample => {
      const json = reshapeSampleValues(sample.json, segments, lastKey(path), reshape)
      return json === sample.json ? sample : { ...sample, json }
   })
   const mapped = mapDocumentPaths(document, plan.mapPath, { keepBindings: true })
   // A field that stops being recursive no longer carries the tables nesting through it.
   const nestedOn = fieldAt(press.fields, path)?.recursive === true && fieldAt(plan.fields, path)?.recursive !== true
   const flattened = nestedOn ? stopNestingThrough(mapped.document, path) : { document: mapped.document, touched: [] }
   const result: OperationResult = {
      document: withPress(flattened.document, { ...press, fields: plan.fields, samples }),
      touched:  [...new Set([...mapped.touched, ...flattened.touched])],
   }
   if (plan.consequences.clearedRecursive > 0) result.clearedRecursive = plan.consequences.clearedRecursive
   return withStoppedNesting(document, result)
}
