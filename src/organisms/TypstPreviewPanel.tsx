// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'

// -- Icon Imports --
import { RefreshCw, ScanEye } from 'lucide-react'

// -- Type Imports --
import type { DocumintSource } from '../lib/typst/model/promote'

// -- Lib / Context / Hook Imports --
import { NOT_TAURI_SENTINEL, type ClickRegion, type TypstPageDescriptor } from '../lib/typst/compilePreview'
import { diagnosticLines, errorStripOf, quarantineById, type QuarantineSummary } from '../lib/typst/blockDiagnostics'
import { paddedRegionBox } from '../lib/typst/svgMetrics'
import { regionKey } from '../lib/typst/copyRegions'
import { createPageLoadScheduler, type PageLoadScheduler } from '../lib/typst/pageLoadScheduler'
import { focusBlockSourceLine, scrollAndFlash, scrollToCenterWithin } from '../lib/treeNavigation'
import { useLang } from '../contexts/LangContext'
import { useCompileProgress, useTypstCompile } from '../hooks/useTypstCompile'
import { TypstPageImage } from '../molecules/TypstPageImage'
import { TypstCompileStatus } from '../molecules/TypstCompileStatus'
import { TypstDiagnosticsStrip } from '../molecules/TypstDiagnosticsStrip'
import { TypstQuarantineFrame } from '../molecules/TypstQuarantineFrame'

// #########
// # TYPES #
// #########

interface TypstPreviewPanelProps {
   /** The open tab's key, so compiled pages stay with the document they came from. */
   documentKey: string
   /** The Documint document, compiled as the Typst document its promotion produces. */
   source:      DocumintSource
}

interface TypstRenderedPageProps {
   page:       TypstPageDescriptor
   pageIndex:  number
   docTheme:   'light' | 'dark'
   pageLoads:  PageLoadScheduler
   regions:    ClickRegion[]
   selectedId: string | null
   onSelect:   (regionId: string) => void
   /** The shown compile's quarantined blocks by bare block id, framed over their regions. */
   quarantine:  ReadonlyMap<string, QuarantineSummary>
   onGoToError: (blockId: string) => void
}

// ################
// # PAGE COMPONENT #
// ################

/** One rendered page: the compiled page image plus a transparent overlay of clickable hit regions keyed to
 *  the model blocks, clipped to the page. The image is pointer-transparent so the overlay owns the clicks.
 *  The pane is user-resizable, so a ResizeObserver tracks the wrapper's pixel width and the pt->px scale
 *  rescales the regions live. A region hovers with a faint accent ring and, once selected, holds a stronger
 *  one; the click itself is wired by the parent. */
function TypstRenderedPage({ page, pageIndex, docTheme, pageLoads, regions, selectedId, onSelect, quarantine, onGoToError }: TypstRenderedPageProps) {
   const wrapperRef = useRef<HTMLDivElement>(null)
   const [renderedWidth, setRenderedWidth] = useState(0)

   // The wrapper renders at w-full, so its pixel width is the page's rendered width. Track it so the scale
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

   // Aspect is preserved between pt and px, so one scale maps a region's x, y, width, and height alike.
   const scale = renderedWidth > 0 ? renderedWidth / page.widthPt : 0

   return (
      // A dark page takes the app theme's accent; the paper accent is for white paper.
      <div ref={wrapperRef} className="w-full max-w-[760px]" style={docTheme === 'dark' ? { '--paper-accent': 'var(--color-accent-fill)' } as CSSProperties : undefined}>
         <TypstPageImage page={page} pageIndex={pageIndex} renderedWidthPx={renderedWidth} docTheme={docTheme} pageLoads={pageLoads}>
            {scale > 0 && regions.map(region => {
               const isSelected = selectedId === region.id
               // An error panel keeps its own tint; the accent ring alone marks it as selected or hovered.
               const isErrorPanel = quarantine.get(region.id)?.state === 'error'
               return (
                  <button
                     key={regionKey(region)}
                     type="button"
                     data-preview-region-id={region.id}
                     onClick={() => onSelect(region.id)}
                     // Inset box-shadow rings, not borders, so the affordance never shifts the region box.
                     className={`absolute cursor-pointer rounded-[2px] transition-[background-color,box-shadow] ${
                        isSelected
                           ? `${isErrorPanel ? 'bg-transparent' : 'bg-(--paper-accent)/10'} shadow-[inset_0_0_0_2px_var(--paper-accent)]`
                           : `bg-transparent hover:shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--paper-accent)_70%,transparent)]`
                     }`}
                     style={paddedRegionBox(region, scale)}
                  />
               )
            })}
            {scale > 0 && regions.map(region => {
               const blockId = region.id
               const summary = quarantine.get(blockId)
               if (summary === undefined) return null
               return (
                  <TypstQuarantineFrame
                     key={`quarantine-${regionKey(region)}`}
                     box={paddedRegionBox(region, scale)}
                     state={summary.state}
                     onGoToError={() => onGoToError(blockId)}
                  />
               )
            })}
         </TypstPageImage>
      </div>
   )
}

// #############
// # COMPONENT #
// #############

/** The Typst preview of a Documint document: compiles what promoting the document would produce through the
 *  native compiler and stacks the page images vertically. A translation helper beside the Editor and
 *  Markdown panes, never an authoring surface; promotion keeps the block ids, so a page click still reaches
 *  the block in the editor. Recompiles as the document changes and on an explicit refresh; lazy, so nothing
 *  compiles until the pane is mounted. Native-only: in the browser PWA the compiler is absent and a
 *  desktop-only note stands in. */
export function TypstPreviewPanel({ documentKey, source }: TypstPreviewPanelProps) {
   const { t } = useLang()
   const docTheme = source.docTheme

   const { result, lastGoodResult, progress, recompile } = useTypstCompile(documentKey, { kind: 'documint', source })
   const { isCompileSlow } = useCompileProgress(progress)

   // The rendered region the user last clicked, kept so it holds a selection ring across re-renders.
   const [selectedId, setSelectedId] = useState<string | null>(null)
   const scrollRef = useRef<HTMLDivElement>(null)

   // Which page images load now and which wait for idle, measured against the scrolling pane.
   const [pageLoads] = useState(createPageLoadScheduler)
   useEffect(() => {
      const scroller = scrollRef.current
      if (scroller === null) return
      pageLoads.attach(scroller)
      return () => pageLoads.detach()
   }, [pageLoads])

   // A region click selects it and jumps the editor to its block; a region carries its block's id.
   function handleRegionSelect(blockId: string) {
      setSelectedId(blockId)
      scrollAndFlash(`[data-block-id="${blockId}"]`, 'nearest')
   }

   // A block missing from the last good render (added since) has no region, so only the editor reveals it.
   function handleGoToError(blockId: string) {
      const scroller = scrollRef.current
      const region   = scroller?.querySelector(`[data-preview-region-id="${blockId}"]`) ?? null
      if (scroller && region !== null) {
         setSelectedId(blockId)
         scrollToCenterWithin(scroller, region)
      }
      scrollAndFlash(`[data-block-id="${blockId}"]`, 'nearest')
      focusBlockSourceLine(blockId, quarantineById(lastGoodResult).get(blockId)?.blockLine ?? null)
   }

   const isDesktopOnly = result !== null && result.errors.length === 1 && result.errors[0] === NOT_TAURI_SENTINEL
   const errorStrip   = result !== null && !isDesktopOnly ? errorStripOf(result, t) : null
   const warningLines = result !== null && !isDesktopOnly && result.warnings.length > 0 ? diagnosticLines(result, 'warning') : null
   // Frames follow the compile the pages come from, so each one sits over the stand-in it was compiled with.
   const quarantine   = quarantineById(lastGoodResult)

   return (
      <div className="h-full flex flex-col overflow-hidden">
         {/* Toolbar: the manual refresh plus the compile status. */}
         <div className="shrink-0 flex items-center justify-between gap-2 px-2 py-1.5 border-b border-border bg-frame">
            <button
               type="button"
               onClick={recompile}
               className="flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium text-muted hover:text-text hover:bg-hover border border-border transition-colors cursor-pointer"
            >
               <RefreshCw size={13} />
               {t.typstPreviewCompile}
            </button>
            {!isDesktopOnly && (
               <TypstCompileStatus result={result} hasLastGoodResult={lastGoodResult !== null} isCompileSlow={isCompileSlow} />
            )}
         </div>

         <div ref={scrollRef} data-scroll-memory="typst-preview" className="flex-1 min-h-0 overflow-y-auto px-6 py-8 bg-canvas">
            {isDesktopOnly ? (
               <div className="mt-1 flex flex-col items-center gap-2 py-6 px-3 rounded-lg border border-dashed border-border text-center">
                  <ScanEye size={20} className="text-muted" />
                  <span className="text-xs font-medium text-muted">{t.typstPreviewDesktopOnly}</span>
               </div>
            ) : lastGoodResult !== null && lastGoodResult.pages.length > 0 ? (
               // Pages come from the newest good compile (one that quarantined blocks included), so a failed one
               // never blanks them; its errors sit in a strip above. Pages are capped and centered so a wide pane
               // frames them in canvas rather than stretching them to the edges, leaving margin for the eye to rest.
               <div className="flex flex-col items-center gap-8">
                  {(errorStrip !== null || warningLines !== null) && (
                     <div className="w-full max-w-[760px] flex flex-col gap-2">
                        {errorStrip !== null && <TypstDiagnosticsStrip tone="error" title={errorStrip.title} lines={errorStrip.lines} onGoToError={handleGoToError} />}
                        {warningLines !== null && <TypstDiagnosticsStrip tone="warning" title={t.typstPreviewWarnings} lines={warningLines} />}
                     </div>
                  )}
                  {lastGoodResult.pages.map((page, pageIndex) => (
                     <TypstRenderedPage
                        key={`${documentKey}:${pageIndex}`}
                        page={page}
                        pageIndex={pageIndex}
                        docTheme={docTheme}
                        pageLoads={pageLoads}
                        regions={lastGoodResult.clickMap.filter(region => region.page === pageIndex)}
                        selectedId={selectedId}
                        onSelect={handleRegionSelect}
                        quarantine={quarantine}
                        onGoToError={handleGoToError}
                     />
                  ))}
               </div>
            ) : errorStrip !== null ? (
               <div className="flex flex-col gap-2">
                  <TypstDiagnosticsStrip tone="error" title={errorStrip.title} lines={errorStrip.lines} onGoToError={handleGoToError} />
                  {warningLines !== null && <TypstDiagnosticsStrip tone="warning" title={t.typstPreviewWarnings} lines={warningLines} />}
               </div>
            ) : (
               <div className="mt-1 flex flex-col items-center gap-2 py-6 px-3 rounded-lg border border-dashed border-border text-center">
                  <ScanEye size={20} className="text-muted" />
                  <span className="text-xs font-medium text-muted">{t.typstPreviewEmpty}</span>
               </div>
            )}
         </div>
      </div>
   )
}
