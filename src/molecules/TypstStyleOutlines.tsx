/*
 * What prints in the style whose card is open in the Styles panel: a dashed outline around each paragraph and the
 * style's name beside it. One layer for the whole canvas, drawn into each drawn page from the shown compile's regions
 * (pageHosts.ts), so opening a card renders no page. Chrome, never printed; it takes no pointer. Body and the accent
 * have no outline: they are everywhere.
 */

// -- React Imports --
import { useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstShownStyle } from '../contexts/typstShell'

// -- Utils Imports --
import { regionsInStyle } from '../lib/typst/styledRegions'
import { styleName } from '../lib/typst/styles/styleName'

// -- Component Imports --
import { TypstCanvasLabel } from './TypstCanvasLabel'

// -- Type Imports --
import type { ClickRegion } from '../lib/typst/compilePreview'
import type { TypstDocument } from '../lib/typst/model/types'
import type { PageHostStore } from '../lib/typst/pageHosts'

interface TypstStyleOutlinesProps {
   document:     TypstDocument
   /** The shown compile's regions, on every page. */
   regions:      readonly ClickRegion[]
   hosts:        PageHostStore
   /** A page template is open: the main text behind its veil gets no outline. */
   isFlowVeiled: boolean
}

// The outline's gap to the text and the tag's to the outlined block, in pixels at any zoom.
const OUTLINE_GAP_X = 5
const OUTLINE_GAP_Y = 3
const TAG_GAP = 9

export function TypstStyleOutlines({ document, regions, hosts, isFlowVeiled }: TypstStyleOutlinesProps) {
   const { t } = useLang()
   const cardId = useTypstShownStyle()?.shownStyle ?? null
   const pageHosts = useSyncExternalStore(hosts.subscribe, hosts.get, hosts.get)
   if (cardId === null || cardId === 'body' || cardId === 'accent') return null

   const styled = regionsInStyle(document, cardId, regions.filter(region => pageHosts.has(region.page)), isFlowVeiled)
   const name = styleName(t, cardId, document.styles)
   return [...pageHosts].map(([pageIndex, { element, scale }]) => createPortal(
      styled.filter(region => region.page === pageIndex).map((region, index) => (
         <div key={index} aria-hidden="true" data-style-outline={region.id}>
            <div
               className="typst-style-outline"
               style={{
                  left:   region.x * scale - OUTLINE_GAP_X,
                  top:    region.y * scale - OUTLINE_GAP_Y,
                  width:  region.width * scale + OUTLINE_GAP_X * 2,
                  height: region.height * scale + OUTLINE_GAP_Y * 2,
               }}
            />
            <TypstCanvasLabel
               className="typst-style-tag"
               style={{ left: (region.x + region.width) * scale + TAG_GAP, top: (region.y + region.height / 2) * scale }}
            >
               {name}
            </TypstCanvasLabel>
         </div>
      )),
      element,
      `style:${pageIndex}`,
   ))
}
