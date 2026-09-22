// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Icon Imports --
import { RefreshCw, Loader2, TriangleAlert, ScanEye } from 'lucide-react'

// -- Type Imports --
import type { DocMeta, Section } from '../types'
import type { DocFormat } from '../lib/format'

// -- Lib / Context / Hook Imports --
import { NOT_TAURI_SENTINEL, type ClickRegion } from '../lib/typst/compilePreview'
import { parsePageWidthPt, REGION_PADDING_PX } from '../lib/typst/svgMetrics'
import { scrollAndFlash } from '../lib/treeNavigation'
import { useLang } from '../contexts/LangContext'
import { useTypstCompile } from '../hooks/useTypstCompile'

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

interface TypstRenderedPageProps {
   svg:        string
   regions:    ClickRegion[]
   selectedId: string | null
   onSelect:   (regionId: string) => void
}

// ################
// # PAGE COMPONENT #
// ################

/** One rendered page: the compiler's SVG plus a transparent overlay of clickable hit regions keyed to the
 *  model blocks. The SVG is injected read-only and made pointer-transparent so the overlay owns the
 *  clicks. The pane is user-resizable, so a ResizeObserver tracks the wrapper's pixel width and the
 *  pt->px scale rescales the regions live. A region hovers with a faint accent ring and, once selected,
 *  holds a stronger one; the click itself is wired by the parent. */
function TypstRenderedPage({ svg, regions, selectedId, onSelect }: TypstRenderedPageProps) {
   const wrapperRef = useRef<HTMLDivElement>(null)
   const [renderedWidth, setRenderedWidth] = useState(0)

   // The wrapper renders at w-full, so its pixel width is the SVG's rendered width. Track it so the scale
   // follows the pane as the user resizes it.
   useEffect(() => {
      const element = wrapperRef.current
      if (!element || typeof ResizeObserver === 'undefined') return
      const observer = new ResizeObserver(entries => {
         const width = entries[0]?.contentRect.width
         if (width === undefined) return
         setRenderedWidth(width)
      })
      observer.observe(element)
      return () => observer.disconnect()
   }, [])

   const pageWidthPt = parsePageWidthPt(svg)
   // Aspect is preserved between pt and px, so one scale maps a region's x, y, width, and height alike.
   const scale = pageWidthPt !== null && renderedWidth > 0 ? renderedWidth / pageWidthPt : 0

   return (
      <div ref={wrapperRef} className="relative w-full max-w-[760px] shadow-lg rounded-sm overflow-hidden">
         <div
            className="[&_svg]:block [&_svg]:w-full [&_svg]:h-auto [&_svg]:pointer-events-none"
            // The SVG is produced by the bundled Typst compiler over the user's own document, not
            // arbitrary external HTML.
            dangerouslySetInnerHTML={{ __html: svg }}
         />
         {scale > 0 && regions.map(region => {
            const isSelected = selectedId === region.id
            return (
               <button
                  key={region.id}
                  type="button"
                  onClick={() => onSelect(region.id)}
                  // Inset box-shadow rings, not borders, so the affordance never shifts the region box.
                  className={`absolute cursor-pointer rounded-[2px] transition-[background-color,box-shadow] ${
                     isSelected
                        ? 'bg-accent/10 shadow-[inset_0_0_0_2px_var(--color-accent)]'
                        : 'bg-transparent hover:bg-accent/8 hover:shadow-[inset_0_0_0_1.5px_var(--color-accent)]'
                  }`}
                  style={{
                     left:   region.x * scale - REGION_PADDING_PX,
                     top:    region.y * scale - REGION_PADDING_PX,
                     width:  region.width * scale + REGION_PADDING_PX * 2,
                     height: region.height * scale + REGION_PADDING_PX * 2,
                  }}
               />
            )
         })}
      </div>
   )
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

   const { result, isCompiling, recompile } = useTypstCompile(meta, sections, format, docTheme, docAccent)

   // The rendered region the user last clicked, kept so it holds a selection ring across re-renders.
   const [selectedId, setSelectedId] = useState<string | null>(null)

   // A region click selects it and jumps the editor to its block. The click-map id is the `blk-` label;
   // the editor keys each block wrapper by the bare block id, so strip the prefix before the lookup.
   function handleRegionSelect(regionId: string) {
      setSelectedId(regionId)
      scrollAndFlash(`[data-block-id="${regionId.replace(/^blk-/, '')}"]`, 'nearest')
   }

   const isDesktopOnly = result !== null && result.errors.length === 1 && result.errors[0] === NOT_TAURI_SENTINEL
   const hasWarnings   = result !== null && !isDesktopOnly && result.warnings.length > 0

   return (
      <div className="h-full flex flex-col overflow-hidden">
         {/* Toolbar: the manual refresh plus a compiling indicator. */}
         <div className="shrink-0 flex items-center justify-between gap-2 px-2 py-1.5 border-b border-border">
            <button
               type="button"
               onClick={recompile}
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
                     <TypstRenderedPage
                        key={pageIndex}
                        svg={svg}
                        regions={result.clickMap.filter(region => region.page === pageIndex)}
                        selectedId={selectedId}
                        onSelect={handleRegionSelect}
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
