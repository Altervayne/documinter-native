/*
 * The app-drawn single-select dropdown, the stand-in for a native `<select>` on long or dynamic option lists
 * (a small fixed set uses SegmentedIconToggle instead). Built as a select-only combobox: focus never leaves
 * the trigger and the open list follows the keyboard through aria-activedescendant, so a host window or
 * panel never loses its focus to the popover. The list is portaled and kept on screen so it never clips
 * against a scrolling panel or a window body.
 */

// -- React Imports --
import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode, RefObject } from 'react'
import { createPortal } from 'react-dom'

// -- Icon Imports --
import { Check, ChevronDown } from 'lucide-react'

// -- Hook Imports --
import { DEFAULT_MARGIN, useViewportClampedPosition } from '../hooks/useViewportClampedPosition'

// -- Lib Imports --
import { clsx } from '../lib/clsx'
import { selectedOptionClassName } from '../lib/selectedRow'

// #########
// # TYPES #
// #########

export interface SelectMenuOption<Value extends string> {
   value:     Value
   label:     string
   icon?:     ReactNode
   /** Drawn in the list in place of the label (a sample of a text style); the label stays the option's name. */
   labelContent?: ReactNode
   /** Shown but unselectable; keyboard navigation and type-ahead skip it. */
   disabled?: boolean
   /** The option's tooltip, for a short label that needs its full name. */
   title?:    string
   /** A glyph at the end of the option, before its check: a status such as a lock. */
   trailing?: ReactNode
   /** A hairline above the option, setting it apart from the ones before (an action ending the list). */
   separatorBefore?: boolean
}

interface SelectMenuProps<Value extends string> {
   options:      SelectMenuOption<Value>[]
   /** `null` shows the placeholder: an action picker that fires on each choice and keeps none. */
   value:        Value | null
   onChange:     (value: Value) => void
   ariaLabel:    string
   placeholder?: string
   /** The trigger's field look, owned by the host so it matches the inputs around it. */
   className?:   string
   disabled?:    boolean
   /** A glyph on the trigger whatever is chosen, in place of the chosen option's icon. */
   triggerIcon?: ReactNode
}

// #############
// # CONSTANTS #
// #############

// Keystrokes closer together than this extend one type-ahead query instead of starting a new one.
const TYPE_AHEAD_RESET_MS = 500

const DEFAULT_TRIGGER_CLASS =
   'h-[1.95rem] rounded-md border border-border bg-control pl-2 pr-7 text-xs text-text outline-none focus-visible:border-accent-fill'

// ###########
// # HELPERS #
// ###########

/** The next enabled index from `fromIndex` in `direction`, stopping at the ends; `fromIndex` when none. */
function stepEnabled<Value extends string>(options: SelectMenuOption<Value>[], fromIndex: number, direction: 1 | -1): number {
   for (let index = fromIndex + direction; index >= 0 && index < options.length; index += direction) {
      if (!options[index].disabled) return index
   }
   return fromIndex
}

/** The first or last enabled index, or -1 when every option is disabled. */
function edgeEnabled<Value extends string>(options: SelectMenuOption<Value>[], edge: 'first' | 'last'): number {
   const index = edge === 'first' ? stepEnabled(options, -1, 1) : stepEnabled(options, options.length, -1)
   return index < 0 || index >= options.length ? -1 : index
}

/** The first enabled option whose label starts with `query`, searching from `startIndex` and wrapping. */
function typeAheadIndex<Value extends string>(options: SelectMenuOption<Value>[], query: string, startIndex: number): number {
   const needle = query.toLocaleLowerCase()
   for (let step = 0; step < options.length; step++) {
      const index = (((startIndex + step) % options.length) + options.length) % options.length
      const option = options[index]
      if (!option.disabled && option.label.toLocaleLowerCase().startsWith(needle)) return index
   }
   return -1
}

// #############
// # COMPONENT #
// #############

export function SelectMenu<Value extends string>({
   options, value, onChange, ariaLabel, placeholder, className, disabled, triggerIcon,
}: SelectMenuProps<Value>) {
   const [anchorRect, setAnchorRect]   = useState<DOMRect | null>(null)
   const [activeIndex, setActiveIndex] = useState(-1)
   const triggerRef   = useRef<HTMLButtonElement>(null)
   const typeAheadRef = useRef({ text: '', at: 0 })
   const listId = useId()

   const isOpen = anchorRect !== null
   const selectedIndex = options.findIndex(option => option.value === value)
   const selected = selectedIndex === -1 ? undefined : options[selectedIndex]

   function optionId(index: number): string {
      return `${listId}-option-${index}`
   }

   function initialIndex(): number {
      return selected && !selected.disabled ? selectedIndex : edgeEnabled(options, 'first')
   }

   function open(index: number): void {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (disabled || !rect) return
      triggerRef.current?.focus()
      setAnchorRect(rect)
      setActiveIndex(index)
   }

   function close(): void {
      setAnchorRect(null)
   }

   function choose(index: number): void {
      const option = options[index]
      close()
      if (option && !option.disabled) onChange(option.value)
   }

   function typeAhead(character: string): void {
      const now = Date.now()
      const text = now - typeAheadRef.current.at > TYPE_AHEAD_RESET_MS ? character : typeAheadRef.current.text + character
      typeAheadRef.current = { text, at: now }
      const fromIndex = isOpen ? activeIndex : selectedIndex
      // A run of one repeated letter cycles through the options starting with it; a longer query refines
      // the current match, so its search includes the current option.
      const isRepeat = [...text].every(letter => letter === text[0])
      const index = isRepeat
         ? typeAheadIndex(options, text[0], fromIndex + 1)
         : typeAheadIndex(options, text, Math.max(fromIndex, 0))
      if (index === -1) return
      if (isOpen) setActiveIndex(index)
      else open(index)
   }

   function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
      const isCharacter = event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey
      const isTyping = typeAheadRef.current.text !== '' && Date.now() - typeAheadRef.current.at <= TYPE_AHEAD_RESET_MS
      // Space picks or opens, unless it continues a type-ahead query such as "top left".
      if (isCharacter && (event.key !== ' ' || isTyping)) {
         event.preventDefault()
         typeAhead(event.key)
         return
      }

      if (!isOpen) {
         if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            open(initialIndex())
         } else if (event.key === 'Home' || event.key === 'End') {
            event.preventDefault()
            open(edgeEnabled(options, event.key === 'Home' ? 'first' : 'last'))
         }
         return
      }

      switch (event.key) {
         case 'ArrowDown':
         case 'ArrowUp':
            event.preventDefault()
            setActiveIndex(stepEnabled(options, activeIndex, event.key === 'ArrowDown' ? 1 : -1))
            break
         case 'Home':
         case 'End':
            event.preventDefault()
            setActiveIndex(edgeEnabled(options, event.key === 'Home' ? 'first' : 'last'))
            break
         case 'Enter':
         case ' ':
            event.preventDefault()
            choose(activeIndex)
            break
         case 'Escape':
            // Stopped here so a host window or dialog listening for Escape stays open.
            event.preventDefault()
            event.stopPropagation()
            close()
            break
         case 'Tab':
            close()
            break
      }
   }

   return (
      <>
         <button
            ref={triggerRef}
            type="button"
            role="combobox"
            aria-haspopup="listbox"
            aria-expanded={isOpen}
            aria-controls={isOpen ? listId : undefined}
            aria-activedescendant={isOpen && activeIndex !== -1 ? optionId(activeIndex) : undefined}
            aria-label={ariaLabel}
            disabled={disabled}
            className={clsx(
               'relative inline-flex min-w-0 items-center gap-1.5 text-left cursor-pointer disabled:cursor-default',
               className ?? DEFAULT_TRIGGER_CLASS,
            )}
            onClick={() => { if (isOpen) close(); else open(initialIndex()) }}
            onKeyDown={handleKeyDown}
         >
            {(triggerIcon ?? selected?.icon) && <span className="inline-flex shrink-0" aria-hidden="true">{triggerIcon ?? selected?.icon}</span>}
            <span className={clsx('min-w-0 flex-1 truncate', !selected && 'text-muted')}>
               {selected ? selected.label : placeholder}
            </span>
            <ChevronDown
               size={13}
               aria-hidden="true"
               className={clsx(
                  'pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-muted transition-transform duration-150',
                  isOpen && 'rotate-180',
               )}
            />
         </button>
         {anchorRect && (
            <SelectMenuList
               listId={listId}
               ariaLabel={ariaLabel}
               anchorRect={anchorRect}
               triggerRef={triggerRef}
               options={options}
               selectedValue={value}
               activeIndex={activeIndex}
               optionId={optionId}
               onActivate={setActiveIndex}
               onChoose={choose}
               onClose={close}
            />
         )}
      </>
   )
}

// ########
// # LIST #
// ########

interface SelectMenuListProps<Value extends string> {
   listId:        string
   ariaLabel:     string
   anchorRect:    DOMRect
   triggerRef:    RefObject<HTMLButtonElement | null>
   options:       SelectMenuOption<Value>[]
   selectedValue: Value | null
   activeIndex:   number
   optionId:      (index: number) => string
   onActivate:    (index: number) => void
   onChoose:      (index: number) => void
   onClose:       () => void
}

function SelectMenuList<Value extends string>({
   listId, ariaLabel, anchorRect, triggerRef, options, selectedValue, activeIndex, optionId, onActivate, onChoose, onClose,
}: SelectMenuListProps<Value>) {
   const { ref, top, left } = useViewportClampedPosition<HTMLUListElement>({ type: 'rect', rect: anchorRect })

   // Dismiss on a press outside the list (the trigger toggles itself), and on any outside scroll, which
   // would leave the fixed list detached from its trigger.
   useEffect(() => {
      function handlePointerDown(event: PointerEvent) {
         const target = event.target as Node
         if (ref.current?.contains(target) || triggerRef.current?.contains(target)) return
         onClose()
      }
      function handleScroll(event: Event) {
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

   // Keeps the active option in view by scrolling the list only; scrollIntoView could also move the page.
   useEffect(() => {
      const list = ref.current
      const option = list?.children[activeIndex] as HTMLElement | undefined
      if (!list || !option) return
      if (option.offsetTop < list.scrollTop) {
         list.scrollTop = option.offsetTop
      } else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) {
         list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight
      }
   }, [activeIndex, ref])

   return createPortal(
      <ul
         ref={ref}
         id={listId}
         role="listbox"
         aria-label={ariaLabel}
         className="fixed z-[9999] overflow-y-auto rounded-lg border border-border bg-raised py-1 shadow-xl"
         style={{
            top, left,
            minWidth:  anchorRect.width,
            maxWidth:  `calc(100vw - ${2 * DEFAULT_MARGIN}px)`,
            maxHeight: `min(20rem, calc(100vh - ${2 * DEFAULT_MARGIN}px))`,
            animation: 'menu-in 120ms ease-out both',
            transformOrigin: '0% 0%',
         }}
         // Keeps the focus on the trigger, which drives the keyboard while the list is open.
         onMouseDown={event => event.preventDefault()}
      >
         {options.map((option, index) => {
            const isSelected = option.value === selectedValue
            const isActive = index === activeIndex
            return (
               <li
                  key={option.value}
                  id={optionId(index)}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={option.disabled || undefined}
                  title={option.title}
                  aria-label={option.labelContent === undefined ? undefined : option.label}
                  className={clsx(
                     'flex items-center text-xs transition-colors',
                     option.labelContent === undefined ? 'gap-2 px-3 py-1.5' : 'gap-1.5 py-[3px] pl-[3px] pr-1.5',
                     option.separatorBefore === true && 'mt-1 border-t border-border',
                     option.disabled ? 'cursor-default opacity-30' : 'cursor-pointer',
                     selectedOptionClassName(isSelected, isActive && !option.disabled),
                  )}
                  onPointerEnter={() => { if (!option.disabled) onActivate(index) }}
                  onClick={() => { if (!option.disabled) onChoose(index) }}
               >
                  {option.icon && <span className="inline-flex shrink-0" aria-hidden="true">{option.icon}</span>}
                  {option.labelContent ?? <span className="min-w-0 flex-1 truncate">{option.label}</span>}
                  {option.trailing !== undefined && <span className="inline-flex shrink-0 text-muted" aria-hidden="true">{option.trailing}</span>}
                  {isSelected && <Check size={13} className="shrink-0 text-accent-text" aria-hidden="true" />}
               </li>
            )
         })}
      </ul>,
      document.body,
   )
}
