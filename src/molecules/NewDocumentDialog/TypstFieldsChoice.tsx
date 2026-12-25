// -- Library Imports --
import { X } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { fillCounted, fillShown } from '../../lib/errors'
import { fieldCount } from '../../lib/typst/press/dataPanelRows'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { SchemaVersionStill } from '../SchemaVersionStill'

// -- Type Imports --
import type { SchemaRecord } from '../../lib/schemaRecord'

interface TypstFieldsChoiceProps {
   schema:     SchemaRecord | undefined
   /** The chosen template has data fields of its own: there is nothing to choose. */
   isOff:      boolean
   isBlank:    boolean
   onChoose:   () => void
   onClear:    () => void
}

/** The data fields a new Typst document starts with: none, or those of a schema. */
export function TypstFieldsChoice({ schema, isOff, isBlank, onChoose, onClear }: TypstFieldsChoiceProps) {
   const { t } = useLang()
   const hint = isOff ? t.newDocFieldsOffHint : schema === undefined ? t.newDocFieldsHint : isBlank ? t.newDocFieldsChosenHint : t.newDocFieldsTemplateHint
   return (
      <div data-new-document-fields="" className="mt-1.5 shrink-0 border-t border-border pt-3.5">
         <span className="mb-1.5 block text-xs font-medium text-text">{t.newDocFields}</span>
         {schema !== undefined && !isOff ? (
            <div className="flex items-center gap-3 rounded-lg border border-border bg-raised p-1.5 pr-2">
               <SchemaVersionStill schema={schema} />
               <div className="min-w-0 flex-1">
                  <b className="block truncate text-[13.5px] leading-5 font-semibold text-text">{schema.name}</b>
                  <span className="block text-xs leading-[17px] text-muted">{fillShown(t.schemaVersionOf, { version: schema.version })}, {fillCounted(fieldCount(schema.published), t.schemaFieldCountOne, t.schemaFieldCount)}</span>
               </div>
               <Button size="sm" data-choose-schema="" onClick={onChoose}>{t.newDocFieldsChange}</Button>
               <button type="button" title={t.newDocFieldsClear} aria-label={t.newDocFieldsClear} onClick={onClear} className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-muted hover:bg-hover hover:text-text">
                  <X size={14} />
               </button>
            </div>
         ) : (
            <div className="flex items-center gap-3 rounded-lg border border-border bg-raised py-[7px] pr-2 pl-3 text-[13px] leading-[18px]">
               <span className="min-w-0 flex-1 text-muted">{isOff ? t.newDocFieldsOff : t.newDocFieldsNone}</span>
               <Button size="sm" data-choose-schema="" disabled={isOff} onClick={onChoose} className="disabled:cursor-not-allowed disabled:opacity-40">{t.newDocFieldsChoose}</Button>
            </div>
         )}
         <p className="mt-1.5 text-xs leading-[17px] text-muted">{hint}</p>
      </div>
   )
}
