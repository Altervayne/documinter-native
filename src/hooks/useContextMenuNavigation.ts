/*
 * A context menu tree's interaction: the focus and the open submenus, the keys, and the dismissal. The keys are
 * taken on a window keydown listener in the capture phase and stopped there, while DOM focus stays where it was:
 * a menu opened over the canvas never lets Enter or an arrow reach the page under it, and a menu opened from a
 * text field leaves its caret and selection alone. Keys with Ctrl, Alt or Meta pass through, so the app's
 * shortcuts (undo first) still work with a menu open.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useRef, useState } from 'react'

// -- Utils Imports --
import {
   indexOfRowKey, isFocusableEntry, isMenuItem, isSegmentedEntry, isSubmenuEntry, letterFocus, openMenuLevels,
   rowKeyOf, stepFocus, stepSegmented, type MenuFocus,
} from '../lib/contextMenuNavigation'

// -- Type Imports --
import type { ContextMenuEntry, ContextMenuItem, ContextMenuSubmenuEntry } from '../molecules/ContextMenu'

// #############
// # CONSTANTS #
// #############

// A submenu opens, or gives way to a sibling's, only once the pointer rests on a row this long, so a diagonal move
// from a submenu row into its submenu can cross the rows between without switching.
export const SUBMENU_HOVER_DELAY_MS = 180

// #########
// # TYPES #
// #########

interface NavigationState {
   /** The ids of the open submenus, outermost first. */
   path:     string[]
   focus:    MenuFocus | null
   /** The focus came from a key, so it wears the keyboard look. */
   keyboard: boolean
}

interface NavigationOptions {
   entries: ContextMenuEntry[]
   /** Marks every level of this menu (`data-context-menu`), so a press or a scroll inside any of them is inside. */
   treeId:  string
   onClose: () => void
   /** The menu opens with its first row focused, in the keyboard's look (a menu opened from the keys). */
   focusFirst?: boolean
}

export interface ContextMenuNavigation {
   /** The menu and each open submenu's entries, outermost first. */
   levels:   ContextMenuEntry[][]
   path:     string[]
   keyboard: boolean
   /** The focused row's index in that level, or -1. */
   focusedIndexAt: (level: number) => number
   hoverRow:   (level: number, index: number) => void
   leaveRow:   (level: number, index: number) => void
   pressRow:   (level: number, index: number) => void
   /** The pointer reached a level: a pending submenu switch from the level above stops. */
   enterLevel: () => void
}

// ############
// # INTERNAL #
// ############

function treeOf(target: EventTarget | null): Element | null {
   return target instanceof Element ? target.closest('[data-context-menu]') : null
}

/** The level of this menu the target is in, or null when it is outside the menu. */
function menuLevelOf(target: EventTarget | null, treeId: string): number | null {
   const tree = treeOf(target)
   if (tree === null || tree.getAttribute('data-context-menu') !== treeId) return null
   return Number(tree.getAttribute('data-menu-level') ?? '0')
}

// A control inside the menu that is not one of its rows (the accent grid's color picker) keeps its own keys.
function keepsOwnKeys(target: EventTarget | null, treeId: string): boolean {
   return menuLevelOf(target, treeId) !== null && target instanceof Element && target.closest('[data-menu-row]') === null
}

function samePath(first: readonly string[], second: readonly string[]): boolean {
   return first.length === second.length && first.every((id, index) => id === second[index])
}

// ########
// # HOOK #
// ########

/** The state a menu opens in: nothing focused, or its first focusable row in the keyboard's look. */
function openingState(entries: readonly ContextMenuEntry[], focusFirst: boolean): NavigationState {
   const first = focusFirst ? stepFocus(entries, -1, 1) : null
   if (first === null) return { path: [], focus: null, keyboard: focusFirst }
   return { path: [], focus: { level: 0, key: rowKeyOf(entries[first], first) }, keyboard: true }
}

export function useContextMenuNavigation({ entries, treeId, onClose, focusFirst = false }: NavigationOptions): ContextMenuNavigation {
   const [state, setState] = useState<NavigationState>(() => openingState(entries, focusFirst))
   const hoverTimer = useRef<number | null>(null)

   const { levels, path } = openMenuLevels(entries, state.path)
   const focus = state.focus
   const rawFocusIndex = focus === null || focus.level >= levels.length ? -1 : indexOfRowKey(levels[focus.level], focus.key)
   const focusIndex = focus !== null && rawFocusIndex >= 0 && isFocusableEntry(levels[focus.level][rawFocusIndex]) ? rawFocusIndex : -1
   const focusLevel = focus !== null && focusIndex >= 0 ? focus.level : -1
   const focusedEntry = focusLevel >= 0 ? levels[focusLevel][focusIndex] : undefined

   function cancelHover(): void {
      if (hoverTimer.current === null) return
      window.clearTimeout(hoverTimer.current)
      hoverTimer.current = null
   }

   function activate(item: ContextMenuItem): void {
      if (item.disabled === true) return
      item.onSelect()
      if (item.keepsOpen !== true) onClose()
   }

   // ============ Keys ============

   function moveFocus(level: number, index: number | null): void {
      if (index === null) return
      cancelHover()
      setState({ path: path.slice(0, level), focus: { level, key: rowKeyOf(levels[level][index], index) }, keyboard: true })
   }

   function openSubmenu(level: number, entry: ContextMenuSubmenuEntry): void {
      cancelHover()
      const first = stepFocus(entry.entries, -1, 1)
      setState({
         path:     [...path.slice(0, level), entry.id],
         focus:    first === null ? null : { level: level + 1, key: rowKeyOf(entry.entries[first], first) },
         keyboard: true,
      })
   }

   function closeDeepestSubmenu(): void {
      cancelHover()
      const parentLevel = path.length - 1
      setState({ path: path.slice(0, parentLevel), focus: { level: parentLevel, key: path[parentLevel] }, keyboard: true })
   }

   /** Runs a key on the menu; false when the menu does not take it. */
   function takeKey(key: string): boolean {
      const level = focusLevel >= 0 ? focusLevel : levels.length - 1
      const rows = levels[level]
      const current = focusLevel >= 0 ? focusIndex : -1
      const entry = current >= 0 ? rows[current] : undefined

      if (key === 'ArrowDown' || key === 'ArrowUp') {
         moveFocus(level, stepFocus(rows, current, key === 'ArrowDown' ? 1 : -1))
         return true
      }
      if (key === 'Home' || key === 'End') {
         moveFocus(level, stepFocus(rows, -1, key === 'Home' ? 1 : -1))
         return true
      }
      if (key === 'ArrowRight' || key === 'ArrowLeft') {
         if (entry !== undefined && isSegmentedEntry(entry)) {
            const value = stepSegmented(entry, key === 'ArrowRight' ? 1 : -1)
            if (value !== null) entry.onChange(value)
         } else if (key === 'ArrowRight') {
            if (entry !== undefined && isSubmenuEntry(entry)) openSubmenu(level, entry)
         } else if (path.length > 0) {
            closeDeepestSubmenu()
         }
         return true
      }
      if (key === 'Enter') {
         if (entry !== undefined && isSubmenuEntry(entry)) openSubmenu(level, entry)
         else if (entry !== undefined && isMenuItem(entry)) activate(entry)
         return true
      }
      if (key === 'Escape') {
         if (path.length > 0) closeDeepestSubmenu()
         else onClose()
         return true
      }
      if (key.length === 1 && key.trim() !== '') {
         moveFocus(level, letterFocus(rows, current, key))
         return true
      }
      return false
   }

   const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
      if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return
      if (event.key !== 'Escape' && keepsOwnKeys(event.target, treeId)) return
      if (!takeKey(event.key)) return
      event.preventDefault()
      event.stopPropagation()
   })

   // ============ Dismissal ============

   const handlePointerDown = useEffectEvent((event: PointerEvent) => {
      if (menuLevelOf(event.target, treeId) === null) onClose()
   })

   // A scroll inside the menu (a height-capped level) keeps it open and closes the submenus past that level, which
   // would no longer sit beside their rows; any other scroll moves what the menu was opened on, so it closes.
   const handleScroll = useEffectEvent((event: Event) => {
      const level = menuLevelOf(event.target, treeId)
      if (level === null) {
         onClose()
         return
      }
      cancelHover()
      setState(current => current.path.length > level ? { ...current, path: current.path.slice(0, level) } : current)
   })

   useEffect(() => {
      function onKeyDown(event: KeyboardEvent): void { handleKeyDown(event) }
      function onPointerDown(event: PointerEvent): void { handlePointerDown(event) }
      function onScroll(event: Event): void { handleScroll(event) }
      window.addEventListener('keydown', onKeyDown, true)
      document.addEventListener('pointerdown', onPointerDown)
      window.addEventListener('scroll', onScroll, { capture: true, passive: true })
      return () => {
         window.removeEventListener('keydown', onKeyDown, true)
         document.removeEventListener('pointerdown', onPointerDown)
         window.removeEventListener('scroll', onScroll, { capture: true })
         if (hoverTimer.current !== null) window.clearTimeout(hoverTimer.current)
      }
   }, [])

   // ============ Preview ============

   // An item's preview runs while it holds the focus, by pointer or by key, and ends when the focus leaves it or
   // the menu closes.
   const previewToken = focusedEntry !== undefined && isMenuItem(focusedEntry) && focusedEntry.onPreview !== undefined && focus !== null
      ? `${focusLevel}:${focus.key}`
      : null
   const previewOfFocus = useEffectEvent(() => (focusedEntry !== undefined && isMenuItem(focusedEntry) ? focusedEntry.onPreview : undefined))
   useEffect(() => {
      if (previewToken === null) return
      const preview = previewOfFocus()
      if (preview === undefined) return
      preview(true)
      return () => preview(false)
   }, [previewToken])

   // ============ Pointer ============

   function hoverRow(level: number, index: number): void {
      const entry = levels[level]?.[index]
      if (entry === undefined || !isFocusableEntry(entry) || isSegmentedEntry(entry)) return
      cancelHover()
      const key = rowKeyOf(entry, index)
      setState(current => ({ ...current, focus: { level, key }, keyboard: false }))
      const wanted = isSubmenuEntry(entry) ? [...path.slice(0, level), entry.id] : path.slice(0, level)
      if (samePath(wanted, path)) return
      hoverTimer.current = window.setTimeout(() => {
         hoverTimer.current = null
         setState(current => ({ ...current, path: wanted }))
      }, SUBMENU_HOVER_DELAY_MS)
   }

   function leaveRow(level: number, index: number): void {
      cancelHover()
      const entry = levels[level]?.[index]
      if (entry === undefined) return
      const key = rowKeyOf(entry, index)
      setState(current => current.focus !== null && !current.keyboard && current.focus.level === level && current.focus.key === key
         ? { ...current, focus: null }
         : current)
   }

   function pressRow(level: number, index: number): void {
      const entry = levels[level]?.[index]
      if (entry === undefined) return
      if (isMenuItem(entry)) {
         activate(entry)
         return
      }
      if (!isSubmenuEntry(entry) || entry.disabled === true) return
      cancelHover()
      setState(current => ({ ...current, path: [...path.slice(0, level), entry.id], focus: { level, key: entry.id } }))
   }

   return {
      levels,
      path,
      keyboard:       state.keyboard,
      focusedIndexAt: level => (level === focusLevel ? focusIndex : -1),
      hoverRow,
      leaveRow,
      pressRow,
      enterLevel:     cancelHover,
   }
}
