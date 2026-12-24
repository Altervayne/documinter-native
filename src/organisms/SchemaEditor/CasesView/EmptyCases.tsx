// -- Library Imports --
import { FileJson, Plus } from 'lucide-react'

// -- Atom Imports --
import { Button } from '../../../atoms/Button'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Component Imports --
import { HEAD_CLASS } from './SampleHead'

/** A schema without fields: the head of the table to come, what it is for, and the two ways to begin. */
export function EmptyCases({ sampleName, onAdd, onReadJson }: { sampleName: string; onAdd: () => void; onReadJson: () => void }) {
   const { t } = useLang()
   return (
      <div className="min-h-0 flex-1 overflow-y-auto">
         <div className="grid grid-cols-2 items-stretch">
            <div className={`${HEAD_CLASS} flex items-center text-[11.5px] uppercase`}>{t.schemaFieldHead}</div>
            <div className={`${HEAD_CLASS} flex items-center`}>{sampleName}</div>
         </div>
         <div className="max-w-[560px] pt-11 pl-5">
            <p className="font-sans text-[17px] leading-[25px] font-medium text-text">{t.schemaCasesEmptyLine}</p>
            <div className="mt-[18px] flex gap-2">
               <Button size="sm" onClick={onAdd}><Plus size={13} />{t.typstDataAddField}</Button>
               <Button size="sm" variant="ghost" onClick={onReadJson}><FileJson size={13} />{t.typstDataReadFromJson}</Button>
            </div>
         </div>
      </div>
   )
}
