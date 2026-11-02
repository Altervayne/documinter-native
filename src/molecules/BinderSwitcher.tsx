/*
 * The Binder switcher: the open Binder's name, opening on a search field (also Ctrl+Shift+O), the current Binder,
 * every other Binder with its tab count, then New Binder, Open an existing Binder and Manage Binders (which opens Settings, Binders). Reads its
 * controls from NativeBinderContext, so it renders nothing on the web (no provider). It heads the Main menu's rail
 * (the `rail` look: the name over the folder path, two chevrons); the `band` look is the band-button form it had on
 * row 1. The dropdown is portaled to the body, on the popover layer and clamped on screen: the rail clips what
 * overflows it, and the section page beside it would otherwise paint over a 320 px list.
 */

// -- React Imports --
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

// -- Icon Imports --
import { ArrowLeft, Check, ChevronsUpDown, FolderOpen, FolderPlus, Library } from 'lucide-react'

// -- Component Imports --
import { BandMenuTrigger } from '../atoms/BandMenuTrigger'
import { BinderSearchField } from './BinderList/BinderSearchField'
import { HighlightedMatch } from './BinderList/HighlightedMatch'
import { CreateBinderForm } from './CreateBinderForm'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useNativeBinderControls } from '../contexts/NativeBinderContext'
import { useViewportClampedPosition } from '../hooks/useViewportClampedPosition'

// -- Utils Imports --
import { clsx } from '../lib/clsx'
import { selectedIconClassName } from '../lib/selectedRow'
import { ONE_LINE_LEADING } from '../lib/oneLineText'
import { isTauri } from '../lib/platform'
import { shortcutText } from '../lib/shortcuts/shortcutText'
import { filterBinders, stepHighlight } from '../lib/native/binderSearch'
import { binderErrorText } from '../lib/native/binderFlowError'
import { pickFolder } from '../lib/native/pickFolder'
import { peekRestoredTabs } from '../lib/recovery/restoredTabs'
import { binderPathsIgnoreCase } from '../lib/recovery/nativeRecoveryCopies'

// -- Type Imports --
import type { T } from '../lib/i18n'

// #############
// # CONSTANTS #
// #############

// The gap between the trigger and its dropdown (mt-1.5), and the rail look's inset (the trigger is inset 8 px from
// the rail's edge, so the list hangs from the trigger, not from the rail).
const DROPDOWN_GAP_PX   = 6
const RAIL_INSET_PX     = 8

// ###########
// # HELPERS #
// ###########

function tabCountText(count: number, t: T): string {
   if (count === 0) return t.binderNoTabs
   return count === 1 ? t.binderTabCountOne : t.binderTabCount.replace('{count}', String(count))
}

/** How many tabs a Binder brings back when it opens: its kept tab set. */
function keptTabCount(path: string): number {
   return peekRestoredTabs(path, isTauri() && binderPathsIgnoreCase())?.documentIds.length ?? 0
}

// #############
// # COMPONENT #
// #############

interface BinderSwitcherProps {
   /** The open Binder's tab count, for the line saying they stay with it. */
   openTabCount: number
   /** The narrow-window give-way level that turns the trigger into its icon (the name stays its tooltip). */
   folded?:      boolean
   /** `rail` heads the Main menu's rail; `band` is a button of the band's first row. */
   look?:        'band' | 'rail'
   /** Opens the menu on its search field once: the Ctrl+Shift+O pressed on the workspace, where no switcher stands.
    *  The switcher calls `onOpenRequestHandled` when it has. */
   openRequested?:       boolean
   onOpenRequestHandled?: () => void
   /** Manage Binders...: the full list lives in Settings, Binders; the entry is left out where nothing hands this in. */
   onManage?:            () => void
}

export function BinderSwitcher({ openTabCount, folded = false, look = 'band', openRequested = false, onOpenRequestHandled, onManage }: BinderSwitcherProps) {
   const controls = useNativeBinderControls()
   const { t } = useLang()

   const [open, setOpen]               = useState(false)
   const [creating, setCreating]       = useState(false)
   const [query, setQuery]             = useState('')
   const [highlight, setHighlight]     = useState(0)
   const [anchorRect, setAnchorRect]   = useState<DOMRect | null>(null)
   const containerRef = useRef<HTMLDivElement>(null)
   // The latest refresh, for the effect that runs it whenever the menu opens: the host hands a new one each render.
   const refreshRef = useRef<(() => void) | undefined>(undefined)
   useEffect(() => { refreshRef.current = controls?.refreshBinders })

   useEffect(() => {
      if (!open) return
      refreshRef.current?.()
      function handleOutsideMouseDown(event: MouseEvent) {
         const target = event.target as Element
         if (containerRef.current?.contains(target) || target.closest('[data-binder-switcher]') !== null) return
         setOpen(false)
      }
      document.addEventListener('mousedown', handleOutsideMouseDown)
      return () => document.removeEventListener('mousedown', handleOutsideMouseDown)
   }, [open])

   // The list hangs under the trigger; its place is measured when it opens, and the popover clamps it on screen.
   useLayoutEffect(() => {
      if (!open) return
      const rect = containerRef.current?.getBoundingClientRect()
      if (!rect) return
      const inset = look === 'rail' ? RAIL_INSET_PX : 0
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAnchorRect(new DOMRect(rect.left + inset, rect.top, rect.width - inset, rect.height + DROPDOWN_GAP_PX))
   }, [open, look])

   // Ctrl+Shift+O opens the menu on its search field, and closes it again. It waits while a dialog is open.
   const hasControls = controls !== null
   useEffect(() => {
      if (!hasControls) return
      function handleKeyDown(event: globalThis.KeyboardEvent) {
         if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey || event.key.toLowerCase() !== 'o') return
         event.preventDefault()
         if (document.querySelector('[aria-modal="true"]') !== null) return
         setOpen(wasOpen => !wasOpen)
         setCreating(false)
         setQuery('')
         setHighlight(0)
      }
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
   }, [hasControls])

   useEffect(() => {
      if (!openRequested || !hasControls) return
      /* eslint-disable react-hooks/set-state-in-effect */
      setOpen(true)
      setCreating(false)
      setQuery('')
      setHighlight(0)
      /* eslint-enable react-hooks/set-state-in-effect */
      onOpenRequestHandled?.()
   }, [openRequested, hasControls, onOpenRequestHandled])

   // No provider off native (web): nothing to render. After the hooks, so hook order stays stable.
   if (controls === null) return null

   const others = filterBinders(
      controls.known.filter(entry => entry.path !== controls.activePath && !controls.missingPaths.includes(entry.path)),
      query,
   )
   const highlightIndex = Math.min(highlight, others.length - 1)
   const error = controls.error === null ? null : binderErrorText(controls.error, t)

   function toggleMenu() {
      setOpen(wasOpen => !wasOpen)
      setCreating(false)
      setQuery('')
      setHighlight(0)
   }

   function closeMenu() {
      setOpen(false)
      setCreating(false)
      setQuery('')
   }

   function handleSwitch(path: string) {
      if (controls === null || controls.busy) return
      void controls.switchBinder(path)
      closeMenu()
   }

   function handleSearchKey(event: KeyboardEvent<HTMLInputElement>) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
         event.preventDefault()
         setHighlight(stepHighlight(highlightIndex, others.length, event.key === 'ArrowDown' ? 1 : -1))
         return
      }
      if (event.key === 'Enter' && highlightIndex >= 0) {
         event.preventDefault()
         handleSwitch(others[highlightIndex].path)
         return
      }
      if (event.key === 'Escape') {
         event.preventDefault()
         closeMenu()
      }
   }

   const switchTitle = `${controls.activeName}. ${t.binderMenuSwitch}`
   return (
      <div ref={containerRef} className={look === 'rail' ? 'relative' : 'relative shrink-0'}>
         {look === 'rail' ? (
            <button
               type="button"
               data-rail-binder=""
               onClick={toggleMenu}
               title={switchTitle}
               aria-label={folded ? controls.activeName : undefined}
               aria-haspopup="true"
               aria-expanded={open}
               className={clsx(
                  'mx-2 mt-2 mb-1.5 flex items-center gap-[9px] rounded-lg py-[7px] text-left cursor-pointer transition-colors hover:bg-hover',
                  folded ? 'w-10 justify-center px-0' : 'w-[calc(100%-1rem)] px-2',
                  open && 'bg-hover',
               )}
            >
               <Library size={18} className="shrink-0 text-muted" />
               {!folded && (
                  <>
                     <span className="flex min-w-0 flex-1 flex-col">
                        <span className={`truncate text-[13px] ${ONE_LINE_LEADING} font-semibold text-text`}>{controls.activeName}</span>
                        <span className={`truncate font-mono text-[10.5px] ${ONE_LINE_LEADING} text-muted`}>{controls.activePath}</span>
                     </span>
                     <ChevronsUpDown size={14} className="shrink-0 text-muted" />
                  </>
               )}
            </button>
         ) : (
            <BandMenuTrigger
               open={open}
               onClick={toggleMenu}
               title={switchTitle}
               icon={<Library size={16} />}
               label={controls.activeName}
               folded={folded}
               keepIcon
            />
         )}

         {open && anchorRect !== null && (
            <SwitcherPopover anchorRect={anchorRect}>
               {creating ? (
                  // ==== Create view ====
                  <div className="flex flex-col gap-2 p-3">
                     <button
                        type="button"
                        onClick={() => setCreating(false)}
                        className="flex items-center gap-1 self-start text-xs text-muted hover:text-text cursor-pointer"
                     >
                        <ArrowLeft size={12} /> {t.binderMenuCancel}
                     </button>
                     <CreateBinderForm busy={controls.busy} pickFolder={pickFolder} onCreate={(name, parent) => void controls.createBinder(name, parent)} autoFocus />
                     {error !== null && <p role="alert" className="text-[11px] text-red">{error}</p>}
                  </div>
               ) : (
                  // ==== List view ====
                  <>
                     <div className="px-2 pb-1.5 pt-2">
                        <BinderSearchField
                           value={query}
                           onChange={value => { setQuery(value); setHighlight(0) }}
                           onKeyDown={handleSearchKey}
                           placeholder={t.binderSearchSwitch}
                           shortcut={shortcutText('switchBinder', t)}
                           autoFocus
                        />
                     </div>

                     <MenuHeader label={t.binderMenuCurrent} />
                     <div className="flex items-center gap-2.5 bg-selected px-3 py-1.5" data-switcher-current="">
                        <Library size={15} className={`shrink-0 ${selectedIconClassName(true, 'text-muted')}`} />
                        <div className="flex min-w-0 flex-1 flex-col">
                           <span className="truncate text-[13px] font-semibold text-text">{controls.activeName}</span>
                           <span className="truncate font-mono text-[11px] text-muted" title={controls.activePath}>{controls.activePath}</span>
                        </div>
                        <Check size={14} className="shrink-0 text-accent-text" />
                     </div>
                     {openTabCount > 0 && (
                        <p className="pb-2 pl-[35px] pr-3 text-[11.5px] leading-snug text-muted" data-switcher-keep="">
                           {openTabCount === 1 ? t.binderTabsStayOne : t.binderTabsStay.replace('{count}', String(openTabCount))}
                        </p>
                     )}

                     {(others.length > 0 || query.trim() !== '') && (
                        <>
                           <MenuHeader label={t.binderMenuOthers} />
                           <div className="max-h-72 overflow-y-auto">
                              {others.length === 0 && (
                                 <p className="px-3 py-1.5 text-[12px] text-muted">{t.welcomeNoMatch.replace('{query}', query.trim())}</p>
                              )}
                              {others.map((entry, index) => (
                                 <button
                                    key={entry.path}
                                    type="button"
                                    data-switcher-row={entry.path}
                                    onClick={() => handleSwitch(entry.path)}
                                    onMouseEnter={() => setHighlight(index)}
                                    disabled={controls.busy}
                                    className={clsx(
                                       'flex w-full items-center gap-2.5 px-3 py-1.5 text-left cursor-pointer disabled:opacity-40',
                                       index === highlightIndex && 'bg-hover',
                                    )}
                                 >
                                    <Library size={15} className="shrink-0 text-muted" />
                                    <span className="flex min-w-0 flex-1 flex-col">
                                       <span className="truncate text-[13px] text-text"><HighlightedMatch text={entry.name} query={query} /></span>
                                       <span className="truncate font-mono text-[11px] text-muted" title={entry.path}>{entry.path}</span>
                                    </span>
                                    <span className="shrink-0 text-[11px] text-muted">{tabCountText(keptTabCount(entry.path), t)}</span>
                                 </button>
                              ))}
                           </div>
                        </>
                     )}

                     <MenuSeparator />
                     <MenuItem icon={<FolderPlus size={13} />} label={t.binderMenuCreate} onClick={() => setCreating(true)} disabled={controls.busy} />
                     <MenuItem icon={<FolderOpen size={13} />} label={t.binderMenuOpen} onClick={() => void controls.openBinder()} disabled={controls.busy} />
                     {onManage !== undefined && (
                        <MenuItem icon={<Library size={13} />} label={t.binderManage} onClick={() => { closeMenu(); onManage() }} />
                     )}

                     {error !== null && <p role="alert" className="px-3 py-2 text-[11px] text-red">{error}</p>}
                  </>
               )}
            </SwitcherPopover>
         )}
      </div>
   )
}

// ###########
// # POPOVER #
// ###########

/** The dropdown's shell: portaled to the body, fixed on the popover layer (z-[9999], like the app's menus) and
 *  clamped to the window by the shared hook, so neither the rail's clip nor the page beside it can cover it. */
function SwitcherPopover({ anchorRect, children }: { anchorRect: DOMRect; children: ReactNode }) {
   const { ref, top, left } = useViewportClampedPosition<HTMLDivElement>({ type: 'rect', rect: anchorRect })
   return createPortal(
      <div
         ref={ref}
         data-binder-switcher=""
         className="fixed z-[9999] w-80 rounded-lg border border-border bg-raised shadow-xl overflow-hidden"
         style={{ top, left, animation: 'menu-in 120ms ease-out both', transformOrigin: '0% 0%' }}
      >
         {children}
      </div>,
      document.body,
   )
}

// ##################################
// # SHARED PRIMITIVES (FILE-LOCAL) #
// ##################################

interface MenuItemProps {
   icon:     React.ReactNode
   label:    string
   onClick:  () => void
   disabled?: boolean
}

function MenuItem({ icon, label, onClick, disabled }: MenuItemProps) {
   return (
      <button
         onClick={onClick}
         disabled={disabled}
         className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left
            transition-colors cursor-pointer hover:bg-hover text-text
            disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
      >
         <span className="text-muted">{icon}</span>
         <span className="flex-1">{label}</span>
      </button>
   )
}

function MenuHeader({ label }: { label: string }) {
   return <div className="px-3 pt-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">{label}</div>
}

function MenuSeparator() {
   return <div className="h-px bg-border my-1 mx-2" />
}
