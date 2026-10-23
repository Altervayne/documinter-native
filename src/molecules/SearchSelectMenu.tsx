/*
 * The app-drawn single-select dropdown for a long list that is searched rather than scrolled (the anchors of a
 * document): the trigger of SelectMenu, and a popover with a search line on top that filters as it is typed,
 * blind to accents and letter case. The focus moves to the search line; the arrows move, Home and End jump, Enter
 * picks, Escape closes and hands the focus back to the trigger, a press outside closes. The list is portaled and
 * kept on screen, like the field pickers.
 */

// -- React Imports --
import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { createPortal } from 'react-dom'

// -- Icon Imports --
import { Check, ChevronDown, Search } from 'lucide-react'

// -- Hook Imports --
import { DEFAULT_MARGIN, useViewportClampedPosition } from '../hooks/useViewportClampedPosition'

// -- Lib Imports --
import { clsx } from '../lib/clsx'
import { selectedOptionClassName } from '../lib/selectedRow'
import { filterSearchOptions } from '../lib/foldForSearch'

// #########
// # TYPES #
// #########

export interface SearchSelectOption<Value extends string> {
   value: Value
   label: string
}

interface SearchSelectMenuProps<Value extends string> {
   options:           SearchSelectOption<Value>[]
   value:             Value | null
   onChange:          (value: Value) => void
   ariaLabel:         string
   searchPlaceholder: string
   /** The line shown when nothing matches; `{query}` stands for what was typed. */
   noMatch:           string
   /** The trigger's field look, owned by the host so it matches the inputs around it. */
   className?:        string
   disabled?:         boolean
}

// #############
// # COMPONENT #
// #############

export function SearchSelectMenu<Value extends string>({
   options, value, onChange, ariaLabel, searchPlaceholder, noMatch, className, disabled,
}: SearchSelectMenuProps<Value>) {
   const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null)
   const triggerRef = useRef<HTMLButtonElement>(null)
   const listId = useId()

   const selected = options.find(option => option.value === value)

   function open(): void {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (disabled || !rect) return
      setAnchorRect(rect)
   }

   function close(): void {
      setAnchorRect(null)
   }

   function closeAndFocusTrigger(): void {
      close()
      triggerRef.current?.focus({ preventScroll: true })
   }

   function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
         event.preventDefault()
         open()
      }
   }

   return (
      <>
         <button
            ref={triggerRef}
            type="button"
            role="combobox"
            aria-haspopup="listbox"
            aria-expanded={anchorRect !== null}
            aria-controls={anchorRect !== null ? listId : undefined}
            aria-label={ariaLabel}
            disabled={disabled}
            className={clsx(
               'relative inline-flex min-w-0 items-center gap-1.5 text-left cursor-pointer disabled:cursor-default',
               className,
            )}
            onClick={() => { if (anchorRect !== null) close(); else open() }}
            onKeyDown={handleTriggerKeyDown}
         >
            <span className={clsx('min-w-0 flex-1 truncate', !selected && 'text-muted')}>{selected?.label ?? ''}</span>
            <ChevronDown
               size={13}
               aria-hidden="true"
               className={clsx(
                  'pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-muted transition-transform duration-150',
                  anchorRect !== null && 'rotate-180',
               )}
            />
         </button>
         {anchorRect !== null && (
            <SearchSelectPopover
               listId={listId}
               ariaLabel={ariaLabel}
               searchPlaceholder={searchPlaceholder}
               noMatch={noMatch}
               anchorRect={anchorRect}
               triggerRef={triggerRef}
               options={options}
               selectedValue={value}
               onChoose={choice => { closeAndFocusTrigger(); onChange(choice) }}
               onClose={close}
               onEscape={closeAndFocusTrigger}
            />
         )}
      </>
   )
}

// ###########
// # POPOVER #
// ###########

interface SearchSelectPopoverProps<Value extends string> {
   listId:            string
   ariaLabel:         string
   searchPlaceholder: string
   noMatch:           string
   anchorRect:        DOMRect
   triggerRef:        RefObject<HTMLButtonElement | null>
   options:           SearchSelectOption<Value>[]
   selectedValue:     Value | null
   onChoose:          (value: Value) => void
   onClose:           () => void
   onEscape:          () => void
}

function SearchSelectPopover<Value extends string>({
   listId, ariaLabel, searchPlaceholder, noMatch, anchorRect, triggerRef, options, selectedValue, onChoose, onClose, onEscape,
}: SearchSelectPopoverProps<Value>) {
   const { ref, top, left } = useViewportClampedPosition<HTMLDivElement>({ type: 'rect', rect: anchorRect })
   const [query, setQuery] = useState('')
   // The row the arrows stand on, a position in the filtered list; the popover opens on the chosen option.
   const [activeIndex, setActiveIndex] = useState(() => Math.max(0, options.findIndex(option => option.value === selectedValue)))
   const inputRef = useRef<HTMLInputElement>(null)
   const listRef  = useRef<HTMLUListElement>(null)
   const visible  = filterSearchOptions(options, query)
   const active   = Math.min(activeIndex, Math.max(0, visible.length - 1))

   useEffect(() => { inputRef.current?.focus({ preventScroll: true }) }, [])

   // Dismiss on a press outside (the trigger toggles itself), and on an outside scroll, which would leave the fixed
   // popover detached from its trigger.
   useEffect(() => {
      function handlePointerDown(event: PointerEvent): void {
         const target = event.target as Node
         if (ref.current?.contains(target) || triggerRef.current?.contains(target)) return
         onClose()
      }
      function handleScroll(event: Event): void {
         if (ref.current?.contains(event.target as Node)) return
         onClose()
      }
      document.addEventListener('pointerdown', handlePointerDown)
      window.addEventListener('scroll', handleScroll, { capture: true, passive: true })
      return () => {
         document.removeEventListener('pointerdown', handlePointerDown)
         window.removeEventListener('scroll', handleScroll, { capture: true })
      }
   }, [onClose, ref, triggerRef])

   // Keeps the active row in view by scrolling the list only; scrollIntoView could also move the page.
   useEffect(() => {
      const list = listRef.current
      const row = list?.children[active] as HTMLElement | undefined
      if (!list || !row) return
      if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop
      else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight
   }, [active, query])

   function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
      switch (event.key) {
         case 'ArrowDown':
         case 'ArrowUp': {
            event.preventDefault()
            const count = Math.max(1, visible.length)
            setActiveIndex((active + (event.key === 'ArrowDown' ? 1 : -1) + count) % count)
            break
         }
         case 'Home':
            event.preventDefault()
            setActiveIndex(0)
            break
         case 'End':
            event.preventDefault()
            setActiveIndex(Math.max(0, visible.length - 1))
            break
         case 'Enter':
            event.preventDefault()
            if (visible[active] !== undefined) onChoose(visible[active].value)
            break
         case 'Escape':
            // Stopped here so a host window or dialog listening for Escape stays open.
            event.preventDefault()
            event.stopPropagation()
            onEscape()
            break
         case 'Tab':
            onClose()
            break
      }
   }

   return createPortal(
      <div
         ref={ref}
         data-search-select=""
         className="fixed z-[9999] flex flex-col overflow-hidden rounded-[10px] border border-border bg-raised shadow-xl"
         style={{
            top, left,
            width:     Math.max(anchorRect.width, 280),
            maxWidth:  `calc(100vw - ${2 * DEFAULT_MARGIN}px)`,
            maxHeight: `min(20rem, calc(100vh - ${2 * DEFAULT_MARGIN}px))`,
            animation: 'menu-in 120ms ease-out both',
            transformOrigin: '0 0',
         }}
      >
         <label className="flex h-8 shrink-0 items-center gap-2 border-b border-border px-3 text-muted">
            <Search size={13} className="shrink-0" />
            <input
               ref={inputRef}
               type="text"
               role="combobox"
               aria-expanded="true"
               aria-controls={listId}
               aria-activedescendant={visible[active] !== undefined ? `${listId}-option-${active}` : undefined}
               aria-label={searchPlaceholder}
               value={query}
               placeholder={searchPlaceholder}
               autoComplete="off"
               spellCheck={false}
               className="min-w-0 flex-1 bg-transparent text-xs text-text outline-none placeholder:text-muted"
               onChange={event => { setQuery(event.target.value); setActiveIndex(0) }}
               onKeyDown={handleKeyDown}
            />
         </label>
         <ul ref={listRef} id={listId} role="listbox" aria-label={ariaLabel} className="min-h-0 flex-1 overflow-y-auto py-1">
            {visible.map((option, index) => (
               <li
                  key={option.value}
                  id={`${listId}-option-${index}`}
                  role="option"
                  aria-selected={option.value === selectedValue}
                  className={clsx(
                     'flex cursor-pointer items-center gap-2 px-3 py-1.5 text-xs leading-4 transition-colors',
                     selectedOptionClassName(option.value === selectedValue, index === active),
                  )}
                  onMouseDown={event => event.preventDefault()}
                  onPointerEnter={() => setActiveIndex(index)}
                  onClick={() => onChoose(option.value)}
               >
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  {option.value === selectedValue && <Check size={13} className="shrink-0 text-accent-text" aria-hidden="true" />}
               </li>
            ))}
         </ul>
         {visible.length === 0 && <div data-search-no-match="" className="px-3 py-2 text-xs text-muted">{noMatch.replace('{query}', () => query.trim())}</div>}
      </div>,
      document.body,
   )
}
