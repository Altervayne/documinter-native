/*
 * Where a block dragged over the page would land: the gaps between the boxes of the main flow's top-level
 * nodes, and the one nearest the pointer. A new block always joins the one text flow, so the only places are
 * between two flow nodes, never a free spot. Boxes are screen rects read from the node regions drawn over the
 * pages; a node split across pages has one box per page, and a node that prints nothing has none.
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

/** A candidate landing spot: the flow index a node dropped here takes, and the line drawn for it. */
export interface InsertionGap {
   index: number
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
   return { index, y, left: area?.left ?? box.left, right: area?.right ?? box.right }
}

// ##############
// # PUBLIC API #
// ##############

/**
 * Every landing spot of the flow. Between two drawn nodes the new node goes right after the upper one, so a
 * node that prints nothing (an empty paragraph) keeps its place below it. On the same page the line sits
 * halfway between the two boxes; across a page boundary the gap has a line at the foot of one page and one at
 * the head of the next. A line spans its page's content area (`pages`, by page index). With nothing drawn, the
 * one spot is the end of the flow, at the top of the first page's content area.
 */
export function insertionGaps(nodes: readonly FlowNodeBoxes[], flowLength: number, pages: readonly PageContentArea[]): InsertionGap[] {
   const drawn = nodes.filter(node => node.boxes.length > 0)
   if (drawn.length === 0) {
      const firstPage = pages[0]
      return firstPage === undefined ? [] : [{ index: flowLength, y: firstPage.top, left: firstPage.left, right: firstPage.right }]
   }
   const gaps: InsertionGap[] = []
   const firstBox = drawn[0].boxes[0]
   gaps.push(lineAt(firstBox.top - EDGE_OFFSET_PX, firstBox, drawn[0].index, pages))
   drawn.forEach((node, position) => {
      const lastBox = node.boxes[node.boxes.length - 1]
      const index = node.index + 1
      const next = drawn[position + 1]
      if (next === undefined) {
         gaps.push(lineAt(lastBox.bottom + EDGE_OFFSET_PX, lastBox, index, pages))
         return
      }
      const nextBox = next.boxes[0]
      if (nextBox.page === lastBox.page) {
         gaps.push(lineAt((lastBox.bottom + nextBox.top) / 2, lastBox, index, pages))
      } else {
         gaps.push(lineAt(lastBox.bottom + EDGE_OFFSET_PX, lastBox, index, pages))
         gaps.push(lineAt(nextBox.top - EDGE_OFFSET_PX, nextBox, index, pages))
      }
   })
   return gaps
}

/** The gap nearest a pointer height, or null when there is none. */
export function nearestInsertionGap(gaps: readonly InsertionGap[], pointerY: number): InsertionGap | null {
   let nearest: InsertionGap | null = null
   for (const gap of gaps) {
      if (nearest === null || Math.abs(gap.y - pointerY) < Math.abs(nearest.y - pointerY)) nearest = gap
   }
   return nearest
}
