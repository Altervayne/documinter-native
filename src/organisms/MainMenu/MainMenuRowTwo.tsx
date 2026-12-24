// -- React Imports --
import type { ReactNode } from 'react'

// -- Library Imports --
import { ArrowLeft, FileX, History, House, Info, LayoutTemplate, Library, ScrollText, Settings, TableProperties } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Hook Imports --
import { useNarrowWindow } from '../../hooks/useNarrowWindow'

// -- Atom Imports --
import { CountDigits } from '../../atoms/CountDigits'

// -- Utils Imports --
import { clsx } from '../../lib/clsx'
import { ONE_LINE_LEADING } from '../../lib/oneLineText'

// -- Type Imports --
import type { MainMenuSection } from '../../lib/appView'
import type { T } from '../../lib/i18n'

// #########
// # PROPS #
// #########

export interface MainMenuBack {
   /** The title of the tab Back returns to, named in the tooltip. */
   tabTitle: string
   tabCount: number
   onBack:   () => void
}

interface MainMenuRowTwoProps {
   section: MainMenuSection
   /** Null with nothing open: there is nothing to go back to. */
   back:    MainMenuBack | null
   /** The section's verbs at the right end of the row (MainMenuActions draws them, with their own wrapper). */
   actions?: ReactNode
}

// ############
// # SECTIONS #
// ############

const SECTION_ICONS: Record<MainMenuSection, ReactNode> = {
   home:      <House size={15} />,
   binder:    <Library size={15} />,
   templates: <LayoutTemplate size={15} />,
   schemas:   <TableProperties size={15} />,
   settings:  <Settings size={15} />,
   errorLog:  <ScrollText size={15} />,
   recovery:  <History size={15} />,
   about:     <Info size={15} />,
}

function sectionLabel(section: MainMenuSection, t: T): string {
   switch (section) {
      case 'home':      return t.home
      case 'binder':    return t.areaBinder
      case 'templates': return t.binderTemplates
      case 'schemas':   return t.schemas
      case 'settings':  return t.settings
      case 'errorLog':  return t.logTitle
      case 'recovery':  return t.recoveryWindowTitle
      case 'about':     return t.menuAbout
   }
}

// #############
// # COMPONENT #
// #############

/** Row 2 of the band on the Main menu: the way back to the documents in a cell as wide as the rail, then the section
 *  as a tab joined to its page, then the section's verbs. With nothing open, the quiet "No document open" stands
 *  where Back would be. At the narrow window the cell is as wide as the folded rail and Back is its arrow. */
export function MainMenuRowTwo({ section, back, actions = null }: MainMenuRowTwoProps) {
   const { t } = useLang()
   const folded = useNarrowWindow()
   return (
      <>
         <div data-tauri-drag-region className={clsx('shrink-0 self-stretch flex items-center px-2', folded ? 'w-14' : 'w-60')}>
            {back === null ? (
               <span
                  data-main-menu-no-document=""
                  title={t.startNoDocument}
                  className={clsx('flex min-w-0 items-center gap-2 px-2.5 text-[12.5px] text-band-muted whitespace-nowrap select-none', ONE_LINE_LEADING)}
               >
                  <FileX size={15} className="shrink-0" />
                  {!folded && t.startNoDocument}
               </span>
            ) : (
               <button
                  type="button"
                  data-main-menu-back=""
                  onClick={back.onBack}
                  title={t.backTitle.replace('{title}', back.tabTitle)}
                  aria-label={folded ? t.backToDocuments : undefined}
                  className={clsx(
                     'h-7 min-w-0 inline-flex items-center rounded-md border-0 bg-band-text/16 hover:bg-band-text/26 text-band-text text-[13px] font-semibold whitespace-nowrap cursor-pointer transition-colors duration-120',
                     ONE_LINE_LEADING,
                     folded ? 'w-7 justify-center' : 'gap-2 pl-2.5 pr-1.5',
                  )}
               >
                  <ArrowLeft size={16} className="shrink-0" />
                  {!folded && <span className="truncate">{t.backToDocuments}</span>}
                  {!folded && (
                     <span className="shrink-0 min-w-4.5 h-4.5 px-1.25 rounded-full inline-grid place-items-center bg-band-text/22 text-[11.5px] leading-none font-semibold">
                        <CountDigits value={back.tabCount} fontSize={11.5} />
                     </span>
                  )}
               </button>
            )}
         </div>
         <div data-main-menu-section={section} className={clsx('shrink-0 h-8 ml-2 flex items-center gap-2 pl-3 pr-3.5 rounded-t-md bg-tab-active text-text text-[13px] font-semibold whitespace-nowrap select-none', ONE_LINE_LEADING)}>
            <span className="flex text-muted">{SECTION_ICONS[section]}</span>
            {sectionLabel(section, t)}
         </div>
         <div data-tauri-drag-region className="flex-1 min-w-6 self-stretch" />
         {actions}
      </>
   )
}
