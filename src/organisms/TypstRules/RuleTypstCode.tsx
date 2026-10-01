/*
 * The Rule window's Typst disclosure, closed by default and remembered open or closed: the rule's condition as
 * the exported .typ defines it and the line that uses it, read-only. Reading is enough to trust it; a condition
 * is never typed here.
 */

// -- Icon Imports --
import { ChevronDown, ChevronRight } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useStoredChoice } from '../../hooks/useStoredChoice'

// -- Lib Imports --
import { ruleTypstPreview } from '../../lib/typst/rules/ruleTypstPreview'
import { RULE_TYPST_OPEN_CHOICE } from '../../lib/panelSettings'

// -- Type Imports --
import type { StyleRule, Visibility } from '../../lib/typst/model/ruleTypes'
import type { RulePart, RuleSubject } from '../../lib/typst/rules/ruleSubject'

interface RuleTypstCodeProps {
   subject: RuleSubject
   part:    RulePart
   rule:    Visibility | StyleRule | null
}

export function RuleTypstCode({ subject, part, rule }: RuleTypstCodeProps) {
   const { t } = useLang()
   const { document } = useTypstEditing()
   const [isOpen, setIsOpen] = useStoredChoice(RULE_TYPST_OPEN_CHOICE)
   const preview = isOpen && rule !== null ? ruleTypstPreview(document, subject, part, rule) : null
   return (
      <div className="rule-typst">
         <button
            type="button"
            className="rule-disclosure"
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
         >
            {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            <span>{t.typstRuleTypst}</span>
         </button>
         {isOpen && (
            <pre className="rule-typst-code">
               {preview === null ? t.typstRuleIncomplete : `// Conditions\n${preview.definition}\n\n${preview.usage}`}
            </pre>
         )}
      </div>
   )
}
