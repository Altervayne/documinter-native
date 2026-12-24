/*
 * A field as a row of the table: its name, in how many of the samples it is filled, then a cell for each of them.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Utils Imports --
import { clsx } from '../../../lib/clsx'

// -- Component Imports --
import { DataTypeIcon } from '../../../atoms/DataTypeIcon'
import { ChangeBar, FoldButton } from '../WrittenView/LineParts'

// -- Type Imports --
import type { DataFieldType } from '../../../lib/typst/model/types'
import type { Presence } from '../../../lib/typst/schemas/caseTable'
import type { ChangeMark } from '../WrittenView/changeMarks'

interface CaseRowProps {
   id:         string
   name:       string
   type:       DataFieldType
   depth:      number
   /** Null for a row that opens onto none. */
   fold:       { isFolded: boolean; onToggle: () => void } | null
   presence:   Presence
   mark:       ChangeMark | undefined
   isSelected: boolean
   onSelect:   () => void
   cells:      readonly ReactNode[]
}

export function CaseRow({ id, name, type, depth, fold, presence: { asked, without }, mark, isSelected, onSelect, cells }: CaseRowProps) {
   const share = type === 'object' || asked === 0 || without.length === 0 ? '' : `${asked - without.length}/${asked}`
   return (
      <tr data-case-row={id}>
         <th scope="row" className="relative h-7 border-b border-border pr-2 pl-3 text-left font-normal">
            <span className="absolute inset-y-0 left-0 grid w-[3px]"><ChangeBar mark={mark} /></span>
            <div className="flex min-w-0 items-center" style={{ paddingLeft: depth * 16 }}>
               <span className="grid h-5 w-[18px] shrink-0 place-items-center">{fold !== null && <FoldButton isFolded={fold.isFolded} onToggle={fold.onToggle} />}</span>
               <button
                  type="button"
                  aria-expanded={isSelected}
                  onClick={onSelect}
                  className={clsx('flex min-w-0 cursor-pointer items-center gap-1.5 rounded-[5px] px-1.5 py-0.5 font-mono text-[12.5px] leading-[18px] text-text hover:bg-hover', isSelected && 'bg-hover', (isSelected || fold !== null) && 'font-semibold')}
               >
                  <DataTypeIcon type={type} size={12} className="shrink-0 text-muted" />
                  <span className="truncate">{name}</span>
               </button>
            </div>
         </th>
         <td className="border-b border-border text-center font-mono text-xs font-semibold text-yellow">{share}</td>
         {cells.map((cell, index) => <td key={index} className={clsx('border-b border-border p-0', index > 0 && 'border-l', without.includes(index) && 'bg-yellow/10')}>{cell}</td>)}
         <td className="border-b border-l border-border" />
      </tr>
   )
}
