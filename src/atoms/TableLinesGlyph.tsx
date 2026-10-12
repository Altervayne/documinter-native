/*
 * The glyphs of the table Lines field, of the Custom lines mode and of the Header row field, drawn at Lucide's weight
 * and grid. Lucide's nearest table icons all draw an outer box, which Rows, Header only and None never print, so the
 * presets draw a strong header rule, light rules and cells as dots; the border actions are Excel's (a dotted 2 x 2
 * grid, the named edges solid); the header row is the same table with its header band filled, or without one.
 */

// -- Type Imports --
import type { ReactNode } from 'react'
import type { TableLinesChoice } from '../lib/typst/model/tableLines'
import type { TableLineWeight } from '../lib/typst/model/types'
import type { BorderAction } from '../lib/typst/tableLinesGeometry'

export type TableLinesGlyphName = TableLinesChoice | `weight-${TableLineWeight}` | `border-${BorderAction}` | 'header-on' | 'header-off'

// ###########
// # HELPERS #
// ###########

/** A row of three cells as dots at each height. */
function cellDots(rows: readonly number[]): ReactNode {
   return <path d={rows.map(y => `M6 ${y}h.01M12 ${y}h.01M18 ${y}h.01`).join('')} strokeWidth={2.6} opacity={0.6} />
}

function borderGlyph(solid: string): ReactNode {
   return (
      <>
         <path d="M4 4h16v16H4zM12 4v16M4 12h16" strokeWidth={1.5} strokeDasharray="0.01 4" opacity={0.45} />
         {solid !== '' && <path d={solid} strokeWidth={2.25} />}
      </>
   )
}

// The pencil of Lucide's `pencil`, drawn small in the corner of the Custom glyph.
const PENCIL = 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z'

const BORDER_PATHS: Record<BorderAction, string> = {
   all:              'M4 4h16v16H4zM12 4v16M4 12h16',
   outside:          'M4 4h16v16H4z',
   inside:           'M12 4v16M4 12h16',
   top:              'M4 4h16',
   bottom:           'M4 20h16',
   left:             'M4 4v16',
   right:            'M20 4v16',
   insideHorizontal: 'M4 12h16',
   insideVertical:   'M12 4v16',
   clear:            '',
}

function glyphBody(name: TableLinesGlyphName): ReactNode {
   switch (name) {
      case 'all':
         return (
            <>
               <rect x={3} y={3} width={18} height={18} rx={1.5} strokeWidth={1.5} />
               <path d="M3 9h18" strokeWidth={2.5} />
               <path d="M3 15h18M9 3v18M15 3v18" strokeWidth={1.5} />
            </>
         )
      case 'rows':
         return (
            <>
               <path d="M3 5h18" strokeWidth={2.5} />
               <path d="M3 12.5h18M3 20h18" strokeWidth={1.5} />
               {cellDots([8.75, 16.25])}
            </>
         )
      case 'header':
         return (
            <>
               <path d="M3 5h18" strokeWidth={2.5} />
               {cellDots([10, 15, 20])}
            </>
         )
      case 'none':
         return cellDots([5, 12, 19])
      case 'custom':
         return (
            <>
               <path d="M3 5h12" strokeWidth={2.5} />
               <path d="M3 11.5h6M9 5v13" strokeWidth={1.5} />
               <path d={PENCIL} transform="translate(11 11) scale(.5)" strokeWidth={3} />
            </>
         )
      case 'header-on':
         return (
            <>
               <rect x={3} y={3} width={18} height={18} rx={2} strokeWidth={1.5} />
               <path d="M4.5 4.5h15V9h-15z" fill="currentColor" stroke="none" opacity={0.75} />
               <path d="M3 9h18" strokeWidth={2} />
               <path d="M3 15h18" strokeWidth={1.5} />
            </>
         )
      case 'header-off':
         return (
            <>
               <rect x={3} y={3} width={18} height={18} rx={2} strokeWidth={1.5} />
               <path d="M3 9h18M3 15h18" strokeWidth={1.5} />
            </>
         )
      case 'weight-thin':
         return <path d="M4 12h16" strokeWidth={1} />
      case 'weight-medium':
         return <path d="M4 12h16" strokeWidth={2.2} />
      case 'weight-thick':
         return <path d="M4 12h16" strokeWidth={4} />
      default:
         return borderGlyph(BORDER_PATHS[name.slice('border-'.length) as BorderAction])
   }
}

// #############
// # COMPONENT #
// #############

export function TableLinesGlyph({ name, size = 16 }: { name: TableLinesGlyphName; size?: number }) {
   return (
      <svg
         width={size}
         height={size}
         viewBox="0 0 24 24"
         fill="none"
         stroke="currentColor"
         strokeLinecap="round"
         strokeLinejoin="round"
         aria-hidden="true"
      >
         {glyphBody(name)}
      </svg>
   )
}
