// -- Library Imports --
import { CircleCheck } from 'lucide-react'

// -- Atom Imports --
import { Button } from '../../atoms/Button'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { fillCounted, fillShown } from '../../lib/errors'

interface SavedNoticeProps {
   version:     number
   /** How many documents and templates follow an older version. */
   behindCount: number
   onClose:     () => void
   onReview:    () => void
}

/** What saving a version did, and did not do: no document has changed. */
export function SavedNotice({ version, behindCount, onClose, onReview }: SavedNoticeProps) {
   const { t } = useLang()
   const effect = behindCount === 0 ? t.schemaSavedReady : fillCounted(behindCount, t.schemaSavedBehindOne, t.schemaSavedBehind)
   return (
      <div role="status" data-saved-notice="" className="flex min-h-[42px] shrink-0 items-center gap-2 border-b border-border px-4 text-[12.5px] text-text">
         <CircleCheck size={15} className="shrink-0 text-muted" />
         <span className="min-w-0 flex-1">{fillShown(t.schemaSaved, { version })} {effect}</span>
         <Button size="sm" variant="ghost" onClick={onClose}>{behindCount === 0 ? t.schemaSavedClose : t.schemaSavedLater}</Button>
         {behindCount > 0 && <Button size="sm" onClick={onReview}>{t.schemaReviewDocuments}</Button>}
      </div>
   )
}
