/*
 * Where a block inserted from the catalog lands: the gaps between the boxes of a list's nodes (the main flow's
 * top-level nodes, or the nodes of a grid cell or a placed item's body), the one nearest the pointer, and for a
 * click the spot after the last block in view. A new block always joins a text flow, so the only places are
 * between two nodes, never a free spot. Boxes are screen rects read from the node regions drawn over the pages; a
 * node split across pages has one box per page.
 */

// #########
// # TYPES #
// #########

export interface NodeBox {
   /** Index of the page the box sits on, so a gap between pages is never drawn in the space between them. */
   page:   number
   top:    number
   bottom: number
   left:   number
   right:  number
}

/** One top-level flow node that draws something: its index in the flow and its boxes, in page order. */
export interface FlowNodeBoxes {
   index: number
   boxes: readonly NodeBox[]
}

/** A candidate landing spot: the index a node dropped here takes in its list, and the line drawn for it on the
 *  page with that index. */
export interface InsertionGap {
   index: number
   page:  number
   y:     number
   left:  number
   right: number
}

/** A page's content area on screen: the line spans it, and a flow with nothing drawn yet lands at its top. */
export interface PageContentArea {
   top:   number
   left:  number
   right: number
}

// #############
// # CONSTANTS #
// #############

// How far outside a box the line sits when there is no neighbour on that side of it.
const EDGE_OFFSET_PX = 5

// ###########
// # HELPERS #
// ###########

/** The line at `y` across the content area of the box's page, or across the box when the page is unknown. */
function lineAt(y: number, box: NodeBox, index: number, pages: readonly PageContentArea[]): InsertionGap {
   const area = pages[box.page]
   return { index, page: box.page, y, left: area?.left ?? box.left, right: area?.right ?? box.right }
}

// ##############
// # PUBLIC API #
// ##############

/**
 * Every landing spot of a list. Between two drawn nodes the new node goes right after the upper one, so a
 * node that prints nothing (an empty paragraph) keeps its place below it. On the same page the line sits
 * halfway between the two boxes; across a page boundary the gap has a line at the foot of one page and one at
 * the head of the next. A line spans its page's content area (`pages`, by page index). With nothing drawn, the
 * one spot is the end of the list, at the top of the content area of page `emptyPage`.
 *
 * A run of nodes the active sample hides (`hidden`, by index) prints nothing either, but has a place of its own:
 * the space where it would print takes two lines, before the run and after it, so a node can land on either side
 * of a hidden one. A page break (`breaks`, by index) is such a node: its marker has no box, so the head of the
 * page after it lands past it, and the foot of the page before it lands before it.
 */
export function insertionGaps(
   nodes:      readonly FlowNodeBoxes[],
   listLength: number,
   pages:      readonly PageContentArea[],
   emptyPage:  number = 0,
   hidden:     ReadonlySet<number> = new Set(),
   breaks:     ReadonlySet<number> = new Set(),
): InsertionGap[] {
   const drawn = nodes.filter(node => node.boxes.length > 0)
   if (drawn.length === 0) {
      const area = pages[emptyPage]
      return area === undefined ? [] : [{ index: listLength, page: emptyPage, y: area.top, left: area.left, right: area.right }]
   }
   /** The first and the last hidden index in [from, to), or null with none. */
   const hiddenRun = (from: number, to: number): { first: number; last: number } | null => {
      let first: number | null = null
      let last: number | null = null
      for (let index = from; index < to; index += 1) {
         if (!hidden.has(index) && !breaks.has(index)) continue
         first ??= index
         last = index
      }
      return first === null || last === null ? null : { first, last }
   }
   const gaps: InsertionGap[] = []
   const firstBox = drawn[0].boxes[0]
   const leading = hiddenRun(0, drawn[0].index)
   if (leading !== null) gaps.push(lineAt(firstBox.top - EDGE_OFFSET_PX * 3, firstBox, leading.first, pages))
   gaps.push(lineAt(firstBox.top - EDGE_OFFSET_PX, firstBox, drawn[0].index, pages))
   drawn.forEach((node, position) => {
      const lastBox = node.boxes[node.boxes.length - 1]
      const index = node.index + 1
      const next = drawn[position + 1]
      const run = hiddenRun(index, next?.index ?? listLength)
      if (next === undefined) {
         gaps.push(lineAt(lastBox.bottom + EDGE_OFFSET_PX, lastBox, index, pages))
         if (run !== null) gaps.push(lineAt(lastBox.bottom + EDGE_OFFSET_PX * 3, lastBox, run.last + 1, pages))
         return
      }
      const nextBox = next.boxes[0]
      if (nextBox.page === lastBox.page) {
         const space = nextBox.top - lastBox.bottom
         if (run === null) {
            gaps.push(lineAt(lastBox.bottom + space / 2, lastBox, index, pages))
         } else {
            gaps.push(lineAt(lastBox.bottom + space / 3, lastBox, index, pages))
            gaps.push(lineAt(lastBox.bottom + space * 2 / 3, lastBox, run.last + 1, pages))
         }
      } else {
         gaps.push(lineAt(lastBox.bottom + EDGE_OFFSET_PX, lastBox, index, pages))
         gaps.push(lineAt(nextBox.top - EDGE_OFFSET_PX, nextBox, run === null ? index : run.last + 1, pages))
      }
   })
   return gaps
}

/** The indices of the page breaks in a flow. */
export function pageBreakIndices(flow: readonly { kind: string }[]): ReadonlySet<number> {
   const indices = new Set<number>()
   flow.forEach((node, index) => { if (node.kind === 'break') indices.add(index) })
   return indices
}

/** The gap nearest a pointer height, or null when there is none. */
export function nearestInsertionGap(gaps: readonly InsertionGap[], pointerY: number): InsertionGap | null {
   let nearest: InsertionGap | null = null
   for (const gap of gaps) {
      if (nearest === null || Math.abs(gap.y - pointerY) < Math.abs(nearest.y - pointerY)) nearest = gap
   }
   return nearest
}

/**
 * Where a card click with nothing selected inserts: right after the last node whose top is in the view between
 * `viewTop` and `viewBottom`, so the block lands where the writer is looking. With no top in view (one tall block
 * fills it), after the last node that starts above the view. Null when nothing starts above the view's bottom.
 * `page` is the page the new block lands on: that of the node's last box.
 */
export function insertionAfterLastInView(nodes: readonly FlowNodeBoxes[], viewTop: number, viewBottom: number): { index: number; page: number } | null {
   let inView: FlowNodeBoxes | null = null
   let above: FlowNodeBoxes | null = null
   for (const node of nodes) {
      const first = node.boxes[0]
      if (first === undefined || first.top > viewBottom) continue
      if (first.top >= viewTop) inView = node
      else above = node
   }
   const chosen = inView ?? above
   if (chosen === null) return null
   return { index: chosen.index + 1, page: chosen.boxes[chosen.boxes.length - 1].page }
}
