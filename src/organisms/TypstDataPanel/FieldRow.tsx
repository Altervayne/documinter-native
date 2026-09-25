// -- React Imports --
import type { DragEvent } from 'react'

// -- Icon Imports --
import { ChevronDown, ChevronRight } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { dataTypeLabel } from '../../lib/typst/press/dataLabels'

// -- Component Imports --
import { DataTypeIcon } from '../../atoms/DataTypeIcon'

// -- Type Imports --
import type { DataFieldRow } from '../../lib/typst/press/dataPanelRows'

// Each level steps in by this much, so an object's fields read as inside it.
const INDENT_PX = 20

interface FieldRowProps {
   row:          DataFieldRow
   /** The active sample's value as it prints, or the item count of an array. */
   value:        string
   isOptional:   boolean
   isExpanded:   boolean
   isCollapsed:  boolean
   isDragging:   boolean
   onToggleCollapse: () => void
   onToggleExpand:   () => void
   onDragStart:  (event: DragEvent<HTMLDivElement>) => void
   onDragEnd:    () => void
   onDragOver:   (event: DragEvent<HTMLDivElement>) => void
   onDrop:       (event: DragEvent<HTMLDivElement>) => void
}

/** One field of the Data panel: its type glyph, its key in mono, the active sample's value. A container folds
 *  from its chevron; a click on the row opens the field's settings under it. */
export function FieldRow({
   row, value, isOptional, isExpanded, isCollapsed, isDragging, onToggleCollapse, onToggleExpand, onDragStart, onDragEnd, onDragOver, onDrop,
}: FieldRowProps) {
   const { t } = useLang()
   return (
      <div
         role="button"
         tabIndex={0}
         draggable
         data-field-row={row.path}
         title={dataTypeLabel(row.field.type, t)}
         onClick={onToggleExpand}
         onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onToggleExpand() } }}
         onDragStart={onDragStart}
         onDragEnd={onDragEnd}
         onDragOver={onDragOver}
         onDrop={onDrop}
         className={`flex h-7 cursor-pointer select-none items-center gap-1.5 pr-1.5 text-xs leading-none transition-colors ${
            isExpanded ? 'rounded-t-md bg-data/12 text-text' : 'rounded-md text-muted hover:bg-accent/8 hover:text-text'
         } ${isDragging ? 'opacity-45' : ''}`}
         style={{ paddingLeft: 4 + row.depth * INDENT_PX }}
      >
         {row.isContainer && (
            <button
               type="button"
               tabIndex={-1}
               aria-expanded={!isCollapsed}
               onClick={event => { event.stopPropagation(); onToggleCollapse() }}
               className="-ml-0.5 flex shrink-0 cursor-pointer text-muted/50 hover:text-text"
            >
               {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
            </button>
         )}
         <DataTypeIcon type={row.field.type} className={`shrink-0 ${isExpanded ? 'text-data' : 'text-muted/55'}`} />
         <span className="max-w-[62%] shrink-0 truncate font-mono text-[11.5px] text-text">{row.field.key}</span>
         <span className="min-w-0 flex-1 truncate text-right text-muted/85">{value}</span>
         {isOptional && (
            <span className="shrink-0 rounded bg-muted/14 px-[5px] py-px font-mono text-[0.6rem] font-semibold leading-[1.4] text-muted">
               {t.typstDataOptionalTag}
            </span>
         )}
      </div>
   )
}
