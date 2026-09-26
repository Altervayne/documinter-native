// -- Type Imports --
import type { TypstPreviewResult } from '../lib/typst/compilePreview'

// -- Lib Imports --
import { blockCountLabel, quarantineCounts } from '../lib/typst/blockDiagnostics'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// #############
// # COMPONENT #
// #############

interface TypstCompileStatusProps {
   /** The newest settled compile, or null before the first one settles. */
   result:            TypstPreviewResult | null
   hasLastGoodResult: boolean
   isCompileSlow:     boolean
   /** A gesture drawn on the page image and compiled on release, which the status names while it runs. */
   activity?:         string | null
}

/** The compile status at the right of a Typst pane toolbar: what a gesture on the page is doing while it runs,
 *  "Up to date", "Compiling..." once a compile runs long enough to notice, how many blocks a good compile
 *  quarantined (red) or holds as pending (waiting), or a failure that says whether the last good version is still
 *  on screen. Renders nothing before the first compile settles, unless that compile is already slow. */
export function TypstCompileStatus({ result, hasLastGoodResult, isCompileSlow, activity = null }: TypstCompileStatusProps) {
   const { t } = useLang()

   if (activity !== null) {
      return (
         <span role="status" className="flex items-center gap-1.5 whitespace-nowrap text-xs text-muted/80">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-yellow" />
            {activity}
         </span>
      )
   }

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
