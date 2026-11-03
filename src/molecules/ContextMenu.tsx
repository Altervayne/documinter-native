// -- React Imports --
import { useId } from 'react'
import type { ReactElement, ReactNode } from 'react'

// -- Library Imports --
import { createPortal } from 'react-dom'

// -- Hook Imports --
import { DEFAULT_MARGIN, useViewportClampedPosition } from '../hooks/useViewportClampedPosition'
import { useContextMenuNavigation, type ContextMenuNavigation } from '../hooks/useContextMenuNavigation'

// -- Utils Imports --
import { isSubmenuEntry, rowKeyOf } from '../lib/contextMenuNavigation'

// -- Component Imports --
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { AccentSwatchGrid, type AccentSwatchOption, type AccentCustomSwatchOption } from './AccentSwatchGrid'
import { ContextSubmenu } from './ContextSubmenu'
import { MenuEntryRow } from './MenuEntryRow'

export { MenuEntryRow } from './MenuEntryRow'

// #########
// # TYPES #
// #########

export interface ContextMenuItem {
   /** Finds the row again when the caller rebuilds its entries each render, so the focus stays on it. */
   id?:       string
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
   /** Muted pills at the end of the row, in place of a hint. */
   chips?:    readonly string[]
   /** The tooltip: the full reason behind a hint. */
   title?:    string
   /** The current choice among the items around it, marked with a check at the end of the row. */
   checked?:  boolean
   /** Choosing it leaves the menu open, as a segmented row does (one of a set of states). */
   keepsOpen?: boolean
   /** Called with true while the item holds the focus (pointer or keys), and with false when it loses it. */
   onPreview?: (previewing: boolean) => void
}

/** A row opening a nested menu beside it: on a short hover, a click, or Right / Enter. */
export interface ContextMenuSubmenuEntry {
   type:      'submenu'
   /** Keeps the submenu open while the caller rebuilds its entries each render. */
   id:        string
   label:     string
   icon?:     ReactElement
   entries:   ContextMenuEntry[]
   disabled?: boolean
   hint?:     string
   title?:    string
}

/** A labelled row holding a small segmented choice (the document language), which the menu keeps open. */
export interface ContextMenuSegmentedEntry {
   type:     'segmented'
   label:    string
   /** The label names the choice for screen readers only, a header above already saying it. */
   hidesLabel?: boolean
   value:    string
   options:  { value: string; label: string; title?: string; icon?: ReactNode }[]
   /** Shows the options' icons alone, each label kept for the tooltip and screen readers (an alignment). */
   iconOnly?: boolean
   onChange: (value: string) => void
}

/** One menu row: an item, a submenu row, a separator, a section header, the menu's title (what it acts on, over a
 *  hairline), a note under the item above it, the accent swatch grid, or a segmented choice. Items are the entries
 *  with no `type` discriminant. */
export type ContextMenuEntry =
   | ContextMenuItem
   | ContextMenuSubmenuEntry
   | { type: 'separator' }
   | { type: 'header'; label: string }
   | { type: 'note'; label: string }
   | { type: 'title'; label: string; icon?: ReactNode; subtitle?: ReactNode }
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
   /** Opens with the first row focused, in the keyboard's look: a menu opened from the keys (Shift+F10). */
   focusFirst?: boolean
}

// #############
// # COMPONENT #
// #############

/**
 * Portaled context menu with a declarative `entries` API. Owns viewport clamping, submenus, the keys (Up / Down,
 * Home / End, Right / Left, Enter, Esc, a letter) and dismissal on an outside press or a scroll outside the menu.
 * Selecting an item runs its `onSelect` and closes the menu, unless the item `keepsOpen`.
 */
export function ContextMenu({ position, entries, onClose, width, className, focusFirst = false }: ContextMenuProps) {
   const { ref, top, left } = useViewportClampedPosition<HTMLDivElement>({
      type: 'point',
      x: position.x,
      y: position.y,
   })
   const treeId = useId()
   const navigation = useContextMenuNavigation({ entries, treeId, onClose, focusFirst })

   return createPortal(
      <>
         <div
            ref={ref}
            role="menu"
            data-context-menu={treeId}
            data-menu-level={0}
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
            onPointerEnter={navigation.enterLevel}
         >
            <MenuLevelRows navigation={navigation} level={0} />
         </div>
         {navigation.path.map((anchorId, index) => {
            const level = index + 1
            const anchor = navigation.levels[index].find(entry => isSubmenuEntry(entry) && entry.id === anchorId)
            return (
               <ContextSubmenu
                  key={navigation.path.slice(0, level).join('/')}
                  treeId={treeId}
                  level={level}
                  anchorId={anchorId}
                  label={anchor !== undefined && isSubmenuEntry(anchor) ? anchor.label : ''}
                  onPointerEnter={navigation.enterLevel}
               >
                  <MenuLevelRows navigation={navigation} level={level} />
               </ContextSubmenu>
            )
         })}
      </>,
      document.body,
   )
}

/** The rows of one level of the menu. */
function MenuLevelRows({ navigation, level }: { navigation: ContextMenuNavigation; level: number }) {
   const focusedIndex = navigation.focusedIndexAt(level)
   const openId = navigation.path[level]
   return navigation.levels[level].map((entry, entryIndex) => {
      const key = rowKeyOf(entry, entryIndex)
      if (!('type' in entry) || entry.type === 'submenu') {
         return (
            <MenuEntryRow
               key={key}
               entry={entry}
               focused={focusedIndex === entryIndex}
               keyboardFocus={navigation.keyboard}
               open={'type' in entry && entry.id === openId}
               onPointerEnter={() => navigation.hoverRow(level, entryIndex)}
               onPointerLeave={() => navigation.leaveRow(level, entryIndex)}
               onPress={() => navigation.pressRow(level, entryIndex)}
            />
         )
      }
      if (entry.type === 'separator') {
         return <div key={key} className="my-0.5 h-px mx-2 bg-border" />
      }
      if (entry.type === 'accent-grid') {
         return <AccentSwatchGrid key={key} presets={entry.presets} custom={entry.custom} />
      }
      if (entry.type === 'segmented') {
         return <MenuSegmentedRow key={key} entry={entry} focused={focusedIndex === entryIndex} />
      }
      if (entry.type === 'note') {
         return (
            <div key={key} data-menu-note="" className="pl-9 pr-3 pb-1.5 text-[11px] leading-4 text-muted select-none">
               {entry.label}
            </div>
         )
      }
      if (entry.type === 'title') {
         return (
            <div
               key={key}
               data-menu-title=""
               className={`flex items-center gap-2 px-3 pt-2 pb-1.5 mb-1 border-b border-border text-xs font-semibold text-text select-none ${entry.subtitle === undefined ? '' : 'flex-wrap gap-y-0.5'}`}
            >
               {entry.icon && <span className="shrink-0 flex text-muted">{entry.icon}</span>}
               <span className="truncate">{entry.label}</span>
               {entry.subtitle !== undefined && (
                  <span data-menu-subtitle="" className="flex basis-full items-center gap-1.5 pl-[22px] text-[11px] font-normal text-muted">{entry.subtitle}</span>
               )}
            </div>
         )
      }
      return (
         <div key={key} className="px-3 pt-2 pb-1 text-[0.6rem] uppercase tracking-wider text-muted font-semibold select-none">
            {entry.label}
         </div>
      )
   })
}

/** A labelled segmented choice inside a menu (the document language); choosing keeps the menu open. In a context
 *  menu it takes the focus from the keys, and Left / Right then change its value. */
export function MenuSegmentedRow({ entry, focused = false }: { entry: ContextMenuSegmentedEntry; focused?: boolean }) {
   return (
      <div
         data-menu-row=""
         data-focused={focused ? '' : undefined}
         className={[
            'flex flex-col gap-1.5 px-3 pb-2.5',
            entry.hidesLabel ? 'pt-0.5' : 'pt-2',
            focused ? 'bg-hover shadow-[inset_2px_0_0_var(--color-accent-fill)]' : '',
         ].join(' ')}
      >
         {!entry.hidesLabel && <span className="text-xs text-muted">{entry.label}</span>}
         <SegmentedIconToggle options={entry.options} value={entry.value} onChange={entry.onChange} ariaLabel={entry.label} iconOnly={entry.iconOnly} />
      </div>
   )
}
