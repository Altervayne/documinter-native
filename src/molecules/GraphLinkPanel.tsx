/*
 * The graph<->table LIVE LINK's editor, in the graph editor's Data tab (tabular chart types only).
 * Two modes on `spec.source`: UNLINKED shows a picker row above the caller's editable grid; LINKED
 * REPLACES the grid with a source banner, a read-only preview, a mapping panel, and change/unlink
 * actions (a dangling source still renders against the last-known snapshot). Owns NO document
 * mutation: `onLinkTable` hands the picked table up (assigning a handle touches another block, only
 * GraphBlock can do that), while mapping/unlink route through the pure `graphEdit` helpers.
 */

// -- Library Imports --
import { Columns3, Link2, Rows3 } from 'lucide-react'
import { NumberField } from '../atoms/NumberField'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { SelectMenu, type SelectMenuOption } from './SelectMenu'

// -- Lib Imports --
import type { GraphData, GraphSource, GraphSpec } from '../lib/graph'
import type { LinkableTable } from '../lib/graphTableData'
import type { T } from '../lib/i18n'

// #########
// # TYPES #
// #########

interface GraphLinkPanelProps {
   /** Only `source` is read here. */
   spec: GraphSpec
   t: T
   /** Every document table, for the picker + the "change table" re-pick, in document order. */
   linkableTables: LinkableTable[]
   /** The resolved data for the current link (the live remap, or the last snapshot when dangling).
    *  Ignored while unlinked. */
   resolvedData: GraphData
   /** `spec.source` is set but its handle did not resolve (the source was deleted/renamed);
    *  `resolvedData` is then the last snapshot. */
   dangling: boolean
   /** Link or re-link to a table. GraphBlock assigns the table a handle if it has none, then commits `source`. */
   onLinkTable: (entry: LinkableTable) => void
   /** Apply a mapping change (label column / orientation); commits immediately. */
   onUpdateMapping: (partial: Partial<Omit<GraphSource, 'handle'>>) => void
   /** Materialize `resolvedData` onto `data` and drop `source`, back to a self-contained chart. */
   onUnlink: () => void
}

// ###########
// # HELPERS #
// ###########

/** A label for a picker entry: its handle, else its first non-blank header cell, else a positional fallback. */
function tableLabel(entry: LinkableTable, index: number, t: T): string {
   if (entry.handle) return `#${entry.handle}`
   const firstHeader = entry.headerPreview.find(text => text.trim() !== '')
   return firstHeader?.trim() || `${t.graphLinkUntitledTable} ${index + 1}`
}

// #############
// # COMPONENT #
// #############

export function GraphLinkPanel({
   spec, t, linkableTables, resolvedData, dangling, onLinkTable, onUpdateMapping, onUnlink,
}: GraphLinkPanelProps) {
   const source = spec.source

   // Both table pickers are action pickers: they keep no value, so the same menu serves a second pick.
   const tableOptions: SelectMenuOption<string>[] = linkableTables.map((entry, index) => ({
      value: entry.blockId,
      label: `${tableLabel(entry, index, t)} · ${entry.columnCount}×${entry.rowCount}`,
   }))

   function handlePick(blockId: string): void {
      const entry = linkableTables.find(candidate => candidate.blockId === blockId)
      if (entry) onLinkTable(entry)
   }

   // ================
   //  Unlinked: the picker row only (the caller renders the editable grid alongside this)
   // ================
   if (!source) {
      if (linkableTables.length === 0) return null // nothing in the document to link to yet
      return (
         <div className="graph-editor-group graph-link-panel">
            <span className="graph-section-label">{t.graphLinkSection}</span>
            <SelectMenu
               className="graph-overlay-select graph-link-select"
               ariaLabel={t.graphLinkPickTable}
               placeholder={t.graphLinkPickTable}
               value={null}
               options={tableOptions}
               onChange={handlePick}
            />
         </div>
      )
   }

   // ================
   //  Linked: banner + read-only preview + mapping + change-table / unlink
   // ================
   const linkedEntryIndex = linkableTables.findIndex(entry => entry.handle === source.handle)
   const linkedEntry = linkedEntryIndex === -1 ? undefined : linkableTables[linkedEntryIndex]
   const bannerLabel = linkedEntry ? tableLabel(linkedEntry, linkedEntryIndex, t) : `#${source.handle}`
   const columnCount = Math.max(linkedEntry?.columnCount ?? 0, 1)

   return (
      <div className="graph-editor-group graph-link-panel graph-link-panel-linked">
         <div className="graph-link-banner">
            <Link2 size={13} className="graph-link-banner-icon" />
            <span className="graph-link-banner-text">{t.graphLinkedTo} <strong>{bannerLabel}</strong></span>
         </div>

         {dangling && (
            <div className="graph-source-missing graph-link-dangling" role="status">{t.graphSourceMissing}</div>
         )}

         {/* Read-only preview of the resolved (or snapshot) data; the table is the source of truth. */}
         <div className="graph-grid-scroll graph-link-preview-scroll">
            <table className="graph-grid-table">
               <thead>
                  <tr>
                     <th className="graph-grid-corner">{t.graphAxisHint}</th>
                     {resolvedData.series.map((oneSeries, seriesIndex) => (
                        <th key={seriesIndex} className="graph-series-head">
                           {oneSeries.name || `${t.graphSeriesDefault} ${seriesIndex + 1}`}
                        </th>
                     ))}
                  </tr>
               </thead>
               <tbody>
                  {resolvedData.labels.map((label, rowIndex) => (
                     <tr key={rowIndex}>
                        <th className="graph-lead-cell" scope="row">{label}</th>
                        {resolvedData.series.map((oneSeries, seriesIndex) => (
                           <td key={seriesIndex} className="graph-cell graph-link-preview-cell">
                              {oneSeries.values[rowIndex] ?? '-'}
                           </td>
                        ))}
                     </tr>
                  ))}
               </tbody>
            </table>
         </div>

         {/* Mapping panel: which column supplies labels/series-names, and the orientation. */}
         <div className="graph-link-mapping-row">
            <div className="graph-field">
               <span className="graph-field-label">{t.graphMappingLabelColumn}</span>
               {linkedEntry ? (
                  <SelectMenu
                     className="graph-overlay-select"
                     ariaLabel={t.graphMappingLabelColumn}
                     value={String(source.labelColumn ?? 0)}
                     options={Array.from({ length: columnCount }, (_unused, columnIndex) => ({
                        value: String(columnIndex),
                        label: linkedEntry.headerPreview[columnIndex]?.trim() || `${t.graphMappingColumn} ${columnIndex + 1}`,
                     }))}
                     onChange={next => onUpdateMapping({ labelColumn: Number(next) })}
                  />
               ) : (
                  // The source table isn't in the catalog, so there is no column list: bare number input.
                  <NumberField
                     className="w-full"
                     unstyled
                     inputClassName="graph-text-input"
                     min={0}
                     integer
                     liveCommit
                     ariaLabel={t.graphMappingLabelColumn}
                     value={source.labelColumn ?? 0}
                     onCommit={next => onUpdateMapping({ labelColumn: next ?? 0 })}
                  />
               )}
            </div>
            <div className="graph-field">
               <span className="graph-field-label">{t.graphMappingOrient}</span>
               <SegmentedIconToggle<'columns' | 'rows'>
                  ariaLabel={t.graphMappingOrient}
                  value={source.orient ?? 'columns'}
                  onChange={orient => onUpdateMapping({ orient })}
                  options={[
                     { value: 'columns', label: t.graphMappingOrientColumns, icon: <Columns3 size={14} /> },
                     { value: 'rows',    label: t.graphMappingOrientRows,    icon: <Rows3 size={14} /> },
                  ]}
               />
            </div>
         </div>

         {/* Change source table (re-pick, also the dangling state's recovery path) + unlink. */}
         <div className="graph-link-actions">
            <SelectMenu
               className="graph-overlay-select graph-link-select"
               ariaLabel={t.graphLinkChangeTable}
               placeholder={t.graphLinkChangeTable}
               value={null}
               options={tableOptions}
               onChange={handlePick}
            />
            <button type="button" className="graph-grid-btn graph-link-unlink" onClick={onUnlink}>
               {t.graphUnlink}
            </button>
         </div>
      </div>
   )
}
