// -- React Imports --
import { useLayoutEffect, useRef } from 'react'
import type { KeyboardEvent } from 'react'

// -- Icon Imports --
import { Check, Lock } from 'lucide-react'

// -- Hook Imports --
import { SUBMENU_MARGIN, layoutSizeOf, submenuPosition } from '../hooks/useViewportClampedPosition'

// -- Component Imports --
import { GuideCategoryChip } from '../atoms/GuideCategoryChip'
import { BAND_DROPDOWN_ROW_CLASSES } from './MenuEntryRow'

// -- Type Imports --
import type { ViewMenuAction, ViewMenuSubmenu } from './ViewMenu'

// #########
// # TYPES #
// #########

interface ViewMenuFlyoutProps {
   submenu:        ViewMenuSubmenu
   /** The flyout opened from a key: its first enabled entry takes the focus. */
   takesFocus:     boolean
   onRun:          (action: ViewMenuAction) => void
   /** Left arrow or Escape: the flyout closes and the row it opened from takes the focus back. */
   onLeave:        () => void
   onPointerEnter: () => void
}

// ############
// # INTERNAL #
// ############

function enabledRowsOf(box: HTMLElement): HTMLButtonElement[] {
   return Array.from(box.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
}

// #############
// # COMPONENT #
// #############

/**
 * The flyout of a View menu row, beside that row. Rendered next to the dropdown box, never inside it: the box clips
 * its content and keeps a transform after it opens, which would cut a flyout off and shift its fixed position.
 * Placed from its measured size before paint and again when it or the window resizes.
 */
export function ViewMenuFlyout({ submenu, takesFocus, onRun, onLeave, onPointerEnter }: ViewMenuFlyoutProps) {
   const ref = useRef<HTMLDivElement>(null)

   useLayoutEffect(() => {
      const element = ref.current
      if (element === null) return
      const box = element
      function place(): void {
         const row = box.parentElement?.querySelector(`[data-submenu-row="${submenu.id}"]`)
         if (row === null || row === undefined) return
         const viewport = { width: window.innerWidth, height: window.innerHeight }
         const { top, left } = submenuPosition(row.getBoundingClientRect(), layoutSizeOf(box), viewport)
         box.style.top = `${top}px`
         box.style.left = `${left}px`
         box.style.visibility = 'visible'
      }
      place()
      if (takesFocus) enabledRowsOf(box)[0]?.focus()
      const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
      observer?.observe(box)
      window.addEventListener('resize', place)
      return () => {
         observer?.disconnect()
         window.removeEventListener('resize', place)
      }
   }, [submenu.id, takesFocus])

   function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
      if (event.key === 'ArrowLeft' || event.key === 'Escape') {
         event.preventDefault()
         event.stopPropagation()
         onLeave()
         return
      }
      const box = ref.current
      if (box === null) return
      const rows = enabledRowsOf(box)
      if (rows.length === 0) return
      const index = rows.findIndex(row => row === document.activeElement)
      let target: number
      if (event.key === 'ArrowDown') target = index + 1 >= rows.length ? 0 : index + 1
      else if (event.key === 'ArrowUp') target = index <= 0 ? rows.length - 1 : index - 1
      else if (event.key === 'Home') target = 0
      else if (event.key === 'End') target = rows.length - 1
      else return
      event.preventDefault()
      rows[target].focus()
   }

   return (
      <div
         ref={ref}
         role="menu"
         aria-label={submenu.label}
         data-view-flyout={submenu.id}
         className="fixed z-[9999] w-[236px] rounded-lg border border-border bg-raised shadow-xl overflow-x-hidden overflow-y-auto"
         style={{
            top: 0,
            left: 0,
            visibility: 'hidden',
            maxHeight: `calc(100vh - ${2 * SUBMENU_MARGIN}px)`,
            animation: 'menu-in 120ms ease-out both',
            transformOrigin: '0% 0%',
         }}
         onPointerEnter={onPointerEnter}
         onKeyDown={handleKeyDown}
      >
         {submenu.entries.map((entry, index) => {
            if ('kind' in entry) return <div key={`separator-${index}`} className="h-px bg-border my-1 mx-2" />
            const isPlain = entry.icon !== undefined
            // A category the page does not draw keeps its row, its chip dimmed so it stays recognisable.
            const isHidden = entry.swatch !== undefined && !entry.checked
            return (
               <button
                  key={entry.id}
                  type="button"
                  role={isPlain ? 'menuitem' : 'menuitemcheckbox'}
                  aria-checked={isPlain ? undefined : entry.checked}
                  disabled={entry.disabled}
                  onClick={() => onRun(entry)}
                  className={`w-full flex items-center gap-2 ${BAND_DROPDOWN_ROW_CLASSES} text-left
                     transition-colors cursor-pointer outline-none hover:bg-hover focus-visible:bg-hover
                     disabled:cursor-default disabled:hover:bg-transparent
                     text-text disabled:text-faint`}
               >
                  {entry.icon !== undefined && <span className="shrink-0 flex items-center text-muted">{entry.icon}</span>}
                  {entry.swatch !== undefined && (
                     <span className={isHidden || entry.disabled === true ? 'shrink-0 flex items-center opacity-40' : 'shrink-0 flex items-center'}>
                        <GuideCategoryChip color={entry.swatch} />
                     </span>
                  )}
                  <span className={isHidden && entry.disabled !== true ? 'flex-1 min-w-0 truncate text-muted' : 'flex-1 min-w-0 truncate'}>{entry.label}</span>
                  {entry.shortcut !== undefined && <span className="text-[11px] font-mono text-muted shrink-0 tabular-nums">{entry.shortcut}</span>}
                  {entry.locked === true && <Lock size={12} className="shrink-0 text-muted" aria-hidden="true" />}
                  <span className="w-[13px] shrink-0 flex items-center justify-center">
                     {entry.checked && <Check size={13} className={entry.disabled === true ? 'text-faint' : 'text-accent-text'} />}
                  </span>
               </button>
            )
         })}
      </div>
   )
}
