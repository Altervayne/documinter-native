/*
 * One rule as a card of the Block panel: its verdict dot on the active sample, its condition in lines, and for a
 * style rule its effects as the format toolbar's glyphs and in words, "6 of 18 items" on a repeated row, the
 * incomplete flag. A click opens it in the Rule window. A visibility card carries Edit; a style card a grip
 * to reorder it (the last matching rule wins) and a menu to duplicate or delete it.
 */

// -- React Imports --
import { useState } from 'react'
import type { DragEvent } from 'react'

// -- Icon Imports --
import { Baseline, Bold, Copy, GripVertical, Highlighter, Italic, MoreVertical, PaintBucket, Strikethrough, Trash2, TriangleAlert, Underline } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'

// -- Lib Imports --
import { clsx } from '../../lib/clsx'
import { activeOutcome, isRuleFlagged, verdictOf } from '../../lib/typst/rules/ruleStatus'
import { effectsWords } from '../../lib/typst/rules/ruleText'
import { verdictTitle } from '../../lib/typst/rules/ruleVerdictText'
import { activeSampleOf } from '../../lib/typst/press/sampleValues'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { ContextMenu } from '../../molecules/ContextMenu'
import { ConditionSummary } from './ConditionSummary'

// -- Type Imports --
import type { RuleEntry } from '../../lib/typst/rules/ruleTargets'

// The drag data type of a style rule card being reordered within its list.
const STYLE_RULE_DRAG_TYPE = 'application/x-documinter-style-rule'

interface RuleCardProps {
   entry:       RuleEntry
   isSelected:  boolean
   onOpen:      (anchorRect: DOMRect) => void
   onDuplicate: () => void
   onDelete:    () => void
   /** Moves the style rule dropped on this card to this card's place. */
   onMoveHere:  (from: number) => void
}

export function RuleCard({ entry, isSelected, onOpen, onDuplicate, onDelete, onMoveHere }: RuleCardProps) {
   const { t } = useLang()
   const { document } = useTypstEditing()
   const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null)
   const { rule, site, part } = entry
   const fields = document.press?.fields ?? []
   const isStyle = part.kind === 'style'
   const isInline = site.target.kind === 'chip' || site.target.kind === 'range'
   const scope = 'mode' in rule ? site.visibilityScope : site.scope
   const perItem = scope.array !== null
   const outcome = activeOutcome(document, site, rule)
   const isIncomplete = isRuleFlagged(document, site, rule)
   const verdict = isIncomplete ? 'incomplete' : outcome === null ? 'off' : verdictOf(outcome)
   const sampleName = activeSampleOf(document.press)?.name ?? ''
   const effects = 'effects' in rule ? rule.effects : null

   function handleDrop(event: DragEvent<HTMLDivElement>): void {
      const from = event.dataTransfer.getData(STYLE_RULE_DRAG_TYPE)
      if (from === '' || !isStyle) return
      event.preventDefault()
      onMoveHere(Number(from))
   }

   return (
      <div
         role="button"
         tabIndex={0}
         data-rule-card=""
         draggable={isStyle}
         className={clsx('rule-card', isSelected && 'is-selected', isIncomplete && 'is-incomplete', isStyle && 'is-style')}
         onClick={event => onOpen(event.currentTarget.getBoundingClientRect())}
         onKeyDown={event => { if (event.key === 'Enter') onOpen(event.currentTarget.getBoundingClientRect()) }}
         onDragStart={event => { if (part.kind === 'style') event.dataTransfer.setData(STYLE_RULE_DRAG_TYPE, String(part.index)) }}
         onDragOver={event => { if (isStyle && event.dataTransfer.types.includes(STYLE_RULE_DRAG_TYPE)) event.preventDefault() }}
         onDrop={handleDrop}
      >
         {isStyle && <span className="rule-card-grip"><GripVertical size={12} /></span>}
         <span className="rule-card-dot">
            <span className={`rule-dot is-${verdict}`} title={outcome === null ? undefined : verdictTitle(rule, outcome, perItem, sampleName, t)} />
         </span>
         <div className="rule-card-main">
            <ConditionSummary fields={fields} condition={rule.condition} />
            {effects !== null && (
               <div className="rule-card-effects">
                  {effects.bold && <span className="effect-glyph"><Bold size={12} /></span>}
                  {effects.italic && <span className="effect-glyph"><Italic size={12} /></span>}
                  {effects.underline && <span className="effect-glyph"><Underline size={12} /></span>}
                  {effects.strikethrough && <span className="effect-glyph"><Strikethrough size={12} /></span>}
                  {effects.color !== undefined && <span className="effect-glyph"><Baseline size={11} /><i style={{ background: effects.color }} /></span>}
                  {effects.background !== undefined && (
                     <span className="effect-glyph">{isInline ? <Highlighter size={11} /> : <PaintBucket size={11} />}<i style={{ background: effects.background }} /></span>
                  )}
                  <span className="rule-card-effect-words">{effectsWords(effects, isInline, t)}</span>
               </div>
            )}
            {perItem && outcome !== null && !outcome.incomplete && (
               <div className="rule-card-items">{t.typstRuleItemsShort.replace('{count}', String(outcome.matches)).replace('{total}', String(outcome.of))}</div>
            )}
            {isIncomplete && <div className="rule-card-warning"><TriangleAlert size={11} />{t.typstRuleIncomplete}</div>}
         </div>
         {isStyle ? (
            <button
               type="button"
               className="rule-card-more"
               title={t.typstRuleDuplicate}
               aria-label={t.typstRuleDuplicate}
               onClick={event => {
                  event.stopPropagation()
                  const rect = event.currentTarget.getBoundingClientRect()
                  setMenuAt({ x: rect.left - 140, y: rect.bottom + 2 })
               }}
            >
               <MoreVertical size={13} />
            </button>
         ) : (
            <Button
               variant="ghost"
               size="sm"
               className="rule-card-edit"
               onClick={event => { event.stopPropagation(); onOpen(event.currentTarget.getBoundingClientRect()) }}
            >
               {t.typstRuleEdit}
            </Button>
         )}
         {menuAt !== null && (
            // The menu is portaled, but its clicks still bubble to the card through the React tree.
            <span onClick={event => event.stopPropagation()}>
               <ContextMenu
                  position={menuAt}
                  onClose={() => setMenuAt(null)}
                  entries={[
                     { label: t.typstRuleDuplicate, icon: <Copy size={13} />, onSelect: onDuplicate },
                     { label: t.typstRuleDelete, icon: <Trash2 size={13} />, danger: true, onSelect: onDelete },
                  ]}
               />
            </span>
         )}
      </div>
   )
}
