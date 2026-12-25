// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { clsx } from '../../lib/clsx'
import { LISTED_KINDS, kindTitle, listDetail } from './pickerWords'

// -- Component Imports --
import { DataTypeIcon } from '../../atoms/DataTypeIcon'

// -- Type Imports --
import type { FieldMatchKind } from '../../lib/typst/schemas/matchFields'
import type { PreviewRow, SchemaPreview } from '../../lib/typst/schemas/previewSchema'

interface PreviewListProps {
   preview: SchemaPreview
   only:    FieldMatchKind | null
   found:   ReadonlySet<string>
}

/** What the map shows, as rows grouped by what happens to them: for a screen reader, or a schema too large for a
 *  glance. */
export function PreviewList({ preview, only, found }: PreviewListProps) {
   const { t } = useLang()
   const isCompared = preview.rows.some(row => row.kind !== null)
   const kinds = LISTED_KINDS.filter(kind => only === null || only === kind)
   return (
      // The region scrolls, so the keyboard can stand in it.
      <div role="region" aria-label={t.schemaPickListLabel} tabIndex={0} data-picker-list="" className="min-h-0 flex-1 overflow-y-auto px-4 pt-3.5 pb-[18px] focus-visible:-outline-offset-3">
         {isCompared
            ? kinds.map(kind => <Group key={kind} title={kindTitle(kind, t)} rows={preview.rows.filter(row => row.kind === kind)} found={found} />)
            : <Group title={t.schemaPickListFields} rows={preview.rows} found={found} />}
      </div>
   )
}

function Group({ title, rows, found }: { title: string; rows: readonly PreviewRow[]; found: ReadonlySet<string> }) {
   const { t } = useLang()
   if (rows.length === 0) return null
   return (
      <section className="mb-4 last:mb-0">
         <h3 className="mb-1.5 flex items-baseline gap-2 text-xs leading-[18px] font-semibold text-text">{title}<span className="font-mono text-[11px] font-normal text-muted">{rows.length}</span></h3>
         <ul className="divide-y divide-border rounded-lg border border-border bg-raised">
            {rows.map(row => (
               <li key={`${row.id} ${row.path}`} className="grid grid-cols-[16px_minmax(0,1fr)_minmax(0,1.2fr)] items-center gap-2.5 px-3 py-1.5 text-xs leading-[18px]">
                  <DataTypeIcon type={row.field.type} size={13} className="text-data" />
                  <span className="min-w-0 wrap-anywhere"><code className={clsx('font-mono text-xs text-text', found.has(row.id) && 'rounded-xs bg-yellow/22')}>{row.path}</code></span>
                  <span className="text-muted">{listDetail(row, t)}</span>
               </li>
            ))}
         </ul>
      </section>
   )
}
