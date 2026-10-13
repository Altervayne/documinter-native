/*
 * While a node's menu is open on the page, what the pointer was on inside the node: the table row tinted, its cell
 * ringed in the accent, a printed field ringed in the data violet. Chrome only: never printed, transparent to the
 * pointer.
 */

// -- Type Imports --
import type { SubTargetMark } from '../lib/typst/menuHitTest'

interface TypstMenuTargetMarksProps {
   marks: readonly SubTargetMark[]
   scale: number
}

// The page is paper in both app themes, so a field takes the violet that reads on it (index.css).
const PAPER_DATA = 'var(--paper-data)'
const ACCENT = 'var(--color-accent-fill)'

const LOOKS: Record<SubTargetMark['look'], { background?: string; boxShadow: string }> = {
   row:   { background: `color-mix(in srgb, ${ACCENT} 11%, transparent)`, boxShadow: 'none' },
   cell:  { boxShadow: `inset 0 0 0 1.5px ${ACCENT}` },
   field: { background: `color-mix(in srgb, ${PAPER_DATA} 8%, transparent)`, boxShadow: `0 0 0 1.5px ${PAPER_DATA}` },
}

export function TypstMenuTargetMarks({ marks, scale }: TypstMenuTargetMarksProps) {
   return marks.map((mark, index) => (
      <div
         key={index}
         aria-hidden="true"
         data-menu-target-mark={mark.look}
         className="pointer-events-none absolute z-[6] rounded-[2px]"
         style={{
            left:   mark.box.x * scale,
            top:    mark.box.y * scale,
            width:  mark.box.width * scale,
            height: mark.box.height * scale,
            ...LOOKS[mark.look],
         }}
      />
   ))
}
