// -- Library Imports --
import { FileJson, Plus } from 'lucide-react'

// -- Atom Imports --
import { Button } from '../../../atoms/Button'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Component Imports --
import { PaintedLine } from './PaintedLine'

/** A schema without fields: what a line looks like, by example, and the two ways to begin. */
export function EmptyWritten({ onAdd, onReadJson }: { onAdd: () => void; onReadJson: () => void }) {
   const { t } = useLang()
   const example = [
      'number        string',
      'issued        date, long',
      'client        object',
      '  name        string',
      `  email?      string     # ${t.schemaExampleOptional}`,
      `lines[]       object     # ${t.schemaExampleList}`,
      '  price       number, EUR',
   ]
   return (
      <div className="min-h-0 flex-1 overflow-y-auto pt-16 pb-7 pl-[78px]">
         <p className="mb-4 font-sans text-[17px] leading-6 font-medium text-text">{t.schemaEmptyLine}</p>
         <div className="whitespace-pre">{example.map(line => <div key={line}><PaintedLine text={line} /></div>)}</div>
         <div className="mt-[18px] flex gap-2">
            <Button size="sm" onClick={onAdd}><Plus size={13} />{t.typstDataAddField}</Button>
            <Button size="sm" variant="ghost" onClick={onReadJson}><FileJson size={13} />{t.typstDataReadFromJson}</Button>
         </div>
      </div>
   )
}
