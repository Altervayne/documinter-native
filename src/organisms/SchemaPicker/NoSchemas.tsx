// -- React Imports --
import { useEffect, useRef } from 'react'

// -- Library Imports --
import { Plus, TableProperties } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { WaitingSchemas } from './WaitingSchemas'

// -- Type Imports --
import type { SchemaRecord } from '../../lib/schemaRecord'

interface NoSchemasProps {
   waiting:      readonly SchemaRecord[]
   /** Null when the document has no field to save. */
   onSaveFields: (() => void) | null
   onOpenSchema: (id: string, name: string) => void
   onNewSchema:  () => void
}

/** The picker while no schema can be taken: what a schema is, and the ways to the first one. */
export function NoSchemas({ waiting, onSaveFields, onOpenSchema, onNewSchema }: NoSchemasProps) {
   const { t } = useLang()
   const waysRef = useRef<HTMLDivElement>(null)
   useEffect(() => { waysRef.current?.querySelector('button')?.focus() }, [])
   return (
      <div className="px-4 pb-2">
         <div data-picker-none="" className="mx-auto flex max-w-[400px] flex-col items-center gap-2.5 px-3.5 pt-[34px] pb-[38px] text-center text-[12.5px] leading-[19px]">
            <TableProperties size={24} className="text-faint" />
            <b className="font-semibold text-text">{t.schemaPickNone}</b>
            <span className="text-muted">{t.schemaPickNoneText}</span>
            <div ref={waysRef} className="mt-1 flex flex-col items-center gap-1.5">
               {onSaveFields !== null && <Button size="sm" onClick={onSaveFields}>{t.schemaPickSaveFields}</Button>}
               <Button size="sm" variant={onSaveFields === null ? 'default' : 'ghost'} onClick={onNewSchema}><Plus size={13} />{t.schemaNew}</Button>
            </div>
         </div>
         <WaitingSchemas schemas={waiting} onOpen={onOpenSchema} />
      </div>
   )
}
