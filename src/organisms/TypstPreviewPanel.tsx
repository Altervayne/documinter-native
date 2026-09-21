// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Icon Imports --
import { RefreshCw, Loader2, TriangleAlert, ScanEye } from 'lucide-react'

// -- Type Imports --
import type { DocMeta, Section } from '../types'
import type { DocFormat } from '../lib/format'

// -- Lib / Context Imports --
import { compileTypstPreview, NOT_TAURI_SENTINEL, type TypstCompileResult } from '../lib/typst/compilePreview'
import { useLang } from '../contexts/LangContext'

// #############
// # CONSTANTS #
// #############

// Auto-recompile a beat after the document settles, so a burst of edits renders once, not per keystroke.
const PREVIEW_DEBOUNCE_MS = 300

// #########
// # TYPES #
// #########

interface TypstPreviewPanelProps {
   meta:      DocMeta
   sections:  Section[]
   format?:   DocFormat
   docTheme:  'light' | 'dark'
   docAccent: string
}

// #############
// # COMPONENT #
// #############

/** The Typst preview workspace pane: compiles the active document to per-page SVG through the native
 *  compiler and stacks the pages vertically, so it reads like the paged document view. Sits beside the
 *  Editor and Markdown panes in the repositionable workspace. Recompiles on a debounce as the document
 *  changes and on an explicit refresh; lazy, so nothing compiles until the pane is mounted. Native-only:
 *  in the browser PWA the compiler is absent and a desktop-only note stands in. */
export function TypstPreviewPanel({ meta, sections, format, docTheme, docAccent }: TypstPreviewPanelProps) {
   const { t } = useLang()

   const [result, setResult]         = useState<TypstCompileResult | null>(null)
   const [isCompiling, setCompiling] = useState(false)

   // A compile can outlive the render that started it. The token drops a stale result once a newer
   // compile has begun, and the mount flag drops one that resolves after the panel closes.
   const requestTokenRef = useRef(0)
   const mountedRef      = useRef(true)
   useEffect(() => {
      mountedRef.current = true
      return () => { mountedRef.current = false }
   }, [])

   // The latest compile closure, refreshed as the document changes, so the debounce timer and the
   // refresh button both act on current inputs without re-arming the timer on every render.
   const compileRef = useRef<() => Promise<void>>(null!)
   useEffect(() => {
      compileRef.current = async () => {
         const token = ++requestTokenRef.current
         setCompiling(true)
         const compiled = await compileTypstPreview(meta, sections, { format, docTheme, docAccent })
         if (!mountedRef.current || token !== requestTokenRef.current) return
         setResult(compiled)
         setCompiling(false)
      }
   }, [meta, sections, format, docTheme, docAccent])

   // Debounced auto-recompile as the document settles; the refresh button skips the wait.
   useEffect(() => {
      const timer = setTimeout(() => { void compileRef.current() }, PREVIEW_DEBOUNCE_MS)
      return () => clearTimeout(timer)
   }, [meta, sections, format, docTheme, docAccent])

   function handleCompile() {
      void compileRef.current()
   }

   const isDesktopOnly = result !== null && result.errors.length === 1 && result.errors[0] === NOT_TAURI_SENTINEL
   const hasWarnings   = result !== null && !isDesktopOnly && result.warnings.length > 0

   return (
      <div className="h-full flex flex-col overflow-hidden">
         {/* Toolbar: the manual refresh plus a compiling indicator. */}
         <div className="shrink-0 flex items-center justify-between gap-2 px-2 py-1.5 border-b border-border">
            <button
               type="button"
               onClick={handleCompile}
               className="flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium text-muted hover:text-accent hover:bg-accent/8 border border-border transition-colors cursor-pointer"
            >
               <RefreshCw size={13} />
               {t.typstPreviewCompile}
            </button>
            {isCompiling && (
               <span className="flex items-center gap-1.5 text-xs text-muted/70">
                  <Loader2 size={13} className="animate-spin" />
                  {t.typstPreviewCompiling}
               </span>
            )}
         </div>

         <div className="flex-1 min-h-0 overflow-y-auto px-6 py-8 bg-canvas">
            {isDesktopOnly ? (
               <div className="mt-1 flex flex-col items-center gap-2 py-6 px-3 rounded-lg border border-dashed border-accent/25 bg-accent/[0.03] text-center">
                  <ScanEye size={20} className="text-accent/35" />
                  <span className="text-xs font-medium text-muted/70">{t.typstPreviewDesktopOnly}</span>
               </div>
            ) : result !== null && !result.ok ? (
               <div className="flex flex-col gap-2">
                  <div className="flex flex-col gap-1.5 rounded-md border border-red/40 bg-red/10 px-3 py-2.5">
                     <span className="flex items-center gap-1.5 text-xs font-semibold text-red">
                        <TriangleAlert size={13} />
                        {t.typstPreviewErrors}
                     </span>
                     {result.errors.map((line, lineIndex) => (
                        <pre key={lineIndex} className="whitespace-pre-wrap break-words font-mono text-[0.7rem] text-red/90">{line}</pre>
                     ))}
                  </div>
                  {hasWarnings && (
                     <div className="flex flex-col gap-1.5 rounded-md border border-yellow/40 bg-yellow/10 px-3 py-2.5">
                        <span className="text-xs font-semibold text-yellow">{t.typstPreviewWarnings}</span>
                        {result.warnings.map((line, lineIndex) => (
                           <pre key={lineIndex} className="whitespace-pre-wrap break-words font-mono text-[0.7rem] text-yellow/90">{line}</pre>
                        ))}
                     </div>
                  )}
               </div>
            ) : result !== null && result.pages.length > 0 ? (
               // Pages are capped and centered so a wide pane frames them in canvas rather than stretching
               // them to the edges, leaving margin for the eye to rest.
               <div className="flex flex-col items-center gap-8">
                  {hasWarnings && (
                     <div className="w-full max-w-[760px] flex flex-col gap-1.5 rounded-md border border-yellow/40 bg-yellow/10 px-3 py-2.5">
                        <span className="text-xs font-semibold text-yellow">{t.typstPreviewWarnings}</span>
                        {result.warnings.map((line, lineIndex) => (
                           <pre key={lineIndex} className="whitespace-pre-wrap break-words font-mono text-[0.7rem] text-yellow/90">{line}</pre>
                        ))}
                     </div>
                  )}
                  {result.pages.map((svg, pageIndex) => (
                     <div
                        key={pageIndex}
                        className="w-full max-w-[760px] shadow-lg rounded-sm overflow-hidden [&_svg]:block [&_svg]:w-full [&_svg]:h-auto"
                        // The SVG is produced by the bundled Typst compiler over the user's own document,
                        // not arbitrary external HTML.
                        dangerouslySetInnerHTML={{ __html: svg }}
                     />
                  ))}
               </div>
            ) : (
               <div className="mt-1 flex flex-col items-center gap-2 py-6 px-3 rounded-lg border border-dashed border-accent/25 bg-accent/[0.03] text-center">
                  <ScanEye size={20} className="text-accent/35" />
                  <span className="text-xs font-medium text-muted/60">{t.typstPreviewEmpty}</span>
               </div>
            )}
         </div>
      </div>
   )
}
