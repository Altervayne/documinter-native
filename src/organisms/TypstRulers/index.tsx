/*
 * The rulers of the Typst page: a 20 px ruler on the top and the left edge of the scroll area, and the corner box
 * naming the unit, which opens the ruler menu (also on a right-click on either ruler). Zero is the paper's top-left
 * corner; the left ruler starts again at zero on every page and stays blank across the gaps. They are app chrome
 * drawn from the page frames on screen and the compiled page sizes (useTypstRulerView), so they follow zoom and scroll at once and never wait
 * for a compile. Each guide of the page template has a mark on the ruler that measures it; a press on a ruler drags
 * a new guide out (down from the top ruler, right from the left one), a press on a mark moves its guide. The menu's New
 * guide opens the New guide window on the ruler's own measure: a vertical guide at the x pressed on the top ruler, a
 * horizontal one at the y pressed on the left ruler, a vertical one at the page center from the corner. TypstRuledArea
 * lays the canvas out with or without them, keeping the scroll area in place.
 */

// -- React Imports --
import { useRef, useState } from 'react'
import type { MouseEvent, PointerEvent, ReactNode, RefObject } from 'react'

// -- Icon Imports --
import { Ruler } from 'lucide-react'

// -- Type Imports --
import type { ContextMenuEntry } from '../../molecules/ContextMenu'
import type { PageRect, PageSize } from '../../lib/typst/pageContentArea'
import type { RulerPage, RulerSelection } from '../../lib/typst/rulerLayout'
import type { PageGuideLayer } from '../../lib/typst/guideView'
import type { NewGuideAsk } from '../../lib/typst/newGuideDefaults'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useLengthUnit } from '../../contexts/LengthUnitContext'
import { useLengthFormat } from '../../hooks/useLengthFormat'
import { useTypstRulerView } from '../../hooks/useTypstRulerView'

// -- Utils Imports --
import { LENGTH_UNITS, unitName, unitSymbol } from '../../lib/lengthUnits'
import { shortcutText } from '../../lib/shortcuts/shortcutText'
import { guidePageBoxesOf } from '../../lib/typst/canvasPages'
import { rulerPressGuide } from '../../lib/typst/guideGesture'
import { ruledGridStyle, ruledScrollCellStyle } from '../../lib/typst/rulerLayout'
import { RULER_SIZE_PX } from '../../lib/typst/rulerScale'

// -- Component Imports --
import { ContextMenu } from '../../molecules/ContextMenu'
import { RulerGuideMarks } from './RulerGuideMarks'
import { RulerTicks } from './RulerTicks'

import './typstRulers.css'

// #############
// # CONSTANTS #
// #############

const MENU_WIDTH_PX = 224

// Where the menu opens under the corner box.
const MENU_OFFSET_X_PX = 2
const MENU_GAP_PX = 4

// #########
// # TYPES #
// #########

/** Where the ruler menu was opened: the point, the ruler or the corner it was opened from, and the page the top ruler
 *  followed then. */
interface RulerMenuPlace {
   x:            number
   y:            number
   side:         'top' | 'left' | 'corner'
   followedPage: number | null
}

interface TypstRulersProps {
   areaRef:     RefObject<HTMLDivElement | null>
   scrollRef:   RefObject<HTMLDivElement | null>
   /** Each page's text area in page points, by page index: the margins are shaded around it. */
   bodies:      readonly PageRect[]
   /** The drawn pages' sizes, by page index. */
   pages:       readonly PageSize[]
   selection:   RulerSelection
   /** The percent the page is shown at. Not drawn: a new one renders the rulers, which measure the pages again before
    *  the frame paints. */
   zoomPercent: number | null
   onHide:      () => void
   /** Each page's guides, by page index. */
   guides:      readonly PageGuideLayer[]
   /** The View menu's Guides, offered in the ruler menu too. */
   showGuides:  boolean
   onToggleGuides: () => void
   /** A press on a ruler, which drags a guide out or moves the guide whose mark it is on. */
   onGuidePress: (side: 'top' | 'left', event: PointerEvent<HTMLDivElement>) => void
   /** The menu's New guide: opens the New guide window on this guide. */
   onNewGuide:   (ask: NewGuideAsk) => void
}

interface TypstRuledAreaProps {
   areaRef:     RefObject<HTMLDivElement | null>
   showsRulers: boolean
   /** The rulers, laid in the grid's first row and column while shown. */
   rulers:      ReactNode
   /** The scroll area, which keeps its place (and its scroll) when the rulers come or go. */
   children:    ReactNode
}

// ##############
// # COMPONENTS #
// ##############

/** The canvas pane under its toolbar and banners: the rulers around the scroll area, or the scroll area alone. */
export function TypstRuledArea({ areaRef, showsRulers, rulers, children }: TypstRuledAreaProps) {
   return (
      <div ref={areaRef} data-typst-ruled="" className="typst-ruled relative min-h-0 flex-1 overflow-hidden" style={ruledGridStyle(showsRulers)}>
         <div className="relative flex min-h-0 min-w-0 flex-col" style={ruledScrollCellStyle(showsRulers)}>
            {children}
         </div>
         {/* After the scroll area, so its ref is set when the rulers first measure it. */}
         {showsRulers && rulers}
      </div>
   )
}

export function TypstRulers({ areaRef, scrollRef, bodies, pages: pageSizes, selection, onHide, guides, showGuides, onToggleGuides, onGuidePress, onNewGuide }: TypstRulersProps) {
   const { t } = useLang()
   const format = useLengthFormat()
   const { setUnit } = useLengthUnit()
   const {
      pages, nearPages: nearIndices, topPage: topIndex, topGroupRef, leftGroupRef, topStripRef, leftStripRef, topMarkRef, leftMarkRef,
   } = useTypstRulerView({ areaRef, scrollRef, bodies, pages: pageSizes, selectionTopPage: selection.topPage, pageCount: bodies.length })
   const [menuAt, setMenuAt] = useState<RulerMenuPlace | null>(null)
   const cornerRef = useRef<HTMLButtonElement>(null)
   // A press on the corner while its menu is open closes the menu; the click that follows must not open it again.
   const closedByPress = useRef(false)

   const pageOf = (index: number | null): RulerPage | undefined => pages.find(page => page.index === index)
   const topPage = pageOf(topIndex)
   const selectedPage = pageOf(selection.topPage)
   const topBox = selection.boxes.find(box => box.page === selection.topPage)
   const nearPages = nearIndices.map(pageOf).filter(page => page !== undefined)

   // Three layers per ruler (the tones, the selection, the ticks), so a selection that changes or moves leaves the
   // tones and ticks as they were drawn.
   const topTones = topPage === undefined ? null : <PageTones side="top" page={topPage} body={bodies[topPage.index]} />
   const topBand = selectedPage === undefined || topBox === undefined ? null : (
      <SelectionBand
         side="top"
         from={selectedPage.left + topBox.rect.x * selectedPage.pxPerPt}
         to={selectedPage.left + (topBox.rect.x + topBox.rect.width) * selectedPage.pxPerPt}
      />
   )
   const topTicks = topPage === undefined ? null : (
      <RulerTicks
         side="top"
         originPx={topPage.left}
         pxPerPt={topPage.pxPerPt}
         extentMm={topPage.widthMm}
         unit={format.unit}
         decimalSeparator={format.decimalSeparator}
      />
   )
   const leftTones = nearPages.map(page => <PageTones key={page.index} side="left" page={page} body={bodies[page.index]} />)
   const leftBands = nearPages.flatMap(page => selection.boxes
      .filter(box => box.page === page.index)
      .map((box, position) => (
         <SelectionBand
            key={`${page.index}:${position}`}
            side="left"
            from={page.top + box.rect.y * page.pxPerPt}
            to={page.top + (box.rect.y + box.rect.height) * page.pxPerPt}
         />
      )))
   const topGuideLayer = topPage === undefined ? undefined : guides[topPage.index]
   const topGuides = topPage === undefined || topGuideLayer === undefined ? null : (
      <RulerGuideMarks side="top" layer={topGuideLayer} originPx={topPage.left} pxPerPt={topPage.pxPerPt} />
   )
   const leftGuides = nearPages.map(page => {
      const layer = guides[page.index]
      return layer === undefined ? null : <RulerGuideMarks key={page.index} side="left" layer={layer} originPx={page.top} pxPerPt={page.pxPerPt} />
   })
   const leftTicks = nearPages.map(page => (
      <RulerTicks
         key={page.index}
         side="left"
         originPx={page.top}
         pxPerPt={page.pxPerPt}
         extentMm={page.heightMm}
         unit={format.unit}
         decimalSeparator={format.decimalSeparator}
      />
   ))

   function toggleMenu(): void {
      if (closedByPress.current) {
         closedByPress.current = false
         return
      }
      const box = cornerRef.current?.getBoundingClientRect()
      if (box !== undefined) setMenuAt({ x: box.left + MENU_OFFSET_X_PX, y: box.bottom + MENU_GAP_PX, side: 'corner', followedPage: topIndex })
   }

   function openMenuAtPointer(side: RulerMenuPlace['side'], event: MouseEvent): void {
      event.preventDefault()
      setMenuAt({ x: event.clientX, y: event.clientY, side, followedPage: topIndex })
   }

   function openNewGuide(place: RulerMenuPlace): void {
      const scroller = scrollRef.current
      const ask = scroller === null ? null : rulerPressGuide(place.side, guidePageBoxesOf(scroller), place.x, place.y, place.followedPage, format.unit)
      if (ask !== null) onNewGuide(ask)
   }

   const entries: ContextMenuEntry[] = [
      { type: 'title', label: t.typstRulerOptions, icon: <Ruler size={14} /> },
      { type: 'header', label: t.typstRulerUnitsAll },
      {
         type:       'segmented',
         label:      t.typstRulerUnitsAll,
         hidesLabel: true,
         value:      format.unit,
         options:    LENGTH_UNITS.map(unit => ({ value: unit, label: unitSymbol(unit, format), title: unitName(unit, t) })),
         onChange:   value => {
            const unit = LENGTH_UNITS.find(candidate => candidate === value)
            if (unit !== undefined) setUnit(unit)
         },
      },
      { type: 'separator' },
      { label: t.typstViewGuides, shortcut: shortcutText('guides', t), checked: showGuides, onSelect: onToggleGuides },
      { id: 'new-guide', label: t.typstGuideNew, onSelect: () => { if (menuAt !== null) openNewGuide(menuAt) } },
      { type: 'separator' },
      { label: t.typstHideRulers, shortcut: shortcutText('rulers', t), onSelect: onHide },
   ]

   return (
      <>
         <button
            ref={cornerRef}
            type="button"
            data-ruler-corner=""
            className="typst-ruler-corner"
            style={{ gridRow: 1, gridColumn: 1 }}
            title={t.typstRulerOptions}
            aria-label={t.typstRulerOptions}
            aria-haspopup="menu"
            aria-expanded={menuAt !== null}
            onPointerDown={() => { closedByPress.current = menuAt !== null }}
            onClick={toggleMenu}
            onContextMenu={event => openMenuAtPointer('corner', event)}
         >
            {unitSymbol(format.unit, format)}
         </button>

         <div
            ref={topStripRef}
            data-ruler="top"
            data-guides=""
            className="typst-ruler"
            style={{ gridRow: 1, gridColumn: 2 }}
            onPointerDown={event => onGuidePress('top', event)}
            onContextMenu={event => openMenuAtPointer('top', event)}
         >
            <svg width="100%" height={RULER_SIZE_PX} aria-hidden="true">
               <g ref={topGroupRef}>
                  {topTones}
                  {topBand}
                  {topTicks}
                  {topGuides}
               </g>
            </svg>
            <div ref={topMarkRef} data-ruler-pointer="" className="typst-ruler-pointer" />
         </div>

         <div
            ref={leftStripRef}
            data-ruler="left"
            data-guides=""
            className="typst-ruler"
            style={{ gridRow: 2, gridColumn: 1 }}
            onPointerDown={event => onGuidePress('left', event)}
            onContextMenu={event => openMenuAtPointer('left', event)}
         >
            <svg width={RULER_SIZE_PX} height="100%" aria-hidden="true">
               <g ref={leftGroupRef}>
                  {leftTones}
                  {leftBands}
                  {leftTicks}
                  {leftGuides}
               </g>
            </svg>
            <div ref={leftMarkRef} data-ruler-pointer="" className="typst-ruler-pointer" />
         </div>

         {menuAt !== null && (
            <ContextMenu position={menuAt} entries={entries} width={MENU_WIDTH_PX} onClose={() => setMenuAt(null)} />
         )}
      </>
   )
}

interface PageTonesProps {
   side: 'top' | 'left'
   page: RulerPage
   /** The page's text area in page points. */
   body: PageRect | undefined
}

/** A page on a ruler: the paper in the margins' tone, its text area lighter. Off the paper the ruler keeps its own
 *  darkest tone. */
function PageTones({ side, page, body }: PageTonesProps) {
   if (side === 'top') {
      return (
         <g data-ruler-page={page.index}>
            <rect className="typst-ruler-margin" x={page.left} y={0} width={page.width} height={RULER_SIZE_PX} />
            {body !== undefined && (
               <rect className="typst-ruler-body" x={page.left + body.x * page.pxPerPt} y={0} width={Math.max(0, body.width * page.pxPerPt)} height={RULER_SIZE_PX} />
            )}
         </g>
      )
   }
   return (
      <g data-ruler-page={page.index}>
         <rect className="typst-ruler-margin" x={0} y={page.top} width={RULER_SIZE_PX} height={page.height} />
         {body !== undefined && (
            <rect className="typst-ruler-body" x={0} y={page.top + body.y * page.pxPerPt} width={RULER_SIZE_PX} height={Math.max(0, body.height * page.pxPerPt)} />
         )}
      </g>
   )
}

interface SelectionBandProps {
   side: 'top' | 'left'
   /** The selection's near and far edges along the ruler, in content pixels. */
   from: number
   to:   number
}

/** The selection on a ruler: a band from its one edge to the other, each edge a line. */
function SelectionBand({ side, from, to }: SelectionBandProps) {
   const near = Math.round(from) + 0.5
   const far = Math.round(to) + 0.5
   return side === 'top' ? (
      <g data-ruler-selection="">
         <rect className="typst-ruler-selection" x={from} y={0} width={Math.max(0, to - from)} height={RULER_SIZE_PX} />
         <line className="typst-ruler-selection-edge" x1={near} y1={0} x2={near} y2={RULER_SIZE_PX} />
         <line className="typst-ruler-selection-edge" x1={far} y1={0} x2={far} y2={RULER_SIZE_PX} />
      </g>
   ) : (
      <g data-ruler-selection="">
         <rect className="typst-ruler-selection" x={0} y={from} width={RULER_SIZE_PX} height={Math.max(0, to - from)} />
         <line className="typst-ruler-selection-edge" x1={0} y1={near} x2={RULER_SIZE_PX} y2={near} />
         <line className="typst-ruler-selection-edge" x1={0} y1={far} x2={RULER_SIZE_PX} y2={far} />
      </g>
   )
}
