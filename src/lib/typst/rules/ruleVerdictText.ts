/*
 * A rule's verdict on a sample in words: the title of its dot ("Applies in "Overdue"", "True for 6 of 18 items
 * in "Two pages"") and the short verdict of a sample pill ("applies", "hidden", "6 of 18 items").
 */

// -- Type Imports --
import type { RuleOutcome } from '../model/ruleEvaluation'
import type { StyleRule, Visibility } from '../model/ruleTypes'
import type { T } from '../../i18n'

/** The dot's title on one sample. `perItem`: the rule is tested on the items of a repeat. */
export function verdictTitle(rule: Visibility | StyleRule, outcome: RuleOutcome, perItem: boolean, sampleName: string, t: T): string {
   if (outcome.incomplete) return t.typstRuleIncomplete
   if (perItem) {
      return t.typstRuleItems.replace('{count}', String(outcome.matches)).replace('{total}', String(outcome.of)).replace('{sample}', () => sampleName)
   }
   const holds = outcome.matches > 0
   if ('mode' in rule) return (holds ? t.typstRuleShownIn : t.typstRuleHiddenIn).replace('{sample}', () => sampleName)
   return (holds ? t.typstRuleApplies : t.typstRuleNotApplies).replace('{sample}', () => sampleName)
}

/** A sample pill's verdict. */
export function verdictShort(rule: Visibility | StyleRule, outcome: RuleOutcome, perItem: boolean, t: T): string {
   if (outcome.incomplete) return t.typstRuleIncomplete
   if (perItem) {
      if (outcome.of === 0) return t.typstRuleNoItems
      return t.typstRuleItemsShort.replace('{count}', String(outcome.matches)).replace('{total}', String(outcome.of))
   }
   const holds = outcome.matches > 0
   if ('mode' in rule) return holds ? t.typstRuleShownShort : t.typstRuleHiddenShort
   return holds ? t.typstRuleAppliesShort : t.typstRuleNotAppliesShort
}
