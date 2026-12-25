// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { clsx } from '../../lib/clsx'
import { fillCounted } from '../../lib/errors'
import { selectedRowClassName } from '../../lib/selectedRow'
import { versionFacts } from './pickerWords'

// -- Component Imports --
import { SchemaVersionStill } from '../../molecules/SchemaVersionStill'
import { MarkedText } from './MarkedText'
import { ReasonLine } from './ReasonLine'

// -- Type Imports --
import type { T } from '../../lib/i18n'
import type { PickerChoice } from '../../lib/typst/schemas/pickerChoices'
import type { SchemaAnswer } from '../../lib/typst/schemas/searchSchemas'

/** More would make rows of every height. */
const SHOWN_REASONS = 2

interface PickerRowProps {
   id:         string
   choice:     PickerChoice & { answer: SchemaAnswer }
   words:      readonly string[]
   isPicked:   boolean
   isFollowed: boolean
   onPick:     () => void
}

function fitText(here: number, total: number, t: T): string {
   if (here === total) return fillCounted(total, t.schemaPickAllHereOne, t.schemaPickAllHere)
   return here === 0 ? t.schemaPickHereNone.replace('{total}', String(total)) : fillCounted(here, t.schemaPickHereOne, t.schemaPickHere, { total })
}

/** A schema among the results: its map, who uses it or why it was found, and how much of it the document has. */
export function PickerRow({ id, choice, words, isPicked, isFollowed, onPick }: PickerRowProps) {
   const { t } = useLang()
   const { schema, fieldCount, followerCount, hereIds, answer } = choice
   return (
      <div
         id={id}
         role="option"
         aria-selected={isPicked}
         data-picker-row={schema.id}
         // The focus stays in the search, where the arrows walk the list.
         onMouseDown={event => event.preventDefault()}
         onClick={onPick}
         className={clsx('mb-[3px] flex cursor-pointer items-center gap-3 rounded-lg p-1.5', selectedRowClassName(isPicked), isPicked && 'shadow-[inset_0_0_0_1.5px_var(--color-accent-fill)]')}
      >
         <SchemaVersionStill schema={schema} here={hereIds} hits={answer.hits.length === 0 ? undefined : new Set(answer.hits)} />
         <span className="min-w-0 flex-1 text-[11.5px] leading-4 font-normal wrap-anywhere text-muted">
            <span className="block leading-[17px]">
               <b className="mr-[7px] text-[13.5px] leading-5 font-semibold text-text"><MarkedText text={schema.name} words={words} /></b>
               {isFollowed && <span className="rounded bg-muted/14 px-[5px] py-px font-mono text-[0.6rem] font-semibold leading-[1.4] text-muted">{t.schemaPickFollowed}</span>}
            </span>
            <span className="block">{versionFacts(choice, t)}</span>
            {answer.reasons.length === 0
               ? <span className="block">{followerCount === 0 ? t.schemaUsedByNone : fillCounted(followerCount, t.schemaUsedByOne, t.schemaUsedByMany)}</span>
               : answer.reasons.slice(0, SHOWN_REASONS).map((reason, index) => <ReasonLine key={index} reason={reason} words={words} />)}
            {hereIds !== undefined && <span data-picker-fit="" className="mt-[3px] block text-xs text-text">{fitText(hereIds.size, fieldCount, t)}</span>}
         </span>
      </div>
   )
}
