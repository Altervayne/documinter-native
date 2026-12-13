/*
 * The field picker a chip is chosen from, opened at the caret: "This item" first in a Repeat's template ("This row"
 * in a repeated row), then
 * the fields by path with the active sample's value muted on the right, an array listed with its item count but
 * not choosable, and "New field" last while the typed text names no field. The context menu look, portaled
 * and kept on screen. A press on a row never takes the focus from the text being edited.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Library Imports --
import { createPortal } from 'react-dom'

// -- Icon Imports --
import { Hash, Plus } from 'lucide-react'

// -- Lib / Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useViewportClampedPosition } from '../hooks/useViewportClampedPosition'
import { choosableEntries } from '../lib/typst/press/fieldPicker'

// -- Component Imports --
import { DataTypeIcon } from '../atoms/DataTypeIcon'

// -- Type Imports --
import type { FieldPickerEntry, FieldPickerModel } from '../lib/typst/press/fieldPicker'
import type { T } from '../lib/i18n'

interface FieldPickerMenuProps {
   model:       FieldPickerModel
   query:       string
   /** Index among the choosable rows, the "New field" row counted last. */
   activeIndex: number
   anchorRect:  DOMRect
   valueOf:     (path: string) => string
   itemCount:   (arrayPath: string) => number
   onChoose:    (entry: FieldPickerEntry) => void
   onChooseNew: (key: string) => void
   /** The brace and the filter show as the menu's first line, for a text that keeps them off its own text. */
   showsQuery?: boolean
}

/** The path with its object prefix muted and the typed text marked. */
function PathLabel({ label, query }: { label: string; query: string }) {
   const dot = label.lastIndexOf('.')
   const at = query === '' ? -1 : label.toLowerCase().indexOf(query.toLowerCase())
   const parts: ReactNode[] = []
   const pieces = at === -1
      ? [{ text: label, marked: false }]
      : [{ text: label.slice(0, at), marked: false }, { text: label.slice(at, at + query.length), marked: true }, { text: label.slice(at + query.length), marked: false }]
   let offset = 0
   pieces.forEach((piece, pieceIndex) => {
      // The part before the last dot is the object prefix, muted wherever the mark falls.
      const prefixLength = Math.max(0, Math.min(piece.text.length, dot + 1 - offset))
      const prefix = piece.text.slice(0, prefixLength)
      const rest = piece.text.slice(prefixLength)
      if (prefix !== '') parts.push(<span key={`${pieceIndex}p`} className={piece.marked ? 'font-bold text-data' : 'text-muted'}>{prefix}</span>)
      if (rest !== '') parts.push(<span key={`${pieceIndex}r`} className={piece.marked ? 'font-bold text-data' : undefined}>{rest}</span>)
      offset += piece.text.length
   })
   return <>{parts}</>
}

function isBuiltIn(entry: FieldPickerEntry): boolean {
   return entry.kind === 'rowNumber' || entry.kind === 'outline' || entry.kind === 'level'
}

function sectionTitle(section: FieldPickerEntry['section'], scopeKind: FieldPickerModel['scopeKind'], t: T): string {
   if (section === 'fields') return t.typstFieldPickerFields
   if (section === 'builtIn') return t.typstTreeBuiltIns
   return scopeKind === 'item' ? t.typstPickerThisItem : t.typstFieldPickerThisRow
}

/** What a built-in row says of itself on the right, or null for a field. */
function builtInMeta(entry: FieldPickerEntry, t: T): string | null {
   if (entry.kind === 'outline') return `${t.typstTreeChipOutline}, ${t.typstTreeChipOutlineMeta}`
   if (entry.kind === 'level') return `${t.typstTreeChipLevel}, ${t.typstTreeChipLevelMeta}`
   if (entry.kind === 'rowNumber') return entry.section === 'builtIn' ? t.typstTreeChipItemMeta : '1, 2, 3'
   return null
}

export function FieldPickerMenu({ model, query, activeIndex, anchorRect, valueOf, itemCount, onChoose, onChooseNew, showsQuery = false }: FieldPickerMenuProps) {
   const { t } = useLang()
   const { ref, top, left } = useViewportClampedPosition<HTMLDivElement>({ type: 'rect', rect: anchorRect })
   const choosable = choosableEntries(model)
   const numberLabel = model.scopeKind === 'table' ? t.typstFieldRowNumber : t.typstItemNumber
   let lastSection: string | null = null

   const rows: ReactNode[] = []
   for (const entry of model.entries) {
      if (entry.section !== lastSection) {
         lastSection = entry.section
         rows.push(
            <div key={`section-${entry.section}`} className="px-3 pb-0.5 pt-1.5 text-[0.6rem] font-semibold uppercase tracking-wider text-muted">
               {sectionTitle(entry.section, model.scopeKind, t)}
            </div>,
         )
      }
      const choosableIndex = choosable.indexOf(entry)
      const isActive = choosableIndex !== -1 && choosableIndex === activeIndex
      const value = builtInMeta(entry, t)
         ?? (entry.kind === 'array' && entry.section === 'row' ? t.typstTreeArrayNoChip
         : entry.kind === 'array' ? (itemCount(entry.path) === 1 ? t.typstDataItemCountOne : t.typstDataItemCount.replace('{count}', String(itemCount(entry.path))))
         : valueOf(entry.path))
      rows.push(
         <button
            key={entry.path}
            type="button"
            disabled={entry.disabled}
            onMouseDown={event => event.preventDefault()}
            onClick={() => onChoose(entry)}
            className={`flex w-full items-center gap-2 px-3 py-[5px] text-left text-xs leading-4 transition-colors ${
               isActive ? 'bg-data/14 text-text' : 'text-text/80'
            } ${entry.disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer hover:bg-data/14 hover:text-text'}`}
         >
            {isBuiltIn(entry)
               ? <Hash size={13} className={isActive ? 'shrink-0 text-data' : 'shrink-0 text-muted'} />
               : <DataTypeIcon type={entry.type} className={isActive ? 'shrink-0 text-data' : 'shrink-0 text-muted'} />}
            <span className="shrink-0 font-mono text-[11.5px]">
               {entry.kind === 'rowNumber' && entry.label === '' ? numberLabel : isBuiltIn(entry) ? entry.label : <PathLabel label={entry.label} query={query} />}
            </span>
            <span className="min-w-0 flex-1 truncate text-right text-muted">{value}</span>
         </button>,
      )
      if (entry.kind === 'array' && entry.section === 'fields') {
         rows.push(<div key={`${entry.path}-hint`} className="px-3 pb-1 pl-[33px] text-[11px] leading-[14px] text-muted">{t.typstFieldPickerArrayHint}</div>)
      }
   }

   return createPortal(
      <div
         ref={ref}
         role="listbox"
         className="fixed z-[9999] max-h-[330px] w-[272px] overflow-y-auto rounded-[10px] border border-border bg-raised py-1 shadow-xl"
         style={{ top, left, animation: 'menu-in 120ms ease-out both', transformOrigin: '0 0' }}
         onMouseDown={event => event.preventDefault()}
      >
         {showsQuery && (
            <div className="mb-0.5 flex items-center border-b border-border px-3 pb-1.5 pt-1 font-mono text-xs font-semibold leading-[18px] text-data">
               <span className="whitespace-pre">{`{${query}`}</span>
               <i aria-hidden="true" className="ml-px h-3.5 w-[1.5px] animate-[typst-caret-blink_1060ms_step-end_infinite] bg-data" />
            </div>
         )}
         {rows}
         {choosable.length === 0 && query !== '' && (
            <div className="px-3 py-1.5 text-xs text-muted">{t.typstFieldPickerNoMatch.replace('{query}', () => query)}</div>
         )}
         {model.newKey !== null && (
            <>
               <div className="mx-2 my-1 h-px bg-border" />
               <button
                  type="button"
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => { if (model.newKey !== null) onChooseNew(model.newKey) }}
                  className={`flex w-full cursor-pointer items-center gap-2 px-3 py-[5px] text-left text-xs leading-4 transition-colors hover:bg-data/14 ${
                     activeIndex === choosable.length ? 'bg-data/14' : ''
                  }`}
               >
                  <Plus size={13} className="shrink-0 text-data" />
                  <span className="font-mono text-[11.5px] text-data">{t.typstFieldPickerNew.replace('{name}', () => model.newKey ?? '')}</span>
               </button>
            </>
         )}
      </div>,
      document.body,
   )
}
