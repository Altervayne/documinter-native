/*
 * The Rule window's WHEN: one line per condition, the All / Any joiner once there are two, a condition group
 * (one level: its own joiner, the opposite of the rule's, and "+ Condition" only), and the field picker the
 * field buttons open. "+ Condition" adds a line and opens its picker at once; a new line dismissed before a
 * field is picked goes away.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Icon Imports --
import { Parentheses, Plus } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useRuleFieldChoices } from '../../hooks/useRuleFieldChoices'

// -- Lib Imports --
import {
   addComparison, addGroup, comparisonAt, isDraftGroup, removeComparison, setComparesField, setComparisonOperand, setComparisonOperator,
   setComparisonPath, setJoin,
} from '../../lib/typst/rules/ruleDraft'
import { operandTypeOf } from '../../lib/typst/rules/ruleOperatorMenu'
import { isMissingPath } from '../../lib/typst/rules/ruleText'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { RuleFieldPicker } from '../../molecules/RuleFieldPicker'
import { ConditionRow, TruthMark } from './ConditionRow'

// -- Type Imports --
import type { RuleScope } from '../../lib/typst/model/ruleChecks'
import type { RuleSite } from '../../lib/typst/model/ruleSites'
import type { ConditionJoin } from '../../lib/typst/model/ruleTypes'
import type { DataFieldType, DataPath } from '../../lib/typst/model/types'
import type { DraftComparison, RuleDraft, TermAddress } from '../../lib/typst/rules/ruleDraft'

// #########
// # TYPES #
// #########

interface PickerState {
   address:    TermAddress
   isCompare:  boolean
   anchorRect: DOMRect
}

interface RuleConditionsProps {
   site:      RuleSite
   scope:     RuleScope
   draft:     RuleDraft
   onChange:  (draft: RuleDraft) => void
   /** Opens the field picker on the first condition once mounted (a new rule). */
   pickFirst: boolean
}

function addressKey(address: TermAddress): string {
   return address.comparison === undefined ? String(address.term) : `${address.term}.${address.comparison}`
}

// ##########
// # PICKER #
// ##########

interface ConditionFieldPickerProps {
   scope:      RuleScope
   onlyType?:  DataFieldType
   exclude?:   DataPath
   anchorRect: DOMRect
   onPick:     (path: DataPath) => void
   onCancel:   () => void
}

function ConditionFieldPicker({ scope, onlyType, exclude, anchorRect, onPick, onCancel }: ConditionFieldPickerProps) {
   const choices = useRuleFieldChoices(scope, { onlyType, exclude })
   return <RuleFieldPicker anchorRect={anchorRect} entriesFor={choices.entriesFor} valueOf={choices.valueOf} onPick={onPick} onCancel={onCancel} />
}

// #############
// # COMPONENT #
// #############

export function RuleConditions({ site, scope, draft, onChange, pickFirst }: RuleConditionsProps) {
   const { t } = useLang()
   const { document } = useTypstEditing()
   const fields = document.press?.fields ?? []
   const containerRef = useRef<HTMLDivElement>(null)
   const [picker, setPicker] = useState<PickerState | null>(null)
   /** Opens the picker of a line under its field button, a frame later: a line just added is laid out then. */
   function openPickerNextFrame(address: TermAddress): number {
      return requestAnimationFrame(() => {
         const button = containerRef.current?.querySelector(`[data-cond-field="${addressKey(address)}"]`)
         if (button !== null && button !== undefined) setPicker({ address, isCompare: false, anchorRect: button.getBoundingClientRect() })
      })
   }

   // A new rule opens with the picker of its first line.
   useEffect(() => {
      if (!pickFirst) return
      const frame = requestAnimationFrame(() => {
         const button = containerRef.current?.querySelector('[data-cond-field="0"]')
         if (button !== null && button !== undefined) setPicker({ address: { term: 0 }, isCompare: false, anchorRect: button.getBoundingClientRect() })
      })
      return () => cancelAnimationFrame(frame)
   }, [pickFirst])

   const pickerComparison = picker === null ? null : comparisonAt(draft, picker.address)

   function pickField(path: DataPath): void {
      if (picker === null || pickerComparison === null) return
      const { address, isCompare } = picker
      setPicker(null)
      if (isCompare) onChange(setComparisonOperand(draft, address, { field: path }))
      else onChange(setComparisonPath(draft, address, path, pickerComparison.path !== null && isMissingPath(fields, pickerComparison.path)))
   }

   function cancelPicker(): void {
      if (picker === null) return
      const { address, isCompare } = picker
      setPicker(null)
      if (!isCompare && pickerComparison !== null && pickerComparison.path === null) onChange(removeComparison(draft, address))
   }

   function row(comparison: DraftComparison, address: TermAddress) {
      const key = addressKey(address)
      const isOpen = picker !== null && addressKey(picker.address) === key
      return (
         <ConditionRow
            key={key}
            site={site}
            scope={scope}
            comparison={comparison}
            address={key}
            openPicker={isOpen ? (picker.isCompare ? 'compare' : 'field') : null}
            onPickField={(anchorRect, isCompare) => setPicker({ address, isCompare, anchorRect })}
            onOperator={operator => onChange(setComparisonOperator(draft, address, operator))}
            onOperand={operand => onChange(setComparisonOperand(draft, address, operand))}
            onCompare={(comparesField, anchorRect) => {
               onChange(setComparesField(draft, address, comparesField))
               if (comparesField) setPicker({ address, isCompare: true, anchorRect })
            }}
            onRemove={() => onChange(removeComparison(draft, address))}
         />
      )
   }

   function joiner(join: ConditionJoin, group?: number) {
      return (
         <SegmentedIconToggle<ConditionJoin>
            options={[{ value: 'all', label: t.typstRuleAll }, { value: 'any', label: t.typstRuleAny }]}
            value={join}
            onChange={next => onChange(setJoin(draft, next, group))}
            ariaLabel={t.typstRuleWhen}
         />
      )
   }

   function add(group?: number): void {
      const added = group === undefined ? addComparison(draft) : addComparison(draft, group)
      onChange(added.draft)
      openPickerNextFrame(added.address)
   }

   const compareType = picker?.isCompare === true && pickerComparison?.path != null ? operandTypeOf(fields, pickerComparison.path, pickerComparison.operator) : null

   return (
      <div ref={containerRef} className="rule-section">
         <div className="rule-section-head">
            <span className="rule-section-label">{t.typstRuleWhen}</span>
            {draft.terms.length >= 2 && joiner(draft.join)}
         </div>
         <div className="cond-list">
            {draft.terms.map((term, termIndex) => {
               if (!isDraftGroup(term)) return row(term, { term: termIndex })
               return (
                  <div key={`group-${termIndex}`} className="cond-group">
                     <div className="cond-group-head">
                        <TruthMark site={site} scope={scope} term={term} />
                        {joiner(term.join, termIndex)}
                     </div>
                     {term.comparisons.map((comparison, index) => row(comparison, { term: termIndex, comparison: index }))}
                     <div className="rule-add-row">
                        <Button variant="ghost" size="sm" title={t.typstRuleAddConditionTitle} onClick={() => add(termIndex)}>
                           <Plus size={13} />{t.typstRuleAddCondition}
                        </Button>
                     </div>
                  </div>
               )
            })}
         </div>
         <div className="rule-add-row">
            <Button variant="ghost" size="sm" title={t.typstRuleAddConditionTitle} onClick={() => add()}>
               <Plus size={13} />{t.typstRuleAddCondition}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => {
               const added = addGroup(draft)
               onChange(added.draft)
               openPickerNextFrame(added.address)
            }}>
               <Parentheses size={13} />{t.typstRuleAddGroup}
            </Button>
         </div>
         <p className="rule-hint">{t.typstRuleMissingHint}</p>
         {picker !== null && pickerComparison !== null && (
            <ConditionFieldPicker
               scope={scope}
               onlyType={compareType ?? undefined}
               exclude={picker.isCompare ? pickerComparison.path ?? undefined : undefined}
               anchorRect={picker.anchorRect}
               onPick={pickField}
               onCancel={cancelPicker}
            />
         )}
      </div>
   )
}
