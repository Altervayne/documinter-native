/*
 * The Rule window's Typst disclosure, closed by default and remembered open or closed: the rule's condition as
 * the exported .typ defines it and the line that uses it, read-only. Reading is enough to trust it; a condition
 * is never typed here.
 */

// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { ChevronDown, ChevronRight } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'

// -- Lib Imports --
import { ruleTypstPreview } from '../../lib/typst/rules/ruleTypstPreview'

// -- Type Imports --
import type { StyleRule, Visibility } from '../../lib/typst/model/ruleTypes'
import type { RulePart, RuleSubject } from '../../lib/typst/rules/ruleSubject'

const OPEN_STORAGE_KEY = 'documinter-rule-typst-open'

function readOpen(): boolean {
   try {
      return localStorage.getItem(OPEN_STORAGE_KEY) === 'true'
   } catch {
      return false
   }
}

function writeOpen(isOpen: boolean): void {
   try {
      localStorage.setItem(OPEN_STORAGE_KEY, String(isOpen))
   } catch {
      // Storage unavailable: the disclosure simply starts closed next time.
   }
}

interface RuleTypstCodeProps {
   subject: RuleSubject
   part:    RulePart
   rule:    Visibility | StyleRule | null
}

export function RuleTypstCode({ subject, part, rule }: RuleTypstCodeProps) {
   const { t } = useLang()
   const { document } = useTypstEditing()
   const [isOpen, setIsOpen] = useState(readOpen)
   const preview = isOpen && rule !== null ? ruleTypstPreview(document, subject, part, rule) : null
   return (
      <div className="rule-typst">
         <button
            type="button"
            className="rule-disclosure"
            aria-expanded={isOpen}
            onClick={() => {
               writeOpen(!isOpen)
               setIsOpen(!isOpen)
            }}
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
