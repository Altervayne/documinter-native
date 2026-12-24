/*
 * The strip over an open schema: the way back, its name, the sample shown, then who uses it, how it stands against its
 * saved version, and Save version. The switch between the views of the draft stands after the name.
 */

// -- React Imports --
import { useState } from 'react'

// -- Library Imports --
import { ArrowLeft, ChevronRight, Database, LayoutTemplate, Table2, TextAlignStart, Workflow } from 'lucide-react'

// -- Atom Imports --
import { Button } from '../../atoms/Button'
import { KindMark } from '../../atoms/KindMark'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'

// -- Molecule Imports --
import { SelectMenu } from '../../molecules/SelectMenu'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { fillCounted, fillShown } from '../../lib/errors'
import { savedDay } from '../../lib/shortDate'

// -- Component Imports --
import { SectionStrip } from '../../molecules/SectionStrip'
import { ChangeRows } from './ChangeRows'
import { SchemaNameField } from './SchemaNameField'
import { StripMenu } from './StripMenu'

// -- Type Imports --
import type { SchemaRecord, SchemaView } from '../../lib/schemaRecord'
import type { DataSample, SampleId } from '../../lib/typst/model/types'
import type { SchemaChange } from '../../lib/typst/schemas/compareSchemas'
import type { SchemaFollower } from '../../lib/typst/schemas/schemaLibrary'

interface EditorStripProps {
   schema:       SchemaRecord
   sample:       DataSample | null
   changes:      readonly SchemaChange[]
   followers:    readonly SchemaFollower[]
   canSave:      boolean
   isNameTaken:  (name: string) => boolean
   view:         SchemaView
   onView:       (view: SchemaView) => void
   onRename:     (name: string) => void
   onShowSample: (id: SampleId) => void
   onBack:       () => void
   onSave:       () => void
}

export function EditorStrip({ schema, sample, changes, followers, canSave, isNameTaken, view, onView, onRename, onShowSample, onBack, onSave }: EditorStripProps) {
   const { t } = useLang()
   return (
      <SectionStrip>
         <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-text">
            <button type="button" onClick={onBack} className="-ml-1.5 inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-muted hover:bg-hover hover:text-text">
               <ArrowLeft size={14} />
               {t.schemas}
            </button>
            <ChevronRight size={13} className="shrink-0 text-muted" />
            {schema.version === 0
               ? <SchemaNameField name={schema.name} isNameTaken={isNameTaken} onRename={onRename} />
               : <b className="truncate font-semibold" title={schema.name}>{schema.name}</b>}
         </span>
         <span className="ml-2.5 shrink-0">
            <SegmentedIconToggle<SchemaView>
               ariaLabel={t.schemaViews}
               value={view}
               onChange={next => { if (next !== view) onView(next) }}
               options={[
                  { value: 'map', label: t.schemaViewMap, icon: <Workflow size={14} /> },
                  { value: 'written', label: t.schemaViewWritten, icon: <TextAlignStart size={14} /> },
                  { value: 'cases', label: t.schemaViewCases, icon: <Table2 size={14} /> },
               ]}
            />
         </span>
         {/* The table of cases shows every sample at once. */}
         {view !== 'cases' && sample !== null && (
            <span className="ml-2 min-w-0 shrink">
               <SelectMenu
                  options={schema.samples.map(({ id, name }) => ({ value: id, label: name }))}
                  value={sample.id}
                  onChange={onShowSample}
                  ariaLabel={t.schemaSampleShown}
                  triggerIcon={<Database size={13} />}
               />
            </span>
         )}
         <span className="flex-1" />
         {followers.length > 0 && (
            <StripMenu label={fillShown(t.schemaUsedByCount, { count: followers.length })} width={280}>
               <FollowerList followers={followers} />
            </StripMenu>
         )}
         <VersionStatus schema={schema} changes={changes} />
         <Button size="sm" variant={canSave ? 'primary' : 'default'} disabled={!canSave} onClick={onSave} className="shrink-0 disabled:cursor-default disabled:opacity-50">{t.schemaSaveOpen}</Button>
      </SectionStrip>
   )
}

function VersionStatus({ schema: { version, savedOn }, changes }: { schema: SchemaRecord; changes: readonly SchemaChange[] }) {
   const { t, lang } = useLang()
   const [now] = useState(() => Date.now())
   if (changes.length > 0) {
      return <StripMenu label={fillCounted(changes.length, t.schemaChangesSinceOne, t.schemaChangesSince, { version })} width={540}><ChangeRows changes={changes} /></StripMenu>
   }
   const day = savedOn === null ? null : savedDay(Date.parse(savedOn), Math.max(now, Date.parse(savedOn)), lang)
   const text = version === 0 ? t.schemaNoVersion : day === null ? fillShown(t.schemaSavedToday, { version }) : fillShown(t.schemaSavedOn, { version, date: day })
   return <span className="shrink-0 px-[7px] text-xs whitespace-nowrap">{text}</span>
}

function FollowerList({ followers }: { followers: readonly SchemaFollower[] }) {
   const { t } = useLang()
   return (
      <ul className="py-1.5 text-xs leading-4 text-text">
         {followers.map(({ id, title, kind, version }) => (
            <li key={`${kind} ${id}`} className="flex items-center gap-2.5 px-3 py-[7px]">
               {kind === 'template' ? <LayoutTemplate size={14} className="shrink-0 text-muted" /> : <KindMark kind="typst" press size={14} title={null} />}
               <span className="min-w-0 flex-1 truncate">{title === '' ? t.untitledDoc : title}</span>
               <span className="shrink-0 text-muted">{fillShown(t.schemaVersionOf, { version })}</span>
            </li>
         ))}
      </ul>
   )
}
