// -- React Imports --
import type { MouseEvent } from 'react'

// -- Icon Imports --
import { Check, Library, LocateFixed, MoreHorizontal, Pencil, TriangleAlert } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { HighlightedMatch } from './HighlightedMatch'

// -- Utils Imports --
import { clsx } from '../../lib/clsx'
import { selectedIconClassName, selectedRowClassName } from '../../lib/selectedRow'
import { formatRelativeTime } from '../../lib/relativeTime'

// -- Type Imports --
import type { KnownBinder } from '../../lib/native/binderRegistry'

interface BinderRowProps {
   entry:         KnownBinder
   query:         string
   isActive:      boolean
   isMissing:     boolean
   isHighlighted: boolean
   busy:          boolean
   menuOpen:      boolean
   /** `settings` is the Settings page's row: the current Binder wears a "Current" pill instead of a check, and Rename
    *  is a button of its own beside the menu. */
   look?:         'list' | 'settings'
   onOpen:        () => void
   onLocate:      () => void
   onRename?:     () => void
   /** Opens the row menu at a viewport point. */
   onMenu:        (position: { x: number; y: number }) => void
}

/** One Binder of the list: its name and path, then its document count and when it was last opened, or "Folder
 *  not found" with Locate... when its folder is gone. More and a right-click open the row menu. */
export function BinderRow({ entry, query, isActive, isMissing, isHighlighted, busy, menuOpen, look = 'list', onOpen, onLocate, onRename, onMenu }: BinderRowProps) {
   const { t, lang } = useLang()
   const opened = formatRelativeTime(entry.lastOpenedAt, lang)

   const openMenuAtButton = (event: MouseEvent<HTMLButtonElement>): void => {
      const rect = event.currentTarget.getBoundingClientRect()
      onMenu({ x: rect.left, y: rect.bottom + 4 })
   }

   return (
      <div
         data-binder-row={entry.path}
         data-missing={isMissing ? '' : undefined}
         onContextMenu={event => { event.preventDefault(); onMenu({ x: event.clientX, y: event.clientY }) }}
         className={clsx(
            'flex items-center gap-3 border-t border-border py-2.5 pl-3.5 pr-2.5 first:border-t-0 transition-colors',
            selectedRowClassName(isActive),
            (isHighlighted || menuOpen) && (isActive ? 'bg-selected-hover' : 'bg-hover'),
         )}
      >
         <button
            type="button"
            onClick={onOpen}
            disabled={busy || isMissing || isActive}
            className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer disabled:cursor-default"
         >
            <Library size={15} className={clsx('shrink-0', selectedIconClassName(isActive, 'text-muted'))} />
            <span className="flex min-w-0 flex-1 flex-col">
               <span className={clsx('flex items-center gap-1.5 truncate text-[13.5px] font-semibold', isMissing ? 'text-muted' : 'text-text')}>
                  <span className="truncate"><HighlightedMatch text={entry.name} query={query} /></span>
                  {isActive && look === 'list' && <Check size={13} className="shrink-0 text-accent-text" aria-label={t.binderMenuCurrent} />}
                  {isActive && look === 'settings' && (
                     <span data-binder-current="" className="shrink-0 rounded-full bg-accent-fill/16 px-[7px] py-0.5 text-[10.5px] leading-[1.3] font-semibold text-accent-text">{t.binderCurrent}</span>
                  )}
               </span>
               <span className="truncate font-mono text-[11.5px] leading-4 text-muted" title={entry.path}>
                  <HighlightedMatch text={entry.path} query={query} />
               </span>
            </span>
            <span className="shrink-0 text-right text-[11.5px] leading-4 text-muted">
               {isMissing ? (
                  <span className="inline-flex items-center gap-1 text-yellow">
                     <TriangleAlert size={12} aria-hidden="true" />
                     {t.welcomeMissing}
                  </span>
               ) : (
                  <>
                     {entry.documentCount !== undefined && (
                        <span className="block">
                           {entry.documentCount === 1 ? t.welcomeDocCountOne : t.welcomeDocCount.replace('{count}', String(entry.documentCount))}
                        </span>
                     )}
                     {opened !== '' && <span className="block">{t.welcomeOpened.replace('{time}', opened)}</span>}
                  </>
               )}
            </span>
         </button>
         {isMissing && (
            <Button size="sm" onClick={onLocate} disabled={busy}>
               <LocateFixed size={13} />
               {t.welcomeLocate}
            </Button>
         )}
         {look === 'settings' && onRename !== undefined && (
            <Button size="sm" variant="ghost" onClick={onRename} disabled={busy}>
               <Pencil size={12} />
               {t.binderRename}
            </Button>
         )}
         <button
            type="button"
            onClick={openMenuAtButton}
            title={t.moreActions}
            aria-label={t.moreActions}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className={clsx('shrink-0 rounded p-1 text-muted transition-colors cursor-pointer hover:bg-hover hover:text-text', menuOpen && 'bg-hover text-text')}
         >
            <MoreHorizontal size={15} />
         </button>
      </div>
   )
}
