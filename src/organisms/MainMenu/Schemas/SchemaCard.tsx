/*
 * A schema on the Schemas page: its map, small, over its name, its version and who uses it. When the search found
 * fields and not the name, the last line says which ones, and the map points them out.
 */

// -- React Imports --
import { useState } from 'react'
import type { MouseEvent } from 'react'

// -- Library Imports --
import { Copy, MoreHorizontal, Pencil, TableProperties, Trash2 } from 'lucide-react'

// -- Molecule Imports --
import { ContextMenu, type ContextMenuEntry } from '../../../molecules/ContextMenu'
import { SchemaStill } from '../../../molecules/SchemaStill'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { clsx } from '../../../lib/clsx'
import { fillCounted, fillShown } from '../../../lib/errors'
import { fieldCount } from '../../../lib/typst/press/dataPanelRows'
import { unsavedChanges } from '../../../lib/typst/schemas/saveVersion'
import { shownFieldsOf } from '../../../lib/typst/schemas/schemaLibrary'

// -- Component Imports --
import { TextLink } from '../../SchemaEditor/TextLink'

// -- Type Imports --
import type { SchemaMatch } from '../../../lib/typst/schemas/schemaLibrary'

const MENU_WIDTH_PX = 220
const SHOWN_PATHS = 2

interface SchemaCardProps {
   match:         SchemaMatch
   followerCount: number
   /** The followers a newer version waits for. */
   behindCount:   number
   onOpen:        () => void
   onRename:      () => void
   onDuplicate:   () => void
   onDelete:      () => void
   onReview:      () => void
}

export function SchemaCard({ match: { schema, found }, followerCount, behindCount, onOpen, onRename, onDuplicate, onDelete, onReview }: SchemaCardProps) {
   const { t } = useLang()
   const [menuPosition, setMenuPosition] = useState<{ x: number; y: number } | null>(null)
   const name = schema.name === '' ? t.schemaNew : schema.name
   const changeCount = unsavedChanges(schema).length
   const facts = [
      schema.version === 0 ? t.schemaNoVersion : t.schemaVersion.replace('{version}', String(schema.version)),
      fillCounted(fieldCount(shownFieldsOf(schema)), t.schemaFieldCountOne, t.schemaFieldCount, {}),
      ...(changeCount === 0 ? [] : [fillCounted(changeCount, t.schemaUnsavedOne, t.schemaUnsaved, {})]),
   ]

   function openMenuAtPointer(event: MouseEvent): void {
      event.preventDefault()
      event.stopPropagation()
      setMenuPosition({ x: event.clientX, y: event.clientY })
   }

   function openMenuUnderButton(event: MouseEvent<HTMLButtonElement>): void {
      const rect = event.currentTarget.getBoundingClientRect()
      setMenuPosition({ x: Math.max(0, rect.right - MENU_WIDTH_PX), y: rect.bottom + 4 })
   }

   const entries: ContextMenuEntry[] = [
      { label: t.schemaOpen, icon: <TableProperties size={13} />, onSelect: onOpen },
      { type: 'separator' },
      { label: t.binderRename, icon: <Pencil size={13} />, onSelect: onRename },
      { label: t.binderDuplicate, icon: <Copy size={13} />, onSelect: onDuplicate },
      { type: 'separator' },
      { label: t.schemaDelete, icon: <Trash2 size={13} />, danger: true, onSelect: onDelete },
      { type: 'note', label: followerCount === 0 ? t.schemaKeepNone : fillCounted(followerCount, t.schemaKeepOne, t.schemaKeepMany, {}) },
   ]

   return (
      <div
         data-schema-card={schema.id}
         onContextMenu={openMenuAtPointer}
         className={clsx('flex flex-col overflow-hidden rounded-lg border bg-raised transition-colors hover:border-faint', menuPosition === null ? 'border-border' : 'border-faint')}
      >
         <button type="button" aria-label={t.schemaOpenNamed.replace('{name}', () => name)} onClick={onOpen} className="h-41 shrink-0 cursor-pointer border-b border-border bg-canvas p-3 focus-visible:-outline-offset-3">
            <SchemaStill schema={schema} hits={found.length === 0 ? undefined : new Set(found.map(field => field.id))} />
         </button>
         <div className="pt-[9px] pr-2 pb-[11px] pl-3.5">
            <div className="flex h-6 items-center gap-2">
               <button type="button" onClick={onOpen} title={name} className="min-w-0 flex-1 cursor-pointer truncate text-left text-[13.5px] leading-[22px] font-semibold text-text">{name}</button>
               <button
                  type="button"
                  aria-label={t.typstTemplateMoreActions}
                  aria-haspopup="menu"
                  aria-expanded={menuPosition !== null}
                  title={t.typstTemplateMoreActions}
                  onClick={openMenuUnderButton}
                  className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-hover hover:text-text"
               >
                  <MoreHorizontal size={14} />
               </button>
            </div>
            <div className="truncate text-[11.5px] leading-4 text-muted">{facts.join(' \u00B7 ')}</div>
            <div className="truncate text-[11.5px] leading-4 text-muted">
               {found.length === 0
                  ? followerCount === 0 ? t.schemaUsedByNone : fillCounted(followerCount, t.schemaUsedByOne, t.schemaUsedByMany, {})
                  : <span className="font-mono">{found.slice(0, SHOWN_PATHS).map(field => field.path).join(', ')}{found.length > SHOWN_PATHS ? '...' : ''}</span>}
               {found.length === 0 && behindCount > 0 && <> {'\u00B7'} <TextLink label={fillShown(t.schemaBehind, { count: behindCount })} onClick={onReview} /></>}
            </div>
         </div>
         {menuPosition !== null && <ContextMenu position={menuPosition} entries={entries} onClose={() => setMenuPosition(null)} className="w-[220px]" />}
      </div>
   )
}
