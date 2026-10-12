// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { CircleCheck, CircleDot, Loader2, TriangleAlert } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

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
}

// #############
// # COMPONENT #
// #############

/** Whether the active document's work is saved, in the menu bar (and in its fallback, which keeps it). It sits on
 *  the band, where the green and yellow of the surfaces would not read: the glyph tells the states apart and the
 *  label takes band text. */
export function SaveStatusIndicator({ status, neverSaved }: SaveStatusIndicatorProps) {
   const { t } = useLang()
   // Remember the last non-clean status so the pill keeps showing that label while it fades out after
   // the status returns to 'clean' (React's adjust-state-during-render pattern).
   const [displayed, setDisplayed] = useState<'dirty' | 'saving' | 'saved'>('dirty')

   if (status !== 'clean' && status !== displayed) setDisplayed(status)

   // A never-saved scratch tab is a standing risk, so its warning bypasses the fade state machine:
   // always rendered, full opacity, until the doc is saved.
   if (neverSaved) {
      return (
         <div className="flex items-center gap-1.5 font-mono text-xs select-none pointer-events-none text-band-text">
            <TriangleAlert size={12} />
            <span className="hdr-collapse">{t.neverSaved}</span>
         </div>
      )
   }

   const isVisible = status !== 'clean'

   return (
      <div className={`flex items-center gap-1.5 font-mono text-xs select-none pointer-events-none transition-opacity duration-500 ${
         isVisible ? 'opacity-100' : 'opacity-0'
      } ${
         displayed === 'saving' ? 'text-band-muted' : 'text-band-text'
      }`}>
         {displayed === 'dirty'  && <CircleDot   size={12} />}
         {displayed === 'saving' && <Loader2     size={12} className="animate-spin" />}
         {displayed === 'saved'  && <CircleCheck size={12} />}
         <span className="hdr-collapse">
            {displayed === 'dirty'  ? t.unsavedChanges :
             displayed === 'saving' ? t.autosaving     :
             t.saved}
         </span>
      </div>
   )
}
