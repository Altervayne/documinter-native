/*
 * The indicator chip of anything carrying a rule: eye-off for a visibility, a Paintbrush with the count of style
 * rules, a warning glyph and the yellow look when a rule is incomplete. Its tooltip lists the rules in words
 * with their verdict on the active sample. On the page it takes the paper look and never prints.
 */

// -- Icon Imports --
import { EyeOff, Paintbrush, TriangleAlert } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { clsx } from '../lib/clsx'
import { activeVerdict, isRuleFlagged } from '../lib/typst/rules/ruleStatus'
import { ruleSentence } from '../lib/typst/rules/ruleText'

// -- Type Imports --
import type { MouseEvent } from 'react'
import type { RuleEntry } from '../lib/typst/rules/ruleTargets'
import type { RuleVerdict } from '../lib/typst/rules/ruleStatus'

interface RuleIndicatorProps {
   entries:    readonly RuleEntry[]
   /** The look on the white page. */
   paper?:     boolean
   onClick?:   (event: MouseEvent<HTMLSpanElement>) => void
   className?: string
}

const VERDICT_MARKS: Record<RuleVerdict, string> = { on: '*', off: 'o', incomplete: '!' }

export function RuleIndicator({ entries, paper, onClick, className }: RuleIndicatorProps) {
   const { t } = useLang()
   const { document } = useTypstEditing()
   if (entries.length === 0) return null
   const fields = document.press?.fields ?? []
   const hasVisibility = entries.some(entry => entry.part.kind === 'visibility')
   const styleCount = entries.filter(entry => entry.part.kind === 'style').length
   const isIncomplete = entries.some(entry => isRuleFlagged(document, entry.site, entry.rule))
   const isInline = (entry: RuleEntry): boolean => entry.site.target.kind === 'chip' || entry.site.target.kind === 'range'
   const title = [
      t.typstRuleIndicatorTitle,
      ...entries.map(entry => `${VERDICT_MARKS[activeVerdict(document, entry.site, entry.rule)]} ${ruleSentence(fields, entry.rule, isInline(entry), t)}`),
   ].join('\n')
   return (
      <span
         className={clsx('rule-indicator', paper && 'is-paper', isIncomplete && 'is-incomplete', className)}
         title={title}
         onClick={onClick}
      >
         {isIncomplete && <TriangleAlert size={10} />}
         {hasVisibility && <EyeOff size={10} />}
         {styleCount > 0 && <><Paintbrush size={10} /><span>{styleCount}</span></>}
      </span>
   )
}
