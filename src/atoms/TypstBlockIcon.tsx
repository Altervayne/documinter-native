// -- React Imports --
import { createElement } from 'react'

// -- Icon Imports --
import {
   Braces, ChartLine, Circle, Code, Columns2, Columns3, FileDigit, Frame, Heading, Hexagon, Image as ImageIcon, List,
   ListChecks, MessageSquareWarning, Minus, Move, Pilcrow, Repeat, SeparatorHorizontal, Sigma, Slash, Spline, Square, Star, Table,
   Shapes, TableOfContents, TextCursorInput, TextQuote, Type, Workflow,
   type LucideIcon,
} from 'lucide-react'

// -- Type Imports --
import type { TypstBlockKind } from '../lib/typst/blockKinds'

/** The one icon per block kind, shared by the catalog cards, the Structure rows and the Block panel header. An
 *  icon belongs to one kind only. */
const BLOCK_KIND_ICONS: Record<TypstBlockKind, LucideIcon> = {
   'paragraph':   Pilcrow,
   'heading':     Heading,
   'quote':       TextQuote,
   'callout':     MessageSquareWarning,
   'list':        List,
   'checklist':   ListChecks,
   'contents':    TableOfContents,
   'grid-row':    Columns2,
   'columns':     Columns3,
   'placed':      Move,
   'rectangle':   Square,
   'ellipse':     Circle,
   'line':        Slash,
   'polygon':     Hexagon,
   'star':        Star,
   'path':        Spline,
   'library':     Shapes,
   'page-break':  SeparatorHorizontal,
   'divider':     Minus,
   'slot':        TextCursorInput,
   'image':       ImageIcon,
   'figure':      Frame,
   'table':       Table,
   'graph':       ChartLine,
   'diagram':     Workflow,
   'math':        Sigma,
   'code':        Code,
   'raw':         Braces,
   'title':       Type,
   'page-number': FileDigit,
   'repeat':      Repeat,
}

interface TypstBlockIconProps {
   kind:       TypstBlockKind
   size:       number
   className?: string
}

export function TypstBlockIcon({ kind, size, className }: TypstBlockIconProps) {
   return createElement(BLOCK_KIND_ICONS[kind], { size, className, 'aria-hidden': true })
}
