// -- Icon Imports --
import { TriangleAlert } from 'lucide-react'

// -- Util Imports --
import { fillCounted, openErrorLog } from '../../lib/errors'

// -- Atom Imports --
import { BandCountButton } from '../../atoms/BandCountButton'

// -- Hook Imports --
import { useErrorAttention } from '../../hooks/useErrorAttention'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

/** The menu-bar status item: shown while a failure has not been seen in the error log, and opens it. An icon and
 *  the count in a pill, in the band's own tones like every control there. `tight` is the narrow-window form. */
export function ErrorStatusItem({ tight = false }: { tight?: boolean }) {
   const { t } = useLang()
   const { unseen } = useErrorAttention()
   if (unseen === 0) return null
   return (
      <BandCountButton
         icon={<TriangleAlert size={16} />}
         count={unseen}
         title={fillCounted(unseen, t.errorsChipTitleOne, t.errorsChipTitleMany)}
         onClick={openErrorLog}
         tight={tight}
      />
   )
}
