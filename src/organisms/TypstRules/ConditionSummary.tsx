/*
 * A condition in the lines a card shows: one comparison as one line (the path with its object prefix muted, the
 * operator in words or a number test by its symbol, the value in mono), or "All of 3 conditions" over up to
 * three of them, a group with its first two. A comparison whose field is gone reads "Choose a field" in yellow
 * with the path it read.
 */

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { clsx } from '../../lib/clsx'
import { operandKind } from '../../lib/typst/model/ruleOperators'
import { numberSymbol, operatorFamily, operatorShort } from '../../lib/typst/rules/ruleOperatorMenu'
import { conditionCard, displayPath, isMissingPath, operandText } from '../../lib/typst/rules/ruleText'

// -- Type Imports --
import type { Comparison, Condition } from '../../lib/typst/model/ruleTypes'
import type { DataField } from '../../lib/typst/model/types'

/** A path with the part before its last dot muted. */
export function RulePath({ path, isField }: { path: string; isField?: boolean }) {
   const dot = path.lastIndexOf('.')
   return (
      <span className={clsx('rule-path', isField && 'is-field')}>
         {dot !== -1 && <span className="text-muted">{path.slice(0, dot + 1)}</span>}
         {path.slice(dot + 1)}
      </span>
   )
}

export function ComparisonLine({ fields, comparison }: { fields: readonly DataField[]; comparison: Comparison }) {
   const { t } = useLang()
   if (isMissingPath(fields, comparison.path)) {
      return (
         <span className="rule-missing">
            {t.typstRuleChooseField} <span className="rule-was">({t.typstRuleWasField.replace('{path}', () => comparison.path)})</span>
         </span>
      )
   }
   const family = operatorFamily(fields, comparison.path)
   const operand = comparison.operand
   return (
      <>
         <RulePath path={displayPath(comparison.path, t)} />{' '}
         <span className={clsx('rule-op', numberSymbol(comparison.operator, family) !== null && 'is-symbol')}>{operatorShort(comparison.operator, family, t)}</span>
         {operandKind(comparison.operator) !== 'none' && operand !== undefined && (
            <>{' '}{'field' in operand
               ? <RulePath path={displayPath(operand.field, t)} isField />
               : <span className="rule-value">{operandText(operand, t)}</span>}</>
         )}
      </>
   )
}

export function ConditionSummary({ fields, condition }: { fields: readonly DataField[]; condition: Condition }) {
   const { t } = useLang()
   const card = conditionCard(condition)
   return (
      <>
         {card.head !== null && (
            <div className="rule-card-line is-head">
               {(card.head.join === 'any' ? t.typstRuleAnyOf : t.typstRuleAllOf).replace('{count}', String(card.head.count))}
            </div>
         )}
         {card.lines.map((line, index) => (
            <div key={index} className={clsx('rule-card-line', card.head !== null && 'is-sub', line.kind === 'comparison' && line.depth === 1 && 'is-deep')}>
               {line.kind === 'group'
                  ? <span className="font-semibold">{(line.join === 'any' ? t.typstRuleAnyOf : t.typstRuleAllOf).replace('{count}', String(line.count))}</span>
                  : <ComparisonLine fields={fields} comparison={line.comparison} />}
            </div>
         ))}
         {card.more > 0 && <div className="rule-card-line is-more">{t.typstRuleMore.replace('{count}', String(card.more))}</div>}
      </>
   )
}
