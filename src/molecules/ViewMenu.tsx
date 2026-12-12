import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import { Layout, FileText, ScanEye, PencilRuler, Check, FileCode2, ChevronRight } from 'lucide-react'
import type { DocumentKind, PaneId, PaneNode } from '../types'
import type { T } from '../lib/i18n'
import { isPanelVisible } from '../lib/paneTree'
import { PANE_SHORTCUT_KEYS, panesForKind } from '../lib/workspacePanes'
import { shortcutText } from '../lib/shortcuts/shortcutText'
import { SUBMENU_HOVER_DELAY_MS } from '../hooks/useContextMenuNavigation'
import { BandMenuTrigger } from '../atoms/BandMenuTrigger'
import { BAND_DROPDOWN_ROW_CLASSES } from './MenuEntryRow'
import { ViewMenuFlyout } from './ViewMenuFlyout'

// #########
// # TYPES #
// #########

/** A dockable side panel as a View-menu toggle. Toggling preserves the panel's previous config
 *  (docked-where / floating-at-geometry). */
export interface DockPanelToggle {
   id:      string
   label:   string
   icon:    ReactNode
   visible: boolean
   onToggle: () => void
}

/** An action of a View-menu group: run, then the menu closes. */
export interface ViewMenuAction {
   id:        string
   label:     string
   shortcut?: string
   checked:   boolean
   disabled?: boolean
   /** Starts a new run of items under a hairline. */
   separatorBefore?: boolean
   /** A flyout entry's color chip (a guide category's color), drawn before the label. */
   swatch?:   string
   /** A flyout entry that is locked: a lock glyph before its check. */
   locked?:   boolean
   /** A flyout entry's leading icon. */
   icon?:     ReactNode
   onSelect:  () => void
}

/** A hairline between the runs of a flyout. */
export interface ViewMenuSeparator {
   kind: 'separator'
}

/** An item that opens a flyout of actions beside its row. */
export interface ViewMenuSubmenu {
   kind:      'submenu'
   id:        string
   label:     string
   disabled?: boolean
   separatorBefore?: boolean
   entries:   readonly (ViewMenuAction | ViewMenuSeparator)[]
}

/** A titled group of actions, listed under the workspace panes (a Typst document's page view). */
export interface ViewMenuGroup {
   header: string
   items:  readonly (ViewMenuAction | ViewMenuSubmenu)[]
}

interface ViewMenuProps {
   /** The active document's kind: only the panes it offers are listed. */
   kind:          DocumentKind
   paneLayout:    PaneNode
   onTogglePanel: (id: PaneId) => void
   /** Panes the document's level leaves out of the list (the Typst source in a Focused document). */
   hiddenPanes?:  readonly PaneId[]
   /** No document open: the workspace panes are listed but cannot be toggled. */
   panesDisabled?: boolean
   /** The dockable side panels for the current document, listed under the workspace panes. */
   dockPanels:    DockPanelToggle[]
   /** View options of the current document (a Typst document's data highlight), listed last. */
   viewOptions?:  DockPanelToggle[]
   /** The page view of a Typst document (its zoom), listed after the workspace panes. */
   pageView?:     ViewMenuGroup | null
   t:             T
}

// ####################
// # PANEL CONFIG #
// ####################

const PANEL_OPTIONS: {
   id:          PaneId
   icon:        React.ReactElement
   labelKey:    keyof T
}[] = [
   { id: 'wysiwyg',      icon: <Layout       size={14} />, labelKey: 'viewWysiwyg'     },
   { id: 'typst-canvas', icon: <PencilRuler  size={14} />, labelKey: 'viewTypstCanvas' },
   { id: 'markdown',     icon: <FileText     size={14} />, labelKey: 'viewMarkdown'    },
   { id: 'typst',        icon: <ScanEye      size={14} />, labelKey: 'viewTypst'       },
   { id: 'typst-source', icon: <FileCode2    size={14} />, labelKey: 'viewTypstSource' },
]

// In-flow `absolute` dropdown, not portaled. These size the right-edge guard below to the
// dropdown's own `w-56` or `w-64` Tailwind class (the wider one holds the page view's shortcuts).
const DROPDOWN_WIDTH = 224
const WIDE_DROPDOWN_WIDTH = 256
const EDGE_MARGIN     = 8

// #############
// # COMPONENT #
// #############

export function ViewMenu({ kind, paneLayout, onTogglePanel, hiddenPanes = [], panesDisabled = false, dockPanels, viewOptions = [], pageView = null, t }: ViewMenuProps) {
   const offered = panesForKind(kind)
   const paneOptions = PANEL_OPTIONS.filter(option => offered.includes(option.id) && !hiddenPanes.includes(option.id))
   const [open, setOpen]  = useState(false)
   const [alignRight, setAlignRight] = useState(false)
   const containerRef     = useRef<HTMLDivElement>(null)
   // The flyout showing, and whether it takes the focus when it opens (a key opened it, not the pointer).
   const [submenuId, setSubmenuId]     = useState<string | null>(null)
   const [focusFlyout, setFocusFlyout] = useState(false)
   const hoverTimer = useRef<number | null>(null)
   const dropdownWidth    = pageView === null ? DROPDOWN_WIDTH : WIDE_DROPDOWN_WIDTH

   function cancelHover(): void {
      if (hoverTimer.current === null) return
      window.clearTimeout(hoverTimer.current)
      hoverTimer.current = null
   }

   function closeMenu(): void {
      cancelHover()
      setSubmenuId(null)
      setOpen(false)
   }

   const closeOnOutsidePress = useEffectEvent((event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) closeMenu()
   })

   useEffect(() => {
      if (!open) return
      function handleOutsideMouseDown(event: MouseEvent) { closeOnOutsidePress(event) }
      document.addEventListener('mousedown', handleOutsideMouseDown)
      return () => document.removeEventListener('mousedown', handleOutsideMouseDown)
   }, [open])

   // A hover delay still running when the menu unmounts must not set state afterwards.
   useEffect(() => () => {
      if (hoverTimer.current !== null) window.clearTimeout(hoverTimer.current)
   }, [])

   // Right-edge guard: flip to right-aligned when a left-aligned dropdown would overflow the
   // viewport near the header's right side.
   useLayoutEffect(() => {
      if (!open) return
      const containerRect = containerRef.current?.getBoundingClientRect()
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (containerRect) setAlignRight(containerRect.left + dropdownWidth > window.innerWidth - EDGE_MARGIN)
   }, [open, dropdownWidth])

   function toggleMenu(): void {
      cancelHover()
      setSubmenuId(null)
      setOpen(wasOpen => !wasOpen)
   }

   function openSubmenu(id: string, takesFocus: boolean): void {
      cancelHover()
      setSubmenuId(id)
      setFocusFlyout(takesFocus)
   }

   function closeSubmenu(): void {
      cancelHover()
      const row = submenuId === null ? null : containerRef.current?.querySelector<HTMLElement>(`[data-submenu-row="${submenuId}"]`)
      setSubmenuId(null)
      row?.focus()
   }

   // The pointer over a row that opens a flyout shows it after a short delay; over any other row it closes the
   // flyout, so moving down the menu does not leave one behind.
   function handlePointerOver(event: ReactMouseEvent<HTMLDivElement>): void {
      const target = event.target instanceof Element ? event.target : null
      const wanted = target?.closest('[data-submenu-row]:not(:disabled)')?.getAttribute('data-submenu-row') ?? null
      if (wanted === submenuId) {
         cancelHover()
         return
      }
      if (hoverTimer.current !== null) return
      hoverTimer.current = window.setTimeout(() => {
         hoverTimer.current = null
         setSubmenuId(wanted)
         setFocusFlyout(false)
      }, SUBMENU_HOVER_DELAY_MS)
   }

   const shownSubmenu = submenuId === null ? undefined : pageView?.items.find((item): item is ViewMenuSubmenu => 'kind' in item && item.id === submenuId)

   return (
      <div ref={containerRef} className="relative">
         <BandMenuTrigger open={open} onClick={toggleMenu} label={t.menuView} />

         {open && (
            <div
               className={`absolute top-full mt-1.5 ${pageView === null ? 'w-56' : 'w-64'} rounded-lg border border-border bg-raised shadow-xl z-200 overflow-hidden ${alignRight ? 'right-0 left-auto' : 'left-0'}`}
               style={{ animation: 'menu-in 120ms ease-out both', transformOrigin: alignRight ? '100% 0%' : '0% 0%' }}
               onPointerOver={handlePointerOver}
            >
               {paneOptions.map(({ id, icon, labelKey }) => {
                  const isActive = isPanelVisible(paneLayout, id)
                  return (
                     <button
                        key={id}
                        onClick={() => onTogglePanel(id)}
                        disabled={panesDisabled}
                        className={`w-full flex items-center gap-2 ${BAND_DROPDOWN_ROW_CLASSES} text-left
                           transition-colors cursor-pointer hover:bg-hover
                           disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent
                           text-text`}
                     >
                        <span className="shrink-0 flex items-center">{icon}</span>
                        <span className="flex-1 min-w-0">{t[labelKey]}</span>
                        <span className="text-[11px] font-mono text-muted shrink-0 tabular-nums">{shortcutText(PANE_SHORTCUT_KEYS[id], t)}</span>
                        <span className="w-[13px] shrink-0 flex items-center justify-center">
                           {isActive && <Check size={13} className="text-accent-text" />}
                        </span>
                     </button>
                  )
               })}

               {pageView !== null && (
                  <>
                     <div className="h-px bg-border my-1 mx-2" />
                     <div className="px-3 pt-1.5 pb-1 text-[0.6rem] uppercase tracking-wider text-muted font-semibold select-none">{pageView.header}</div>
                     {pageView.items.map(item => (
                        <div key={item.id}>
                           {item.separatorBefore && <div className="h-px bg-border my-1 mx-2" />}
                           {'kind' in item ? (
                              <button
                                 type="button"
                                 disabled={item.disabled}
                                 data-submenu-row={item.id}
                                 aria-haspopup="menu"
                                 aria-expanded={submenuId === item.id}
                                 onClick={() => openSubmenu(item.id, false)}
                                 onKeyDown={event => {
                                    if (event.key !== 'ArrowRight' && event.key !== 'Enter' && event.key !== ' ') return
                                    event.preventDefault()
                                    openSubmenu(item.id, true)
                                 }}
                                 className={`w-full flex items-center gap-2 ${BAND_DROPDOWN_ROW_CLASSES} text-left
                                    transition-colors cursor-pointer hover:bg-hover ${submenuId === item.id ? 'bg-hover' : ''}
                                    disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent
                                    text-text`}
                              >
                                 <span className="flex-1 min-w-0 truncate">{item.label}</span>
                                 <span className="w-[13px] shrink-0 flex items-center justify-center">
                                    <ChevronRight size={13} className="text-muted" aria-hidden="true" />
                                 </span>
                              </button>
                           ) : (
                              <button
                                 type="button"
                                 disabled={item.disabled}
                                 onClick={() => { item.onSelect(); closeMenu() }}
                                 className={`w-full flex items-center gap-2 ${BAND_DROPDOWN_ROW_CLASSES} text-left
                                    transition-colors cursor-pointer hover:bg-hover
                                    disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent
                                    text-text`}
                              >
                                 <span className="flex-1 min-w-0 truncate">{item.label}</span>
                                 {item.shortcut !== undefined && <span className="text-[11px] font-mono text-muted shrink-0 tabular-nums">{item.shortcut}</span>}
                                 <span className="w-[13px] shrink-0 flex items-center justify-center">
                                    {item.checked && <Check size={13} className="text-accent-text" />}
                                 </span>
                              </button>
                           )}
                        </div>
                     ))}
                  </>
               )}

               {dockPanels.length > 0 && <div className="h-px bg-border my-1 mx-2" />}
               {dockPanels.map((panel) => (
                  <button
                     key={panel.id}
                     onClick={panel.onToggle}
                     className={`w-full flex items-center gap-2 ${BAND_DROPDOWN_ROW_CLASSES} text-left
                        transition-colors cursor-pointer hover:bg-hover
                        text-text`}
                  >
                     <span className="shrink-0 flex items-center">{panel.icon}</span>
                     <span className="flex-1 min-w-0">{panel.label}</span>
                     <span className="w-[13px] shrink-0 flex items-center justify-center">
                        {panel.visible && <Check size={13} className="text-accent-text" />}
                     </span>
                  </button>
               ))}

               {viewOptions.length > 0 && <div className="h-px bg-border my-1 mx-2" />}
               {viewOptions.map(option => (
                  <button
                     key={option.id}
                     onClick={option.onToggle}
                     className={`w-full flex items-center gap-2 ${BAND_DROPDOWN_ROW_CLASSES} text-left
                        transition-colors cursor-pointer hover:bg-hover
                        text-text`}
                  >
                     <span className="shrink-0 flex items-center">{option.icon}</span>
                     <span className="flex-1 min-w-0">{option.label}</span>
                     <span className="w-[13px] shrink-0 flex items-center justify-center">
                        {option.visible && <Check size={13} />}
                     </span>
                  </button>
               ))}
            </div>
         )}

         {/* A sibling of the dropdown box: the box clips its content and keeps a transform, which would cut off and
             misplace a flyout inside it. */}
         {open && shownSubmenu !== undefined && (
            <ViewMenuFlyout
               key={shownSubmenu.id}
               submenu={shownSubmenu}
               takesFocus={focusFlyout}
               onRun={action => { action.onSelect(); closeMenu() }}
               onLeave={closeSubmenu}
               onPointerEnter={cancelHover}
            />
         )}
      </div>
   )
}
