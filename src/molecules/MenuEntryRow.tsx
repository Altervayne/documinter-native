// -- Icon Imports --
import { Check, ChevronRight } from 'lucide-react'

// -- Type Imports --
import type { ContextMenuItem, ContextMenuSubmenuEntry } from './ContextMenu'

// #########
// # TYPES #
// #########

interface MenuEntryRowProps {
   entry: ContextMenuItem | ContextMenuSubmenuEntry
   /** `compact` in a context menu, `dropdown` in a menu bar's dropdown (larger type, the dropdown's hover). */
   size?: 'compact' | 'dropdown'
   focused?:       boolean
   /** The focus came from a key: the row adds an accent edge to the hover look. */
   keyboardFocus?: boolean
   /** A submenu row whose submenu is showing. */
   open?:          boolean
   onPointerEnter?: () => void
   onPointerLeave?: () => void
   onPress:        () => void
}

// ############
// # INTERNAL #
// ############

/** A row of the band's dropdowns (File, View, Document): smaller than body text so a long menu stays short, larger
 *  than the context menus' compact rows. The hand-built rows of FileMenu and ViewMenu share it. */
export const BAND_DROPDOWN_ROW_CLASSES = 'px-3 py-1.5 text-[13px] leading-[18px]'

const SIZE_CLASSES = {
   compact:  'px-3 py-1.5 text-xs',
   dropdown: BAND_DROPDOWN_ROW_CLASSES,
} as const

function toneClasses(disabled: boolean, danger: boolean, size: 'compact' | 'dropdown', lit: boolean): string {
   if (disabled) return size === 'compact' ? 'text-faint cursor-default' : 'text-faint cursor-not-allowed'
   if (size === 'dropdown') {
      if (danger) return 'cursor-pointer text-red/80 hover:text-red hover:bg-red/10'
      return lit ? 'cursor-pointer text-text bg-border/50' : 'cursor-pointer text-text hover:bg-border/50'
   }
   if (danger) return lit ? 'cursor-pointer text-red bg-red/10' : 'cursor-pointer text-red/80 hover:text-red hover:bg-red/10'
   return lit ? 'cursor-pointer text-text bg-hover' : 'cursor-pointer text-text/75 hover:text-text hover:bg-hover'
}

// #############
// # COMPONENT #
// #############

/**
 * One item or submenu row of a menu: icon, label, then the hint, the shortcut, the check of the current choice and
 * a submenu's chevron. A disabled row stays hoverable (`aria-disabled`, not `disabled`) so its tooltip shows; its
 * label and icon fade while the hint, the reason it is off, keeps the muted tone.
 */
export function MenuEntryRow({ entry, size = 'compact', focused = false, keyboardFocus = false, open = false, onPointerEnter, onPointerLeave, onPress }: MenuEntryRowProps) {
   const isSubmenu = 'type' in entry
   const checked = isSubmenu ? undefined : entry.checked
   const disabled = entry.disabled === true
   const danger = !isSubmenu && entry.danger === true
   const hasHint = entry.hint !== undefined && entry.hint !== ''
   const shortcut = isSubmenu ? undefined : entry.shortcut
   const labelContent = isSubmenu ? undefined : entry.labelContent
   const chips = isSubmenu ? [] : entry.chips ?? []
   const lit = !disabled && (focused || open)
   const iconTone = size === 'dropdown' && !disabled ? 'text-muted' : ''

   return (
      <button
         type="button"
         role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
         aria-checked={checked}
         aria-disabled={disabled || undefined}
         aria-haspopup={isSubmenu ? 'menu' : undefined}
         aria-expanded={isSubmenu ? open : undefined}
         aria-label={labelContent === undefined ? undefined : entry.label}
         data-menu-row=""
         data-menu-row-id={entry.id}
         data-focused={focused && !disabled ? '' : undefined}
         title={entry.title}
         className={[
            'w-full flex items-center gap-2.5 border-0 transition-colors text-left',
            SIZE_CLASSES[size],
            toneClasses(disabled, danger, size, lit),
            lit && keyboardFocus ? 'shadow-[inset_2px_0_0_var(--color-accent-fill)]' : '',
         ].join(' ')}
         onPointerEnter={onPointerEnter}
         onPointerLeave={onPointerLeave}
         onClick={disabled ? undefined : onPress}
      >
         {entry.icon && <span className={['shrink-0', iconTone].join(' ')}>{entry.icon}</span>}
         <span className={size === 'dropdown' ? 'flex-1' : ''}>{labelContent ?? entry.label}</span>
         {hasHint && <span className="ml-auto shrink-0 pl-3 text-[11px] text-muted">{entry.hint}</span>}
         {chips.map((chip, index) => (
            <span key={chip} className={['inline-flex h-4 shrink-0 items-center rounded-full border border-border px-1.5 text-[10px] leading-[14px] font-medium whitespace-nowrap text-muted', index === 0 ? 'ml-auto' : '-ml-1'].join(' ')}>{chip}</span>
         ))}
         {shortcut !== undefined && (
            <span className={['shrink-0 pl-3 text-[11px] text-muted', hasHint ? '' : 'ml-auto'].join(' ')}>{shortcut}</span>
         )}
         {checked === true && <Check size={13} className="ml-auto shrink-0 pl-0.5 text-accent-text" aria-hidden="true" />}
         {isSubmenu && (
            <ChevronRight size={13} className={['shrink-0 text-muted', hasHint ? 'ml-1.5' : 'ml-auto'].join(' ')} aria-hidden="true" />
         )}
      </button>
   )
}
