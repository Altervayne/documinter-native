/*
 * The Conditionals dock panel: every rule of the document, to find one's way around its logic, grouped by the
 * block it sits on or by the fields it reads. A row shows the rule's verdict on the active sample, its name or
 * its words, its target, the fraction on a repeated row and the incomplete flag. A click selects the target and
 * brings it into view; a double-click opens the rule.
 */

// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { Database, EyeOff, MousePointerClick, Paintbrush, TriangleAlert } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useRuleActions } from '../../hooks/useRuleActions'
import { useStoredChoice } from '../../hooks/useStoredChoice'

// -- Lib Imports --
import { clsx } from '../../lib/clsx'
import { kindOfNode } from '../../lib/typst/blockKinds'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { valueTypeAt } from '../../lib/typst/model/pressFields'
import { activeSampleOf } from '../../lib/typst/press/sampleValues'
import { activeOutcome, isRuleFlagged, verdictOf } from '../../lib/typst/rules/ruleStatus'
import { documentRuleEntries, groupRuleEntries, nodeLabel, targetLabel } from '../../lib/typst/rules/ruleTargets'
import { ruleSentence } from '../../lib/typst/rules/ruleText'
import { verdictTitle } from '../../lib/typst/rules/ruleVerdictText'
import { CONDITIONALS_GROUPING_CHOICE, type ConditionalsGrouping } from '../../lib/panelSettings'

// -- Component Imports --
import { DataTypeIcon } from '../../atoms/DataTypeIcon'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { TypstBlockIcon } from '../../atoms/TypstBlockIcon'

// -- Type Imports --
import type { ReactNode } from 'react'
import type { RuleEntry, RuleGroup } from '../../lib/typst/rules/ruleTargets'

function entryKey(entry: RuleEntry): string {
   return JSON.stringify([entry.site.target, entry.part])
}

export function TypstConditionalsPanel() {
   const { t } = useLang()
   const editing = useTypstEditing()
   const actions = useRuleActions()
   const [grouping, setGrouping] = useStoredChoice(CONDITIONALS_GROUPING_CHOICE)
   const [selectedKey, setSelectedKey] = useState<string | null>(null)
   const { document } = editing
   const fields = document.press?.fields ?? []
   const entries = documentRuleEntries(document)
   const sample = activeSampleOf(document.press)

   if (entries.length === 0) {
      return <div className="flex min-h-0 flex-1 flex-col overflow-y-auto"><div className="px-4 py-6 text-center text-xs text-muted/60">{t.typstCondEmpty}</div></div>
   }

   const incomplete = entries.filter(entry => isRuleFlagged(document, entry.site, entry.rule)).length

   function groupHead(group: RuleGroup): { icon: ReactNode; label: ReactNode } {
      if (grouping === 'target') {
         const node = findNode(document, group.key)?.node
         return {
            icon:  node === undefined ? null : <TypstBlockIcon kind={kindOfNode(node)} size={12} />,
            label: node === undefined ? '' : nodeLabel(node, t),
         }
      }
      if (group.key === '') return { icon: <TriangleAlert size={12} />, label: t.typstCondNoField }
      const type = valueTypeAt(fields, group.key)
      return { icon: type === null ? null : <DataTypeIcon type={type} size={12} />, label: <code>{group.key}</code> }
   }

   return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
         <div className="cond-panel">
            <div className="cond-panel-head">
               <SegmentedIconToggle<ConditionalsGrouping>
                  options={[
                     { value: 'target', label: t.typstCondByTarget, icon: <MousePointerClick size={13} /> },
                     { value: 'field', label: t.typstCondByField, icon: <Database size={13} /> },
                  ]}
                  value={grouping}
                  onChange={setGrouping}
                  ariaLabel={t.typstConditionalsPanel}
               />
               <div className="cond-panel-count">
                  <span>{entries.length === 1 ? t.typstCondCountOne : t.typstCondCount.replace('{count}', String(entries.length))}</span>
                  {incomplete > 0 && (
                     <span className="cond-panel-incomplete">
                        <TriangleAlert size={11} />{incomplete === 1 ? t.typstCondIncompleteOne : t.typstCondIncompleteMany.replace('{count}', String(incomplete))}
                     </span>
                  )}
               </div>
               {sample !== null && (
                  <div className="cond-panel-sample"><Database size={12} /><span>{t.typstCondCheckedAgainst.replace('{sample}', () => sample.name)}</span></div>
               )}
            </div>
            {groupRuleEntries(fields, entries, grouping).map(group => {
               const head = groupHead(group)
               return (
                  <div key={group.key} className="cond-panel-group">
                     <div className="cond-panel-group-head">
                        {head.icon}
                        <span className="cond-panel-group-label">{head.label}</span>
                        <span className="cond-panel-group-count">{group.entries.length}</span>
                     </div>
                     {group.entries.map(entry => {
                        const key = entryKey(entry)
                        const isInline = entry.site.target.kind === 'chip' || entry.site.target.kind === 'range'
                        const sentence = ruleSentence(fields, entry.rule, isInline, t)
                        const isFlagged = isRuleFlagged(document, entry.site, entry.rule)
                        const outcome = activeOutcome(document, entry.site, entry.rule)
                        const scope = entry.part.kind === 'visibility' ? entry.site.visibilityScope : entry.site.scope
                        const verdict = isFlagged ? 'incomplete' : outcome === null ? 'off' : verdictOf(outcome)
                        const subject = { kind: 'target', target: entry.site.target } as const
                        return (
                           <button
                              key={key}
                              type="button"
                              title={`${sentence}\n${t.typstCondOpenTitle}`}
                              className={clsx('cond-panel-row', selectedKey === key && 'is-selected', isFlagged && 'is-incomplete')}
                              onClick={() => {
                                 setSelectedKey(key)
                                 editing.reveal(entry.site.target.nodeId)
                              }}
                              onDoubleClick={event => actions.openRule(subject, entry.part, event.currentTarget.getBoundingClientRect())}
                           >
                              <span className={`rule-dot is-${verdict}`} title={outcome === null ? undefined : verdictTitle(entry.rule, outcome, scope.array !== null, sample?.name ?? '', t)} />
                              <span className="cond-panel-main">
                                 {entry.rule.name !== undefined
                                    ? <span className="cond-panel-name">{entry.rule.name}</span>
                                    : <span className="cond-panel-sentence">{sentence}</span>}
                                 <span className="cond-panel-target">
                                    {entry.part.kind === 'style' ? <Paintbrush size={10} /> : <EyeOff size={10} />}
                                    <span>{targetLabel(document, entry.site.target, t)}</span>
                                 </span>
                              </span>
                              {scope.array !== null && outcome !== null && !isFlagged && <span className="cond-panel-items">{outcome.matches}/{outcome.of}</span>}
                              {isFlagged && <span className="cond-panel-flag"><TriangleAlert size={11} />{t.typstCondIncompleteFlag}</span>}
                           </button>
                        )
                     })}
                  </div>
               )
            })}
         </div>
      </div>
   )
}
