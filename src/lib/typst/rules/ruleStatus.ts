/*
 * What a rule does on the samples, read with the TypeScript twin of the exported helpers, so the builder answers
 * in the frame of the edit: whether it applies (or its target prints) on each sample, how many items of a repeat
 * it holds for, and whether each of its comparisons holds on the active sample. A rule not written yet is
 * checked where it would sit.
 */

// -- Utils Imports --
import { isJsonObject, readJsonText } from '../model/jsonText'
import { evaluateComparison, evaluateCondition, ruleOutcome, siteInstances } from '../model/ruleEvaluation'
import { comparisonProblem, isRuleComplete } from '../model/ruleChecks'
import { activeSampleOf } from '../press/sampleValues'

// -- Type Imports --
import type { JsonValue } from '../model/jsonText'
import type { RuleScope } from '../model/ruleChecks'
import type { EvaluationContext, RuleOutcome } from '../model/ruleEvaluation'
import type { RuleSite } from '../model/ruleSites'
import type { Comparison, ComparisonGroup, StyleRule, Visibility } from '../model/ruleTypes'
import type { DataSample, TypstDocument } from '../model/types'

// #########
// # TYPES #
// #########

/** A rule's verdict on one sample: 'on' when it applies (for a visibility, when its target prints at least
 *  once), 'off' when not, 'incomplete' when it is flagged where it sits. */
export type RuleVerdict = 'on' | 'off' | 'incomplete'

export interface SampleStatus {
   sample:  DataSample
   outcome: RuleOutcome
   verdict: RuleVerdict
}

/** A comparison (or a group) on the active sample: holds or not, a count of items inside a repeat, or flagged. */
export type ComparisonTruth =
   | { kind: 'single'; holds: boolean }
   | { kind: 'items'; matches: number; of: number }
   | { kind: 'incomplete' }

// ###########
// # HELPERS #
// ###########

// The chrome asks for the same sample many times per render (every card, dot and indicator): the roots of the
// last samples read are kept by their text.
const readRoots = new Map<string, JsonValue | null>()
const KEPT_ROOTS = 8

function rootOf(json: string): JsonValue | null {
   const known = readRoots.get(json)
   if (known !== undefined) return known
   const read = readJsonText(json)
   const root = read.ok && isJsonObject(read.value) ? read.value : null
   if (readRoots.size >= KEPT_ROOTS) readRoots.delete(readRoots.keys().next().value as string)
   readRoots.set(json, root)
   return root
}

export function verdictOf(outcome: RuleOutcome): RuleVerdict {
   if (outcome.incomplete) return 'incomplete'
   return outcome.matches > 0 ? 'on' : 'off'
}

function isVisibility(rule: Visibility | StyleRule): rule is Visibility {
   return 'mode' in rule
}

/** The scope a rule is tested in at a site. */
export function ruleScopeAt(site: RuleSite, rule: Visibility | StyleRule): RuleScope {
   return isVisibility(rule) ? site.visibilityScope : site.scope
}

function instancesOn(document: TypstDocument, site: RuleSite, scope: RuleScope, json: string): EvaluationContext[] | null {
   const root = rootOf(json)
   if (root === null) return null
   return siteInstances(document, document.press?.fields ?? [], site, scope, root)
}

// ##############
// # PUBLIC API #
// ##############

/** How a rule does on one sample where it sits, or null when the sample is not a JSON object. */
export function outcomeOn(document: TypstDocument, site: RuleSite, rule: Visibility | StyleRule, sample: DataSample): RuleOutcome | null {
   const scope = ruleScopeAt(site, rule)
   const instances = instancesOn(document, site, scope, sample.json)
   return instances === null ? null : ruleOutcome(document.press?.fields ?? [], rule, scope, instances)
}

/** How a rule does on the active sample, or null without one. */
export function activeOutcome(document: TypstDocument, site: RuleSite, rule: Visibility | StyleRule): RuleOutcome | null {
   const sample = activeSampleOf(document.press)
   return sample === null ? null : outcomeOn(document, site, rule, sample)
}

/** The verdict of a rule on the active sample; without one, only whether it is flagged. */
export function activeVerdict(document: TypstDocument, site: RuleSite, rule: Visibility | StyleRule): RuleVerdict {
   const outcome = activeOutcome(document, site, rule)
   if (outcome !== null) return verdictOf(outcome)
   return isRuleComplete(document.press?.fields ?? [], rule, ruleScopeAt(site, rule)) ? 'off' : 'incomplete'
}

/** Whether a rule is flagged incomplete where it sits. */
export function isRuleFlagged(document: TypstDocument, site: RuleSite, rule: Visibility | StyleRule): boolean {
   return !isRuleComplete(document.press?.fields ?? [], rule, ruleScopeAt(site, rule))
}

/** How a rule does on every sample, in the switcher's order. A sample that is not JSON is left out. */
export function sampleStatuses(document: TypstDocument, site: RuleSite, rule: Visibility | StyleRule): SampleStatus[] {
   const statuses: SampleStatus[] = []
   for (const sample of document.press?.samples ?? []) {
      const outcome = outcomeOn(document, site, rule, sample)
      if (outcome !== null) statuses.push({ sample, outcome, verdict: verdictOf(outcome) })
   }
   return statuses
}

/** Whether a complete rule never applies on any sample (for a visibility: never prints). */
export function neverApplies(statuses: readonly SampleStatus[]): boolean {
   return statuses.length > 0 && statuses.every(status => status.verdict === 'off')
}

/** Whether one comparison, or one group, holds on a sample where the rule sits: a count over a repeat's items. */
export function comparisonTruth(
   document: TypstDocument,
   site:     RuleSite,
   scope:    RuleScope,
   term:     Comparison | ComparisonGroup,
   sample:   DataSample,
): ComparisonTruth | null {
   const fields = document.press?.fields ?? []
   const comparisons = 'comparisons' in term ? term.comparisons : [term]
   if (comparisons.some(comparison => comparisonProblem(fields, comparison, scope) !== null)) return { kind: 'incomplete' }
   const instances = instancesOn(document, site, scope, sample.json)
   if (instances === null) return null
   const holds = (context: EvaluationContext): boolean => ('comparisons' in term
      ? evaluateCondition(fields, { join: term.join, terms: term.comparisons }, context)
      : evaluateComparison(fields, term, context))
   if (scope.array === null) return { kind: 'single', holds: instances.length > 0 && holds(instances[0]) }
   return { kind: 'items', matches: instances.filter(holds).length, of: instances.length }
}
