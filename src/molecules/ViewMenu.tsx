import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Layout, FileText, ScanEye, PencilRuler, Check, FileCode2 } from 'lucide-react'
import type { DocumentKind, PaneId, PaneNode } from '../types'
import type { T } from '../lib/i18n'
import { isPanelVisible } from '../lib/paneTree'
import { PANE_SHORTCUT_KEYS, panesForKind } from '../lib/workspacePanes'
import { shortcutText } from '../lib/shortcuts/shortcutText'
import { BandMenuTrigger } from '../atoms/BandMenuTrigger'
import { BAND_DROPDOWN_ROW_CLASSES } from './MenuEntryRow'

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
   onSelect:  () => void
}

/** A titled group of actions, listed under the workspace panes (a Typst document's page view). */
export interface ViewMenuGroup {
   header: string
   items:  ViewMenuAction[]
}

interface ViewMenuProps {
   /** The active document's kind: only the panes it offers are listed. */
   kind:          DocumentKind
   paneLayout:    PaneNode
   onTogglePanel: (id: PaneId) => void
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

export function ViewMenu({ kind, paneLayout, onTogglePanel, panesDisabled = false, dockPanels, viewOptions = [], pageView = null, t }: ViewMenuProps) {
   const offered = panesForKind(kind)
   const paneOptions = PANEL_OPTIONS.filter(option => offered.includes(option.id))
   const [open, setOpen]  = useState(false)
   const [alignRight, setAlignRight] = useState(false)
   const containerRef     = useRef<HTMLDivElement>(null)
   const dropdownWidth    = pageView === null ? DROPDOWN_WIDTH : WIDE_DROPDOWN_WIDTH

   useEffect(() => {
      if (!open) return
      function handleOutsideMouseDown(event: MouseEvent) {
         if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
      }
      document.addEventListener('mousedown', handleOutsideMouseDown)
      return () => document.removeEventListener('mousedown', handleOutsideMouseDown)
   }, [open])

   // Right-edge guard: flip to right-aligned when a left-aligned dropdown would overflow the
   // viewport near the header's right side.
   useLayoutEffect(() => {
      if (!open) return
      const containerRect = containerRef.current?.getBoundingClientRect()
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (containerRect) setAlignRight(containerRect.left + dropdownWidth > window.innerWidth - EDGE_MARGIN)
   }, [open, dropdownWidth])

   return (
      <div ref={containerRef} className="relative">
         <BandMenuTrigger open={open} onClick={() => setOpen(wasOpen => !wasOpen)} label={t.menuView} />

         {open && (
            <div
               className={`absolute top-full mt-1.5 ${pageView === null ? 'w-56' : 'w-64'} rounded-lg border border-border bg-raised shadow-xl z-200 overflow-hidden ${alignRight ? 'right-0 left-auto' : 'left-0'}`}
               style={{ animation: 'menu-in 120ms ease-out both', transformOrigin: alignRight ? '100% 0%' : '0% 0%' }}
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
                           <button
                              type="button"
                              disabled={item.disabled}
                              onClick={() => { item.onSelect(); setOpen(false) }}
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
      </div>
   )
}
