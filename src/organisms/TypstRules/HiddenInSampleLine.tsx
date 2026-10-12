/*
 * The line under the Block panel's header when the selected node does not print with the active sample:
 * 'Hidden in "One page"' and a link previewing the first sample that prints it, or "Hidden in every sample" in
 * yellow. It answers "I selected it and the page shows nothing".
 */

// -- Icon Imports --
import { EyeOff } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { usePressActions } from '../../hooks/usePressActions'

// -- Lib Imports --
import { activeSampleOf } from '../../lib/typst/press/sampleValues'
import { sampleStatuses } from '../../lib/typst/rules/ruleStatus'
import { subjectSite } from '../../lib/typst/rules/ruleSubject'

// -- Type Imports --
import type { NodeId } from '../../lib/typst/model/types'

export function HiddenInSampleLine({ nodeId }: { nodeId: NodeId }) {
   const { t } = useLang()
   const { document } = useTypstEditing()
   const pressActions = usePressActions()
   const site = subjectSite(document, { kind: 'target', target: { kind: 'node', nodeId } })
   const visibility = site?.rules.visibility
   const active = activeSampleOf(document.press)
   if (site === null || visibility === undefined || active === null) return null
   const statuses = sampleStatuses(document, site, visibility)
   const here = statuses.find(status => status.sample.id === active.id)
   if (here === undefined || here.outcome.matches > 0) return null
   const shownIn = statuses.find(status => status.outcome.matches > 0)
   if (shownIn === undefined) {
      return <div className="rule-hidden-line is-everywhere"><EyeOff size={12} /><span>{t.typstRuleHiddenEverywhere}</span></div>
   }
   return (
      <div className="rule-hidden-line">
         <EyeOff size={12} />
         <span>{t.typstRuleHiddenIn.replace('{sample}', () => active.name)}</span>
         <button
            type="button"
            onClick={() => pressActions.showSample(shownIn.sample.id)}
            className="cursor-pointer text-accent-text underline decoration-accent-text/40 underline-offset-2 hover:decoration-current"
         >
            {t.typstRulePreviewWith.replace('{sample}', () => shownIn.sample.name)}
         </button>
      </div>
   )
}
