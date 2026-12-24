/*
 * The settings of an open field, inside its card: its type, its formats as the value would print in each, whether it is
 * optional, and the cards it can move to.
 */

// -- Library Imports --
import { Trash2 } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { effectiveFormat, formatsForField } from '../../../lib/typst/model/pressFields'
import { dataTypeLabel } from '../../../lib/typst/press/dataLabels'
import { printedCase } from '../CasesView/caseWords'
import { FIELD_TYPES, formatLabel } from '../fieldWords'

// -- Component Imports --
import { Button } from '../../../atoms/Button'
import { Checkbox } from '../../../atoms/Checkbox'
import { DataTypeIcon } from '../../../atoms/DataTypeIcon'
import { SegmentedIconToggle } from '../../../atoms/SegmentedIconToggle'

// -- Type Imports --
import type { ReactNode } from 'react'
import type { JsonValue } from '../../../lib/typst/model/jsonText'
import type { FieldPropertiesPatch } from '../../../lib/typst/model/pressFieldRetype'
import type { DataFieldType } from '../../../lib/typst/model/types'
import type { DraftRow } from '../../../lib/typst/schemas/schemaDraft'

interface RowEditorProps {
   row:      DraftRow
   value:    JsonValue | undefined
   /** The other cards that take the field. */
   homes:    readonly { id: string; name: string }[]
   onPatch:  (patch: FieldPropertiesPatch) => void
   onMove:   (cardId: string) => void
   onDelete: () => void
}

export function RowEditor({ row: { field, isRequired }, value, homes, onPatch, onMove, onDelete }: RowEditorProps) {
   const { t, lang } = useLang()
   const formats = formatsForField(field)
   return (
      <div data-map-open="" data-map-control="" className="map-editor">
         <Setting caption={<>{t.typstDataFieldType} <b className="ml-1 font-semibold text-text normal-case">{dataTypeLabel(field.type, t)}</b></>}>
            <SegmentedIconToggle<DataFieldType>
               iconOnly
               ariaLabel={t.typstDataFieldType}
               value={field.type}
               onChange={type => onPatch({ type })}
               options={FIELD_TYPES.map(type => ({ value: type, label: dataTypeLabel(type, t), icon: <DataTypeIcon type={type} /> }))}
            />
         </Setting>
         {formats.length > 1 && (
            <Setting caption={t.typstDataFormat}>
               <div className="map-formats">
                  {formats.map(format => {
                     const printed = printedCase({ ...field, format }, value, lang)
                     return (
                        <button key={format} type="button" aria-pressed={effectiveFormat(field) === format} onClick={() => onPatch({ format: format === formats[0] ? undefined : format })}>
                           <b className={printed === '' ? 'map-no-value' : undefined}>{printed === '' ? t.schemaMapNoValue : printed}</b>
                           <span>{formatLabel(format, t)}</span>
                        </button>
                     )
                  })}
               </div>
            </Setting>
         )}
         <div className="flex items-center justify-between">
            <Checkbox checked={!isRequired} onChange={isOptional => onPatch({ required: !isOptional })} label={t.typstDataOptional} />
            <Button size="sm" variant="danger" onClick={onDelete}><Trash2 size={13} />{t.schemaCasesDelete}</Button>
         </div>
         {homes.length > 0 && (
            <Setting caption={t.typstDataMoveTo}>
               <div className="flex flex-wrap gap-1">
                  {homes.map(({ id, name }) => <Button key={id} size="sm" className="max-w-full" onClick={() => onMove(id)}><span className="truncate">{name}</span></Button>)}
               </div>
            </Setting>
         )}
      </div>
   )
}

function Setting({ caption, children }: { caption: ReactNode; children: ReactNode }) {
   return (
      <div className="flex flex-col gap-1">
         <span className="text-[11px] font-semibold tracking-wide text-muted uppercase">{caption}</span>
         {children}
      </div>
   )
}
