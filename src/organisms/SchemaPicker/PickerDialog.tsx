/*
 * The picker once there is a schema to choose: the search and its results on the left, the chosen one on the right. Up
 * and Down walk the results from the search; Enter goes to the button, so the press that changes the document is a
 * second one; Escape clears the search, then closes.
 */

// -- React Imports --
import { useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { foldForSearch } from '../../lib/foldForSearch'
import { firstChoice } from '../../lib/typst/schemas/pickerChoices'
import { searchSchemas, searchWords } from '../../lib/typst/schemas/searchSchemas'
import { pickerVerb } from './pickerWords'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { PickerFrame } from './PickerFrame'
import { PickerSide } from './PickerSide'
import { PreviewPane } from './PreviewPane'

// -- Type Imports --
import type { SchemaRecord } from '../../lib/schemaRecord'
import type { PressLayer } from '../../lib/typst/model/types'
import type { PickerChoice } from '../../lib/typst/schemas/pickerChoices'
import type { PreviewMode } from './PreviewPane'

interface PickerDialogProps {
   title:        string
   subtitle:     string
   choices:      readonly PickerChoice[]
   /** The schemas no document can take yet. */
   waiting:      readonly SchemaRecord[]
   /** The data of the document; null for one that is not made yet. */
   press:        PressLayer | null
   initialId:    string | undefined
   onTake:       (schema: SchemaRecord) => void
   onClose:      () => void
   onOpenSchema: (id: string, name: string) => void
   onNewSchema:  () => void
}

export function PickerDialog({ title, subtitle, choices, waiting, press, initialId, onTake, onClose, onOpenSchema, onNewSchema }: PickerDialogProps) {
   const { t } = useLang()
   const [query, setQuery] = useState('')
   const [ownPick, setOwnPick] = useState(initialId)
   const [mode, setMode] = useState<PreviewMode>('map')
   const verbRef = useRef<HTMLDivElement>(null)

   const link = press?.schema
   const words = searchWords(query)
   const results = searchSchemas(choices, query)
   // What was chosen stays while the search still finds it; else the first answer is shown.
   const picked = results.find(({ schema }) => schema.id === ownPick) ?? firstChoice(results, link?.id)
   const isCompared = choices.some(({ matches }) => matches !== null)
   // The schema's own name, which may have changed since the document took it.
   const followed = link === undefined ? undefined : { ...link, name: choices.find(({ schema }) => schema.id === link.id)?.schema.name ?? link.name }
   const verb = pickerVerb(picked, press === null, followed, t)

   function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
      if (!(event.target instanceof HTMLInputElement) || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
         const at = results.findIndex(result => result === picked) + (event.key === 'ArrowDown' ? 1 : -1)
         const next = results[Math.max(0, Math.min(results.length - 1, at))]
         if (next !== undefined) setOwnPick(next.schema.id)
      } else if (event.key === 'Enter') verbRef.current?.querySelector('button')?.focus()
      else return
      event.preventDefault()
   }

   return (
      <PickerFrame
         title={title}
         subtitle={subtitle}
         className="h-[780px] w-[1240px] max-w-full"
         scrollBody={false}
         bodyClassName="flex-1"
         onClose={onClose}
         onEscape={() => { if (query === '') onClose(); else setQuery('') }}
         onKeyDown={handleKeyDown}
         footer={
            <>
               <span data-picker-sentence="" className="min-w-0 flex-1 text-xs leading-[17px] text-muted">{verb.sentence}</span>
               <Button size="sm" variant="ghost" onClick={onClose}>{t.binderUnsavedCancel}</Button>
               <div ref={verbRef} data-picker-verb="">
                  <Button size="sm" variant="primary" disabled={verb.isDisabled} className="disabled:cursor-not-allowed disabled:opacity-40" onClick={() => { if (picked !== undefined) onTake(picked.schema) }}>{verb.label}</Button>
               </div>
            </>
         }
      >
         <div className="grid min-h-0 flex-1 grid-cols-[384px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)]">
            <PickerSide
               query={query}
               onQuery={setQuery}
               words={words}
               results={results}
               total={choices.length}
               isCompared={isCompared}
               pickedId={picked?.schema.id}
               followedId={link?.id}
               waiting={waiting.filter(({ name }) => words.every(word => foldForSearch(name).includes(word)))}
               onPick={setOwnPick}
               onOpenSchema={onOpenSchema}
               onNewSchema={onNewSchema}
            />
            {picked === undefined
               ? <div className="bg-canvas" />
               // Another schema is another map: its view, its filter and the field looked at start again.
               : <PreviewPane key={picked.schema.id} choice={picked} hits={picked.answer.hits} press={press} followed={followed} mode={mode} onMode={setMode} />}
         </div>
      </PickerFrame>
   )
}
