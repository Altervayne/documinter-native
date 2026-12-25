// -- React Imports --
import type { MouseEvent, PointerEvent } from 'react'

// -- Icon Imports --
import { ChevronDown, ChevronRight, CornerDownRight, GripVertical, ListTree } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { ONE_LINE_LEADING } from '../../lib/oneLineText'
import { selectedIconClassName, selectedRowClassName } from '../../lib/selectedRow'
import { arrayAncestors, lastKey } from '../../lib/typst/model/dataPath'
import { hexColorOf, imageValueLabel, isImageDataUri } from '../../lib/typst/model/dataValues'
import { holdsFields } from '../../lib/typst/model/pressFields'
import { dataTypeLabel } from '../../lib/typst/press/dataLabels'
import { FIELD_ROW_GUTTER_PX, FIELD_ROW_INDENT_PX } from '../../lib/typst/press/fieldDropTarget'

// -- Component Imports --
import { DataTypeIcon } from '../../atoms/DataTypeIcon'

// -- Type Imports --
import type { DataPath } from '../../lib/typst/model/types'
import type { DataFieldRow } from '../../lib/typst/press/dataPanelRows'

/** A field held over this row's middle: it goes in, landing at `newPath`, or it is refused. */
export interface FieldRowDropInto {
   newPath:   DataPath
   isRefused: boolean
}

interface FieldRowProps {
   row:          DataFieldRow
   /** The active sample's value as it prints, or the item count of an array. */
   value:        string
   isOptional:   boolean
   /** A schema has just added it. */
   isAdded:      boolean
   isExpanded:   boolean
   isCollapsed:  boolean
   isDragging:   boolean
   /** The search filters the list: nothing moves, so the grip hides. */
   isSearching:  boolean
   /** Changes each time a moved field lands on this row, replaying its tint; null for none. */
   landedStamp:  number | null
   dropInto:     FieldRowDropInto | null
   onToggleCollapse: () => void
   onToggleExpand:   () => void
   onPointerDown:    (event: PointerEvent<HTMLDivElement>) => void
   onContextMenu:    (event: MouseEvent<HTMLDivElement>) => void
}

// A swatch's checkerboard, under a color with opacity.
const CHECKER = 'repeating-conic-gradient(#d4d7dd 0 25%, #ffffff 0 50%) 0 0 / 6px 6px'

/** One field of the Data panel: its grip, type glyph, key in mono, the active sample's value (a Color field's with
 *  its swatch, an Image field's by its file name or its data URI's type). A container folds from its chevron; a click on the row opens the
 *  field's settings under it; the whole row drags. The data attributes are the tree position the drag reads. */
export function FieldRow({
   row, value, isOptional, isAdded, isExpanded, isCollapsed, isDragging, isSearching, landedStamp, dropInto,
   onToggleCollapse, onToggleExpand, onPointerDown, onContextMenu,
}: FieldRowProps) {
   const { t } = useLang()
   const holds = holdsFields(row.field)
   const sameAs = row.field.recursive === true ? arrayAncestors(row.path).at(-1) : undefined
   const swatch = row.field.type === 'color' ? hexColorOf(value) : null
   let shown = value
   if (row.field.type === 'image') shown = isImageDataUri(value) ? imageValueLabel(value) : value.slice(value.lastIndexOf('/') + 1)
   let look = isExpanded ? `rounded-t-md ${selectedRowClassName(true)}` : `rounded-md text-muted hover:text-text ${selectedRowClassName(false)}`
   if (dropInto !== null) {
      look = dropInto.isRefused
         ? 'rounded-md bg-red/10 text-text shadow-[inset_0_0_0_1px_var(--color-red)]'
         : 'rounded-md bg-accent-fill/14 text-text shadow-[inset_0_0_0_1px_var(--color-accent-fill)]'
   }
   return (
      <div
         key={landedStamp ?? 'row'}
         role="button"
         tabIndex={0}
         data-field-row={row.path}
         data-parent={row.parentPath ?? ''}
         data-depth={row.depth}
         data-index={row.index}
         data-holds={holds ? '' : undefined}
         data-collapsed={holds && isCollapsed ? '' : undefined}
         data-child-count={row.field.fields?.length ?? 0}
         title={dataTypeLabel(row.field.type, t)}
         onClick={onToggleExpand}
         onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onToggleExpand() } }}
         onPointerDown={onPointerDown}
         onContextMenu={onContextMenu}
         className={`group relative flex h-7 cursor-pointer select-none items-center gap-1.5 pr-1.5 text-xs ${ONE_LINE_LEADING} transition-colors ${look} ${
            isDragging ? 'opacity-45' : ''
         } ${landedStamp !== null ? 'field-row-landed' : ''} ${isAdded && !isExpanded ? 'field-row-added' : ''}`}
         style={{ paddingLeft: FIELD_ROW_GUTTER_PX + row.depth * FIELD_ROW_INDENT_PX }}
      >
         {!isSearching && (
            <span
               title={t.typstDataGripTitle}
               className="absolute left-0.5 top-1/2 flex -translate-y-1/2 cursor-grab text-faint opacity-0 transition-[opacity,color] group-hover:text-muted group-hover:opacity-100"
            >
               <GripVertical size={12} />
            </span>
         )}
         {row.isContainer && (
            <button
               type="button"
               tabIndex={-1}
               aria-expanded={!isCollapsed}
               onClick={event => { event.stopPropagation(); onToggleCollapse() }}
               className="-ml-0.5 flex shrink-0 cursor-pointer text-faint hover:text-text"
            >
               {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
            </button>
         )}
         <DataTypeIcon type={row.field.type} className={`shrink-0 ${selectedIconClassName(isExpanded, 'text-faint')}`} />
         <span className="max-w-[62%] shrink-0 truncate font-mono text-[11.5px] text-text">{row.field.key}</span>
         {sameAs !== undefined && (
            <span data-same-as="" className="inline-flex shrink-0 items-center gap-[3px] rounded bg-data/14 px-[5px] py-px font-mono text-[0.6rem] font-semibold leading-[1.4] text-data">
               <ListTree size={10} />{t.typstTreeTagSame.replace('{array}', () => lastKey(sameAs))}
            </span>
         )}
         {dropInto !== null && !dropInto.isRefused ? (
            <span className="ml-auto flex min-w-0 shrink items-center gap-1 text-[11px] text-accent-text">
               <CornerDownRight size={12} className="shrink-0" />
               <code className="truncate font-mono text-[11px] text-data">{dropInto.newPath}</code>
            </span>
         ) : (
            <span className="flex min-w-0 flex-1 items-center justify-end gap-1 text-muted" title={shown === value ? undefined : value}>
               {swatch !== null && (
                  <span
                     data-swatch={swatch}
                     className="size-3 shrink-0 rounded-[3px] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.18)]"
                     style={{ background: `linear-gradient(${swatch}, ${swatch}), ${CHECKER}` }}
                  />
               )}
               <span className="truncate">{shown}</span>
            </span>
         )}
         {isOptional && dropInto === null && (
            <span className="shrink-0 rounded bg-muted/14 px-[5px] py-px font-mono text-[0.6rem] font-semibold leading-[1.4] text-muted">
               {t.typstDataOptionalTag}
            </span>
         )}
      </div>
   )
}
