// -- Icon Imports --
import { Database, FileJson, Plus, TableProperties } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { Button } from '../../atoms/Button'

interface DataEmptyStateProps {
   isReading:  boolean
   onAddField: () => void
   /** Null where the document takes no schema. */
   onStartFromSchema: (() => void) | null
   onReadJson: () => void
}

/** The Data panel of a document with no field yet: what the panel is for, and the ways to start. */
export function DataEmptyState({ isReading, onAddField, onStartFromSchema, onReadJson }: DataEmptyStateProps) {
   const { t } = useLang()
   return (
      <div className="flex flex-col items-center gap-2.5 px-3.5 pb-5 pt-9 text-center">
         <Database size={20} className="text-faint" />
         <span className="text-xs font-semibold leading-4 text-text">{t.typstDataEmpty}</span>
         <span className="text-xs leading-[17px] text-muted">{t.typstDataEmptyHint}</span>
         <div className="mt-1 flex flex-col items-stretch gap-1.5">
            <Button variant="default" size="sm" onClick={onAddField}><Plus size={13} />{t.typstDataAddField}</Button>
            {onStartFromSchema !== null && <Button variant="default" size="sm" data-start-from-schema="" onClick={onStartFromSchema}><TableProperties size={13} />{t.schemaPickStart}</Button>}
            <Button variant="ghost" size="sm" onClick={onReadJson} disabled={isReading}>
               <FileJson size={13} />{isReading ? t.typstDataReading : t.typstDataReadFromJson}
            </Button>
         </div>
      </div>
   )
}
