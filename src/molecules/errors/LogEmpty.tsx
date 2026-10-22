// -- Icon Imports --
import { CircleCheck } from 'lucide-react'

/** The empty state shared by the Error log and Recovery copies sections: a green check, the title and an optional
 *  line. */
export function LogEmpty({ title, body }: { title: string; body?: string }) {
   return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-8 py-10 text-center">
         <CircleCheck size={26} className="text-green" />
         <b className="text-[13px] font-semibold text-text">{title}</b>
         {body !== undefined && <span className="text-xs leading-normal text-muted">{body}</span>}
      </div>
   )
}
