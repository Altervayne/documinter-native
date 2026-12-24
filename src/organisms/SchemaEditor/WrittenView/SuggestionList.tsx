// -- React Imports --
import { useLayoutEffect, useRef } from 'react'

// -- Library Imports --
import { Check } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { clsx } from '../../../lib/clsx'
import { PAPER_FONT } from './lineLayout'
import { suggestionId, suggestionLabel, suggestionPreview } from './writtenWords'

// -- Type Imports --
import type { JsonValue } from '../../../lib/typst/model/jsonText'
import type { LineSuggestions, SuggestedWord } from '../../../lib/typst/schemas/writtenNotation'

interface SuggestionListProps {
   id:          string
   suggestions: LineSuggestions
   choice:      number
   /** The field's value in the sample shown, which each word shows as it would print it. */
   value:       JsonValue | undefined
   onTake:      (option: SuggestedWord) => void
}

/** The words that may stand at the caret, under the line, lined up with the word they replace. */
export function SuggestionList({ id, suggestions: { start, options, current }, choice, value, onTake }: SuggestionListProps) {
   const { t, lang } = useLang()
   const listRef = useRef<HTMLDivElement>(null)
   useLayoutEffect(() => { listRef.current?.scrollIntoView?.({ block: 'nearest' }) }, [options.length])

   return (
      <div
         ref={listRef}
         id={id}
         role="listbox"
         aria-label={t.schemaSuggestions}
         // The caret stays in the line.
         onMouseDown={event => event.preventDefault()}
         className="absolute top-[31px] z-20 min-w-[400px] overflow-hidden rounded-lg border border-border bg-raised font-sans shadow-xl"
         style={{ left: `calc(${start}ch - 11px)` }}
      >
         {options.map((option, index) => (
            <div
               key={option.word}
               id={suggestionId(id, index)}
               role="option"
               aria-selected={index === choice}
               onClick={() => onTake(option)}
               className={clsx(
                  'grid cursor-pointer grid-cols-[104px_1fr_auto_14px] items-center gap-2.5 px-2.5 py-[3px] text-[12.5px] leading-5 text-text',
                  index === choice ? 'bg-hover shadow-[inset_2px_0_0_var(--color-accent-fill)]' : 'hover:bg-hover',
               )}
            >
               <b className="font-mono text-[13px] font-semibold whitespace-nowrap">{option.word}</b>
               <span className="text-muted">{suggestionLabel(option, t)}</span>
               <span className="text-sm leading-5" style={PAPER_FONT}>{suggestionPreview(option, value, lang, t)}</span>
               {option.word === current ? <Check size={12} /> : <span />}
            </div>
         ))}
      </div>
   )
}
