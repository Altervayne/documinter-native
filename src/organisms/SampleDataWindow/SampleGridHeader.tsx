// -- Icon Imports --
import { Pin, PinOff } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { DataTypeIcon } from '../../atoms/DataTypeIcon'
import { ColumnResizeHandle } from './ColumnResizeHandle'
import { columnCellProps, gripClassName } from './gridTools'

// -- Type Imports --
import type { SampleTableSizing } from '../../hooks/useSampleTableLayout'
import type { DataField } from '../../lib/typst/model/types'

interface SampleGridHeaderProps {
   /** The columns, plain fields then drills, in field order; the header lays them out in the order the sizing gives. */
   columns: readonly DataField[]
   sizing:  SampleTableSizing
}

/** The sticky header row of a Sample data table: each column's type and key, its pin button and its resize edge,
 *  between the heads of the row grip and the remove column. */
export function SampleGridHeader({ columns, sizing }: SampleGridHeaderProps) {
   const { t } = useLang()
   const columnOf = new Map(columns.map(column => [column.key, column]))
   return (
      <thead>
         <tr>
            <th className={gripClassName(sizing)} />
            {sizing.order.map(key => {
               const column = columnOf.get(key)
               if (column === undefined) return null
               const isOn = sizing.stored.includes(key)
               const isDisabled = !isOn && !sizing.isPinnable(key)
               const tip = isOn ? (sizing.suspended ? t.typstDataPinsSuspended : t.typstDataUnpinColumn) : isDisabled ? t.typstDataPinNoRoom : t.typstDataPinColumn
               const { className, style } = columnCellProps(sizing, key, column.type === 'number' ? 'is-number' : '')
               return (
                  <th key={key} className={className} style={style}>
                     <div className="sample-grid-head">
                        <span className="sample-grid-head-key">
                           <DataTypeIcon type={column.type} size={11} />
                           <span>{column.key}</span>
                        </span>
                        <button
                           type="button"
                           aria-pressed={isOn}
                           aria-disabled={isDisabled}
                           aria-label={`${tip}: ${column.key}`}
                           data-tip={tip}
                           className={`sample-grid-pin ${isOn ? 'is-on' : ''}`}
                           onClick={() => sizing.togglePin(key)}
                        >
                           <Pin size={12} className="sample-grid-pin-on" />
                           <PinOff size={12} className="sample-grid-pin-off" />
                        </button>
                     </div>
                     <ColumnResizeHandle
                        width={sizing.widths[key] ?? 0}
                        onResize={width => sizing.preview(key, width)}
                        onCommit={width => sizing.commit(key, width)}
                        onCancel={sizing.cancel}
                        onFit={() => sizing.fit(key)}
                     />
                  </th>
               )
            })}
            <th />
         </tr>
      </thead>
   )
}
