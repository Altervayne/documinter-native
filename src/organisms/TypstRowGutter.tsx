/*
 * The gutter of one body row of a Typst table, in the table window: a button (shown on hover) opening the row's
 * slice of the table's menu (nodeMenuEntries.tsx gutterMenuEntries: insert a row above or below, delete this one,
 * Repeat for each item of, Show when, Hide when, Style rule); on the first row of a repeating range the data-hue
 * bracket with its "For each: items" label. The row's rule marks sit in the gutter while it is not hovered: eye-off
 * for a visibility, a Paintbrush with the count of its style rules, a click opening the rule.
 */

// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { EyeOff, Paintbrush, Repeat } from 'lucide-react'

// -- Context / Hook Imports --
import { useFieldChips } from '../contexts/FieldChipContext'
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useRuleActions } from '../hooks/useRuleActions'
import { useTypstNodeCommands } from '../hooks/useTypstNodeCommands'

// -- Lib Imports --
import { clsx } from '../lib/clsx'
import { tableAt } from '../lib/typst/model/bindingOperations'
import { repeatedRangeOf } from '../lib/typst/model/tableLines'
import { gutterMenuEntries } from '../lib/typst/nodeMenuEntries'
import { itemCountLabel } from '../lib/typst/press/dataLabels'
import { isRuleFlagged } from '../lib/typst/rules/ruleStatus'
import { rowTarget, subjectSite } from '../lib/typst/rules/ruleSubject'
import { ruleSentence } from '../lib/typst/rules/ruleText'

// -- Component Imports --
import { ContextMenu } from '../molecules/ContextMenu'

// -- Type Imports --
import type { NodeId } from '../lib/typst/model/types'

interface RowGutterProps {
   row:     number
   tableId: NodeId
}

export function RowGutter({ row, tableId }: RowGutterProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const chips = useFieldChips()
   const commands = useTypstNodeCommands()
   const actions = useRuleActions()
   const [menuAt, setMenuAt] = useState<{ x: number; y: number; rect: DOMRect } | null>(null)
   const table = tableAt(editing.document, tableId)
   const repeating = table === null ? null : repeatedRangeOf(table)
   const repeatsHere = repeating?.row === row ? repeating.repeat ?? null : null
   const subject = { kind: 'target', target: rowTarget(editing.document, tableId, row) } as const
   const site = subjectSite(editing.document, subject)
   const visibility = site?.rules.visibility
   const styles = site?.rules.styles ?? []
   const fields = editing.document.press?.fields ?? []
   const isIncomplete = site !== null && [visibility, ...styles].some(rule => rule !== undefined && isRuleFlagged(editing.document, site, rule))
   const hasMarks = visibility !== undefined || styles.length > 0

   return (
      <>
         {hasMarks && <span className="table-row-gutter-spacer" contentEditable={false} />}
         <div className="table-row-gutter-inner" contentEditable={false}>
            {repeatsHere !== null && (
               <>
                  <span className="table-row-bracket" />
                  <span className="table-row-bracket-label" title={itemCountLabel(chips?.itemCount(repeatsHere) ?? 0, t)}>
                     <Repeat size={11} />{t.typstRepeatBracket.replace('{array}', () => repeatsHere)}
                  </span>
               </>
            )}
            {hasMarks && (
               <span className={clsx('row-marks', repeatsHere !== null && 'is-beside-bracket', isIncomplete && 'is-incomplete')}>
                  {visibility !== undefined && (
                     <button
                        type="button"
                        className="row-mark"
                        title={ruleSentence(fields, visibility, false, t)}
                        onClick={event => actions.openRule(subject, { kind: 'visibility' }, event.currentTarget.getBoundingClientRect())}
                     >
                        <EyeOff size={12} />
                     </button>
                  )}
                  {styles.length > 0 && (
                     <button
                        type="button"
                        className="row-mark"
                        title={styles.map(rule => ruleSentence(fields, rule, false, t)).join('\n')}
                        onClick={event => actions.openRule(subject, { kind: 'style', index: 0 }, event.currentTarget.getBoundingClientRect())}
                     >
                        <Paintbrush size={12} /><span>{styles.length}</span>
                     </button>
                  )}
               </span>
            )}
            <button
               type="button"
               title={t.typstRepeatRowTitle}
               aria-label={t.typstRepeatRowTitle}
               className={`table-row-gutter-button ${menuAt !== null ? 'is-open' : ''}`}
               onClick={event => {
                  const rect = event.currentTarget.getBoundingClientRect()
                  setMenuAt(menuAt === null ? { x: rect.left, y: rect.bottom + 4, rect } : null)
               }}
            >
               <Repeat size={12} />
            </button>
            {menuAt !== null && (
               <ContextMenu
                  position={menuAt}
                  entries={gutterMenuEntries({
                     t,
                     document:   editing.document,
                     tableId,
                     row,
                     itemCount:  array => chips?.itemCount(array) ?? 0,
                     anchorRect: menuAt.rect,
                     commands,
                     rules:      actions,
                  })}
                  onClose={() => setMenuAt(null)}
                  className="min-w-[240px]"
               />
            )}
         </div>
      </>
   )
}
