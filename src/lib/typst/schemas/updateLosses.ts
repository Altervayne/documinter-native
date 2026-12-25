/*
 * What one step of an update takes from a document: sample values, and places of the page that stop reading the field.
 * Read from the document before and after the step, so it counts what the step did and not what it was meant to do.
 */

// -- Utils Imports --
import { arrayAncestors, isPathAtOrUnder } from '../model/dataPath'
import { readJsonText } from '../model/jsonText'
import { pathUsages } from '../model/pressCascade'
import { retypeConsequences } from '../model/pressFieldRetype'
import { pressOf } from '../model/pressLayer'
import { sampleHoldsKey, sampleSegments } from '../model/sampleReshape'
import { placedById, placedFields, shapePatchOf } from './compareSchemas'

// -- Type Imports --
import type { JsonNode } from '../model/jsonText'
import type { FieldUsage, FieldUsageKind } from '../model/pressCascade'
import type { SampleId, TypstDocument } from '../model/types'
import type { PlacedField, SchemaChangeKind } from './compareSchemas'

// #########
// # TYPES #
// #########

/** `rule`: gone, or left with a comparison that no longer reads. */
export type LossKind = 'chip' | 'property' | 'repeat' | 'nested' | 'rule'

export interface StepLosses {
   fieldId:   string
   step:      SchemaChangeKind
   /** The samples that lose the field's value. */
   cleared:   SampleId[]
   /** The samples that keep only its first item. */
   shortened: SampleId[]
   /** The places that stop reading the field, or a field under it. */
   uses:      Record<LossKind, FieldUsage[]>
}

const LOSS_OF_USAGE: Record<FieldUsageKind, LossKind> = {
   chip: 'chip', property: 'property', repeat: 'repeat', nested: 'nested', visibility: 'rule', style: 'rule',
}

/** The steps that can take something. */
const LOSING_STEPS: ReadonlySet<SchemaChangeKind> = new Set<SchemaChangeKind>(['retyped', 'moved', 'removed'])

// ###########
// # HELPERS #
// ###########

/** The text of every plain value in a sample. */
function plainValues(json: string): string[] {
   const read = readJsonText(json)
   const collect = (node: JsonNode): string[] => (node.kind === 'object' ? node.members.flatMap(member => collect(member.value))
      : node.kind === 'array' ? node.items.flatMap(collect) : [json.slice(node.start, node.end)])
   return read.ok ? collect(read.tree) : []
}

/** What `before` holds more times than `after`, compared by `keyOf`. */
function missingFrom<Item>(before: readonly Item[], after: readonly Item[], keyOf: (item: Item) => string): Item[] {
   const left = new Map<string, number>()
   for (const item of after) left.set(keyOf(item), (left.get(keyOf(item)) ?? 0) + 1)
   return before.filter(item => {
      const count = left.get(keyOf(item)) ?? 0
      left.set(keyOf(item), count - 1)
      return count <= 0
   })
}

const usagesOf = (document: TypstDocument): FieldUsage[] => pathUsages(document, () => true)
const usageKey = ({ nodeId, kind, cellId, row, property }: FieldUsage): string => JSON.stringify([nodeId, kind, cellId, row, property])
/** A rule comparing the field twice is one rule. */
const lossKey = (usage: FieldUsage): string => (usage.target === undefined ? usageKey(usage) : JSON.stringify(usage.target))

/** The usages of a kept field a new type stops: rules flagged, and properties back to their own value. */
function stoppedByType(before: TypstDocument, mine: PlacedField, now: PlacedField): FieldUsage[] {
   const consequences = retypeConsequences(before, mine.path, shapePatchOf(now.field))
   if (consequences === null) return []
   const flagged = new Set(consequences.flaggedRules.map(target => JSON.stringify(target)))
   const rules = pathUsages(before, path => isPathAtOrUnder(path, mine.path))
      .filter(({ kind, target }) => (kind === 'visibility' || kind === 'style') && flagged.has(JSON.stringify(target)))
   return [...rules, ...consequences.bindings]
}

// ##########
// # LOSSES #
// ##########

/** What the step on `fieldId` took on the way from `before` to `after`, or null when it took nothing. */
export function stepLosses(before: TypstDocument, after: TypstDocument, { fieldId, step }: Pick<StepLosses, 'fieldId' | 'step'>): StepLosses | null {
   const mine = placedById(placedFields(pressOf(before).fields)).get(fieldId)
   if (!LOSING_STEPS.has(step) || mine === undefined) return null
   const fieldsAfter = pressOf(after).fields
   const now = placedById(placedFields(fieldsAfter)).get(fieldId)
   const losses: StepLosses = { fieldId, step, cleared: [], shortened: [], uses: { chip: [], property: [], repeat: [], nested: [], rule: [] } }

   const samplesAfter = new Map(pressOf(after).samples.map(sample => [sample.id, sample.json]))
   for (const { id, json } of pressOf(before).samples) {
      const next = samplesAfter.get(id) ?? ''
      if (next === json || missingFrom(plainValues(json), plainValues(next), value => value).length === 0) continue
      // A value handed to the items of a list has no first item: what found no item is gone.
      const isCut = now !== undefined && arrayAncestors(now.path).length <= arrayAncestors(mine.path).length
         && sampleHoldsKey(next, sampleSegments(fieldsAfter, now.path), now.field.key)
      losses[isCut ? 'shortened' : 'cleared'].push(id)
   }

   const gone = missingFrom(usagesOf(before), usagesOf(after), usageKey)
   const stopped = step === 'retyped' && now !== undefined ? stoppedByType(before, mine, now)
      : step === 'removed' ? pathUsages(before, path => isPathAtOrUnder(path, mine.path)).filter(usage => LOSS_OF_USAGE[usage.kind] === 'rule') : []
   for (const usage of [...gone, ...stopped]) {
      const kind = LOSS_OF_USAGE[usage.kind]
      const isCounted = (kind === 'rule' || kind === 'property') && losses.uses[kind].some(other => lossKey(other) === lossKey(usage))
      if (!isCounted) losses.uses[kind].push(usage)
   }
   return losses.cleared.length + losses.shortened.length + Object.values(losses.uses).flat().length === 0 ? null : losses
}
