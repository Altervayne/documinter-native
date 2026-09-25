// -- Icon Imports --
import { Database, FileJson, Plus } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { Button } from '../../atoms/Button'

interface DataEmptyStateProps {
   isReading:  boolean
   onAddField: () => void
   onReadJson: () => void
}

/** The Data panel of a document with no field yet: what the panel is for, and the two ways to start. */
export function DataEmptyState({ isReading, onAddField, onReadJson }: DataEmptyStateProps) {
   const { t } = useLang()
   return (
      <div className="flex flex-col items-center gap-2.5 px-3.5 pb-5 pt-9 text-center">
         <Database size={20} className="text-muted/45" />
         <span className="text-xs font-semibold leading-4 text-text">{t.typstDataEmpty}</span>
         <span className="text-xs leading-[17px] text-muted/80">{t.typstDataEmptyHint}</span>
         <div className="mt-1 flex flex-col items-stretch gap-1.5">
            <Button variant="default" size="sm" onClick={onAddField}><Plus size={13} />{t.typstDataAddField}</Button>
            <Button variant="ghost" size="sm" onClick={onReadJson} disabled={isReading}>
               <FileJson size={13} />{isReading ? t.typstDataReading : t.typstDataReadFromJson}
            </Button>
         </div>
      </div>
   )
}
