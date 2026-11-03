/*
 * How the page templates' guides show on the Typst page and its rulers, and how they join the snapping of placed
 * items. A page draws the guides of its own template that lie on its paper; a guide being dragged shows where it is
 * going on every page of that template, a guide on its way out leaves a dashed ghost where it was, and a new guide
 * shows where it would land, in the color of the category it goes to. The New guide window's guide shows dashed where it
 * would go, guides shown or not. Each line carries the color of its guide and whether its category is locked. Guides of
 * a hidden category draw nothing and catch nothing; locked ones still catch. A guide joins
 * the snapping as a box with no thickness across the page, whose other edges are the page's own, so the placed
 * snapping math needs nothing new; a snap line lying on a guide lights the guide instead of drawing a dashed line.
 */

// -- Type Imports --
import type { PageGuide, PageMaster, TypstDocument } from './model/types'
import type { PageRect, PageSize } from './pageContentArea'
import type { SnapGuide } from './placedTransform'
import type { GuideAxis } from './guideGesture'

// -- Utils Imports --
import { guideCategoryOf, guideColorOf, isGuideLocked, isGuideShown } from './model/guideCategories'
import { guideMillimetres, guidesOf } from './model/guideOperations'
import { PT_PER_MM } from './pageContentArea'
import { guideExtentPt, pagePaperMm } from './guideGesture'

// #############
// # CONSTANTS #
// #############

/** The id a guide being dragged out of a ruler shows under until it lands. */
export const NEW_GUIDE_ID = 'new-guide'

/** The id the New guide window's guide shows under while the window is open. */
export const GUIDE_PREVIEW_ID = 'guide-preview'

/** The width across a guide of the strip that picks it on the page, in screen pixels: the line plus four each side. */
export const GUIDE_STRIP_PX = 9

// A snap line and a guide this close, in points, are one line; a guide this far past its paper is still on it.
const SAME_LINE_PT = 0.01

// #########
// # TYPES #
// #########

/** A guide being dragged, as the page and the rulers show it: on the template `masterId`, the guide `guideId`
 *  (null for a new one), where it would land (null while it would land nowhere), and whether it is on its way out. */
export interface GuideDragPreview {
   masterId: string
   guideId:  string | null
   axis:     GuideAxis
   mm:       number | null
   snapped:  boolean
   removing: boolean
   /** The category a new guide goes to; absent for Uncategorized. */
   category?: string
}

/** The guide the New guide window would add: on every page of the template `masterId`, `mm` from the paper's left or
 *  top edge, in the color of the category it goes to. */
export interface GuidePreview {
   masterId: string
   axis:     GuideAxis
   mm:       number
   color:    string
}

/** One guide line as a page or a ruler draws it, at `atPt` from the paper's left or top edge. */
export interface GuideLineView {
   id:         string
   axis:       GuideAxis
   atPt:       number
   isSelected: boolean
   /** Something snaps to it, or it snaps while it is dragged: drawn in the selection color. */
   isLit:      boolean
   isFlashing: boolean
   /** The guide's own color, else its category's. */
   color:      string
   /** Its category is locked: drawn dashed, with a hollow mark. */
   isLocked:   boolean
   /** Being dragged: drawn at full strength wherever it is. */
   isDragged:  boolean
   /** Where a guide on its way out was. */
   isGhost:    boolean
}

/** A page's guides as the page and the rulers draw them. */
export interface PageGuideLayer {
   masterId: string
   lines:    readonly GuideLineView[]
}

interface PageGuideLayerInput {
   /** The categories, which give each guide its color and lock. */
   document:      TypstDocument
   master:        PageMaster
   page:          PageSize
   /** The View menu's Guides. */
   isShown:       boolean
   drag:          GuideDragPreview | null
   selectedGuide: { masterId: string; guideId: string } | null
   flashGuide:    { masterId: string; guideId: string } | null
   /** The guides something snaps to on this page. */
   litIds:        ReadonlySet<string>
   /** The New guide window's guide, null while the window is closed. */
   preview:       GuidePreview | null
}

// ##############
// # PUBLIC API #
// ##############

/** A guide's position in points from the edge of the page's paper. */
export function guidePt(guide: PageGuide, page: PageSize): number {
   return guideMillimetres(guide, pagePaperMm(page)) * PT_PER_MM
}

/** Whether a guide lies on a page's paper: one past it (after the paper changed) is kept but neither drawn nor
 *  snapped to. */
export function isGuideOnPaper(guide: PageGuide, page: PageSize): boolean {
   return guidePt(guide, page) <= guideExtentPt(guide.axis, page) + SAME_LINE_PT
}

/** The guides of a page as snap targets for a placed item: a box with no thickness across the page for each guide
 *  on the paper. None while the guides are hidden; `guides` holds only the shown ones (guideCategories.ts
 *  shownGuides). */
export function guideSnapBoxes(guides: readonly PageGuide[], page: PageSize, isShown: boolean): PageRect[] {
   if (!isShown) return []
   return guides
      .filter(guide => isGuideOnPaper(guide, page))
      .map(guide => (guide.axis === 'vertical'
         ? { x: guidePt(guide, page), y: 0, width: 0, height: page.heightPt }
         : { x: 0, y: guidePt(guide, page), width: page.widthPt, height: 0 }))
}

/** Splits a placed item's snap lines on a page into the guides they light and the lines still drawn dashed. */
export function splitLitGuides(snaps: readonly SnapGuide[], guides: readonly PageGuide[], page: PageSize, isShown: boolean): { litIds: Set<string>; rest: SnapGuide[] } {
   const litIds = new Set<string>()
   const rest: SnapGuide[] = []
   const shown = isShown ? guides.filter(guide => isGuideOnPaper(guide, page)) : []
   for (const snap of snaps) {
      const lit = shown.filter(guide => guide.axis === snap.orientation && Math.abs(guidePt(guide, page) - snap.position) <= SAME_LINE_PT)
      if (lit.length === 0) rest.push(snap)
      for (const guide of lit) litIds.add(guide.id)
   }
   return { litIds, rest }
}

/** The guides one page draws, with a drag in progress, the selection, the new guide's flash and the lit guides. */
export function pageGuideLayer({ document, master, page, isShown, drag, selectedGuide, flashGuide, litIds, preview }: PageGuideLayerInput): PageGuideLayer {
   const previewLines = preview !== null && preview.masterId === master.id ? [previewLine(preview)] : []
   if (!isShown) return { masterId: master.id, lines: onPaper(previewLines, page) }
   const isMine = (ref: { masterId: string } | null): boolean => ref !== null && ref.masterId === master.id
   const dragHere = isMine(drag) ? drag : null
   const lines: GuideLineView[] = []
   for (const guide of guidesOf(master)) {
      if (!isGuideShown(document, guide)) continue
      const base: GuideLineView = {
         id:         guide.id,
         axis:       guide.axis,
         atPt:       guidePt(guide, page),
         isSelected: isMine(selectedGuide) && selectedGuide?.guideId === guide.id,
         isLit:      litIds.has(guide.id),
         isFlashing: isMine(flashGuide) && flashGuide?.guideId === guide.id,
         color:      guideColorOf(document, guide),
         isLocked:   isGuideLocked(document, guide),
         isDragged:  false,
         isGhost:    false,
      }
      if (dragHere !== null && dragHere.guideId === guide.id) {
         if (dragHere.removing) lines.push({ ...base, isSelected: false, isLit: false, isFlashing: false, isGhost: true })
         else if (dragHere.mm !== null) lines.push({ ...base, atPt: dragHere.mm * PT_PER_MM, isSelected: true, isLit: dragHere.snapped, isDragged: true })
         else lines.push(base)
         continue
      }
      lines.push(base)
   }
   if (dragHere !== null && dragHere.guideId === null && dragHere.mm !== null) {
      lines.push({
         id: NEW_GUIDE_ID, axis: dragHere.axis, atPt: dragHere.mm * PT_PER_MM, isSelected: true, isLit: dragHere.snapped, isFlashing: false,
         color: guideCategoryOf(document, { category: dragHere.category }).color, isLocked: false, isDragged: true, isGhost: false,
      })
   }
   return { masterId: master.id, lines: onPaper([...lines, ...previewLines], page) }
}

// ###########
// # HELPERS #
// ###########

/** The window's guide, drawn dashed as a ghost is: it takes no pointer and has no ruler mark. */
function previewLine(preview: GuidePreview): GuideLineView {
   return {
      id: GUIDE_PREVIEW_ID, axis: preview.axis, atPt: preview.mm * PT_PER_MM, isSelected: false, isLit: false, isFlashing: false,
      color: preview.color, isLocked: false, isDragged: false, isGhost: true,
   }
}

function onPaper(lines: readonly GuideLineView[], page: PageSize): GuideLineView[] {
   return lines.filter(line => line.atPt <= guideExtentPt(line.axis, page) + SAME_LINE_PT)
}
