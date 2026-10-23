// -- Icon Imports --
import { Database, Pencil } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { selectedIconClassName, selectedRowClassName } from '../../lib/selectedRow'

// -- Type Imports --
import type { MouseEvent } from 'react'

interface SampleRowProps {
   name:        string
   /** "18 items", or '' when the fields have no array. */
   countText:   string
   isActive:    boolean
   missing:     number
   /** Values of the wrong form and Image values naming no sample image. */
   problems:    number
   /** The tree warnings: items nested too deep, a total that is not its sub-items' sum. */
   warnings:    number
   onShow:      () => void
   onOpen:      () => void
   onContextMenu: (event: MouseEvent<HTMLDivElement>) => void
}

/** One sample set of the Data panel: a click shows it on the page, a double-click or the pencil opens it. */
export function SampleRow({ name, countText, isActive, missing, problems, warnings, onShow, onOpen, onContextMenu }: SampleRowProps) {
   const { t } = useLang()
   return (
      <div
         role="button"
         tabIndex={0}
         onClick={onShow}
         onDoubleClick={onOpen}
         onContextMenu={onContextMenu}
         onKeyDown={event => { if (event.key === 'Enter') onShow() }}
         className={`group flex h-7 cursor-pointer select-none items-center gap-1.5 rounded-md px-1 text-xs transition-colors ${
            isActive ? '' : 'text-muted hover:text-text'
         } ${selectedRowClassName(isActive)}`}
      >
         <Database size={13} className={`shrink-0 ${selectedIconClassName(isActive, 'text-faint')}`} />
         <span className="min-w-0 flex-1 truncate text-text">{name}</span>
         <span className="shrink-0 text-muted">{countText}</span>
         {isActive && (
            <span className="shrink-0 rounded bg-control px-[5px] py-px font-mono text-[0.6rem] font-semibold leading-[1.4] text-muted">{t.typstDataShown}</span>
         )}
         {missing > 0 && (
            <span className="shrink-0 rounded bg-yellow/14 px-[5px] py-px font-mono text-[0.6rem] font-semibold leading-[1.4] text-yellow">
               {missing === 1 ? t.typstDataMissingOne : t.typstDataMissingMany.replace('{count}', String(missing))}
            </span>
         )}
         {warnings > 0 && (
            <span data-sample-warnings className="shrink-0 rounded bg-yellow/14 px-[5px] py-px font-mono text-[0.6rem] font-semibold leading-[1.4] text-yellow">
               {warnings === 1 ? t.typstTreeWarningsOne : t.typstTreeWarningsMany.replace('{count}', String(warnings))}
            </span>
         )}
         {problems > 0 && (
            <span data-sample-problems className="shrink-0 rounded bg-red/12 px-[5px] py-px font-mono text-[0.6rem] font-semibold leading-[1.4] text-red">
               {problems === 1 ? t.typstDataProblemsOne : t.typstDataProblemsMany.replace('{count}', String(problems))}
            </span>
         )}
         <button
            type="button"
            title={t.typstDataEditSamples}
            aria-label={t.typstDataEditSamples}
            onClick={event => { event.stopPropagation(); onOpen() }}
            className="hidden shrink-0 cursor-pointer rounded p-[3px] text-muted hover:text-text group-hover:flex"
         >
            <Pencil size={12} />
         </button>
      </div>
   )
}
