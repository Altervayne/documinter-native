/*
 * The pieces every Settings category is built from: a rounded group of rows (an optional small-caps title over it),
 * a row (a label with an optional hint, and its control at the right, or under it), and the filter a search puts on
 * them (the filter itself is settingsFilter). With a filter the categories draw only the rows that matched, without
 * their group titles, and the row marks the part of its label the search found.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Utils Imports --
import { clsx } from '../../../lib/clsx'
import type { SettingsFilter } from './settingsFilter'
import { settingsMatchRange, type SettingsRowId } from './settingsIndex'

// ###########
// # GROUP   #
// ###########

interface SettingsGroupProps {
   /** The small-caps title; left out while a search filters the rows. */
   title?:     string
   /** A muted line beside the title. */
   titleHint?: string
   /** Keeps the title while a search filters the rows, for a group whose name says where its rows apply. */
   keepTitle?: boolean
   filter:     SettingsFilter
   children:   ReactNode
}

export function SettingsGroup({ title, titleHint, keepTitle = false, filter, children }: SettingsGroupProps) {
   return (
      <div className="rounded-[9px] bg-raised ring-1 ring-border">
         {title !== undefined && (filter.ids === null || keepTitle) && (
            <div className="px-4 pt-3 text-[11px] leading-none font-semibold uppercase tracking-[.06em] text-muted">
               {title}
               {titleHint !== undefined && <small className="ml-2 text-[11.5px] font-normal normal-case tracking-normal text-muted">{titleHint}</small>}
            </div>
         )}
         <div className="divide-y divide-border">{children}</div>
      </div>
   )
}

// ###########
// # ROW     #
// ###########

interface SettingsRowProps {
   id:       SettingsRowId
   label:    string
   hint?:    ReactNode
   filter:   SettingsFilter
   /** The control stands under the label, full width (a grid of presets, a pair of fields), not at its right. */
   stacked?: boolean
   children: ReactNode
}

/** A label with the part a search matched marked. */
export function MarkedLabel({ text, query }: { text: string; query: string }) {
   const range = settingsMatchRange(text, query)
   if (range === null) return <>{text}</>
   return (
      <>
         {text.slice(0, range.start)}
         <mark className="rounded-xs bg-accent-fill/26 text-inherit">{text.slice(range.start, range.end)}</mark>
         {text.slice(range.end)}
      </>
   )
}

export function SettingsRow({ id, label, hint, filter, stacked = false, children }: SettingsRowProps) {
   return (
      <div data-setting-id={id} className={clsx('px-4 py-3', stacked ? 'flex flex-col gap-2.5' : 'flex items-center gap-[18px]')}>
         <div className={clsx('flex min-w-0 flex-col gap-[3px]', !stacked && 'flex-1')}>
            <span className="text-[13px] leading-[1.3] font-medium text-text"><MarkedLabel text={label} query={filter.query} /></span>
            {hint !== undefined && <span className="text-xs leading-[1.4] text-muted">{hint}</span>}
         </div>
         {children}
      </div>
   )
}
