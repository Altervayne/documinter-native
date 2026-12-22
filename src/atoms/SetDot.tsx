// -- Context Imports --
import { useLang } from '../contexts/LangContext'

/** The small dot beside a value that was changed from what it follows. */
export function SetDot({ className = '' }: { className?: string }) {
   const { t } = useLang()
   return <span data-set-dot="" className={`h-1.5 w-1.5 shrink-0 rounded-full bg-accent-fill ${className}`} title={t.typstSectionChanged} />
}
