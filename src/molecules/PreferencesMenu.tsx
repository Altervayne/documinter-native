import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Settings } from 'lucide-react'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { BandMenuTrigger } from '../atoms/BandMenuTrigger'
import {
   applyBandMode, readBandMode, readBinderLaunch, readLaunchTabs, writeBandMode, writeBinderLaunch, writeLaunchTabs,
   type BandMode, type BinderLaunch, type LaunchTabs,
} from '../lib/appSettings'
import { useNativeBinderControls } from '../contexts/NativeBinderContext'
import type { Lang, T } from '../lib/i18n'

// #############
// # CONSTANTS #
// #############

// In-flow `absolute` dropdown, not portaled. These size the right-edge guard below to the
// dropdown's own `w-[300px]` Tailwind class.
const DROPDOWN_WIDTH = 300
const EDGE_MARGIN     = 8

// #########
// # TYPES #
// #########

interface PreferencesMenuProps {
   /** The app/chrome theme (html[data-theme]), distinct from the per-document theme. */
   theme:         'light' | 'dark'
   onToggleTheme: () => void
   lang:          Lang
   onLangChange:  (language: Lang) => void
   t: T
}

// #############
// # COMPONENT #
// #############

/**
 * The Preferences menu: app-wide settings only, the chrome light/dark theme (html[data-theme]), the UI
 * language, whether the band (title bar, tab strip, window headers) takes its color or Mono, what the app opens on
 * at launch (native only) and what a Binder opens with. Per-document appearance lives in the Document menu, deliberately
 * separate.
 */
export function PreferencesMenu({ theme, onToggleTheme, lang, onLangChange, t }: PreferencesMenuProps) {
   const [open, setOpen]            = useState(false)
   const [alignRight, setAlignRight] = useState(false)
   const [launchTabs, setLaunchTabs] = useState(readLaunchTabs)
   const [bandMode, setBandMode]     = useState(readBandMode)
   const [binderLaunch, setBinderLaunch] = useState(readBinderLaunch)
   const isNative = useNativeBinderControls() !== null
   const containerRef               = useRef<HTMLDivElement>(null)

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
      if (containerRect) setAlignRight(containerRect.left + DROPDOWN_WIDTH > window.innerWidth - EDGE_MARGIN)
   }, [open])

   // The Binder list sets the launch choice too, so it is read again each time the menu opens.
   function toggleMenu() {
      if (!open) setBinderLaunch(readBinderLaunch())
      setOpen(!open)
   }

   function handleAppThemeClick(targetTheme: 'light' | 'dark') {
      if (theme !== targetTheme) onToggleTheme()
   }

   function handleBandModeChange(value: BandMode) {
      setBandMode(value)
      writeBandMode(value)
      applyBandMode(value)
   }

   function handleBinderLaunchChange(value: BinderLaunch) {
      setBinderLaunch(value)
      writeBinderLaunch(value)
   }

   function handleLaunchTabsChange(value: LaunchTabs) {
      setLaunchTabs(value)
      writeLaunchTabs(value)
   }

   return (
      <div ref={containerRef} className="relative">
         <BandMenuTrigger open={open} onClick={toggleMenu} icon={<Settings size={14} />} label={t.menuPreferences} />

         {open && (
            <div className={`absolute top-full mt-1.5 w-[300px] rounded-lg border border-border bg-raised shadow-xl z-200 overflow-hidden py-2 ${alignRight ? 'right-0 left-auto' : 'left-0'}`} style={{ animation: 'menu-in 120ms ease-out both', transformOrigin: alignRight ? '100% 0%' : '0% 0%' }}>

               {/* App theme (chrome), not the document theme. */}
               <ToggleRow
                  label={t.appLabel}
                  options={[
                     { value: 'light', label: t.light },
                     { value: 'dark',  label: t.dark  },
                  ]}
                  active={theme}
                  onChange={(value) => handleAppThemeClick(value as 'light' | 'dark')}
               />

               <ToggleRow
                  label={t.language}
                  options={[
                     { value: 'en', label: 'EN' },
                     { value: 'fr', label: 'FR' },
                  ]}
                  active={lang}
                  onChange={(value) => onLangChange(value as Lang)}
                  monoButtons
               />

               {/* The band in the accent's deep shade, or Mono. Applied at once to html[data-band]. */}
               <div className="flex flex-col gap-1.5 px-3 py-1.5" data-band-mode="">
                  <span className="text-xs text-muted">{t.paletteBandMode}</span>
                  <SegmentedIconToggle<BandMode>
                     ariaLabel={t.paletteBandMode}
                     value={bandMode}
                     onChange={handleBandModeChange}
                     options={[
                        { value: 'color', label: t.paletteBandColor },
                        { value: 'mono',  label: t.paletteBandMono },
                     ]}
                  />
                  <span className="text-[11px] leading-4 text-muted">{t.paletteBandHint}</span>
               </div>

               <div className="h-px bg-border my-1.5 mx-2" />

               {/* What the app opens on at launch; a launched `.mint` still opens its own Binder. */}
               {isNative && (
                  <div className="flex flex-col gap-1.5 px-3 py-1.5" data-binder-launch="">
                     <span className="text-xs text-muted">{t.launchBinder}</span>
                     <SegmentedIconToggle<BinderLaunch>
                        ariaLabel={t.launchBinder}
                        value={binderLaunch}
                        onChange={handleBinderLaunchChange}
                        options={[
                           { value: 'last', label: t.launchLastBinder },
                           { value: 'list', label: t.launchBinderList },
                        ]}
                     />
                  </div>
               )}

               {/* What a Binder opens with, at launch and on a switch. */}
               <div className="flex flex-col gap-1.5 px-3 py-1.5" data-launch-tabs="">
                  <span className="text-xs text-muted">{t.launchTabs}</span>
                  <SegmentedIconToggle<LaunchTabs>
                     ariaLabel={t.launchTabs}
                     value={launchTabs}
                     onChange={handleLaunchTabsChange}
                     options={[
                        { value: 'restore', label: t.launchRestore },
                        { value: 'none',    label: t.launchNone },
                        { value: 'new',     label: t.launchNew },
                     ]}
                  />
               </div>
            </div>
         )}
      </div>
   )
}

// #################################
// # SHARED PRIMITIVE (FILE-LOCAL) #
// #################################

interface ToggleOption {
   value: string
   label: string
}

interface ToggleRowProps {
   label:        string
   options:      ToggleOption[]
   active:       string
   onChange:     (value: string) => void
   monoButtons?: boolean
}

function ToggleRow({ label, options, active, onChange, monoButtons }: ToggleRowProps) {
   return (
      <div className="flex items-center justify-between px-3 py-1.5">
         <span className="text-xs text-muted">{label}</span>
         <div className="flex gap-1">
            {options.map(option => (
               <button
                  key={option.value}
                  onClick={() => onChange(option.value)}
                  className={`px-2 py-0.5 rounded text-xs border transition-colors cursor-pointer
                     ${monoButtons ? 'font-mono font-semibold uppercase' : 'font-medium capitalize'}
                     ${active === option.value
                        ? 'bg-raised border-accent-fill text-text'
                        : 'border-border text-muted hover:text-text'
                     }`}
               >
                  {option.label}
               </button>
            ))}
         </div>
      </div>
   )
}
