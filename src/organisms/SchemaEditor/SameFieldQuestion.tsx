// -- Library Imports --
import { CircleQuestionMark } from 'lucide-react'

// -- Atom Imports --
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { WordsAround } from './WordsAround'

// -- Type Imports --
import type { SameFieldPair } from '../../lib/typst/schemas/saveVersion'

interface SameFieldQuestionProps {
   pair:     SameFieldPair
   isSame:   boolean
   onAnswer: (isSame: boolean) => void
}

/** Asks whether a field that went and one that came are one field under a new name, and says what each answer does. */
export function SameFieldQuestion({ pair: { removed, added }, isSame, onAnswer }: SameFieldQuestionProps) {
   const { t } = useLang()
   const paths = { before: removed.path, after: added.path }
   return (
      <div data-same-field={removed.id} className="flex flex-col gap-[9px] border-t border-border px-3 pt-[11px] pb-3 text-[12.5px] leading-[18px] text-text">
         <div className="flex items-start gap-2">
            <CircleQuestionMark size={14} className="mt-0.5 shrink-0 text-muted" />
            <span><WordsAround text={t.schemaSameQuestion} values={paths} /></span>
         </div>
         <div className="ml-6">
            <SegmentedIconToggle
               ariaLabel={`${removed.path}, ${added.path}`}
               value={isSame ? 'yes' : 'no'}
               onChange={answer => onAnswer(answer === 'yes')}
               options={[{ value: 'no', label: t.schemaSameNo }, { value: 'yes', label: t.schemaSameYes }]}
            />
         </div>
         <span className="ml-6 text-xs text-muted"><WordsAround text={isSame ? t.schemaSameYesEffect : t.schemaSameNoEffect} values={paths} /></span>
      </div>
   )
}
