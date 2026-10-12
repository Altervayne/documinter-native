// -- React Imports --
import { useEffect, useState } from 'react'
import type { ReactElement, ReactNode } from 'react'

// -- Library Imports --
import { createPortal } from 'react-dom'

// -- Icon Imports --
import { Check } from 'lucide-react'

// -- Hook Imports --
import { DEFAULT_MARGIN, useViewportClampedPosition } from '../hooks/useViewportClampedPosition'

// -- Component Imports --
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { AccentSwatchGrid, type AccentSwatchOption, type AccentCustomSwatchOption } from './AccentSwatchGrid'

// #########
// # TYPES #
// #########

export interface ContextMenuItem {
   label:     string
   /** Drawn in place of the label text (a path in mono); the label stays the item's name. */
   labelContent?: ReactNode
   icon?:     ReactElement
   onSelect:  () => void
   danger?:   boolean
   disabled?: boolean
   /** A short muted note after the label, such as why a disabled item is off. */
   hint?:     string
   /** The keys that run the item, shown at the end of the row. */
   shortcut?: string
   /** The tooltip: the full reason behind a hint. */
   title?:    string
   /** The current choice among the items around it, marked with a check at the end of the row. */
   checked?:  boolean
}

/** A labelled row holding a small segmented choice (the document language), which the menu keeps open. */
export interface ContextMenuSegmentedEntry {
   type:     'segmented'
   label:    string
   /** The label names the choice for screen readers only, a header above already saying it. */
   hidesLabel?: boolean
   value:    string
   options:  { value: string; label: string; title?: string }[]
   onChange: (value: string) => void
}

/** One menu row: an item, a separator, a section header, the menu's title (what it acts on, over a hairline), a
 *  note under the item above it, the accent swatch grid, or a segmented choice. Items are the entries with no
 *  `type` discriminant. */
export type ContextMenuEntry =
   | ContextMenuItem
   | { type: 'separator' }
   | { type: 'header'; label: string }
   | { type: 'note'; label: string }
   | { type: 'title'; label: string; icon?: ReactNode }
   | { type: 'accent-grid'; presets: AccentSwatchOption[]; custom?: AccentCustomSwatchOption }
   | ContextMenuSegmentedEntry

export interface ContextMenuProps {
   /** Click point in viewport coordinates (clientX / clientY). */
   position: { x: number; y: number }
   entries:  ContextMenuEntry[]
   onClose:  () => void
   /** Explicit pixel width; defaults to content width with a min applied by `className`. */
   width?:     number
   /** Overrides the default `min-w-[172px]` sizing wrapper when a menu needs its own width. */
   className?: string
}

// ############
// # INTERNAL #
// ############

function isMenuItem(entry: ContextMenuEntry): entry is ContextMenuItem {
   return !('type' in entry)
}

// Advance the roving focus one step, skipping disabled items; bounded so an all-disabled menu can't spin forever.
function stepFocus(items: ContextMenuItem[], current: number, direction: 1 | -1): number {
   const count = items.length
   if (count === 0) return current
   let next = (current + direction + count) % count
   for (let guard = 0; items[next]?.disabled && guard < count; guard++) {
      next = (next + direction + count) % count
   }
   return next
}

// #############
// # COMPONENT #
// #############

/**
 * Portaled context menu with a declarative `entries` API. Owns viewport clamping, roving-focus
 * keyboard navigation, and outside-pointerdown / Escape / scroll dismissal. Selecting an item runs
 * its `onSelect` and closes the menu.
 */
export function ContextMenu({ position, entries, onClose, width, className }: ContextMenuProps) {
   const { ref, top, left } = useViewportClampedPosition<HTMLDivElement>({
      type: 'point',
      x: position.x,
      y: position.y,
   })
   const [focusedIndex, setFocusedIndex] = useState(0)

   const items = entries.filter(isMenuItem)

   function selectItem(item: ContextMenuItem) {
      if (item.disabled) return
      item.onSelect()
      onClose()
   }

   // ============ Keyboard navigation ============
   useEffect(() => {
      function handleKeyDown(event: KeyboardEvent) {
         if (event.key === 'Escape') {
            event.preventDefault()
            onClose()
            return
         }
         if (event.key === 'ArrowDown') {
            event.preventDefault()
            setFocusedIndex(current => stepFocus(items, current, 1))
            return
         }
         if (event.key === 'ArrowUp') {
            event.preventDefault()
            setFocusedIndex(current => stepFocus(items, current, -1))
            return
         }
         if (event.key === 'Enter') {
            event.preventDefault()
            const item = items[focusedIndex]
            if (item && !item.disabled) { item.onSelect(); onClose() }
         }
      }
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
   }, [focusedIndex, items, onClose])

   // ============ Dismissal ============
   useEffect(() => {
      function handlePointerDown(event: PointerEvent) {
         if (!ref.current?.contains(event.target as Node)) onClose()
      }
      function handleScroll() { onClose() }
      document.addEventListener('pointerdown', handlePointerDown)
      window.addEventListener('scroll', handleScroll, { capture: true, passive: true })
      return () => {
         document.removeEventListener('pointerdown', handlePointerDown)
         window.removeEventListener('scroll', handleScroll, { capture: true })
      }
   }, [onClose, ref])

   // Tracks the roving-focus index across the mixed entries list (items only).
   let itemIndex = -1

   return createPortal(
      <div
         ref={ref}
         className={[
            'fixed z-[9999] rounded-xl border border-border bg-raised shadow-xl overflow-x-hidden overflow-y-auto',
            className ?? 'min-w-[172px]',
         ].join(' ')}
         style={{
            top, left, width,
            // Cap to the viewport (minus the clamp's edge margin) so a menu taller than the screen
            // scrolls internally instead of spilling past the bottom.
            maxHeight: `calc(100vh - ${2 * DEFAULT_MARGIN}px)`,
            animation: 'menu-in 120ms ease-out both',
            transformOrigin: '0% 0%',
         }}
      >
         {entries.map((entry, entryIndex) => {
            if ('type' in entry) {
               if (entry.type === 'separator') {
                  return <div key={`separator-${entryIndex}`} className="my-0.5 h-px mx-2 bg-border" />
               }
               if (entry.type === 'accent-grid') {
                  return <AccentSwatchGrid key={`accent-grid-${entryIndex}`} presets={entry.presets} custom={entry.custom} />
               }
               if (entry.type === 'segmented') {
                  return <MenuSegmentedRow key={`segmented-${entryIndex}`} entry={entry} />
               }
               if (entry.type === 'note') {
                  return (
                     <div key={`note-${entryIndex}`} data-menu-note="" className="pl-9 pr-3 pb-1.5 text-[11px] leading-4 text-muted select-none">
                        {entry.label}
                     </div>
                  )
               }
               if (entry.type === 'title') {
                  return (
                     <div
                        key={`title-${entryIndex}`}
                        data-menu-title=""
                        className="flex items-center gap-2 px-3 pt-2 pb-1.5 mb-1 border-b border-border text-xs font-semibold text-text select-none"
                     >
                        {entry.icon && <span className="shrink-0 flex text-muted">{entry.icon}</span>}
                        <span className="truncate">{entry.label}</span>
                     </div>
                  )
               }
               return (
                  <div
                     key={`header-${entryIndex}`}
                     className="px-3 pt-2 pb-1 text-[0.6rem] uppercase tracking-wider text-muted font-semibold select-none"
                  >
                     {entry.label}
                  </div>
               )
            }

            itemIndex++
            const currentItemIndex = itemIndex
            const isFocused = focusedIndex === currentItemIndex
            return (
               <button
                  key={`item-${entryIndex}`}
                  disabled={entry.disabled}
                  className={[
                     'w-full flex items-center gap-2.5 px-3 py-1.5 text-xs cursor-pointer border-0 transition-colors text-left',
                     entry.disabled
                        ? 'opacity-30 cursor-default'
                        : entry.danger
                           ? isFocused ? 'text-red bg-red/10'    : 'text-red/80 hover:text-red hover:bg-red/10'
                           : isFocused ? 'text-text bg-hover' : 'text-text/75 hover:text-text hover:bg-hover',
                  ].join(' ')}
                  title={entry.title}
                  aria-label={entry.labelContent === undefined ? undefined : entry.label}
                  aria-pressed={entry.checked}
                  onPointerEnter={() => !entry.disabled && setFocusedIndex(currentItemIndex)}
                  onClick={entry.disabled ? undefined : () => selectItem(entry)}
               >
                  {entry.icon && <span className="shrink-0">{entry.icon}</span>}
                  <span>{entry.labelContent ?? entry.label}</span>
                  {entry.hint !== undefined && entry.hint !== '' && <span className="ml-auto shrink-0 pl-3 text-[11px] text-muted">{entry.hint}</span>}
                  {entry.shortcut !== undefined && (
                     <span className={`${entry.hint ? '' : 'ml-auto '}shrink-0 pl-3 text-[11px] text-muted`}>{entry.shortcut}</span>
                  )}
                  {entry.checked === true && <Check size={13} className="ml-auto shrink-0 pl-0.5 text-accent-text" aria-hidden="true" />}
               </button>
            )
         })}
      </div>,
      document.body,
   )
}

/** A labelled segmented choice inside a menu (the document language); choosing keeps the menu open. */
export function MenuSegmentedRow({ entry }: { entry: ContextMenuSegmentedEntry }) {
   return (
      <div className={`flex flex-col gap-1.5 px-3 pb-2.5 ${entry.hidesLabel ? 'pt-0.5' : 'pt-2'}`}>
         {!entry.hidesLabel && <span className="text-xs text-muted">{entry.label}</span>}
         <SegmentedIconToggle options={entry.options} value={entry.value} onChange={entry.onChange} ariaLabel={entry.label} />
      </div>
   )
}
