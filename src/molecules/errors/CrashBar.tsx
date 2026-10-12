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
   /** `header` stands in for the menu bar and drags the window; `tabs` stands in for the tab strip, at its
    *  height. Both wear the band, as the bars they replace do. */
   place:       'header' | 'tabs'
   /** After the Error log link: the menu bar's spacer, save status and window controls. */
   trailing?:   ReactNode
}

// #############
// # COMPONENT #
// #############

/** The fallback of a surface that is a strip of the window (the menu bar, the tab strip): the card's facts
 *  and Reload in one line, so the page below does not move. On the band the red of the surfaces would not read,
 *  so the warning glyph sits on a raised chip, as the menu bar's error item does, and the text takes the band
 *  tones. */
export function CrashBar({ entry, title, body, reloadLabel, onReload, place, trailing }: CrashBarProps) {
   const { t } = useLang()
   const message = messageText(entry)
   const isHeader = place === 'header'
   return (
      <div
         role="alert"
         data-tauri-drag-region={isHeader ? true : undefined}
         className={clsx(
            'shrink-0 flex items-center gap-2 min-h-9 px-3 py-1 text-xs leading-4 bg-band',
            isHeader ? 'relative z-200' : 'relative z-100 h-9',
         )}
      >
         <span className="shrink-0 flex p-1 rounded-md bg-raised text-red"><TriangleAlert size={13} /></span>
         <span className="shrink-0 whitespace-nowrap text-[13px] font-semibold text-band-text">{title}</span>
         <span className="shrink-0 whitespace-nowrap text-band-muted">{body}</span>
         <span className="min-w-[60px] shrink truncate font-mono text-[11px] leading-4 text-band-muted" title={message}>{message}</span>
         <Button size="sm" variant="band-active" className="shrink-0" onClick={onReload}>
            <RotateCcw size={12} />{reloadLabel}
         </Button>
         <CopyDetailsButton text={() => formatReport(entry)} label={t.errorCopyDetails} look="band" />
         <button
            type="button"
            onClick={openErrorLog}
            className="shrink-0 whitespace-nowrap text-xs text-band-muted underline underline-offset-2 hover:text-band-text cursor-pointer"
         >
            {t.errorOpenLog}
         </button>
         {trailing}
      </div>
   )
}
