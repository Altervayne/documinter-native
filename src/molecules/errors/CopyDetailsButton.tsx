// -- Icon Imports --
import { Check, Copy } from 'lucide-react'

// -- Util Imports --
import { clsx } from '../../lib/clsx'

// -- Hook Imports --
import { useCopyFeedback } from '../../hooks/useCopyFeedback'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// #########
// # TYPES #
// #########

/** `toast` is the quiet toast action; `sm` / `md` are the app's default buttons; `band` sits on the title bar's
 *  band (a crashed menu bar or tab strip). */
export type CopyButtonLook = 'toast' | 'sm' | 'md' | 'band'

interface CopyDetailsButtonProps {
   /** The text written to the clipboard, built on click so it is current. */
   text:  () => string
   label: string
   look:  CopyButtonLook
}

const SHAPE_CLASSES: Record<CopyButtonLook, string> = {
   toast: 'gap-[5px] px-2.5 py-0.5 rounded text-xs leading-4 font-medium',
   sm:    'gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium',
   md:    'gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium',
   band:  'gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium',
}

const COLOR_CLASSES: Record<CopyButtonLook, string> = {
   toast: 'border-border text-muted hover:text-text',
   sm:    'bg-control border-border text-text hover:bg-hover',
   md:    'bg-control border-border text-text hover:bg-hover',
   band:  'border-band-border text-band-text hover:bg-band-hover',
}

// The green of the surfaces does not read on the band, where the check and the label carry the state.
const COPIED_CLASSES: Record<CopyButtonLook, string> = {
   toast: 'text-green border-green/45 bg-green/10',
   sm:    'text-green border-green/45 bg-green/10',
   md:    'text-green border-green/45 bg-green/10',
   band:  'text-band-text border-band-border bg-band-hover',
}

// #############
// # COMPONENT #
// #############

/** Copies an error report. Turns into a green check and Copied for a moment, keeping its width so nothing
 *  beside it moves; no second toast. A refused clipboard leaves the label as it was. */
export function CopyDetailsButton({ text, label, look }: CopyDetailsButtonProps) {
   const { t } = useLang()
   const { copied, copy } = useCopyFeedback(text, 'the error report')

   const iconSize = look === 'md' ? 14 : 12
   return (
      <button
         type="button"
         onClick={copy}
         className={clsx(
            'inline-flex shrink-0 items-center justify-center min-w-[108px] border whitespace-nowrap cursor-pointer transition-colors',
            SHAPE_CLASSES[look],
            copied ? COPIED_CLASSES[look] : COLOR_CLASSES[look],
         )}
      >
         {copied ? <Check size={iconSize} /> : <Copy size={iconSize} />}
         <span>{copied ? t.errorCopied : label}</span>
      </button>
   )
}
