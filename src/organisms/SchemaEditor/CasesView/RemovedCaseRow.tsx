// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { clsx } from '../../../lib/clsx'
import { PAPER_FONT } from '../WrittenView/lineLayout'

// -- Component Imports --
import { ChangeBar } from '../WrittenView/LineParts'

interface RemovedCaseRowProps {
   id:        string
   name:      string
   /** What each sample still holds under the name, as it printed. */
   values:    readonly string[]
   onPutBack: () => void
}

/** A field of the saved version the draft no longer has, struck, with the way back. */
export function RemovedCaseRow({ id, name, values, onPutBack }: RemovedCaseRowProps) {
   const { t } = useLang()
   return (
      <tr data-removed={id} className="text-muted">
         <th scope="row" className="relative h-7 border-b border-border pr-2 pl-3 text-left font-normal">
            <span className="absolute inset-y-0 left-0 grid w-[3px]"><ChangeBar mark={{ tone: 'removed', text: t.schemaChangeRemoved }} /></span>
            <div className="flex min-w-0 items-center gap-2 pl-6 font-mono text-[12.5px]">
               <span className="truncate line-through">{name}</span>
               <button type="button" onClick={onPutBack} className="shrink-0 cursor-pointer font-sans text-xs font-medium text-accent-text underline decoration-accent-text/40 underline-offset-2 hover:decoration-current">{t.schemaPutBack}</button>
            </div>
         </th>
         <td className="border-b border-border" />
         {values.map((value, index) => (
            <td key={index} className={clsx('truncate border-b border-border px-2.5 py-[3px] text-[14.5px] leading-5 line-through', index > 0 && 'border-l')} style={PAPER_FONT}>{value}</td>
         ))}
         <td className="border-b border-l border-border" />
      </tr>
   )
}
