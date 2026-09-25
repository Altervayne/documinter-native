/*
 * The value slot of a condition row, the app's own input for what the operator compares with: a text field, a
 * number field with the value as it prints ("= 1,400.00 EUR"), a date field with the date written out, a token
 * field for "is one of", a true / false choice for an array of booleans. A test with no operand shows the
 * active sample's value instead, so the proof stays on the line. Text commits on Enter or blur.
 */

// -- React Imports --
import { useState } from 'react'

// -- Context Imports --
import { useFieldChips } from '../../contexts/FieldChipContext'
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'

// -- Lib Imports --
import { fieldAt } from '../../lib/typst/model/dataPath'
import { formatFieldValue, formatPressDate, pressLocaleOf } from '../../lib/typst/model/pressFormat'
import { plainItemType } from '../../lib/typst/model/pressFields'
import { operandKind } from '../../lib/typst/model/ruleOperators'
import { activeSampleOf } from '../../lib/typst/press/sampleValues'
import { operandTypeOf } from '../../lib/typst/rules/ruleOperatorMenu'

// -- Component Imports --
import { NumberField } from '../../atoms/NumberField'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { DateField } from '../../molecules/DateField'
import { TokenField } from '../../molecules/TokenField'

// -- Type Imports --
import type { ComparisonOperand } from '../../lib/typst/model/ruleTypes'
import type { DataField } from '../../lib/typst/model/types'
import type { DraftComparison } from '../../lib/typst/rules/ruleDraft'

interface ConditionValueProps {
   comparison: DraftComparison
   onOperand:  (operand: ComparisonOperand | null) => void
}

/** The field whose format a number operand is echoed in: the compared field, or the items of an array. */
function echoField(fields: readonly DataField[], path: string): DataField | null {
   const field = fieldAt(fields, path)
   if (field === null) return null
   const itemType = plainItemType(field)
   if (itemType === null) return field
   const item: DataField = { ...field, type: itemType }
   delete item.itemType
   return item
}

function TextValue({ value, ariaLabel, onCommit }: { value: string; ariaLabel: string; onCommit: (value: string) => void }) {
   const [draft, setDraft] = useState<string | null>(null)
   const commit = (): void => {
      if (draft !== null && draft !== value) onCommit(draft)
      setDraft(null)
   }
   return (
      <input
         type="text"
         className="cond-text-input"
         value={draft ?? value}
         aria-label={ariaLabel}
         autoComplete="off"
         spellCheck={false}
         onChange={event => setDraft(event.target.value)}
         onKeyDown={event => {
            if (event.key === 'Enter') { event.preventDefault(); commit() }
            if (event.key === 'Escape' && draft !== null) { event.stopPropagation(); setDraft(null) }
         }}
         onBlur={commit}
      />
   )
}

export function ConditionValue({ comparison, onOperand }: ConditionValueProps) {
   const { t } = useLang()
   const { document } = useTypstEditing()
   const chips = useFieldChips()
   const fields = document.press?.fields ?? []
   const locale = pressLocaleOf(document.styles)
   const { path, operator, operand } = comparison
   if (path === null || operator === null) return null

   if (operandKind(operator) === 'none') {
      const sampleName = activeSampleOf(document.press)?.name ?? ''
      const value = chips?.valueOf(path) ?? ''
      const [before, after = ''] = (value === '' ? t.typstRuleSampleNoValue : t.typstRuleSampleValue).replace('{sample}', () => sampleName).split('{value}')
      return <span className="cond-sample">{before}{value !== '' && <b>{value}</b>}{after}</span>
   }

   if (operandKind(operator) === 'list') {
      return (
         <TokenField
            tokens={operand !== null && 'values' in operand ? operand.values : []}
            onChange={tokens => onOperand(tokens.length === 0 ? null : { values: tokens })}
            placeholder={t.fieldTokenHint}
            ariaLabel={t.typstRuleChooseField}
            removeLabel={t.fieldTokenRemove}
         />
      )
   }

   const literal = operand !== null && 'value' in operand ? operand.value : null
   switch (operandTypeOf(fields, path, operator)) {
      case 'number': {
         const field = echoField(fields, path)
         const format = field?.format
         const echo = typeof literal === 'number' && field !== null && format !== undefined && format !== 'number' ? formatFieldValue(field, literal, locale) : null
         return (
            <NumberField
               value={typeof literal === 'number' ? literal : null}
               onCommit={next => onOperand(next === null ? null : { value: next })}
               allowEmpty
               echo={echo === null ? null : `= ${echo}`}
               invalidHint={t.fieldNotANumber}
               ariaLabel={t.typstRuleChooseField}
            />
         )
      }
      case 'date':
         return (
            <DateField
               value={typeof literal === 'string' ? literal : null}
               onCommit={next => onOperand(next === null ? null : { value: next })}
               allowEmpty
               echo={typeof literal === 'string' ? formatPressDate(literal, locale) : null}
               invalidHint={t.fieldNotADate}
               ariaLabel={t.typstRuleChooseField}
            />
         )
      case 'boolean':
         return (
            <SegmentedIconToggle<'true' | 'false'>
               options={[{ value: 'true', label: 'true' }, { value: 'false', label: 'false' }]}
               value={literal === false ? 'false' : 'true'}
               onChange={next => onOperand({ value: next === 'true' })}
               ariaLabel={t.typstRuleChooseField}
            />
         )
      default:
         return (
            <TextValue
               value={typeof literal === 'string' ? literal : ''}
               ariaLabel={t.typstRuleChooseField}
               onCommit={next => onOperand(next === '' ? null : { value: next })}
            />
         )
   }
}
