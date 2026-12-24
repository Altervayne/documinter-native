// -- React Imports --
import type { PointerEvent } from 'react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { fillShown } from '../../../lib/errors'
import { printedCase } from '../CasesView/caseWords'
import { isGroupField } from '../WrittenView/writtenItems'
import { misfitText, usesText } from '../WrittenView/writtenWords'

// -- Component Imports --
import { StageRow } from '../../../molecules/SchemaMapStage/StageRow'
import { TextLink } from '../TextLink'
import { ChangeBar } from '../WrittenView/LineParts'
import { NameInput } from './NameInput'
import { RowEditor } from './RowEditor'

// -- Type Imports --
import type { JsonValue } from '../../../lib/typst/model/jsonText'
import type { DraftRow } from '../../../lib/typst/schemas/schemaDraft'
import type { FieldUses } from '../../../lib/typst/schemas/schemaLibrary'
import type { ChangeMark } from '../WrittenView/changeMarks'
import type { SampleMisfit } from '../WrittenView/writtenWords'
import type { MapEditing } from './useMapEditing'

interface MapRowProps {
   row:           DraftRow
   /** Its value in the sample shown, the first item's for a field of a list. */
   value:         JsonValue | undefined
   uses:          FieldUses | undefined
   misfit:        SampleMisfit | undefined
   mark:          ChangeMark | undefined
   isOpen:        boolean
   isMarked:      boolean
   /** Being dragged into another card. */
   isLeaving:     boolean
   /** The other cards that take it, read only once it is open. */
   homesOf:       (row: DraftRow) => { id: string; name: string }[]
   editing:       MapEditing
   onPointerDown: (event: PointerEvent<HTMLElement>) => void
}

export function MapRow({ row, value, uses, misfit, mark, isOpen, isMarked, isLeaving, homesOf, editing, onPointerDown }: MapRowProps) {
   const { t, lang } = useLang()
   const { id, field, isRequired, listAround } = row
   const isHolder = isGroupField(field)
   const isObject = field.type === 'object'
   const count = uses?.count ?? 0
   const printed = isHolder ? ''
      : field.recursive === true ? fillShown(t.schemaMapSameAs, { name: listAround ?? '' })
      : printedCase(field, value, lang)
   return (
      <div data-map-field={id} data-leaving={isLeaving || undefined}>
         <StageRow
            id={id}
            type={field.type}
            name={isOpen
               ? <NameInput label={t.typstDataFieldName} value={field.key} onCommit={text => editing.renameField(id, text)} onDone={() => editing.focusRow(id)} />
               : <span className="map-name">{field.key}{!isRequired && <i>?</i>}</span>}
            value={printed}
            uses={isObject ? null : count}
            title={isObject ? undefined : usesText(uses, t)}
            isUnused={count === 0 && !isHolder}
            isWrong={misfit !== undefined}
            isOpen={isOpen}
            isMarked={isMarked}
            mark={mark !== undefined && <span className="map-mark"><ChangeBar mark={mark} /></span>}
            press={(
               <button
                  type="button"
                  data-map-press=""
                  className="map-press"
                  aria-label={field.key}
                  aria-expanded={isOpen}
                  onClick={event => {
                     if (event.detail === 2) editing.openField(id, true)
                     else if (isOpen) editing.closeField()
                     else editing.openField(id)
                  }}
               />
            )}
            onPointerDown={onPointerDown}
         />
         {isOpen && (
            <RowEditor
               row={row}
               value={value}
               homes={homesOf(row)}
               onPatch={patch => editing.patchField(id, patch)}
               onMove={cardId => editing.sendField(id, cardId)}
               onDelete={() => editing.removeField(id)}
            />
         )}
         {!isOpen && misfit !== undefined && (
            <div className="map-note" data-map-control="">
               {misfitText(misfit, t)} {field.type !== 'string' && <TextLink label={t.schemaMakeString} onClick={() => editing.patchField(id, { type: 'string' })} />}
            </div>
         )}
      </div>
   )
}
