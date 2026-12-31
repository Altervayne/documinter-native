/*
 * The Numbering field of a tree table: 1.2.3, 1.a.i or Custom, a preview of what each level prints, and under Custom
 * the rules themselves, one card per level, Add a level, the card for the levels past the last and Join levels with.
 * The selected segment is what the document stores. Pressing Custom opens the rules the preset stands for, or the last
 * custom rules when a preset replaced them; that memory lives with the field, which the caller keys by table.
 */

// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { Plus } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTableRepeat } from '../../hooks/useTableRepeat'

// -- Lib Imports --
import { clsx } from '../../lib/clsx'
import { DEFAULT_JOIN, anyParentsPrinted, customFrom, firstOutline, rulesOfNumbering, withLevelAdded } from '../../lib/typst/model/treeNumbering'
import { numberingPreviewLines } from '../../lib/typst/press/numberingPreview'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { TypstVisibleSpacesInput } from '../../molecules/TypstVisibleSpacesInput'
import { NumberingLevelCard } from './NumberingLevelCard'
import { NumberingResultChip } from './NumberingResultChip'

// -- Style Imports --
import './numberingLevelCard.css'

// -- Type Imports --
import type { BlockNode, NumberingLevel, NumberingRules, TableRowBinding, TreeNumbering } from '../../lib/typst/model/types'

type NumberingMode = 'numbers' | 'letters' | 'custom'

const LABEL_CLASS = 'text-[11.5px] leading-4 font-medium text-muted'
const HELP_CLASS = 'text-[11px] leading-snug text-muted'

function NumberingPreview({ rules }: { rules: NumberingRules }) {
   const { t } = useLang()
   return (
      <div data-numbering-preview="" className="flex flex-col gap-0.5 rounded-md border border-border bg-control px-[9px] pb-2 pt-[7px]">
         <div className="mb-[3px] text-[9.6px] leading-none font-semibold uppercase tracking-[0.06em] text-muted">{t.typstTreeNumPreview}</div>
         {numberingPreviewLines(rules).map(line => (
            <div key={line.level} data-preview-line="" className="flex h-[17px] items-baseline gap-2">
               <span className="w-14 shrink-0 text-[11px] text-muted">
                  {(line.isDeeper ? t.typstTreeNumLevelDeeper : t.typstTreeNumLevel).replace('{level}', String(line.level))}
               </span>
               <span
                  data-preview-text=""
                  style={{ marginLeft: Math.min(line.level - 1, 5) * 6 }}
                  className={clsx('min-w-0 truncate whitespace-nowrap', line.text === null ? 'pr-[0.25em] text-[11px] italic text-faint' : 'font-mono text-[11.5px] text-text')}
               >
                  {line.text ?? t.typstTreeNumNoNumber}
               </span>
            </div>
         ))}
      </div>
   )
}

function DeeperCard({ rules, onChange }: { rules: NumberingRules; onChange: (deeper: 'same' | 'none') => void }) {
   const { t } = useLang()
   const first = rules.levels.length + 1
   return (
      <div data-deeper="" className="flex flex-col gap-1.5 rounded-lg border border-border bg-raised px-2 py-[7px]">
         <div className="flex min-h-5 items-center gap-2">
            <span className="min-w-0 flex-1 text-[11.5px] leading-tight font-semibold text-text">{t.typstTreeNumDeeper.replace('{level}', String(first))}</span>
            <NumberingResultChip text={firstOutline(rules, rules.levels.length)} title={t.typstTreeNumResultDeeperTitle.replace('{level}', String(first))} />
         </div>
         <div className="numbering-deeper-toggle">
            <SegmentedIconToggle<'same' | 'none'>
               options={[
                  { value: 'same', label: t.typstTreeNumSame.replace('{level}', String(rules.levels.length)) },
                  { value: 'none', label: t.typstTreeNumNoNumberChoice },
               ]}
               value={rules.deeper === 'none' ? 'none' : 'same'}
               onChange={onChange}
               ariaLabel={t.typstTreeNumDeeper.replace('{level}', String(first))}
            />
         </div>
      </div>
   )
}

function JoinField({ rules, onChange }: { rules: NumberingRules; onChange: (join: string) => void }) {
   const { t } = useLang()
   const isLive = anyParentsPrinted(rules)
   return (
      <div data-join="" className="flex flex-col gap-1">
         <div className={clsx('flex flex-col gap-1', !isLive && 'opacity-45')}>
            <span className={LABEL_CLASS}>{t.typstTreeNumJoin}</span>
            <TypstVisibleSpacesInput className="w-[72px]" value={rules.join ?? DEFAULT_JOIN} onChange={onChange} ariaLabel={t.typstTreeNumJoinLabel} disabled={!isLive} />
         </div>
         <span className={HELP_CLASS}>{isLive ? t.typstTreeNumJoinHelp : t.typstTreeNumJoinOff}</span>
         <span data-join-limit="" className={HELP_CLASS}>{t.typstTreeNumJoinLimit}</span>
      </div>
   )
}

export function TreeNumberingField({ table, range }: { table: BlockNode; range: TableRowBinding }) {
   const { t } = useLang()
   const repeat = useTableRepeat()
   const [remembered, setRemembered] = useState<NumberingRules | null>(null)
   const [addedIndex, setAddedIndex] = useState<number | null>(null)
   const numbering = range.numbering ?? 'numbers'
   const isCustom = typeof numbering !== 'string'
   const rules = rulesOfNumbering(numbering)

   function store(next: TreeNumbering, edit?: 'typing'): void {
      setAddedIndex(null)
      repeat.setTreeNumbering(table.id, next, edit)
   }

   function choose(mode: NumberingMode): void {
      if (mode === (isCustom ? 'custom' : numbering)) return
      if (mode === 'custom') {
         store(remembered ?? customFrom(numbering))
         return
      }
      if (isCustom) setRemembered(rules)
      store(mode)
   }

   function patchRules(patch: Partial<NumberingRules>, edit?: 'typing'): void {
      store({ ...rules, ...patch }, edit)
   }

   function patchLevel(index: number, patch: Partial<NumberingLevel>, edit?: 'typing'): void {
      patchRules({ levels: rules.levels.map((level, position) => position === index ? { ...level, ...patch } : level) }, edit)
   }

   function setDeeper(deeper: 'same' | 'none'): void {
      const { deeper: _previous, ...rest } = rules
      store(deeper === 'none' ? { ...rest, deeper } : rest)
   }

   function addLevel(): void {
      store(withLevelAdded(rules))
      setAddedIndex(rules.levels.length)
   }

   function removeLevel(index: number): void {
      setAddedIndex(null)
      repeat.removeNumberingLevel(table.id, index)
   }

   return (
      <TypstInspectorField
         label={t.typstTreeNumbering}
         help={isCustom ? undefined : t.typstTreeNumberingHelp}
         reset={numbering === 'numbers' ? null : { to: '1.2.3', onReset: () => choose('numbers') }}
      >
         <SegmentedIconToggle<NumberingMode>
            options={[
               { value: 'numbers', label: '1.2.3' },
               { value: 'letters', label: '1.a.i' },
               { value: 'custom', label: t.typstTreeNumCustom, title: remembered !== null && !isCustom ? t.typstTreeNumCustomBack : undefined },
            ]}
            value={isCustom ? 'custom' : numbering}
            onChange={choose}
            ariaLabel={t.typstTreeNumbering}
         />
         {isCustom && <span className={HELP_CLASS}>{t.typstTreeNumCustomHelp}</span>}
         <NumberingPreview rules={rules} />
         {isCustom && (
            <div data-numbering-editor="" className="flex flex-col gap-1.5">
               {rules.levels.map((_level, index) => (
                  <NumberingLevelCard
                     key={index}
                     rules={rules}
                     index={index}
                     isAdded={addedIndex === index}
                     onChange={(patch, edit) => patchLevel(index, patch, edit)}
                     onRemove={() => removeLevel(index)}
                  />
               ))}
               <div>
                  <Button size="sm" data-add-level="" onClick={addLevel}><Plus size={13} />{t.typstTreeNumAdd}</Button>
               </div>
               <DeeperCard rules={rules} onChange={setDeeper} />
               <JoinField rules={rules} onChange={join => patchRules({ join }, 'typing')} />
            </div>
         )}
      </TypstInspectorField>
   )
}
