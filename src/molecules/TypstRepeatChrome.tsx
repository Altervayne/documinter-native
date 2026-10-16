/*
 * A repeat's chrome over one page, never printed (repeatChrome.ts says what goes where). At rest a light violet
 * bracket down the left of the copies, its tag on hover, a click on it selecting the group. While the group is
 * selected the bracket at full strength with its tag read upward in the left margin (cut with an ellipsis when longer
 * than the bracket, its whole text on hover), a faint outline on each copy, and a dashed linked ring on the selected
 * node in every copy but the picked one, flashing once when an edit lands. A repeat printing no copy keeps a
 * hairline where it would print, like a hidden block's: "Repeat: choose the array" as a button opening the array
 * menu, or "exhibitors: 0 items" (at the top of the first page for a Repeat alone in the main flow). A click on the
 * hairline selects the repeat; a right-click opens its menu. A copy taller than a page, selected or not, is ringed in
 * amber down to the paper's bottom edge, where a hatched band marks the cut with "Taller than a page: cut off when
 * printed". A table printing a tree is a group of its own: its bracket runs along the table's left edge and its tag
 * leads with the tree glyph.
 */

// -- React Imports --
import { useState } from 'react'
import type { MouseEvent } from 'react'

// -- Icon Imports --
import { ListTree, Repeat, TriangleAlert } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { copyAttribute, regionKey } from '../lib/typst/copyRegions'
import { findNode } from '../lib/typst/model/nodeIndex'
import { hiddenMarkersOnPage } from '../lib/typst/press/pageRuleMarks'
import { paddedRegionBox } from '../lib/typst/svgMetrics'

// -- Type Imports --
import type { ClickRegion } from '../lib/typst/compilePreview'
import type { NodeId } from '../lib/typst/model/types'
import type { NoCopyReason } from '../lib/typst/press/hiddenNodes'
import type { GroupBracket, PageRepeatChrome, TooTallCopy } from '../lib/typst/press/repeatChrome'
import type { PageRect } from '../lib/typst/pageContentArea'

import './typstRepeatChrome.css'

interface TypstRepeatChromeProps {
   page:          number
   scale:         number
   pageHeightPt:  number
   /** The page's content area, where a Repeat alone in the main flow keeps its hairline on the first page. */
   contentArea:   PageRect
   clickMap:      readonly ClickRegion[]
   chrome:        PageRepeatChrome
   /** The repeats printing no copy with the active sample, and why. */
   noCopy:        ReadonlyMap<NodeId, NoCopyReason>
   /** A bracket's tag, "For each: exhibitors (6)". */
   tagOf:         (holderId: NodeId) => string
   /** The linked rings' flash: a new serial plays it once, null keeps them still. */
   pulse:         number | null
   /** False while the selected placed item of a template is carried by a gesture: its echoes stand for its other
    *  copies until the page lands. */
   showsLinked?:  boolean
   /** The copies of Repeats taller than a page, on every page; this page draws its own. */
   tooTall?:      readonly TooTallCopy[]
   onSelect:      (holderId: NodeId) => void
   /** The hairline's "Repeat: choose the array" was pressed, at its button's screen box. */
   onChooseArray: (repeatId: NodeId, anchor: DOMRect) => void
}

// Where the bracket and its tag sit left of the copies, in screen pixels.
const BRACKET_OFFSET_PX = 9
const TAG_OFFSET_PX = 31
// The tag is never cut shorter than this, however short its bracket.
const TAG_MIN_LENGTH_PX = 48
// The hatched band at the paper's bottom edge over a copy taller than a page, in points (7 mm), and the cue's tag
// inset from the copy's left edge, in screen pixels.
const CUT_BAND_PT = 7 * 72 / 25.4
const CUT_TAG_INSET_PX = 6

export function TypstRepeatChrome({
   page, scale, pageHeightPt, contentArea, clickMap, chrome, noCopy, tagOf, pulse, showsLinked = true, tooTall = [], onSelect, onChooseArray,
}: TypstRepeatChromeProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const { document } = editing
   const [hoveredId, setHoveredId] = useState<NodeId | null>(null)
   const placed = noCopy.size === 0 ? [] : hiddenMarkersOnPage(document, new Set(noCopy.keys()), clickMap, page)
   // With nothing else of the main flow drawn there is no neighbour to place it by: the top of the first page.
   const alone = page !== 0 ? [] : [...noCopy.keys()].filter(nodeId => findNode(document, nodeId)?.parent.kind === 'flow'
      && !document.flow.some(node => node.id !== nodeId && clickMap.some(region => region.id === node.id)))
   const hairlines = [...placed, ...alone.map(nodeId => ({ nodeId, x: contentArea.x, y: contentArea.y, width: contentArea.width }))]

   function bracketTag(bracket: GroupBracket, height: number) {
      const text = tagOf(bracket.holderId)
      return (
         <div
            data-repeat-tag={bracket.holderId}
            title={text}
            className="repeat-tag"
            style={{ left: bracket.x * scale - TAG_OFFSET_PX, top: bracket.top * scale, maxHeight: Math.max(TAG_MIN_LENGTH_PX, height) }}
         >
            {bracket.isTree ? <ListTree size={11} className="shrink-0" /> : <Repeat size={11} className="shrink-0" />}
            <span className="repeat-tag-text">{text}</span>
         </div>
      )
   }

   function chooseArray(repeatId: NodeId, event: MouseEvent<HTMLButtonElement>): void {
      event.stopPropagation()
      editing.select(repeatId)
      onChooseArray(repeatId, event.currentTarget.getBoundingClientRect())
   }

   return (
      <>
         {chrome.copyOutlines.map(region => (
            <div
               key={`outline-${regionKey(region)}`}
               data-copy-outline={region.copy?.join('.')}
               className="repeat-copy-outline"
               style={{ left: region.x * scale, top: region.y * scale, width: region.width * scale, height: region.height * scale }}
            />
         ))}
         {showsLinked && chrome.linkedRings.map(region => (
            <div
               key={`linked-${regionKey(region)}-${pulse ?? 0}`}
               data-linked-ring={region.copy?.join('.')}
               className={pulse === null ? 'repeat-linked-ring' : 'repeat-linked-ring is-pulse'}
               style={paddedRegionBox(region, scale)}
            />
         ))}
         {chrome.brackets.map(bracket => {
            const bottom = Math.min(bracket.bottom, pageHeightPt)
            const height = Math.max(0, (bottom - bracket.top) * scale)
            const box = { left: bracket.x * scale - BRACKET_OFFSET_PX, top: bracket.top * scale, height }
            if (bracket.isActive) {
               return (
                  <span key={bracket.holderId}>
                     <div data-repeat-bracket={bracket.holderId} className="repeat-bracket" style={box} />
                     {bracket.showsTag && bracketTag(bracket, height)}
                  </span>
               )
            }
            return (
               <span key={bracket.holderId}>
                  <div
                     data-repeat-bracket={bracket.holderId}
                     className="repeat-bracket is-rest"
                     style={box}
                     onMouseEnter={() => setHoveredId(bracket.holderId)}
                     onMouseLeave={() => setHoveredId(current => (current === bracket.holderId ? null : current))}
                     onClick={event => { event.stopPropagation(); onSelect(bracket.holderId) }}
                  />
                  {hoveredId === bracket.holderId && bracketTag(bracket, height)}
               </span>
            )
         })}
         {tooTall.filter(entry => entry.page === page).map(({ region }) => {
            const left = region.x * scale
            const width = region.width * scale
            const top = region.y * scale
            const paperBottom = pageHeightPt * scale
            const band = CUT_BAND_PT * scale
            return (
               <span key={`cut-${regionKey(region)}`}>
                  <div data-too-tall={copyAttribute(region.copy)} className="repeat-cut-ring" style={{ left, top, width, height: Math.max(0, paperBottom - top) }} />
                  <div className="repeat-cut-band" style={{ left, top: paperBottom - band, width, height: band }} />
                  <div className="repeat-cut-tag" style={{ left: left + CUT_TAG_INSET_PX, top: paperBottom - band - CUT_TAG_INSET_PX }}>
                     <TriangleAlert size={12} className="shrink-0" />{t.typstTooTallCue}
                  </div>
               </span>
            )
         })}
         {hairlines.map(marker => {
            const node = findNode(document, marker.nodeId)?.node
            const reason = noCopy.get(marker.nodeId)
            const array = node?.kind === 'repeat' ? node.array ?? '' : node?.kind === 'grid' ? node.repeat?.array ?? '' : ''
            const isSelected = editing.selectedId === marker.nodeId
            return (
               <div
                  key={marker.nodeId}
                  data-hidden-node-id={marker.nodeId}
                  data-repeat-hairline={reason}
                  className={isSelected ? 'repeat-hairline is-selected' : 'repeat-hairline'}
                  style={{ left: marker.x * scale, top: marker.y * scale, width: marker.width * scale }}
                  onClick={event => { event.stopPropagation(); editing.select(marker.nodeId) }}
               >
                  {reason === 'noArray' ? (
                     <button type="button" data-repeat-choose={marker.nodeId} className="repeat-hairline-tag is-button" onClick={event => chooseArray(marker.nodeId, event)}>
                        <Repeat size={12} className="shrink-0" />{t.typstRepeatChoose}
                     </button>
                  ) : (
                     <span className="repeat-hairline-tag">
                        <Repeat size={12} className="shrink-0" />{t.typstZeroItems.replace('{array}', () => array)}
                     </span>
                  )}
               </div>
            )
         })}
      </>
   )
}
