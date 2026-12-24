// -- Library Imports --
import { TriangleAlert } from 'lucide-react'

interface MisfitNoteProps {
   columns: number
   text:    string
   /** The way out: the field made a text, which holds anything. Null on a field that is one. */
   fix:     { label: string; apply: () => void } | null
}

/** Under a row, the value of a sample that does not fit its field. */
export function MisfitNote({ columns, text, fix }: MisfitNoteProps) {
   return (
      <tr data-case-misfit="">
         <td colSpan={columns} className="border-b border-border py-[5px] pr-3 pl-[38px] text-xs leading-[18px] text-yellow">
            <span role="status" className="flex items-center gap-[7px]">
               <TriangleAlert size={13} className="shrink-0" />
               <span>{text}</span>
               {fix !== null && <button type="button" onClick={fix.apply} className="cursor-pointer font-medium text-accent-text underline decoration-accent-text/40 underline-offset-2 hover:decoration-current">{fix.label}</button>}
            </span>
         </td>
      </tr>
   )
}
