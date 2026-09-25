/*
 * The cards of one target's rules, in order: each opens in the Rule window, a style rule can be duplicated,
 * deleted or dragged to another place in the order. The card of the rule open in the window is marked.
 */

// -- Context / Hook Imports --
import { useRuleBuilder } from '../../contexts/ruleBuilder'
import { useRuleActions } from '../../hooks/useRuleActions'

// -- Component Imports --
import { RuleCard } from './RuleCard'

// -- Type Imports --
import type { RuleEntry } from '../../lib/typst/rules/ruleTargets'

function isOpenIn(request: ReturnType<typeof useRuleBuilder>['request'], entry: RuleEntry): boolean {
   return request !== null
      && request.subject.kind === 'target'
      && JSON.stringify(request.subject.target) === JSON.stringify(entry.site.target)
      && JSON.stringify(request.part) === JSON.stringify(entry.part)
}

export function RuleCardList({ entries }: { entries: readonly RuleEntry[] }) {
   const builder = useRuleBuilder()
   const actions = useRuleActions()
   if (entries.length === 0) return null
   return (
      <div className="rule-card-list">
         {entries.map(entry => {
            const subject = { kind: 'target', target: entry.site.target } as const
            const { part } = entry
            return (
               <RuleCard
                  key={JSON.stringify(part)}
                  entry={entry}
                  isSelected={isOpenIn(builder.request, entry)}
                  onOpen={anchorRect => actions.openRule(subject, part, anchorRect)}
                  onDuplicate={() => { if (part.kind === 'style') actions.duplicateStyle(entry.site.target, part.index) }}
                  onDelete={() => actions.deleteRule(subject, part)}
                  onMoveHere={from => { if (part.kind === 'style') actions.moveStyle(entry.site.target, from, part.index) }}
               />
            )
         })}
      </div>
   )
}
