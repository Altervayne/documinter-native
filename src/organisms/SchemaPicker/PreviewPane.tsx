/*
 * The right of the picker: the schema chosen, with what it would do to the document. The counts filter the map or the
 * list to one kind of field; a field looked at says what becomes of it.
 */

// -- React Imports --
import { useState } from 'react'

// -- Library Imports --
import { Info, Rows3, Workflow } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { clsx } from '../../lib/clsx'
import { previewSchema } from '../../lib/typst/schemas/previewSchema'
import { MERGE_KINDS, kindCountLabel, versionFacts } from './pickerWords'

// -- Component Imports --
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { KindSign } from './KindSign'
import { PreviewList } from './PreviewList'
import { PreviewMap } from './PreviewMap'
import { Sentence } from './Sentence'

// -- Type Imports --
import type { PressLayer, SchemaLink } from '../../lib/typst/model/types'
import type { FieldMatchKind } from '../../lib/typst/schemas/matchFields'
import type { PickerChoice } from '../../lib/typst/schemas/pickerChoices'

export type PreviewMode = 'map' | 'list'

interface PreviewPaneProps {
   choice:   PickerChoice
   /** The fields the search found, by id. */
   hits:     readonly string[]
   /** The data of the document, for the values its fields print; null when there is none. */
   press:    PressLayer | null
   followed: SchemaLink | undefined
   mode:     PreviewMode
   onMode:   (mode: PreviewMode) => void
}

export function PreviewPane({ choice, hits, press, followed, mode, onMode }: PreviewPaneProps) {
   const { t } = useLang()
   const [only, setOnly] = useState<FieldMatchKind | null>(null)
   const { schema, matches } = choice
   const isFollowed = followed?.id === schema.id
   // The followed schema changes nothing: it is shown as it is.
   const preview = previewSchema(isFollowed ? null : matches, schema)
   const found = new Set(hits)
   const bold = (name: string) => <b className="font-semibold">{name}</b>

   return (
      <div className="flex min-h-0 min-w-0 flex-col">
         <div className="flex shrink-0 flex-col gap-[9px] border-b border-border px-4 py-3">
            <div className="flex items-baseline gap-2.5 text-[12.5px]">
               <h2 className="min-w-0 truncate text-[17px] leading-6 font-semibold text-text">{schema.name}</h2>
               <span className="shrink-0 text-muted">{versionFacts(choice, t)}</span>
               <span className="flex-1" />
               <div className="shrink-0 self-center">
                  <SegmentedIconToggle<PreviewMode>
                     ariaLabel={t.schemaPickShowAs}
                     value={mode}
                     onChange={onMode}
                     options={[
                        { value: 'map', label: t.schemaViewMap, icon: <Workflow size={13} /> },
                        { value: 'list', label: t.schemaPickList, icon: <Rows3 size={13} /> },
                     ]}
                  />
               </div>
            </div>
            {followed !== undefined && (
               <p data-picker-switch="" className="flex items-start gap-2 text-[12.5px] leading-[18px] text-text">
                  <Info size={14} className="mt-0.5 shrink-0 text-muted" />
                  <span><Sentence text={isFollowed ? t.schemaPickFollows : t.schemaPickSwitch} parts={{ old: bold(followed.name), version: followed.version, name: bold(schema.name) }} /></span>
               </p>
            )}
            {MERGE_KINDS.some(kind => preview.counts[kind] > 0) && (
               <div role="group" aria-label={t.schemaPickOnly} className="flex flex-wrap gap-1.5">
                  {MERGE_KINDS.filter(kind => preview.counts[kind] > 0).map(kind => (
                     <button
                        key={kind}
                        type="button"
                        data-picker-only={kind}
                        aria-pressed={only === kind}
                        onClick={() => setOnly(only === kind ? null : kind)}
                        className={clsx(
                           'inline-flex cursor-pointer items-center gap-[7px] rounded-[7px] border py-[3px] pr-2.5 pl-[5px] text-xs leading-[18px] font-medium whitespace-nowrap text-text',
                           only === kind ? 'border-text bg-raised shadow-[inset_0_0_0_1px_var(--color-text)]' : 'border-border bg-control hover:border-faint hover:bg-hover',
                        )}
                     >
                        <KindSign kind={kind} />
                        {kindCountLabel(kind, preview.counts[kind], t)}
                     </button>
                  ))}
               </div>
            )}
         </div>
         {mode === 'map'
            ? <PreviewMap preview={preview} schemaName={schema.name} only={only} found={found} press={press} />
            : <PreviewList preview={preview} only={only} found={found} />}
      </div>
   )
}
