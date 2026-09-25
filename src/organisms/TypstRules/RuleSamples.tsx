/*
 * The Rule window's IN THE SAMPLES: one pill per sample in the switcher's order, its dot and its verdict
 * ("applies", "hidden", "6 of 18 items"); a click previews that sample, like the canvas switcher (not an undo
 * step). When no sample makes the rule apply, or every sample hides its target, a yellow line says so and
 * offers a new sample, a copy of the active one to edit into the missing case.
 */

// -- Icon Imports --
import { Plus, TriangleAlert } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useSampleWindow } from '../../contexts/SampleWindowContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { usePressActions } from '../../hooks/usePressActions'

// -- Lib Imports --
import { clsx } from '../../lib/clsx'
import { neverApplies, sampleStatuses } from '../../lib/typst/rules/ruleStatus'
import { verdictShort } from '../../lib/typst/rules/ruleVerdictText'

// -- Component Imports --
import { Button } from '../../atoms/Button'

// -- Type Imports --
import type { RuleSite } from '../../lib/typst/model/ruleSites'
import type { StyleRule, Visibility } from '../../lib/typst/model/ruleTypes'

interface RuleSamplesProps {
   site:    RuleSite
   /** The rule as it stands, or null while it is half built. */
   rule:    Visibility | StyleRule | null
   perItem: boolean
}

export function RuleSamples({ site, rule, perItem }: RuleSamplesProps) {
   const { t } = useLang()
   const { document } = useTypstEditing()
   const pressActions = usePressActions()
   const sampleWindow = useSampleWindow()
   const samples = document.press?.samples ?? []
   const active = document.press?.activeSample
   const statuses = rule === null ? [] : sampleStatuses(document, site, rule)

   function newSample(): void {
      if (active === undefined) return
      const id = pressActions.duplicateSample(active)
      if (id !== null) sampleWindow.open(id)
   }

   return (
      <div className="rule-section">
         <div className="rule-section-head"><span className="rule-section-label">{t.typstRuleSamples}</span></div>
         <div className="sample-pills">
            {samples.map(sample => {
               const status = statuses.find(candidate => candidate.sample.id === sample.id)
               const verdict = status === undefined ? 'incomplete' : status.verdict
               return (
                  <button
                     key={sample.id}
                     type="button"
                     title={t.typstDataSetTitle.replace('{name}', () => sample.name)}
                     className={clsx('sample-pill', sample.id === active && 'is-active')}
                     onClick={() => pressActions.showSample(sample.id)}
                  >
                     <span className={`rule-dot is-${verdict}`} />
                     <span>{sample.name}</span>
                     <span className="sample-pill-verdict">
                        {rule === null || status === undefined ? t.typstRuleIncomplete : verdictShort(rule, status.outcome, perItem, t)}
                     </span>
                  </button>
               )
            })}
         </div>
         {rule !== null && neverApplies(statuses) && (
            <div className="rule-warning-line">
               <TriangleAlert size={13} />
               <span>{'mode' in rule ? t.typstRuleHiddenEverywhere : t.typstRuleNeverApplies}</span>
               <Button variant="ghost" size="sm" onClick={newSample}><Plus size={13} />{t.typstDataAddSample}</Button>
            </div>
         )}
      </div>
   )
}
