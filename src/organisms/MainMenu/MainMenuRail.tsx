/*
 * The Main menu's rail: the Binder switcher at its head, the places of the open Binder (Home, Binder, Templates,
 * Schemas, Settings), a rule, then what needs attention (the Error log with its red count of failures not yet seen,
 * the Recovery copies with the copies waiting), and About with the version at the foot. 240 px; at the narrow window
 * it folds to a 56 px column of icons, the names kept as tooltips.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Library Imports --
import { History, House, Info, LayoutTemplate, Library, ScrollText, Settings, TableProperties } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useNativeBinderControls } from '../../contexts/NativeBinderContext'
import { useRecovery } from '../../contexts/RecoveryContext'

// -- Hook Imports --
import { useErrorAttention } from '../../hooks/useErrorAttention'
import { useNarrowWindow } from '../../hooks/useNarrowWindow'

// -- Atom Imports --
import { CountDigits } from '../../atoms/CountDigits'

// -- Molecule Imports --
import { BinderSwitcher } from '../../molecules/BinderSwitcher'

// -- Utils Imports --
import { APP_VERSION } from '../../lib/appVersion'
import { clsx } from '../../lib/clsx'
import { selectedIconClassName, selectedRowClassName } from '../../lib/selectedRow'
import { ONE_LINE_LEADING } from '../../lib/oneLineText'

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
   /** The switcher's Manage Binders...: App opens Settings on its Binders category. */
   onManageBinders:         () => void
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
}

function RailItem({ section, current, label, icon, folded, onSelect, count = 0, countTone = 'plain' }: RailItemProps) {
   const on = section === current
   return (
      <button
         type="button"
         data-rail-section={section}
         title={label}
         aria-label={folded ? label : undefined}
         aria-current={on ? 'page' : undefined}
         onClick={() => onSelect(section)}
         className={clsx(
            'mx-2 my-px flex h-[34px] items-center gap-2.5 rounded-[7px] text-left text-[13px] whitespace-nowrap cursor-pointer transition-colors',
            ONE_LINE_LEADING,
            folded ? 'justify-center px-0' : 'px-2.5',
            on ? undefined : 'font-medium text-text',
            selectedRowClassName(on, { bar: true }),
         )}
      >
         <span className={clsx('flex shrink-0', selectedIconClassName(on, 'text-muted'))}>{icon}</span>
         {!folded && <span className="min-w-0 truncate">{label}</span>}
         {!folded && count > 0 && (
            <span
               data-rail-count={section}
               className={clsx(
                  'ml-auto grid h-[18px] min-w-5 place-items-center rounded-full px-1.5 text-[11px] leading-none font-semibold',
                  countTone === 'red' ? 'bg-red/8 text-red' : on ? 'bg-border text-muted' : 'bg-hover text-muted',
               )}
            >
               <CountDigits value={count} fontSize={11} />
            </span>
         )}
      </button>
   )
}

// #############
// # COMPONENT #
// #############

export function MainMenuRail({ section, onSelect, tabCount, switcherRequested, onSwitcherRequestHandled, onManageBinders }: MainMenuRailProps) {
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
            onManage={onManageBinders}
         />
         {native && <div className="mx-3 my-1.5 h-px bg-border" />}

         <RailItem {...item} section="home" label={t.home} icon={<House size={16} />} />
         <RailItem {...item} section="binder" label={t.areaBinder} icon={<Library size={16} />} />
         <RailItem {...item} section="templates" label={t.binderTemplates} icon={<LayoutTemplate size={16} />} />
         <RailItem {...item} section="schemas" label={t.schemas} icon={<TableProperties size={16} />} />
         <RailItem {...item} section="settings" label={t.settings} icon={<Settings size={16} />} />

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
            {!folded && <span className="ml-auto whitespace-nowrap font-mono">{APP_VERSION}</span>}
         </div>
      </nav>
   )
}
