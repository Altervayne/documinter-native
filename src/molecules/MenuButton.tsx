/*
 * A button opening a short list to choose one value from: the code language picker's trigger and list made
 * generic. The list is portaled and kept on screen, marks the current value with a check, and takes the arrow
 * keys, Enter, Escape and typeahead. For option sets that change with context and run past what a segmented
 * toggle holds (a comparison's operators); never a native select.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode, RefObject } from 'react'

// -- Library Imports --
import { createPortal } from 'react-dom'

// -- Icon Imports --
import { Check, ChevronDown } from 'lucide-react'

// -- Hook Imports --
import { useViewportClampedPosition } from '../hooks/useViewportClampedPosition'

// -- Utils Imports --
import { clsx } from '../lib/clsx'

// #########
// # TYPES #
// #########

export interface MenuButtonItem<Value extends string> {
   value:   Value
   label:   string
   /** A short mono mark before the label (an operator's symbol). */
   prefix?: string
}

export type MenuButtonEntry<Value extends string> = MenuButtonItem<Value> | { separator: true }

interface MenuButtonProps<Value extends string> {
   entries:    readonly MenuButtonEntry<Value>[]
   value:      Value | null
   /** What the closed button shows. */
   label:      ReactNode
   /** The label is a symbol, shown in mono. */
   isSymbol?:  boolean
   ariaLabel:  string
   onPick:     (value: Value) => void
   className?: string
}

function isItem<Value extends string>(entry: MenuButtonEntry<Value>): entry is MenuButtonItem<Value> {
   return !('separator' in entry)
}

// #############
// # COMPONENT #
// #############

export function MenuButton<Value extends string>({ entries, value, label, isSymbol, ariaLabel, onPick, className }: MenuButtonProps<Value>) {
   const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null)
   const triggerRef = useRef<HTMLButtonElement>(null)
   const isOpen = anchorRect !== null

   function close(): void {
      setAnchorRect(null)
      triggerRef.current?.focus()
   }

   return (
      <>
         <button
            ref={triggerRef}
            type="button"
            aria-label={ariaLabel}
            aria-haspopup="listbox"
            aria-expanded={isOpen}
            className={clsx('menu-button', isOpen && 'is-open', className)}
            onClick={event => setAnchorRect(isOpen ? null : event.currentTarget.getBoundingClientRect())}
            onKeyDown={event => {
               if (!isOpen && (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ')) {
                  event.preventDefault()
                  setAnchorRect(event.currentTarget.getBoundingClientRect())
               }
            }}
         >
            <span className={clsx('menu-button-text', isSymbol && 'is-symbol')}>{label}</span>
            <ChevronDown size={12} />
         </button>
         {anchorRect !== null && (
            <MenuButtonList
               anchorRect={anchorRect}
               entries={entries}
               value={value}
               trigger={triggerRef}
               onPick={picked => { close(); onPick(picked) }}
               onClose={close}
            />
         )}
      </>
   )
}

// ########
// # LIST #
// ########

interface MenuButtonListProps<Value extends string> {
   anchorRect: DOMRect
   entries:    readonly MenuButtonEntry<Value>[]
   value:      Value | null
   trigger:    RefObject<HTMLButtonElement | null>
   onPick:     (value: Value) => void
   onClose:    () => void
}

function MenuButtonList<Value extends string>({ anchorRect, entries, value, trigger, onPick, onClose }: MenuButtonListProps<Value>) {
   const { ref, top, left } = useViewportClampedPosition<HTMLDivElement>({ type: 'rect', rect: anchorRect })
   const items = entries.filter(isItem)
   const [active, setActive] = useState(() => Math.max(0, items.findIndex(item => item.value === value)))

   useEffect(() => { ref.current?.focus({ preventScroll: true }) }, [ref])

   // Dismiss on a press outside, the trigger aside (its own click toggles the list).
   useEffect(() => {
      function handlePointerDown(event: PointerEvent): void {
         const target = event.target as Node
         if (ref.current?.contains(target) || trigger.current?.contains(target)) return
         onClose()
      }
      document.addEventListener('pointerdown', handlePointerDown)
      return () => document.removeEventListener('pointerdown', handlePointerDown)
   }, [onClose, ref, trigger])

   function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
         event.preventDefault()
         const step = event.key === 'ArrowDown' ? 1 : -1
         setActive(current => (current + step + items.length) % items.length)
      } else if (event.key === 'Enter') {
         event.preventDefault()
         if (items[active] !== undefined) onPick(items[active].value)
      } else if (event.key === 'Escape') {
         // Stopped here so the window around the button stays open.
         event.preventDefault()
         event.stopPropagation()
         onClose()
      } else if (event.key.length === 1) {
         const letter = event.key.toLowerCase()
         const found = items.findIndex(item => item.label.toLowerCase().startsWith(letter))
         if (found !== -1) setActive(found)
      }
   }

   return createPortal(
      <div
         ref={ref}
         role="listbox"
         tabIndex={-1}
         className="menu-button-list fixed z-[9999]"
         style={{ top, left, animation: 'menu-in 120ms ease-out both', transformOrigin: '0 0' }}
         onKeyDown={handleKeyDown}
         onMouseDown={event => event.preventDefault()}
      >
         {entries.map((entry, entryIndex) => {
            if (!isItem(entry)) return <div key={`separator-${entryIndex}`} className="menu-button-separator" />
            const index = items.indexOf(entry)
            return (
               <button
                  key={entry.value}
                  type="button"
                  role="option"
                  aria-selected={entry.value === value}
                  className={clsx('menu-button-item', index === active && 'is-active')}
                  onPointerEnter={() => setActive(index)}
                  onClick={() => onPick(entry.value)}
               >
                  {entry.prefix !== undefined && <span className="menu-button-prefix">{entry.prefix}</span>}
                  <span className="menu-button-label">{entry.label}</span>
                  {entry.value === value && <Check size={13} className="menu-button-check" />}
               </button>
            )
         })}
      </div>,
      document.body,
   )
}
