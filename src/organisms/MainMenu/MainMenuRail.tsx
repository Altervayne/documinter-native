/*
 * The Main menu's rail: the Binder switcher at its head, the places of the open Binder (Home, Binder, Templates,
 * Settings), a rule, then what needs attention (the Error log with its red count of failures not yet seen, the
 * Recovery copies with the copies waiting), and About with the version at the foot. 240 px; at the narrow window it
 * folds to a 56 px column of icons, the names kept as tooltips. Settings stands disabled until its page exists.
 * A section added later (Schemas is planned) is one more RailItem in the places group, above the rule.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Library Imports --
import { History, House, Info, LayoutTemplate, Library, ScrollText, Settings } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useNativeBinderControls } from '../../contexts/NativeBinderContext'
import { useRecovery } from '../../contexts/RecoveryContext'

// -- Hook Imports --
import { useErrorAttention } from '../../hooks/useErrorAttention'
import { useNarrowWindow } from '../../hooks/useNarrowWindow'

// -- Molecule Imports --
import { BinderSwitcher } from '../../molecules/BinderSwitcher'

// -- Utils Imports --
import { APP_VERSION } from '../../lib/appVersion'
import { clsx } from '../../lib/clsx'

// -- Type Imports --
import type { MainMenuSection } from '../../lib/appView'

// #########
// # TYPES #
// #########

interface MainMenuRailProps {
   section:  MainMenuSection
   onSelect: (section: MainMenuSection) => void
   /** The open Binder's tab count, for the switcher's line saying they stay with it. */
   tabCount: number
   /** A Ctrl+Shift+O pressed on the workspace, waiting for the switcher to open. */
   switcherRequested:       boolean
   onSwitcherRequestHandled: () => void
}

// #############
// # ITEM      #
// #############

interface RailItemProps {
   section:   MainMenuSection
   current:   MainMenuSection
   label:     string
   icon:      ReactNode
   folded:    boolean
   onSelect:  (section: MainMenuSection) => void
   /** A count at the end of the row; red for what needs attention. Absent or zero draws none. */
   count?:    number
   countTone?: 'red' | 'plain'
   /** Disabled with the Later tag: the page does not exist yet. */
   later?:    string
}

function RailItem({ section, current, label, icon, folded, onSelect, count = 0, countTone = 'plain', later }: RailItemProps) {
   const on = section === current
   return (
      <button
         type="button"
         data-rail-section={section}
         title={label}
         aria-label={folded ? label : undefined}
         aria-current={on ? 'page' : undefined}
         disabled={later !== undefined}
         onClick={() => onSelect(section)}
         className={clsx(
            'mx-2 my-px flex h-[34px] items-center gap-2.5 rounded-[7px] text-left text-[13px] leading-none whitespace-nowrap cursor-pointer transition-colors',
            folded ? 'justify-center px-0' : 'px-2.5',
            on ? 'bg-hover font-semibold text-text' : 'font-medium text-text enabled:hover:bg-hover',
            later !== undefined && 'cursor-default text-faint',
         )}
      >
         <span className={clsx('flex shrink-0', on ? 'text-accent-fill' : later !== undefined ? 'text-faint' : 'text-muted')}>{icon}</span>
         {!folded && <span className="min-w-0 truncate">{label}</span>}
         {!folded && count > 0 && (
            <span
               data-rail-count={section}
               className={clsx(
                  'ml-auto grid h-[18px] min-w-5 place-items-center rounded-full px-1.5 text-[11px] leading-none font-semibold',
                  countTone === 'red' ? 'bg-red/16 text-red' : on ? 'bg-border text-muted' : 'bg-hover text-muted',
               )}
            >
               {count}
            </span>
         )}
         {!folded && later !== undefined && (
            <span className="ml-auto rounded border border-border px-1.5 py-[3px] text-[10.5px] leading-none font-medium text-muted">{later}</span>
         )}
      </button>
   )
}

// #############
// # COMPONENT #
// #############

export function MainMenuRail({ section, onSelect, tabCount, switcherRequested, onSwitcherRequestHandled }: MainMenuRailProps) {
   const { t } = useLang()
   const folded = useNarrowWindow()
   const native = useNativeBinderControls() !== null
   const unseenErrors = useErrorAttention().unseen
   const recoveryCount = useRecovery()?.copyCount ?? 0
   const item = { current: section, folded, onSelect }

   return (
      <nav
         data-main-menu-rail=""
         data-folded={folded ? '' : undefined}
         aria-label={t.mainMenu}
         className={clsx('flex shrink-0 flex-col overflow-y-auto border-r border-border bg-frame', folded ? 'w-14' : 'w-60')}
      >
         <BinderSwitcher
            look="rail"
            openTabCount={tabCount}
            folded={folded}
            openRequested={switcherRequested}
            onOpenRequestHandled={onSwitcherRequestHandled}
         />
         {native && <div className="mx-3 my-1.5 h-px bg-border" />}

         <RailItem {...item} section="home" label={t.home} icon={<House size={16} />} />
         <RailItem {...item} section="binder" label={t.areaBinder} icon={<Library size={16} />} />
         <RailItem {...item} section="templates" label={t.binderTemplates} icon={<LayoutTemplate size={16} />} />
         <RailItem {...item} section="settings" label={t.settings} icon={<Settings size={16} />} later={t.later} />

         <div className="mx-3 my-1.5 h-px bg-border" />

         <RailItem {...item} section="errorLog" label={t.logTitle} icon={<ScrollText size={16} />} count={unseenErrors} countTone="red" />
         <RailItem {...item} section="recovery" label={t.recoveryWindowTitle} icon={<History size={16} />} count={recoveryCount} />

         <div className="mt-auto flex items-center gap-2 border-t border-border px-3 pt-2.5 pb-3 text-[11.5px] text-muted">
            <button
               type="button"
               data-rail-section="about"
               title={t.aboutFoot}
               aria-label={folded ? t.aboutFoot : undefined}
               aria-current={section === 'about' ? 'page' : undefined}
               onClick={() => onSelect('about')}
               className={clsx(
                  '-mx-1.5 -my-1 inline-flex items-center gap-1.5 rounded-[5px] px-1.5 py-1 cursor-pointer hover:bg-hover hover:text-text',
                  folded && 'mx-auto',
                  section === 'about' && 'font-semibold text-text',
               )}
            >
               <Info size={14} />
               {!folded && <span>{t.aboutFoot}</span>}
            </button>
            {!folded && <span className="ml-auto font-mono">{APP_VERSION}</span>}
         </div>
      </nav>
   )
}
