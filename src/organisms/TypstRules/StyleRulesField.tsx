/*
 * The Block panel's Style rules field: the target's style rules in the order they apply (the last matching one
 * wins a look), and "+ Rule", which opens the Rule window on a new rule with its field picker open. Empty, it is
 * only its label and the button. On a repeat's items it reads Item style rules: each rule tested on each item.
 */

// -- Icon Imports --
import { Plus } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useRuleActions } from '../../hooks/useRuleActions'

// -- Lib Imports --
import { subjectSite } from '../../lib/typst/rules/ruleSubject'

// -- Component Imports --
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { RuleCardList } from './RuleCardList'

// -- Type Imports --
import type { RuleTarget } from '../../lib/typst/model/ruleSites'
import type { RuleEntry } from '../../lib/typst/rules/ruleTargets'

/** `asItems`: the target is a tree table's repeating range, whose style rules are tested on each item. */
export function StyleRulesField({ target, asItems = false }: { target: RuleTarget; asItems?: boolean }) {
   const { t } = useLang()
   const { document } = useTypstEditing()
   const actions = useRuleActions()
   const site = subjectSite(document, { kind: 'target', target })
   if (site === null) return null
   const entries: RuleEntry[] = (site.rules.styles ?? []).map((rule, index) => ({ site, part: { kind: 'style', index }, rule }))
   return (
      <TypstInspectorField
         label={target.kind === 'items' || asItems ? t.typstItemStyles : t.typstStyleRules}
         trailing={
            <button
               type="button"
               title={t.typstStyleRuleAddTitle}
               onClick={event => actions.startStyleRule({ kind: 'target', target }, event.currentTarget.getBoundingClientRect())}
               className="inline-flex cursor-pointer items-center gap-[3px] rounded border border-data/40 px-1.5 py-px text-[11px] font-medium leading-[15px] text-data transition-colors hover:bg-data/12"
            >
               <Plus size={11} />{t.typstStyleRuleAdd}
            </button>
         }
      >
         {entries.length > 0 && <div className="mt-1"><RuleCardList entries={entries} /></div>}
      </TypstInspectorField>
   )
}
