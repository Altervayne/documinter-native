// -- Icon Imports --
import { LayoutTemplate, Ruler } from 'lucide-react'

// -- Component Imports --
import { TypstBlockIcon } from './TypstBlockIcon'

// -- Type Imports --
import type { SelectionCandidate } from '../lib/typst/selectionCandidates'

interface TypstCandidateIconProps {
   candidate: SelectionCandidate
   size:      number
}

const DOT_SIZE = 10

/** The lead of a candidate row: a dot in a shape's own color, else the icon of what the row selects. */
export function TypstCandidateIcon({ candidate, size }: TypstCandidateIconProps) {
   if (candidate.dot !== null) {
      return (
         <span className="flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
            <span data-candidate-dot="" className="rounded-full border border-border" style={{ width: DOT_SIZE, height: DOT_SIZE, background: candidate.dot }} />
         </span>
      )
   }
   switch (candidate.kind) {
      case 'node':     return <TypstBlockIcon kind={candidate.blockKind} size={size} />
      case 'guide':    return <Ruler size={size} aria-hidden="true" />
      case 'template': return <LayoutTemplate size={size} aria-hidden="true" />
   }
}
