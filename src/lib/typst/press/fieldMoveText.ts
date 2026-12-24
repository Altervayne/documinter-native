/*
 * What the Data panel says about moving and retyping a field: why a drop is refused, the short reason a Move to
 * destination is off, the toast after a move, and the confirm before a change of shape. A message is a template
 * with its values, so the panel can set the paths in mono while a toast or a tooltip reads it as plain text.
 */

// -- Utils Imports --
import { walkFields } from '../model/dataPath'
import { holdsFields } from '../model/pressFields'

// -- Type Imports --
import type { T } from '../../i18n'
import type { FieldUsage } from '../model/pressCascade'
import type { FieldMovePlan, MoveFieldProblem } from '../model/pressFieldMoves'
import type { RetypeConsequences } from '../model/pressFieldRetype'
import type { RuleTarget } from '../model/ruleSites'
import type { DataField, DataPath, NodeId } from '../model/types'

// #########
// # TYPES #
// #########

/** A sentence with `{name}` placeholders; the values named in `code` are paths or keys, shown in mono. */
export interface FieldMessage {
   template: string
   values:   Record<string, string>
   code:     readonly string[]
}

export interface UsageCounts {
   chips:    number
   rules:    number
   repeats:  number
   /** Properties read from the data. */
   bindings: number
   total:    number
}

/** A Move to destination: the root (null) or an object or array of objects, in tree order. */
export interface MoveDestination {
   path:    DataPath | null
   isArray: boolean
}

// ###########
// # HELPERS #
// ###########

/** "a, b and c", in the interface language. */
function joinList(parts: readonly string[], t: T): string {
   if (parts.length <= 1) return parts.join('')
   return `${parts.slice(0, -1).join(', ')}${t.typstDataAnd}${parts[parts.length - 1]}`
}

function counted(count: number, one: string, many: string): string {
   return count === 1 ? one : many.replace('{count}', String(count))
}

function capitalize(text: string): string {
   return text.charAt(0).toUpperCase() + text.slice(1)
}

/** The template with its values set in, as plain text. */
export function messageText(message: FieldMessage): string {
   return message.template.replace(/\{(\w+)\}/g, (whole, name: string) => message.values[name] ?? whole)
}

function keyOf(path: DataPath): string {
   const dot = path.lastIndexOf('.')
   return dot === -1 ? path : path.slice(dot + 1)
}

// ########
// # USES #
// ########

/** Chips, repeats and bound properties counted one by one, rules once per target. A tree range's child array counts
 *  as a repeat: its items repeat under their parents. */
export function usageCounts(usages: readonly FieldUsage[]): UsageCounts {
   const rules = new Set(usages.filter(usage => usage.kind === 'visibility' || usage.kind === 'style').map(usage => JSON.stringify(usage.target)))
   const chips = usages.filter(usage => usage.kind === 'chip').length
   const repeats = usages.filter(usage => usage.kind === 'repeat' || usage.kind === 'nested').length
   const bindings = usages.filter(usage => usage.kind === 'property').length
   return { chips, rules: rules.size, repeats, bindings, total: chips + rules.size + repeats + bindings }
}

/** "2 chips, 1 rule and 1 property". */
export function usesText(counts: UsageCounts, t: T): string {
   const parts: string[] = []
   if (counts.chips > 0) parts.push(counted(counts.chips, t.typstDataUsesChipOne, t.typstDataUsesChipMany))
   if (counts.rules > 0) parts.push(counted(counts.rules, t.typstDataUsesRuleOne, t.typstDataUsesRuleMany))
   if (counts.repeats > 0) parts.push(counted(counts.repeats, t.typstDataUsesRepeatOne, t.typstDataUsesRepeatMany))
   if (counts.bindings > 0) parts.push(counted(counts.bindings, t.typstDataUsesBindingOne, t.typstDataUsesBindingMany))
   return joinList(parts, t)
}

/** A toast's message with the sentence saying how many properties the step stopped reading from the data (their
 *  stored values print again) after it, or alone; null when there is neither. */
export function withPrunedBindings(message: string | null, prunedBindings: number | undefined, t: T): string | null {
   const bindings = prunedBindings === undefined || prunedBindings === 0 ? null : counted(prunedBindings, t.typstBindingsPrunedOne, t.typstBindingsPrunedMany)
   if (bindings === null) return message
   return message === null ? bindings : `${message} ${bindings}`
}

/** What a step did to the trees: the tables that stopped nesting and the "Same as" settings it cleared, counted; null
 *  when it touched none. Said in the toast after a delete, a move or a change of shape, never silent. */
export function treeStepMessage(result: { stoppedNesting?: number; clearedRecursive?: number }, t: T): string | null {
   const sentences: string[] = []
   const stopped = result.stoppedNesting ?? 0
   const cleared = result.clearedRecursive ?? 0
   if (stopped > 0) sentences.push(counted(stopped, t.typstTreeStoppedByFieldOne, t.typstTreeStoppedByFieldMany))
   if (cleared > 0) sentences.push(counted(cleared, t.typstTreeSameClearedOne, t.typstTreeSameClearedMany))
   return sentences.length === 0 ? null : sentences.join(' ')
}

// #########
// # MOVES #
// #########

/** Why a field cannot land where it is held, or null when nothing needs saying. */
export function moveProblemMessage(problem: MoveFieldProblem, path: DataPath, parentPath: DataPath | null, t: T): FieldMessage | null {
   const name = keyOf(path)
   switch (problem.kind) {
      case 'self':
         return { template: t.typstDataMoveSelf, values: { name }, code: ['name'] }
      case 'takenKey':
         return parentPath === null
            ? { template: t.typstDataMoveTakenTop, values: { name }, code: ['name'] }
            : { template: t.typstDataMoveTaken, values: { name, parent: parentPath }, code: ['name', 'parent'] }
      case 'sampleConflict':
         return parentPath === null
            ? { template: t.typstDataMoveSampleConflictTop, values: { name }, code: ['name'] }
            : { template: t.typstDataMoveSampleConflict, values: { name, parent: parentPath }, code: ['name', 'parent'] }
      case 'itemScope':
         return {
            template: problem.crossing === 'into' ? t.typstDataMoveIntoItems : t.typstDataMoveOutOfItems,
            values:   { array: problem.array, name, uses: usesText(usageCounts(problem.uses), t) },
            code:     ['array', 'name'],
         }
      case 'missingField':
      case 'invalidTarget':
         return null
   }
}

/** The short reason after a Move to destination the field cannot take. */
export function moveProblemHint(problem: MoveFieldProblem, path: DataPath, t: T): string {
   switch (problem.kind) {
      case 'self':           return t.typstDataMoveHintSelf
      case 'itemScope':      return t.typstDataMoveHintInUse
      case 'takenKey':
      case 'sampleConflict': return t.typstDataMoveHintTaken.replace('{name}', () => keyOf(path))
      default:               return ''
   }
}

export function searchMoveMessage(t: T): FieldMessage {
   return { template: t.typstDataMoveSearch, values: {}, code: [] }
}

export function newPathMessage(newPath: DataPath, t: T): FieldMessage {
   return { template: t.typstDataMoveNewPath, values: { path: newPath }, code: ['path'] }
}

/** The toast after a move to another parent; `uses` read the field before it moved. */
export function movedMessage(plan: FieldMovePlan, uses: UsageCounts, t: T): string {
   const path = plan.newPath
   if (plan.crossing === 'into') return t.typstDataMovedIntoItems.replace('{path}', () => path)
   if (plan.crossing === 'out') return t.typstDataMovedOutOfItems.replace('{path}', () => path)
   if (uses.total === 0) return t.typstDataMovedPlain.replace('{path}', () => path)
   const template = uses.total === 1 ? t.typstDataMovedUsesOne : t.typstDataMovedUsesMany
   return template.replace('{path}', () => path).replace('{uses}', () => capitalize(usesText(uses, t)))
}

/** The root, then every object and array of objects, parents before their fields. */
export function moveDestinations(fields: readonly DataField[]): MoveDestination[] {
   const destinations: MoveDestination[] = [{ path: null, isArray: false }]
   walkFields(fields, (field, path) => {
      if (holdsFields(field)) destinations.push({ path, isArray: field.type === 'array' })
   })
   return destinations
}

// ##########
// # RETYPE #
// ##########

function distinctNodes(usages: readonly FieldUsage[]): NodeId[] {
   return [...new Set(usages.flatMap(usage => usage.nodeId ?? []))]
}

/** The confirm before a change of type: what it removes, what it keeps, the rules it flags, the properties it stops, the
 *  samples. `placeNames` reads a null id as the document's accent. The place names are values, never read as
 *  placeholders: a place's text may itself hold braces. */
export function retypeMessage(
   consequences: RetypeConsequences,
   path:         DataPath,
   typeName:     string,
   placeNames:   (nodeIds: readonly (NodeId | null)[]) => string,
   t:            T,
): FieldMessage {
   const values: Record<string, string> = { name: keyOf(path), type: typeName }
   const placesSlot = (nodeIds: readonly (NodeId | null)[]): string => {
      const key = `places${Object.keys(values).length}`
      values[key] = placeNames(nodeIds)
      return `{${key}}`
   }
   const them = consequences.removedFields + consequences.keptFields > 0 ? t.typstDataRetypeThem : t.typstDataRetypeIt
   const parts: string[] = []
   if (consequences.removedFields > 0) parts.push(counted(consequences.removedFields, t.typstDataRetypeFieldsOne, t.typstDataRetypeFieldsMany))
   const chips = consequences.removedChips.length
   if (chips > 0) {
      const places = placesSlot(distinctNodes(consequences.removedChips))
      parts.push(counted(chips, t.typstDataRetypeChipsOne, t.typstDataRetypeChipsMany).replace('{them}', () => them).replace('{places}', () => places))
   }
   const repeats = consequences.removedRepeats.length
   if (repeats > 0) {
      const places = placesSlot(distinctNodes(consequences.removedRepeats))
      parts.push(counted(repeats, t.typstDataRetypeRepeatsOne, t.typstDataRetypeRepeatsMany).replace('{places}', () => places))
   }
   const sentences: string[] = []
   if (parts.length > 0) sentences.push(t.typstDataRetypeRemoves.replace('{list}', () => joinList(parts, t)))
   if (consequences.keptFields > 0) {
      const kept = consequences.after === 'objects' ? t.typstDataRetypeKeepAsItems : t.typstDataRetypeKeepAsObject
      sentences.push(kept.replace('{count}', String(consequences.keptFields)))
   }
   const rules = consequences.flaggedRules.length
   if (rules > 0) {
      const places = placesSlot(consequences.flaggedRules.map((target: RuleTarget) => target.nodeId))
      sentences.push(counted(rules, t.typstDataRetypeRulesOne, t.typstDataRetypeRulesMany).replace('{them}', () => them).replace('{places}', () => places))
   }
   const bindings = consequences.bindings.length
   if (bindings > 0) {
      const places = placesSlot(consequences.bindings.map(usage => usage.nodeId))
      sentences.push(counted(bindings, t.typstDataRetypeBindingsOne, t.typstDataRetypeBindingsMany).replace('{them}', () => them).replace('{places}', () => places))
   }
   if (consequences.stoppedNesting > 0) sentences.push(counted(consequences.stoppedNesting, t.typstDataRetypeStopsNestingOne, t.typstDataRetypeStopsNestingMany))
   if (consequences.clearedRecursive > 0) sentences.push(counted(consequences.clearedRecursive, t.typstDataRetypeClearsSameOne, t.typstDataRetypeClearsSameMany))
   if (consequences.samples === 'clear') sentences.push(t.typstDataRetypeCleared)
   sentences.push(t.typstDataRetypeUndo)
   return { template: sentences.join(' '), values, code: ['name'] }
}
