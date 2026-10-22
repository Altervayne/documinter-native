// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { CircleCheck, CircleDot, Loader2, TriangleAlert } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Library Imports --
import { clsx } from '../lib/clsx'
import { ONE_LINE_LEADING } from '../lib/oneLineText'

// -- Type Imports --
import type { SaveStatus } from '../types'

// #########
// # TYPES #
// #########

interface SaveStatusIndicatorProps {
   status:     SaveStatus
   /** The active tab is a scratch document with real content that has never been saved to the binder.
    *  Takes precedence over `status` and shows a persistent warning that never fades. */
   neverSaved: boolean
   /** The first give-way level: the words go, the glyph stays and the tooltip keeps the word. */
   folded?:    boolean
}

// #############
// # COMPONENT #
// #############

/** Whether the active document's work is saved, in the menu bar (and in its fallback, which keeps it). Text on the
 *  band, not a button: it sits on the band, where the green and yellow of the surfaces would not read, so the glyph
 *  tells the states apart and the label takes band text. With its words it lets a press fall through, so the row
 *  drags the window; folded to a glyph it takes the press only
 *  while it shows (for its tooltip). Faded out it keeps its room, so the row does not jump, but never takes a press: the
 *  band behind it is the window's drag handle. */
export function SaveStatusIndicator({ status, neverSaved, folded = false }: SaveStatusIndicatorProps) {
   const { t } = useLang()
   // Remember the last non-clean status so the pill keeps showing that label while it fades out after
   // the status returns to 'clean' (React's adjust-state-during-render pattern).
   const [displayed, setDisplayed] = useState<'dirty' | 'saving' | 'saved'>('dirty')

   if (status !== 'clean' && status !== displayed) setDisplayed(status)

   const label = neverSaved ? t.neverSaved :
      displayed === 'dirty'  ? t.unsavedChanges :
      displayed === 'saving' ? t.autosaving     :
      t.saved

   // A never-saved scratch tab is a standing risk, so its warning bypasses the fade state machine:
   // always rendered, full opacity, until the doc is saved.
   const isVisible = neverSaved || status !== 'clean'

   return (
      <div
         data-save-state={neverSaved ? 'never-saved' : displayed}
         title={folded ? label : undefined}
         className={clsx(
            'shrink-0 h-7 px-1.5 inline-flex items-center gap-1.5 font-sans text-xs whitespace-nowrap select-none',
            ONE_LINE_LEADING,
            folded && isVisible ? '' : 'pointer-events-none',
            !neverSaved && 'transition-opacity duration-500',
            isVisible ? 'opacity-100' : 'opacity-0',
            !neverSaved && displayed === 'saving' ? 'text-band-muted' : 'text-band-text',
         )}
      >
         {neverSaved && <TriangleAlert size={14} />}
         {!neverSaved && displayed === 'dirty'  && <CircleDot   size={14} />}
         {!neverSaved && displayed === 'saving' && <Loader2     size={14} className="animate-spin" />}
         {!neverSaved && displayed === 'saved'  && <CircleCheck size={14} />}
         {folded ? <span className="sr-only">{label}</span> : <span>{label}</span>}
      </div>
   )
}
