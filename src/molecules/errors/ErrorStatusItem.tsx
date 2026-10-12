// -- Icon Imports --
import { TriangleAlert } from 'lucide-react'

// -- Util Imports --
import { errorCountText, openErrorLog } from '../../lib/errors'

// -- Hook Imports --
import { useErrorAttention } from '../../hooks/useErrorAttention'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

/** The menu-bar status item: shown while a failure has not been seen in the error log, and opens it. Red,
 *  because something the writer expected did not happen. */
export function ErrorStatusItem() {
   const { t } = useLang()
   const { unseen } = useErrorAttention()
   if (unseen === 0) return null
   return (
      <button
         type="button"
         onClick={openErrorLog}
         title={t.logChipTitle}
         className="shrink-0 mr-1.5 inline-flex items-center gap-[5px] rounded-md border border-red/35 bg-red/8 px-2 py-[3px] font-mono text-xs leading-4 text-red transition-colors hover:bg-red/16 cursor-pointer"
      >
         <TriangleAlert size={12} />
         <span>{errorCountText(unseen, t)}</span>
      </button>
   )
}
