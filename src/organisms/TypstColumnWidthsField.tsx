/*
 * The Block panel's Column widths list, the one grids and tables share: a row per column, named by its header or
 * first-row text, with how it takes its width (Auto fits its content, Share takes a share of the space left, Fixed
 * is a set width) and the number that goes with it. A percentage shows as Fixed in percent and stays one until it
 * is dragged or set to another kind. While a divider on the page is dragged, the list follows the dragged widths.
 * Each change is one undo step.
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { columnNamesOf, columnTracksOf, setColumnTracks } from '../lib/typst/columnDividers'
import { columnKindOf, type ColumnKind } from '../lib/typst/columnLayout'
import { findNode } from '../lib/typst/model/nodeIndex'
import { typstColumnWidthsUndoKind } from '../lib/typst/model/undoKinds'
import { enteredLength } from '../lib/lengthUnits'
import { ptToMm } from '../lib/typst/pageContentArea'
import { storedLengthOf } from '../lib/typst/panelLengths'
import { CUSTOM_PAPER_MAX_MM } from '../lib/typst/paperCatalog'

// -- Component Imports --
import { LengthField } from '../atoms/LengthField'
import { NumberField } from '../atoms/NumberField'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TypstInspectorField, type FieldReset } from '../molecules/TypstInspectorField'

// -- Type Imports --
import type { NodeId, TrackSize } from '../lib/typst/model/types'

// #############
// # CONSTANTS #
// #############

// A column set to Fixed whose width the page does not know starts this wide.
const FALLBACK_FIXED_MM = 20

const FIXED_WIDTH_RANGE = { minMm: 0.1, maxMm: CUSTOM_PAPER_MAX_MM }

// #########
// # TYPES #
// #########

interface TypstColumnWidthsFieldProps {
   nodeId: NodeId
   /** The line under the list. */
   hint:   string
   reset?: FieldReset | null
}

// ###########
// # HELPERS #
// ###########

/** The number a share or a percentage shows, with its unit; none for auto. A length has a length field. */
function valueOf(track: TrackSize): { value: number | null; unit: string } {
   switch (track.kind) {
      case 'fr':      return { value: track.value, unit: 'fr' }
      case 'percent': return { value: track.value, unit: '%' }
      default:        return { value: null, unit: '' }
   }
}

/** The track a column becomes when its kind changes: auto, one share, or a length as wide as it shows now. */
function trackOfKind(kind: ColumnKind, widthPt: number | null): TrackSize {
   if (kind === 'auto') return { kind: 'auto' }
   if (kind === 'share') return { kind: 'fr', value: 1 }
   const millimetres = widthPt === null ? FALLBACK_FIXED_MM : Math.max(1, Math.round(ptToMm(widthPt)))
   return { kind: 'length', length: { unit: 'mm', value: millimetres } }
}

/** The track a typed share or percentage makes, keeping the column's kind. */
function trackOfValue(track: TrackSize, value: number): TrackSize | null {
   if (!(value > 0)) return null
   switch (track.kind) {
      case 'fr':      return { kind: 'fr', value }
      case 'percent': return { kind: 'percent', value }
      default:        return null
   }
}

// #############
// # COMPONENT #
// #############

export function TypstColumnWidthsField({ nodeId, hint, reset }: TypstColumnWidthsFieldProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const node = findNode(editing.document, nodeId)?.node
   const stored = node === undefined ? null : columnTracksOf(node)
   if (node === undefined || stored === null || stored.length === 0) return null
   const facts = editing.canvasFacts?.columns
   const shown = facts?.nodeId === nodeId ? facts : null
   const tracks = shown?.previewTracks ?? stored
   const names = columnNamesOf(node, number => t.typstColumnFallbackName.replace('{number}', String(number)))

   function write(column: number, track: TrackSize): void {
      const next = stored?.map((current, index) => (index === column ? track : current)) ?? []
      editing.commit(typstColumnWidthsUndoKind(nodeId), document => setColumnTracks(document, nodeId, next), { coalesce: false })
   }

   return (
      <TypstInspectorField label={t.typstColumnWidths} help={hint} reset={reset}>
         <div className="flex flex-col gap-1.5">
            {tracks.map((track, column) => {
               const { value, unit } = valueOf(track)
               return (
                  <div key={column} data-column-width-row={column} className="grid grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-x-1.5 gap-y-0.5">
                     <span className="col-span-2 truncate text-xs text-text">{names[column]}</span>
                     <SegmentedIconToggle<ColumnKind>
                        options={[
                           { value: 'auto',  label: t.typstColumnAuto,  title: t.typstColumnAutoTitle },
                           { value: 'share', label: t.typstColumnShare, title: t.typstColumnShareTitle },
                           { value: 'fixed', label: t.typstColumnFixed, title: t.typstColumnFixedTitle },
                        ]}
                        value={columnKindOf(track)}
                        onChange={kind => { if (kind !== columnKindOf(stored[column])) write(column, trackOfKind(kind, shown?.widthsPt[column] ?? null)) }}
                        ariaLabel={`${t.typstColumnWidths}: ${names[column]}`}
                     />
                     {track.kind === 'length' ? (
                        <LengthField
                           value={storedLengthOf(track.length)}
                           range={FIXED_WIDTH_RANGE}
                           ariaLabel={names[column]}
                           onCommit={next => {
                              if (next !== null && stored[column].kind === 'length') write(column, { kind: 'length', length: enteredLength(next) })
                           }}
                           className="w-full"
                        />
                     ) : (
                        <NumberField
                           value={value}
                           min={0.1}
                           step={track.kind === 'fr' ? 0.1 : 1}
                           unit={unit}
                           disabled={track.kind === 'auto'}
                           ariaLabel={names[column]}
                           invalidHint={t.fieldNotANumber}
                           onCommit={next => {
                              const written = next === null ? null : trackOfValue(stored[column], next)
                              if (written !== null) write(column, written)
                           }}
                           className="w-full"
                        />
                     )}
                  </div>
               )
            })}
         </div>
      </TypstInspectorField>
   )
}
