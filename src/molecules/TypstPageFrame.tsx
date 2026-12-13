/*
 * One page of the canvas as a sheet: its frame at the page's size, carrying the page's facts for what reads the page
 * from the DOM (a drop, the rulers, the priority page), and its image, double-buffered (TypstPageImage.tsx). Every page
 * of the document has one, mounted for good; what is drawn over a page in view (TypstCanvasPage.tsx) comes as its
 * children, at the frame's pt->px scale. The frame reads its own facts from the canvas's frame store (pageFrames.ts),
 * so an edit or a compile that left its page as it was renders none of it. A zoomed page is given its width; at fit
 * width a ResizeObserver tracks the rendered width so the scale follows the pane. The frame offers itself to the
 * caret and the text selection layers (pageHosts.ts).
 */

// -- React Imports --
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'

// -- Type Imports --
import type { PageFrameStore } from '../lib/typst/pageFrames'
import type { PageHostStore } from '../lib/typst/pageHosts'
import type { PageLoadScheduler } from '../lib/typst/pageLoadScheduler'

// -- Context Imports --
import { PageFrameContext } from '../contexts/PageFrameContext'

// -- Hook Imports --
import { useSettledNumber } from '../hooks/useSettledNumber'

// -- Component Imports --
import { TypstPageImage } from './TypstPageImage'

// #########
// # TYPES #
// #########

interface TypstPageFrameProps {
   pageIndex: number
   frames:    PageFrameStore
   docTheme:  'light' | 'dark'
   pageLoads: PageLoadScheduler
   /** Where the caret and the text selection layers find this page. */
   textHosts: PageHostStore
   /** The document tab whose text fields the page asks for near the view (TypstPageImage.tsx). */
   fieldDocument?: string
   /** What is drawn over the page, once it has a scale, given that pt->px scale. */
   children?: (scale: number) => ReactNode
}

// #############
// # CONSTANTS #
// #############

// How long a zoom or a resize rests before the page asks its image at the new density.
const DENSITY_SETTLE_MS = 200

// #############
// # COMPONENT #
// #############

export function TypstPageFrame({ pageIndex, frames, docTheme, pageLoads, textHosts, fieldDocument, children }: TypstPageFrameProps) {
   const facts = useSyncExternalStore(listener => frames.subscribe(pageIndex, listener), () => frames.facts(pageIndex))
   const frameRef = useRef<HTMLDivElement>(null)
   const [renderedWidth, setRenderedWidth] = useState(0)
   const hasFacts = facts !== undefined

   useEffect(() => {
      const element = frameRef.current
      if (element === null || typeof ResizeObserver === 'undefined') return
      const observer = new ResizeObserver(entries => {
         const width = entries[0]?.contentRect.width
         if (width !== undefined) setRenderedWidth(width)
      })
      observer.observe(element)
      return () => observer.disconnect()
   }, [hasFacts])

   // Aspect is preserved between pt and px, so one scale maps a region's x, y, width, and height alike.
   const displayWidthPx = facts?.displayWidthPx
   const layoutWidth = displayWidthPx ?? renderedWidth
   const scale = facts !== undefined && layoutWidth > 0 ? layoutWidth / facts.page.widthPt : 0
   const densityWidth = useSettledNumber(layoutWidth, DENSITY_SETTLE_MS)

   // Before the paint, so a caret or a selection moving onto this page draws in the same frame.
   useLayoutEffect(() => {
      const element = frameRef.current
      if (element === null || scale <= 0) return
      textHosts.set(pageIndex, { element, scale })
      return () => textHosts.remove(pageIndex, element)
   }, [textHosts, pageIndex, scale])

   if (facts === undefined) return null
   const { page } = facts
   return (
      <div
         ref={frameRef}
         data-page-index={pageIndex}
         data-page-master={facts.masterId}
         data-page-width-pt={page.widthPt}
         data-page-height-pt={page.heightPt}
         data-page-density-width={densityWidth}
         className={`relative shrink-0 ${displayWidthPx === undefined ? 'w-full max-w-[760px]' : ''}`}
         style={{ width: displayWidthPx }}
      >
         <TypstPageImage
            page={page}
            pageIndex={pageIndex}
            renderedWidthPx={densityWidth}
            displayWidthPx={displayWidthPx}
            standbyWidthPx={facts.standbyWidthPx}
            docTheme={docTheme}
            pageLoads={pageLoads}
            fieldDocument={fieldDocument}
            onShown={hash => frames.noteShown(pageIndex, hash)}
         />
         <PageFrameContext value={frameRef}>{scale > 0 && children?.(scale)}</PageFrameContext>
      </div>
   )
}
