/*
 * The left of the picker: one search over the names, the fields and the documents of the schemas, and the ones that
 * answer, best first. The search keeps the focus; the arrows walk the results from it.
 */

// -- React Imports --
import { useEffect, useRef } from 'react'

// -- Library Imports --
import { Plus, Search, X } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { fillCounted, fillShown } from '../../lib/errors'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { PickerRow } from './PickerRow'
import { WaitingSchemas } from './WaitingSchemas'

// -- Type Imports --
import type { T } from '../../lib/i18n'
import type { SchemaRecord } from '../../lib/schemaRecord'
import type { PickerChoice } from '../../lib/typst/schemas/pickerChoices'
import type { SchemaAnswer } from '../../lib/typst/schemas/searchSchemas'

interface PickerSideProps {
   query:        string
   onQuery:      (query: string) => void
   words:        readonly string[]
   results:      readonly (PickerChoice & { answer: SchemaAnswer })[]
   total:        number
   /** True when a document is compared with: the best fit comes first, not the most used. */
   isCompared:   boolean
   pickedId:     string | undefined
   followedId:   string | undefined
   waiting:      readonly SchemaRecord[]
   onPick:       (id: string) => void
   onOpenSchema: (id: string, name: string) => void
   onNewSchema:  () => void
}

const LIST_ID = 'schema-picker-results'
const optionId = (id: string): string => `schema-picker-${id}`

function countText(found: number, total: number, isSearching: boolean, isCompared: boolean, t: T): string {
   if (!isSearching) return fillCounted(total, t.schemaPickCountOne, isCompared ? t.schemaPickCountFit : t.schemaPickCountUsed)
   if (total === 1) return fillShown(t.schemaPickFoundOne, { found })
   return fillShown(found === 1 ? t.schemaPickFoundSingle : t.schemaPickFound, { found, count: total })
}

export function PickerSide({ query, onQuery, words, results, total, isCompared, pickedId, followedId, waiting, onPick, onOpenSchema, onNewSchema }: PickerSideProps) {
   const { t } = useLang()
   const inputRef = useRef<HTMLInputElement>(null)
   const listRef = useRef<HTMLDivElement>(null)

   useEffect(() => { inputRef.current?.focus() }, [])
   useEffect(() => {
      const rows = listRef.current?.querySelectorAll<HTMLElement>('[data-picker-row]') ?? []
      Array.from(rows).find(row => row.dataset.pickerRow === pickedId)?.scrollIntoView({ block: 'nearest' })
   }, [pickedId, query])

   function clear(): void {
      onQuery('')
      inputRef.current?.focus()
   }

   return (
      <div className="flex min-h-0 flex-col border-r border-border bg-dialog-side">
         <div className="shrink-0 px-3 pt-3 pb-2">
            <label className="flex h-[34px] items-center gap-1.5 rounded-md border border-border bg-control pr-[5px] pl-2 focus-within:border-accent-fill">
               <Search size={14} className="shrink-0 text-muted" />
               <input
                  ref={inputRef}
                  data-picker-search=""
                  type="text"
                  role="combobox"
                  aria-expanded="true"
                  aria-controls={LIST_ID}
                  aria-activedescendant={pickedId === undefined ? undefined : optionId(pickedId)}
                  aria-label={t.schemaPickSearch}
                  autoComplete="off"
                  spellCheck={false}
                  value={query}
                  placeholder={t.schemaPickPlaceholder}
                  onChange={event => onQuery(event.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-[13.5px] text-text outline-none placeholder:text-muted"
               />
               {query !== '' && (
                  <button type="button" title={t.schemaPickClear} aria-label={t.schemaPickClear} onClick={clear} className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-muted hover:bg-hover hover:text-text">
                     <X size={13} />
                  </button>
               )}
            </label>
            <p role="status" data-picker-count="" className="mx-0.5 mt-[7px] text-xs leading-[17px] text-muted">{countText(results.length, total, words.length > 0, isCompared, t)}</p>
         </div>
         <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2.5">
            <div ref={listRef} id={LIST_ID} role="listbox" aria-label={t.schemas}>
               {results.map(choice => (
                  <PickerRow
                     key={choice.schema.id}
                     id={optionId(choice.schema.id)}
                     choice={choice}
                     words={words}
                     isPicked={choice.schema.id === pickedId}
                     isFollowed={choice.schema.id === followedId}
                     onPick={() => onPick(choice.schema.id)}
                  />
               ))}
            </div>
            {results.length === 0 && (
               <div data-picker-no-match="" className="px-2 py-3.5 text-[12.5px] leading-[19px]">
                  <b className="text-[13.5px] font-semibold wrap-anywhere">{fillShown(t.schemaPickNoMatch, { query: query.trim() })}</b>
                  <p className="mt-1 mb-3.5 text-muted">{t.schemaPickSearched}</p>
                  <div className="flex gap-1.5">
                     <Button size="sm" onClick={clear}>{t.schemaPickClear}</Button>
                     <Button size="sm" variant="ghost" onClick={onNewSchema}><Plus size={13} />{t.schemaNew}</Button>
                  </div>
               </div>
            )}
            <WaitingSchemas schemas={waiting} onOpen={onOpenSchema} />
         </div>
      </div>
   )
}
