// -- Type Imports --
import type { TypstCompileResult } from '../lib/typst/compilePreview'

// -- Lib Imports --
import { blockCountLabel, quarantineCounts } from '../lib/typst/blockDiagnostics'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// #############
// # COMPONENT #
// #############

interface TypstCompileStatusProps {
   /** The newest settled compile, or null before the first one settles. */
   result:            TypstCompileResult | null
   hasLastGoodResult: boolean
   isCompileSlow:     boolean
}

/** The compile status at the right of a Typst pane toolbar: "Up to date", "Compiling..." once a compile runs
 *  long enough to notice, how many blocks a good compile quarantined (red) or holds as pending (waiting), or a
 *  failure that says whether the last good version is still on screen. Renders nothing before the first
 *  compile settles, unless that compile is already slow. */
export function TypstCompileStatus({ result, hasLastGoodResult, isCompileSlow }: TypstCompileStatusProps) {
   const { t } = useLang()

   if (isCompileSlow) {
      return (
         <span role="status" className="flex items-center gap-1.5 whitespace-nowrap text-xs text-muted/80">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-yellow" />
            {t.typstPreviewCompiling}
         </span>
      )
   }

   if (result === null) return null

   if (!result.ok) {
      return (
         <span role="status" className="flex items-center gap-1.5 whitespace-nowrap text-xs text-red">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-red" />
            {hasLastGoodResult ? t.typstPreviewShowingLastGood : t.typstPreviewErrors}
         </span>
      )
   }

   const counts = quarantineCounts(result)

   if (counts.error > 0) {
      return (
         <span role="status" className="flex items-center gap-1.5 whitespace-nowrap text-xs text-red">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-red" />
            {blockCountLabel(counts.error, t.typstBlocksQuarantinedOne, t.typstBlocksQuarantinedMany)}
         </span>
      )
   }

   if (counts.pending > 0) {
      return (
         <span role="status" className="flex items-center gap-1.5 whitespace-nowrap text-xs text-muted/80">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-yellow" />
            {blockCountLabel(counts.pending, t.typstBlocksPendingOne, t.typstBlocksPendingMany)}
         </span>
      )
   }

   return (
      <span role="status" className="flex items-center gap-1.5 whitespace-nowrap text-xs text-muted/80">
         <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-green" />
         {t.typstPreviewUpToDate}
      </span>
   )
}
