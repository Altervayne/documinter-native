// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { ArrowRight, ChevronDown, ChevronUp, SeparatorHorizontal, TriangleAlert } from 'lucide-react'

// -- Type Imports --
import type { DiagnosticLine } from '../lib/typst/blockDiagnostics'

// -- Component Imports --
import { Button } from '../atoms/Button'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// #############
// # CONSTANTS #
// #############

// A longer list folds to this many lines behind a "Show all" toggle, so the strip never pushes the pages away.
const COLLAPSED_LINE_COUNT = 3

// #############
// # COMPONENT #
// #############

interface TypstDiagnosticsStripProps {
   tone:       'error' | 'warning'
   title:      string
   lines:      DiagnosticLine[]
   /** Reveals the block a line points into. When given, every line with a block ends in "Go to error". */
   onGoToError?: (blockId: string) => void
   /** Moves a raw block's refused page break into a Page break block, on the lines that offer it. */
   onReplacePageBreak?: (blockId: string) => void
   className?: string
}

/** A compact box listing compiler diagnostics in mono: red with an alert icon for errors, yellow for
 *  warnings. Sits above the rendered pages without replacing them. */
export function TypstDiagnosticsStrip({ tone, title, lines, onGoToError, onReplacePageBreak, className = '' }: TypstDiagnosticsStripProps) {
   const { t } = useLang()
   const [isExpanded, setExpanded] = useState(false)

   const isCollapsible = lines.length > COLLAPSED_LINE_COUNT
   const shownLines = isCollapsible && !isExpanded ? lines.slice(0, COLLAPSED_LINE_COUNT) : lines

   const toneClasses = tone === 'error'
      ? { box: 'border-red/40 bg-red/10', title: 'text-red', line: 'text-red/90', toggle: 'text-red/80 hover:text-red' }
      : { box: 'border-yellow/40 bg-yellow/10', title: 'text-yellow', line: 'text-yellow/90', toggle: 'text-yellow/80 hover:text-yellow' }

   return (
      <div className={`flex flex-col gap-1.5 rounded-md border px-3 py-2.5 ${toneClasses.box} ${className}`}>
         <span className={`flex items-center gap-1.5 text-xs font-semibold ${toneClasses.title}`}>
            {tone === 'error' && <TriangleAlert size={13} />}
            {title}
         </span>
         {shownLines.map((line, lineIndex) => {
            const blockId = line.blockId
            return (
               <div key={lineIndex} className="flex items-start gap-2">
                  <pre className={`min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-[0.7rem] ${toneClasses.line}`}>{line.message}</pre>
                  {onReplacePageBreak !== undefined && blockId !== null && line.canReplacePageBreak === true && (
                     <Button
                        variant="primary"
                        size="sm"
                        onClick={() => onReplacePageBreak(blockId)}
                        className="-my-1 shrink-0 px-1.5 py-0.5"
                     >
                        <SeparatorHorizontal size={12} />
                        {t.typstRawReplaceWithPageBreak}
                     </Button>
                  )}
                  {onGoToError !== undefined && blockId !== null && (
                     <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onGoToError(blockId)}
                        className="-my-1 shrink-0 px-1.5 py-0.5"
                     >
                        <ArrowRight size={12} />
                        {t.typstGoToError}
                     </Button>
                  )}
               </div>
            )
         })}
         {isCollapsible && (
            <button
               type="button"
               onClick={() => setExpanded(!isExpanded)}
               className={`flex items-center gap-1 self-start text-[0.68rem] font-medium transition-colors cursor-pointer ${toneClasses.toggle}`}
            >
               {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
               {isExpanded
                  ? t.typstPreviewShowFewerLines
                  : t.typstPreviewShowAllLines.replace('{count}', String(lines.length))}
            </button>
         )}
      </div>
   )
}
