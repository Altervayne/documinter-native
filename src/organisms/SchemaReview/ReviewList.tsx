/*
 * The left side of the review: every document and template behind the schema or just updated, by what it needs. The first
 * row stands for all those that are ready, once every document has been read.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Library Imports --
import { Check, Files } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { clsx } from '../../lib/clsx'
import { fillShown } from '../../lib/errors'

// -- Component Imports --
import { EntryMark, GroupLabel } from './PaneParts'
import { titleOf, whereOf } from './reviewWords'

// -- Type Imports --
import type { ReviewEntry, ReviewSnapshot, ReviewState } from '../../lib/schemaReview'

interface ReviewListProps {
   shown:      ReviewSnapshot
   /** A document's key, or 'all'. */
   selected:   string | null
   onSelect:   (key: string) => void
}

export function ReviewList({ shown: { entries, isReading, schema }, selected, onSelect }: ReviewListProps) {
   const { t } = useLang()
   const inState = (state: ReviewState): ReviewEntry[] => entries.filter(entry => entry.state === state).sort((first, second) => first.title.localeCompare(second.title))
   const readyCount = inState('ready').length
   const groups: [ReviewState, string][] = [
      ['ready', t.schemaReviewReady], ['look', t.schemaReviewLook], ['skipped', t.schemaReviewSkippedMany], ['updated', t.schemaReviewUpdated],
   ]
   return (
      <nav aria-label={t.schemaReviewTitle} className="min-h-0 flex-1 overflow-y-auto p-2">
         {readyCount > 1 && !isReading && (
            <ListRow
               isSelected={selected === 'all'}
               onClick={() => onSelect('all')}
               mark={<Files size={16} className="shrink-0 text-muted" />}
               title={fillShown(t.schemaReviewAll, { count: readyCount })}
               text={t.schemaReviewAllHint}
            />
         )}
         {groups.map(([state, label]) => {
            const listed = inState(state)
            return listed.length === 0 ? null : (
               <section key={state} data-review-group={state} aria-label={label}>
                  <GroupLabel text={label} count={listed.length} className="px-2.5 pt-3.5 pb-1.5" />
                  {listed.map(entry => (
                     <ListRow
                        key={entry.key}
                        isSelected={selected === entry.key}
                        onClick={() => onSelect(entry.key)}
                        mark={<EntryMark entry={entry} />}
                        title={titleOf(entry, t)}
                        text={state === 'updated' ? fillShown(t.schemaReviewUpdatedTo, { version: schema?.version ?? entry.version })
                           : entry.version === 0 ? whereOf(entry, t)
                           : `${fillShown(t.schemaVersionOf, { version: entry.version })} \u00B7 ${whereOf(entry, t)}`}
                     >
                        {state === 'updated' && <Check size={14} className="shrink-0 text-green" />}
                        {state === 'look' && <span className="shrink-0 rounded bg-yellow/14 px-[5px] py-px font-mono text-[9.6px] leading-[1.4] font-semibold text-yellow">{t.schemaReviewLook}</span>}
                     </ListRow>
                  ))}
               </section>
            )
         })}
         {isReading && <p role="status" className="px-2.5 py-2 text-xs text-muted">{t.schemaReviewReading}</p>}
      </nav>
   )
}

interface ListRowProps {
   isSelected: boolean
   onClick:    () => void
   mark:       ReactNode
   title:      string
   text:       string
   children?:  ReactNode
}

function ListRow({ isSelected, onClick, mark, title, text, children }: ListRowProps) {
   return (
      <button
         type="button"
         aria-current={isSelected ? 'true' : undefined}
         onClick={onClick}
         className={clsx('flex w-full cursor-pointer items-center gap-[9px] rounded-md px-2.5 py-[7px] text-left text-[13px] leading-[17px] text-text', isSelected ? 'bg-selected' : 'hover:bg-hover')}
      >
         {mark}
         <span className="min-w-0 flex-1">
            <b className={clsx('block truncate', isSelected ? 'font-semibold' : 'font-medium')} title={title}>{title}</b>
            <small className="block truncate text-[11.5px] leading-[15px] text-muted">{text}</small>
         </span>
         {children}
      </button>
   )
}
