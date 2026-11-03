/*
 * The glyphs of a shape's stroke fields, drawn at Lucide's weight and grid: a dash pattern (solid, dashed, dotted), a
 * cap (how a line ends: flat, round, square, the dotted rule marking where the stroke stops) and a join (how a corner
 * turns: miter, round, bevel).
 */

// -- Type Imports --
import type { ReactNode } from 'react'

// #########
// # TYPES #
// #########

export type StrokeGlyphKind =
   | 'dash-solid' | 'dash-dashed' | 'dash-dotted'
   | 'cap-flat' | 'cap-round' | 'cap-square'
   | 'join-miter' | 'join-round' | 'join-bevel'

// #############
// # CONSTANTS #
// #############

// The rule a cap glyph ends at, to show where the stroke stops.
const CAP_STOP = <path d="M16 5v14" strokeDasharray="2 2" strokeWidth={1.5} />

const GLYPHS: Record<StrokeGlyphKind, ReactNode> = {
   'dash-solid':  <path d="M3 12h18" />,
   'dash-dashed': <path d="M3 12h4M10 12h4M17 12h4" />,
   'dash-dotted': <path d="M4 12h.01M9 12h.01M14 12h.01M19 12h.01" />,
   'cap-flat':    <><path fill="currentColor" stroke="none" d="M3 9h13v6H3z" />{CAP_STOP}</>,
   'cap-round':   <><path fill="currentColor" stroke="none" d="M3 9h13a3 3 0 0 1 0 6H3z" />{CAP_STOP}</>,
   'cap-square':  <><path fill="currentColor" stroke="none" d="M3 9h16v6H3z" />{CAP_STOP}</>,
   'join-miter':  <path d="M5 20V5h15" strokeWidth={4} strokeLinejoin="miter" strokeLinecap="butt" />,
   'join-round':  <path d="M5 20V5h15" strokeWidth={4} strokeLinejoin="round" strokeLinecap="butt" />,
   'join-bevel':  <path d="M5 20V5h15" strokeWidth={4} strokeLinejoin="bevel" strokeLinecap="butt" />,
}

// #############
// # COMPONENT #
// #############

export function StrokeGlyph({ kind, size = 16 }: { kind: StrokeGlyphKind; size?: number }) {
   return (
      <svg
         width={size}
         height={size}
         viewBox="0 0 24 24"
         fill="none"
         stroke="currentColor"
         strokeWidth={2}
         strokeLinecap="round"
         strokeLinejoin="round"
         aria-hidden="true"
      >
         {GLYPHS[kind]}
      </svg>
   )
}
