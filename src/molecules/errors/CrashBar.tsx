// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { RotateCcw, TriangleAlert } from 'lucide-react'

// -- Util Imports --
import { clsx } from '../../lib/clsx'
import { formatReport, messageText, openErrorLog } from '../../lib/errors'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { CopyDetailsButton } from './CopyDetailsButton'

// -- Type Imports --
import type { ErrorEntry } from '../../lib/errors'

// #########
// # TYPES #
// #########

interface CrashBarProps {
   entry:       ErrorEntry
   title:       string
   /** What still works, in one short line. */
   body:        string
   reloadLabel: string
   onReload:    () => void
   /** `header` sits on the raised menu bar and drags the window; `tabs` sits on the page background, at the tab
    *  strip's height. */
   place:       'header' | 'tabs'
   /** After the Error log link: the menu bar's spacer, save status and window controls. */
   trailing?:   ReactNode
}

// #############
// # COMPONENT #
// #############

/** The fallback of a surface that is a strip of the window (the menu bar, the tab strip): the card's facts
 *  and Reload in one line, so the page below does not move. */
export function CrashBar({ entry, title, body, reloadLabel, onReload, place, trailing }: CrashBarProps) {
   const { t } = useLang()
   const message = messageText(entry)
   const isHeader = place === 'header'
   return (
      <div
         role="alert"
         data-tauri-drag-region={isHeader ? true : undefined}
         className={clsx(
            'shrink-0 flex items-center gap-2 min-h-9 px-3 py-1 text-xs leading-4 border-b border-red/35',
            isHeader
               ? 'relative z-200 bg-[color-mix(in_srgb,var(--color-red)_5%,var(--color-raised))]'
               : 'relative z-100 h-9 bg-[color-mix(in_srgb,var(--color-red)_5%,var(--color-frame))]',
         )}
      >
         <TriangleAlert size={15} className="shrink-0 text-red" />
         <span className="shrink-0 whitespace-nowrap text-[13px] font-semibold text-text">{title}</span>
         <span className="shrink-0 whitespace-nowrap text-muted">{body}</span>
         <span className="min-w-[60px] shrink truncate font-mono text-[11px] leading-4 text-muted" title={message}>{message}</span>
         <Button size="sm" variant="primary" className="shrink-0" onClick={onReload}>
            <RotateCcw size={12} />{reloadLabel}
         </Button>
         <CopyDetailsButton text={() => formatReport(entry)} label={t.errorCopyDetails} look="sm" />
         <button
            type="button"
            onClick={openErrorLog}
            className="shrink-0 whitespace-nowrap text-xs text-muted underline underline-offset-2 hover:text-text cursor-pointer"
         >
            {t.errorOpenLog}
         </button>
         {trailing}
      </div>
   )
}
