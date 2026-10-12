// -- Icon Imports --
import { History } from 'lucide-react'

// -- Util Imports --
import { fillCounted } from '../../lib/errors'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useRecovery } from '../../contexts/RecoveryContext'

/** The menu-bar status item: the recovery copies kept, in any Binder, until each is restored or discarded.
 *  Opens the Recovery copies window. In the accent: work waiting, not a failure. */
export function RecoveryStatusItem() {
   const { t } = useLang()
   const recovery = useRecovery()
   if (recovery === null || recovery.copyCount === 0) return null
   return (
      <button
         type="button"
         onClick={recovery.openWindow}
         title={t.recoveryChipTitle}
         className="shrink-0 mr-1.5 inline-flex items-center gap-[5px] rounded-md border border-border bg-control px-2 py-[3px] font-mono text-xs leading-4 text-text whitespace-nowrap transition-colors hover:bg-hover cursor-pointer"
      >
         <History size={12} />
         <span>{fillCounted(recovery.copyCount, t.recoveryChipOne, t.recoveryChipMany)}</span>
      </button>
   )
}
