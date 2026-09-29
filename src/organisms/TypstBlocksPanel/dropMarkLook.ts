/*
 * How a drop in a list or a body is marked over the page while it is held: the one look a catalog card and a block
 * moved by its grip share.
 */

// -- Type Imports --
import type { CatalogDropTarget, ScreenBox } from '../../lib/typst/catalogDropTarget'
import type { MarkBox, PageMarkLook } from '../../molecules/TypstPageMark'

/** A drop between two nodes of a list or inside a body, a catalog card's or a moved block's. */
export type ListOrBodyDrop = Extract<CatalogDropTarget, { kind: 'flow' | 'body' }>

export function markBoxOf(box: ScreenBox): MarkBox {
   return { left: box.left, top: box.top, width: box.right - box.left, height: box.bottom - box.top }
}

/** What a drop shows over the viewport: a line in a list or across a placed item, a cell outlined around its line,
 *  or the whole body a drop fills. */
export function dropMarkLook(target: ListOrBodyDrop): PageMarkLook {
   if (target.kind === 'flow') return { kind: 'line', left: target.gap.left, top: target.gap.y, width: target.gap.right - target.gap.left }
   const { body, line } = target
   if (line === null) return { kind: 'fill', box: markBoxOf(body.box) }
   const lineLook = { left: line.left, top: line.y, width: line.right - line.left }
   return body.parent.kind === 'cell' ? { kind: 'cell', box: markBoxOf(body.box), line: lineLook } : { kind: 'line', ...lineLook }
}
