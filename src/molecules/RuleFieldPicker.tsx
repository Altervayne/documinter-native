/*
 * The field picker a condition's field is chosen from: the chip picker's look with a search line on top, which
 * filters as it is typed; the arrows move, Enter picks, Escape cancels, a press outside cancels. Each row shows
 * the type, the path (its object prefix muted) and the active sample's value. Portaled and kept on screen.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'

// -- Library Imports --
import { createPortal } from 'react-dom'

// -- Icon Imports --
import { Hash, Search } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useViewportClampedPosition } from '../hooks/useViewportClampedPosition'

// -- Component Imports --
import { DataTypeIcon } from '../atoms/DataTypeIcon'

// -- Utils Imports --
import { clsx } from '../lib/clsx'

// -- Type Imports --
import type { RuleFieldEntry } from '../lib/typst/rules/ruleFieldEntries'

interface RuleFieldPickerProps {
   anchorRect: DOMRect
   /** The rows for what was typed. */
   entriesFor: (query: string) => RuleFieldEntry[]
   /** What a row shows on the right: the active sample's value, an item count, a field count. */
   valueOf:    (entry: RuleFieldEntry) => string
   onPick:     (path: string) => void
   onCancel:   () => void
}

/** A path with its object prefix muted. */
function PathLabel({ label }: { label: string }) {
   const dot = label.lastIndexOf('.')
   if (dot === -1) return <>{label}</>
   return <><span className="text-muted">{label.slice(0, dot + 1)}</span>{label.slice(dot + 1)}</>
}

export function RuleFieldPicker({ anchorRect, entriesFor, valueOf, onPick, onCancel }: RuleFieldPickerProps) {
   const { t } = useLang()
   const { ref, top, left } = useViewportClampedPosition<HTMLDivElement>({ type: 'rect', rect: anchorRect })
   const [query, setQuery] = useState('')
   const [active, setActive] = useState(0)
   const inputRef = useRef<HTMLInputElement>(null)
   const entries = entriesFor(query)

   useEffect(() => { inputRef.current?.focus({ preventScroll: true }) }, [])

   useEffect(() => {
      function handlePointerDown(event: PointerEvent): void {
         if (!ref.current?.contains(event.target as Node)) onCancel()
      }
      document.addEventListener('pointerdown', handlePointerDown)
      return () => document.removeEventListener('pointerdown', handlePointerDown)
   }, [onCancel, ref])

   function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
         event.preventDefault()
         const count = Math.max(1, entries.length)
         setActive(current => (current + (event.key === 'ArrowDown' ? 1 : -1) + count) % count)
      } else if (event.key === 'Enter') {
         event.preventDefault()
         if (entries[active] !== undefined) onPick(entries[active].path)
      } else if (event.key === 'Escape') {
         // Stopped here so the window the picker opened from stays open.
         event.preventDefault()
         event.stopPropagation()
         onCancel()
      }
   }

   const rows: ReactNode[] = []
   let lastSection: RuleFieldEntry['section'] | null = null
   entries.forEach((entry, index) => {
      if (entry.section !== lastSection) {
         lastSection = entry.section
         rows.push(
            <div key={`section-${entry.section}`} className="px-3 pb-0.5 pt-1.5 text-[0.6rem] font-semibold uppercase tracking-wider text-muted/60">
               {entry.section === 'row' ? t.typstFieldPickerThisRow : t.typstFieldPickerFields}
            </div>,
         )
      }
      const isActive = index === active
      rows.push(
         <button
            key={entry.path}
            type="button"
            onMouseDown={event => event.preventDefault()}
            onPointerEnter={() => setActive(index)}
            onClick={() => onPick(entry.path)}
            className={clsx('flex w-full cursor-pointer items-center gap-2 px-3 py-[5px] text-left text-xs leading-4 transition-colors', isActive ? 'bg-data/14 text-text' : 'text-text/80')}
         >
            {entry.isRowNumber
               ? <Hash size={13} className={clsx('shrink-0', isActive ? 'text-data' : 'text-muted')} />
               : <DataTypeIcon type={entry.type} className={clsx('shrink-0', isActive ? 'text-data' : 'text-muted')} />}
            <span className="shrink-0 font-mono text-[11.5px]">{entry.isRowNumber ? t.typstFieldRowNumber : <PathLabel label={entry.label} />}</span>
            <span className="min-w-0 flex-1 truncate text-right text-muted">{valueOf(entry)}</span>
         </button>,
      )
   })

   return createPortal(
      <div
         ref={ref}
         role="listbox"
         className="fixed z-[9999] max-h-[330px] w-[300px] overflow-y-auto rounded-[10px] border border-border bg-raised pb-1 shadow-xl"
         style={{ top, left, animation: 'menu-in 120ms ease-out both', transformOrigin: '0 0' }}
      >
         <label className="sticky top-0 z-[1] flex h-8 items-center gap-2 border-b border-border bg-raised px-3 text-muted">
            <Search size={13} className="shrink-0" />
            <input
               ref={inputRef}
               type="text"
               value={query}
               placeholder={t.typstRuleSearchFields}
               aria-label={t.typstRuleSearchFields}
               autoComplete="off"
               spellCheck={false}
               className="min-w-0 flex-1 bg-transparent text-xs text-text outline-none placeholder:text-muted"
               onChange={event => { setQuery(event.target.value); setActive(0) }}
               onKeyDown={handleKeyDown}
            />
         </label>
         {rows}
         {entries.length === 0 && (
            <div className="px-3 py-1.5 text-xs text-muted">{t.typstFieldPickerNoMatch.replace('{query}', () => query)}</div>
         )}
      </div>,
      document.body,
   )
}
