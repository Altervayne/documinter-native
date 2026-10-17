// -- Icon Imports --
import { History } from 'lucide-react'

// -- Util Imports --
import { fillCounted } from '../../lib/errors'

// -- Atom Imports --
import { BandCountButton } from '../../atoms/BandCountButton'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useRecovery } from '../../contexts/RecoveryContext'

/** The menu-bar status item: the recovery copies kept, in any Binder, until each is restored or discarded.
 *  Opens the Recovery copies section of the Main menu. An icon and the count in a pill; its tooltip says the count and where it goes.
 *  `tight` is the narrow-window form. */
export function RecoveryStatusItem({ tight = false }: { tight?: boolean }) {
   const { t } = useLang()
   const recovery = useRecovery()
   if (recovery === null || recovery.copyCount === 0) return null
   return (
      <BandCountButton
         icon={<History size={16} />}
         count={recovery.copyCount}
         title={`${fillCounted(recovery.copyCount, t.recoveryChipOne, t.recoveryChipMany)}. ${t.recoveryChipTitle}`}
         onClick={recovery.openCopies}
         tight={tight}
      />
   )
}
