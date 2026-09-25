/*
 * One condition in one line, left to right: its truth mark on the active sample (a check, a cross, "6/18" over
 * the items of a repeat, a yellow dot while incomplete), the field it reads, the operator the field's type takes,
 * the value, the toggle comparing with another field of the same type, and remove. A field that is gone leaves
 * the slot empty with the path it read, so picking it again is one click.
 */

// -- Icon Imports --
import { Check, ChevronDown, Database, Trash2, X } from 'lucide-react'

// -- Context Imports --
import { useFieldChips } from '../../contexts/FieldChipContext'
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'

// -- Lib Imports --
import { clsx } from '../../lib/clsx'
import { operandKind } from '../../lib/typst/model/ruleOperators'
import { activeSampleOf } from '../../lib/typst/press/sampleValues'
import { comparisonFromDraft } from '../../lib/typst/rules/ruleDraft'
import { menuOffers, numberSymbol, operatorFamily, operatorMenu, operatorShort, operatorWords } from '../../lib/typst/rules/ruleOperatorMenu'
import { comparisonTruth } from '../../lib/typst/rules/ruleStatus'
import { displayPath, isMissingPath } from '../../lib/typst/rules/ruleText'

// -- Component Imports --
import { MenuButton } from '../../molecules/MenuButton'
import { ConditionValue } from './ConditionValue'

// -- Type Imports --
import type { RuleScope } from '../../lib/typst/model/ruleChecks'
import type { RuleSite } from '../../lib/typst/model/ruleSites'
import type { Comparison, ComparisonGroup, ComparisonOperand, ComparisonOperator } from '../../lib/typst/model/ruleTypes'
import type { DraftComparison, DraftGroup } from '../../lib/typst/rules/ruleDraft'
import type { MenuButtonEntry } from '../../molecules/MenuButton'

// ##############
// # TRUTH MARK #
// ##############

interface TruthMarkProps {
   site:  RuleSite
   scope: RuleScope
   /** One comparison, or a group of them. */
   term:  DraftComparison | DraftGroup
}

/** The model form of a comparison or a group, or null while any part is missing. */
function modelTermOf(term: DraftComparison | DraftGroup): Comparison | ComparisonGroup | null {
   if (!('comparisons' in term)) return comparisonFromDraft(term)
   const comparisons: Comparison[] = []
   for (const draft of term.comparisons) {
      const comparison = comparisonFromDraft(draft)
      if (comparison === null) return null
      comparisons.push(comparison)
   }
   return { join: term.join, comparisons }
}

export function TruthMark({ site, scope, term }: TruthMarkProps) {
   const { t } = useLang()
   const { document } = useTypstEditing()
   const chips = useFieldChips()
   const sample = activeSampleOf(document.press)
   const modelTerm = modelTermOf(term)
   const truth = modelTerm === null || sample === null ? null : comparisonTruth(document, site, scope, modelTerm, sample)
   if (modelTerm === null || truth === null || truth.kind === 'incomplete') {
      return <span className="cond-mark is-incomplete" title={t.typstRuleIncomplete}><i /></span>
   }
   if (truth.kind === 'items') {
      const title = t.typstRuleItems.replace('{count}', String(truth.matches)).replace('{total}', String(truth.of)).replace('{sample}', () => sample?.name ?? '')
      return <span className={clsx('cond-mark is-fraction', truth.matches > 0 && 'is-true')} title={title}>{truth.matches}/{truth.of}</span>
   }
   let title = truth.holds ? t.typstRuleAppliesShort : t.typstRuleNotAppliesShort
   if (!('comparisons' in term) && term.path !== null) {
      const value = chips?.valueOf(term.path) ?? ''
      title = (value === '' ? t.typstRuleSampleNoValue : t.typstRuleSampleValue).replace('{sample}', () => sample?.name ?? '').replace('{value}', () => value)
   }
   return (
      <span className={clsx('cond-mark', truth.holds ? 'is-true' : 'is-false')} title={title}>
         {truth.holds ? <Check size={13} /> : <X size={13} />}
      </span>
   )
}

// ################
// # FIELD BUTTON #
// ################

interface FieldButtonProps {
   path:      string | null
   /** The path a flagged comparison read, shown as "was ...". */
   was:       string | null
   isCompare: boolean
   isOpen:    boolean
   address:   string
   onOpen:    (anchorRect: DOMRect) => void
}

export function FieldButton({ path, was, isCompare, isOpen, address, onOpen }: FieldButtonProps) {
   const { t } = useLang()
   const attributes = isCompare ? { 'data-cond-compare': address } : { 'data-cond-field': address }
   if (path === null) {
      return (
         <>
            <button
               type="button"
               {...attributes}
               className={clsx('cond-field is-empty', isCompare && 'is-compare', isOpen && 'is-open')}
               onClick={event => onOpen(event.currentTarget.getBoundingClientRect())}
            >
               <span className="cond-field-label">{t.typstRuleChooseField}</span>
               <ChevronDown size={12} />
            </button>
            {was !== null && <span className="cond-was">{t.typstRuleWasField.replace('{path}', () => was)}</span>}
         </>
      )
   }
   const shown = displayPath(path, t)
   const dot = shown.lastIndexOf('.')
   return (
      <button
         type="button"
         {...attributes}
         title={path}
         className={clsx('cond-field', isCompare && 'is-compare', isOpen && 'is-open')}
         onClick={event => onOpen(event.currentTarget.getBoundingClientRect())}
      >
         <span className="field-chip">{dot !== -1 && <span className="field-chip-prefix">{shown.slice(0, dot + 1)}</span>}{shown.slice(dot + 1)}</span>
         <ChevronDown size={12} />
      </button>
   )
}

// #######
// # ROW #
// #######

interface ConditionRowProps {
   site:        RuleSite
   scope:       RuleScope
   comparison:  DraftComparison
   /** A stable key of the row's place, for its field button (found again to open the picker on). */
   address:     string
   /** Which picker of this row is open: its field, or the field compared with. */
   openPicker:  'field' | 'compare' | null
   onPickField: (anchorRect: DOMRect, isCompare: boolean) => void
   onOperator:  (operator: ComparisonOperator) => void
   onOperand:   (operand: ComparisonOperand | null) => void
   onCompare:   (comparesField: boolean, anchorRect: DOMRect) => void
   onRemove:    () => void
}

export function ConditionRow({ site, scope, comparison, address, openPicker, onPickField, onOperator, onOperand, onCompare, onRemove }: ConditionRowProps) {
   const { t } = useLang()
   const { document } = useTypstEditing()
   const fields = document.press?.fields ?? []
   const { path, operator, operand } = comparison
   const isGone = path !== null && isMissingPath(fields, path)
   const shownPath = isGone ? null : path
   const family = shownPath === null ? 'presence' : operatorFamily(fields, shownPath)
   const isOperatorValid = shownPath !== null && operator !== null && menuOffers(fields, shownPath, operator)
   const hasOperand = isOperatorValid && operator !== null && operandKind(operator) !== 'none'
   const entries: MenuButtonEntry<ComparisonOperator>[] = shownPath === null ? [] : operatorMenu(fields, shownPath).map(entry => (entry.kind === 'separator'
      ? { separator: true }
      : { value: entry.operator, label: operatorWords(entry.operator, family, t), prefix: numberSymbol(entry.operator, family) ?? undefined }))
   const comparedField = operand !== null && 'field' in operand ? operand.field : null

   return (
      <div className="cond-row">
         <TruthMark site={site} scope={scope} term={comparison} />
         <FieldButton path={shownPath} was={isGone ? path : null} isCompare={false} isOpen={openPicker === 'field'} address={address} onOpen={rect => onPickField(rect, false)} />
         {shownPath !== null ? (
            <MenuButton<ComparisonOperator>
               entries={entries}
               value={isOperatorValid ? operator : null}
               label={isOperatorValid && operator !== null ? operatorShort(operator, family, t) : '\u00a0'}
               isSymbol={isOperatorValid && operator !== null && numberSymbol(operator, family) !== null}
               ariaLabel={t.typstRuleOperatorTitle}
               onPick={onOperator}
               className="cond-op"
            />
         ) : <span className="cond-op-empty" />}
         <div className="cond-value">
            {isOperatorValid && (comparison.comparesField
               ? <FieldButton path={comparedField} was={null} isCompare isOpen={openPicker === 'compare'} address={address} onOpen={rect => onPickField(rect, true)} />
               : <ConditionValue comparison={comparison} onOperand={onOperand} />)}
         </div>
         {hasOperand ? (
            <button
               type="button"
               title={t.typstRuleCompareField}
               aria-label={t.typstRuleCompareField}
               aria-pressed={comparison.comparesField}
               className={clsx('format-button cond-compare', comparison.comparesField && 'is-active')}
               onClick={event => onCompare(!comparison.comparesField, event.currentTarget.getBoundingClientRect())}
            >
               <Database size={13} />
            </button>
         ) : <span className="cond-compare-space" />}
         <button type="button" className="cond-remove" title={t.typstRuleRemoveCondition} aria-label={t.typstRuleRemoveCondition} onClick={onRemove}>
            <Trash2 size={13} />
         </button>
      </div>
   )
}
