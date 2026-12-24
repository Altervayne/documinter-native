/*
 * The settings of the field pressed, as rows of the same table: its name, note and type, then a row for each format
 * with what it would print in every sample. Types tried one after another are one step of undo, made again from the
 * field as it was, so one passed through loses nothing.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Library Imports --
import { Check, Trash2 } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { clsx } from '../../../lib/clsx'
import { fillShown } from '../../../lib/errors'
import { effectiveFormat, formatsForField } from '../../../lib/typst/model/pressFields'
import { dataTypeLabel } from '../../../lib/typst/press/dataLabels'
import { isImageDataUri, looksLikeImagePath } from '../../../lib/typst/model/dataValues'
import { fitsType, isEmptyValue } from '../../../lib/typst/schemas/caseTable'
import { patchRow, renameRow, rowNameProblem } from '../../../lib/typst/schemas/schemaDraft'
import { PAPER_FONT } from '../WrittenView/lineLayout'
import { usesText } from '../WrittenView/writtenWords'
import { presenceText, printedCase } from './caseWords'

// -- Component Imports --
import { Button } from '../../../atoms/Button'
import { DataTypeIcon } from '../../../atoms/DataTypeIcon'
import { SegmentedIconToggle } from '../../../atoms/SegmentedIconToggle'
import { CommitInput } from './CommitInput'

// -- Type Imports --
import type { SchemaSession } from '../../../lib/schemaSession'
import type { T } from '../../../lib/i18n'
import type { JsonValue } from '../../../lib/typst/model/jsonText'
import type { DataField, DataFieldFormat, DataFieldType } from '../../../lib/typst/model/types'
import type { Presence } from '../../../lib/typst/schemas/caseTable'
import type { DraftRow, SchemaDraft } from '../../../lib/typst/schemas/schemaDraft'
import type { FieldUses } from '../../../lib/typst/schemas/schemaLibrary'

const TYPES: readonly DataFieldType[] = ['string', 'number', 'boolean', 'date', 'color', 'image', 'array', 'object']

/** A path the page accepts is any safe text, so the count of an Image asks for one that names an image. */
function couldHold(value: JsonValue | undefined, type: DataFieldType): boolean {
   if (value === undefined) return false
   if (type !== 'image') return fitsType(value, type)
   return isImageDataUri(value) || (typeof value === 'string' && looksLikeImagePath(value))
}

interface CaseSettingsProps {
   session:     SchemaSession
   draft:       SchemaDraft
   row:         DraftRow
   presence:    Presence
   uses:        FieldUses | undefined
   sampleNames: readonly string[]
   /** Per sample, the values it holds where the field stands. */
   values:      readonly (readonly (JsonValue | undefined)[])[]
   takesFocus:  boolean
   onDelete:    () => void
}

function formatLabel(format: DataFieldFormat, t: T): string {
   switch (format) {
      case 'text':
      case 'number':    return t.typstDataFormatPlain
      case 'amount':    return t.schemaFormatAmount
      case 'money':     return t.typstDataFormatCurrency
      case 'percent':   return t.typstDataFormatPercent
      case 'date':      return t.typstDataDateLong
      case 'shortDate': return t.typstDataDateShort
      case 'isoDate':   return t.typstDataDateIso
   }
}

function nameProblemText(problem: ReturnType<typeof rowNameProblem>, t: T): string | null {
   if (problem === 'takenKey') return t.typstDataFieldNameTaken
   if (problem === 'sampleConflict') return t.typstDataFieldNameConflict
   return problem === null ? null : t.typstDataFieldNameHint
}

export function CaseSettings({ session, draft, row, presence, uses, sampleNames, values, takesFocus, onDelete }: CaseSettingsProps) {
   const { t, lang } = useLang()
   const rowRef = useRef<HTMLTableRowElement>(null)
   const [typeStep] = useState(() => `type:${crypto.randomUUID()}`)
   useEffect(() => { rowRef.current?.scrollIntoView?.({ block: 'nearest' }) }, [])
   const { id, field } = row
   const formats = formatsForField(field)
   const filled = values.flat().filter(value => !isEmptyValue(value))
   const holdsValue = field.type !== 'array' && field.type !== 'object'
   const why = presenceText(presence, field.required, sampleNames, t)
   const printed = uses === undefined ? t.schemaCasesPrintedNowhere : uses.count === 1 ? t.schemaCasesPrintedOne : fillShown(t.schemaCasesPrinted, { count: uses.count })

   function rename(text: string): string | null {
      const name = text.trim().replace(/[^\w-]+/g, '_')
      if (name === field.key) return null
      const problem = nameProblemText(rowNameProblem(session.getOpen()?.draft ?? draft, id, name), t)
      if (problem === null) session.edit(current => renameRow(current, id, name))
      return problem
   }

   return (
      <>
         <tr ref={rowRef} data-case-settings="">
            <td colSpan={sampleNames.length + 3} className="border-b border-border bg-panel-head py-2.5 pr-4 pl-9">
               <div className="mb-2.5 flex items-start gap-3.5">
                  <CommitInput label={t.typstDataFieldName} value={field.key} className="w-[180px] [&_input]:font-mono" takesFocus={takesFocus} onCommit={rename} />
                  <CommitInput label={t.typstDataNote} value={field.note ?? ''} className="w-[320px]" onCommit={text => { session.edit(current => patchRow(current, id, { note: text === '' ? undefined : text })); return null }} />
                  <span className="flex-1" />
                  <Button size="sm" variant="danger" className="self-center" onClick={onDelete}><Trash2 size={13} />{t.schemaCasesDelete}</Button>
               </div>
               <div className="mb-2.5 flex flex-col gap-1">
                  <span className="text-[11px] font-semibold tracking-wide text-muted uppercase">{t.typstDataFieldType}</span>
                  <SegmentedIconToggle<DataFieldType>
                     ariaLabel={t.typstDataFieldType}
                     value={field.type}
                     onChange={type => session.edit(current => patchRow(current, id, { type }), `${typeStep}:${id}`)}
                     options={TYPES.map(type => ({
                        value: type,
                        label: dataTypeLabel(type, t),
                        icon:  <DataTypeIcon type={type} />,
                        // How many of the values in the samples the type could hold.
                        ...(holdsValue && type !== 'array' && type !== 'object' ? { detail: `${filled.filter(value => couldHold(value, type)).length}/${filled.length}` } : {}),
                     }))}
                  />
               </div>
               {field.type !== 'object' && (
                  <p className="text-xs leading-5 text-muted">
                     {why !== '' && <b className="font-semibold text-text">{why} </b>}
                     <span title={usesText(uses, t)}>{printed}</span>
                  </p>
               )}
            </td>
         </tr>
         {formats.length > 1 && formats.map(format => (
            <FormatRow
               key={format}
               field={field}
               format={format}
               label={formatLabel(format, t)}
               values={values.map(held => held.find(value => !isEmptyValue(value)))}
               lang={lang}
               onChoose={() => session.edit(current => patchRow(current, id, { format: format === formats[0] ? undefined : format }))}
            />
         ))}
      </>
   )
}

interface FormatRowProps {
   field:    DataField
   format:   DataFieldFormat
   label:    string
   values:   readonly (JsonValue | undefined)[]
   lang:     'en' | 'fr'
   onChoose: () => void
}

function FormatRow({ field, format, label, values, lang, onChoose }: FormatRowProps) {
   const isOn = effectiveFormat(field) === format
   const tone = isOn ? 'font-semibold text-text' : 'text-muted'
   return (
      <tr data-case-format={format} className="bg-panel-head">
         <th colSpan={2} className="border-b border-border p-0 text-left font-normal">
            <button type="button" aria-pressed={isOn} onClick={onChoose} className={clsx('flex w-full cursor-pointer items-center gap-[7px] py-1 pr-2.5 pl-9 text-[12.5px] leading-[19px] hover:bg-hover', tone)}>
               {isOn ? <Check size={13} /> : <span className="w-[13px]" />}
               {label}
            </button>
         </th>
         {values.map((value, index) => (
            <td key={index} className={clsx('truncate border-b border-border px-2.5 py-[3px] text-[14.5px] leading-5', index > 0 && 'border-l', tone)} style={PAPER_FONT}>
               {printedCase({ ...field, format }, value, lang)}
            </td>
         ))}
         <td className="border-b border-l border-border" />
      </tr>
   )
}
