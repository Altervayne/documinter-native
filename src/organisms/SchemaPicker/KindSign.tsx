// -- Library Imports --
import { Check, EqualNot, FileText, Minus, Plus } from 'lucide-react'

// -- Utils Imports --
import { clsx } from '../../lib/clsx'

// -- Type Imports --
import type { LucideIcon } from 'lucide-react'
import type { FieldMatchKind } from '../../lib/typst/schemas/matchFields'

const SIGNS: Record<FieldMatchKind, { Icon: LucideIcon; look: string }> = {
   added:   { Icon: Plus,     look: 'rounded-full bg-green text-raised' },
   same:    { Icon: Check,    look: 'text-muted' },
   kept:    { Icon: EqualNot, look: 'rounded text-yellow shadow-[inset_0_0_0_1.5px_var(--color-yellow)]' },
   own:     { Icon: FileText, look: 'rounded bg-text/16' },
   leftOut: { Icon: Minus,    look: 'rounded-full text-muted shadow-[inset_0_0_0_1px_var(--color-faint)]' },
}

/** What happens to a field, as a sign of its own shape and color. */
export function KindSign({ kind }: { kind: FieldMatchKind }) {
   const { Icon, look } = SIGNS[kind]
   return <span data-kind-sign={kind} className={clsx('grid size-[17px] shrink-0 place-items-center', look)}><Icon size={11} strokeWidth={kind === 'own' ? 2.2 : 3} /></span>
}
