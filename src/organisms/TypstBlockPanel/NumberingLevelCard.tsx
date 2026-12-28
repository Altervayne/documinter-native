/*
 * One level of a tree's numbering rules: its name and what it prints for its first item, the counter style, the text
 * before and after the number and, from the second level, whether the numbers of the levels above print with it. A
 * level that prints nothing dims its fields; With parents is disabled while every level above prints nothing.
 */

// -- Icon Imports --
import { X } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { clsx } from '../../lib/clsx'
import { levelNote } from '../../lib/typst/press/numberingPreview'
import { COUNTER_STYLES, firstOutline } from '../../lib/typst/model/treeNumbering'

// -- Component Imports --
import { Checkbox } from '../../atoms/Checkbox'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { TypstVisibleSpacesInput } from '../../molecules/TypstVisibleSpacesInput'
import { NumberingResultChip } from './NumberingResultChip'

// -- Style Imports --
import './numberingLevelCard.css'

// -- Type Imports --
import type { CounterStyle, NumberingLevel, NumberingRules } from '../../lib/typst/model/types'

// The style choices are glyphs of the counting symbols, so they do not translate; their tooltips show the progression.
const STYLE_GLYPHS: Record<Exclude<CounterStyle, 'none'>, string> = { decimal: '1', lowerAlpha: 'a', upperAlpha: 'A', lowerRoman: 'i', upperRoman: 'I' }
const STYLE_TITLES: Record<Exclude<CounterStyle, 'none'>, string> = {
   decimal: '1, 2, 3', lowerAlpha: 'a, b, c', upperAlpha: 'A, B, C', lowerRoman: 'i, ii, iii', upperRoman: 'I, II, III',
}

interface NumberingLevelCardProps {
   rules:    NumberingRules
   /** The level, from 0. */
   index:    number
   /** The card was just added: it is ringed once. */
   isAdded:  boolean
   /** `edit` is 'typing' for text typed in a field. */
   onChange: (patch: Partial<NumberingLevel>, edit?: 'typing') => void
   onRemove: () => void
}

function AffixField({ label, ariaLabel, value, isDimmed, onChange }: {
   label: string; ariaLabel: string; value: string; isDimmed: boolean; onChange: (value: string) => void
}) {
   return (
      <label className={clsx('flex min-w-0 flex-1 flex-col gap-1', isDimmed && 'opacity-45')}>
         <span className="text-[10.5px] leading-[14px] font-medium text-muted">{label}</span>
         <TypstVisibleSpacesInput value={value} onChange={onChange} ariaLabel={ariaLabel} disabled={isDimmed} />
      </label>
   )
}

export function NumberingLevelCard({ rules, index, isAdded, onChange, onRemove }: NumberingLevelCardProps) {
   const { t } = useLang()
   const rule = rules.levels[index]
   const isNone = rule.style === 'none'
   const note = levelNote(rules, index)
   const nothingToAdd = note === 'noParents'
   const noteText = note === 'none' ? t.typstTreeNumNoneHint
      : index === 1 ? t.typstTreeNumNoParentsOne
      : index === 2 ? t.typstTreeNumNoParentsTwo
      : t.typstTreeNumNoParentsMany.replace('{last}', String(index))
   const name = t.typstTreeNumLevel.replace('{level}', String(index + 1))
   return (
      <div data-level-card={index + 1} className={clsx('numbering-level-card flex flex-col gap-1.5 rounded-lg border border-border bg-raised px-2 py-[7px]', isAdded && 'is-added')}>
         <div className="flex min-h-5 items-center gap-2">
            <span className="min-w-0 flex-1 text-[11.5px] leading-tight font-semibold text-text">{name}</span>
            <NumberingResultChip text={firstOutline(rules, index)} title={t.typstTreeNumResultTitle} />
            {index > 0 && (
               <button
                  type="button"
                  data-remove-level=""
                  title={t.typstTreeNumRemove}
                  aria-label={`${name}: ${t.typstTreeNumRemove}`}
                  onClick={onRemove}
                  className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted transition-colors hover:bg-hover hover:text-text"
               >
                  <X size={13} />
               </button>
            )}
         </div>
         <div className="numbering-style-toggle">
            <SegmentedIconToggle<CounterStyle>
               options={COUNTER_STYLES.map(style => style === 'none'
                  ? { value: style, label: t.typstTreeNumNone, title: t.typstTreeNumStyleNone }
                  : { value: style, label: STYLE_GLYPHS[style], title: STYLE_TITLES[style] })}
               value={rule.style}
               onChange={style => onChange({ style })}
               ariaLabel={name}
            />
         </div>
         <div className="flex items-end gap-2">
            <AffixField label={t.typstTreeNumBefore} ariaLabel={t.typstTreeNumBeforeLabel} value={rule.before ?? ''} isDimmed={isNone} onChange={before => onChange({ before }, 'typing')} />
            <AffixField label={t.typstTreeNumAfter} ariaLabel={t.typstTreeNumAfterLabel} value={rule.after ?? ''} isDimmed={isNone} onChange={after => onChange({ after }, 'typing')} />
            {index > 0 && (
               <div className="flex h-7 shrink-0 items-center">
                  <Checkbox
                     checked={rule.parents === true && !nothingToAdd}
                     onChange={parents => onChange({ parents })}
                     label={t.typstTreeNumParents}
                     title={t.typstTreeNumParentsTitle}
                     disabled={isNone || nothingToAdd}
                  />
               </div>
            )}
         </div>
         {note !== null && <span data-level-note="" className="text-[11px] leading-snug text-muted">{noteText}</span>}
      </div>
   )
}
