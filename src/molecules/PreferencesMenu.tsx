import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Palette, Settings } from 'lucide-react'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { BandMenuTrigger } from '../atoms/BandMenuTrigger'
import {
   readBinderLaunch, readLaunchTabs, writeBinderLaunch, writeLaunchTabs, type BinderLaunch, type LaunchTabs,
} from '../lib/appSettings'
import { LENGTH_UNITS, lengthFormat, unitName, unitSymbol, type LengthUnit } from '../lib/lengthUnits'
import { openAppColors } from '../lib/palette'
import { useLengthUnit } from '../contexts/LengthUnitContext'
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
   /** The narrow-window give-way level that turns the trigger into its icon. */
   folded?:       boolean
}

// #############
// # COMPONENT #
// #############

/**
 * The Preferences menu: app-wide settings only, the chrome light/dark theme (html[data-theme]), the UI
 * language, the unit lengths show in, App colors... (the palette window, Mono included), what the app opens on at launch (native only) and
 * what a Binder opens with. Per-document appearance lives in the Document menu, deliberately separate.
 */
export function PreferencesMenu({ theme, onToggleTheme, lang, onLangChange, t, folded = false }: PreferencesMenuProps) {
   const [open, setOpen]            = useState(false)
   const [alignRight, setAlignRight] = useState(false)
   const [launchTabs, setLaunchTabs] = useState(readLaunchTabs)
   const [binderLaunch, setBinderLaunch] = useState(readBinderLaunch)
   const isNative = useNativeBinderControls() !== null
   const lengthUnit = useLengthUnit()
   const unitFormat = lengthFormat(lengthUnit.unit, t)
   const containerRef               = useRef<HTMLDivElement>(null)

   useEffect(() => {
      if (!open) return
      function handleOutsideMouseDown(event: MouseEvent) {
         if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
      }
      // Esc closes the menu first; only a second one leaves the Main menu.
      function handleEscape(event: KeyboardEvent) {
         if (event.key === 'Escape') setOpen(false)
      }
      document.addEventListener('mousedown', handleOutsideMouseDown)
      document.addEventListener('keydown', handleEscape)
      return () => {
         document.removeEventListener('mousedown', handleOutsideMouseDown)
         document.removeEventListener('keydown', handleEscape)
      }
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

   function handleOpenAppColors() {
      setOpen(false)
      openAppColors()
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
         <BandMenuTrigger open={open} onClick={toggleMenu} icon={<Settings size={16} />} folded={folded} label={t.menuPreferences} />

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

               {/* Display only: every length keeps its stored value whatever the unit. */}
               <div className="flex flex-col gap-1.5 px-3 py-1.5" data-length-unit="">
                  <span className="text-xs text-muted">{t.typstUnits}</span>
                  <SegmentedIconToggle<LengthUnit>
                     ariaLabel={t.typstUnits}
                     value={lengthUnit.unit}
                     onChange={lengthUnit.setUnit}
                     options={LENGTH_UNITS.map(unit => ({ value: unit, label: unitSymbol(unit, unitFormat), title: unitName(unit, t) }))}
                  />
                  <span className="text-[11px] leading-snug text-muted">{t.typstUnitsHint}</span>
               </div>

               <div className="h-px bg-border my-1.5 mx-2" />

               {/* The app palette, Mono included, in its own floating window: the app behind it is the preview. */}
               <button
                  type="button"
                  onClick={handleOpenAppColors}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left transition-colors cursor-pointer hover:bg-border/50 text-text"
                  data-open-app-colors=""
               >
                  <span className="text-muted"><Palette size={13} /></span>
                  <span className="flex-1">{t.appColors}</span>
               </button>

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
