/*
 * A repeat prints its template once per item, so a node of the template has one region per copy on a page, each
 * carrying its copy's trail (the item's index in its array, the enclosing items' first once repeats nest); the repeat
 * itself has its one region per page and one per copy. Every reader that wants one region of a node goes through
 * here: the copy asked for when the node has one, else the region of the node as a whole, else the first copy drawn.
 * On the page each region element carries its trail in `data-region-copy`, dotted, so the readers of the DOM pick a
 * copy the same way.
 */

// -- Type Imports --
import type { ClickRegion } from './compilePreview'
import type { NodeId } from './model/types'

/** A copy's trail: the item's index in its array, outermost repeat first. */
export type CopyTrail = readonly number[]

/** Whether two regions belong to the same copy; no copy matches no copy only. */
export function sameCopy(first: CopyTrail | null | undefined, second: CopyTrail | null | undefined): boolean {
   if (first === undefined || first === null || second === undefined || second === null) return (first ?? null) === (second ?? null)
   return first.length === second.length && first.every((index, position) => index === second[position])
}

/** A trail as the page writes it on a region element: its indices joined with dots. */
export function copyAttribute(copy: CopyTrail | null | undefined): string | undefined {
   return copy === undefined || copy === null ? undefined : copy.join('.')
}

/** The trail a region element carries, or null for one outside every copy (or a malformed one). */
export function copyOfAttribute(value: string | null): number[] | null {
   if (value === null || value === '') return null
   const trail = value.split('.').map(Number)
   return trail.every(index => Number.isInteger(index) && index >= 0) ? trail : null
}

/** A key unique to each region of a click map: the node, its page and its copy. */
export function regionKey(region: Pick<ClickRegion, 'id' | 'page' | 'copy'>): string {
   const copy = copyAttribute(region.copy)
   return copy === undefined ? `${region.id}@${region.page}` : `${region.id}@${region.page}#${copy}`
}

/** The copy whose regions stand for a node among `candidates` (all the node's): `copy` when one of them is in it,
 *  else none when a region of the node as a whole is there, else the first copy drawn. */
function copyStandingFor(candidates: readonly ClickRegion[], copy: CopyTrail | null): CopyTrail | null {
   if (copy !== null && candidates.some(region => sameCopy(region.copy, copy))) return copy
   if (candidates.some(region => region.copy === undefined)) return null
   return candidates[0]?.copy ?? null
}

/** The node's regions on every page that stand for one copy, as `copyStandingFor` picks it. */
export function regionsOfCopy<Region extends ClickRegion>(regions: readonly Region[], id: NodeId, copy: CopyTrail | null): Region[] {
   const candidates = regions.filter(region => region.id === id)
   const standing = copyStandingFor(candidates, copy)
   return candidates.filter(region => sameCopy(region.copy, standing))
}

/** The one region of a node on `page` (any page when null) that stands for `copy`. */
export function regionOf<Region extends ClickRegion>(regions: readonly Region[], id: NodeId, page: number | null, copy: CopyTrail | null): Region | undefined {
   const candidates = regions.filter(region => region.id === id && (page === null || region.page === page))
   const standing = copyStandingFor(candidates, copy)
   return candidates.find(region => sameCopy(region.copy, standing))
}

// ###################
// # REGION ELEMENTS #
// ###################

/** The selector of a node's region elements, of one copy when `copy` is given. */
export function regionSelector(nodeId: NodeId, copy: CopyTrail | null = null): string {
   const id = `[data-region-id="${CSS.escape(nodeId)}"]`
   return copy === null ? id : `${id}[data-region-copy="${copyAttribute(copy)}"]`
}

/** A node's region elements under `root` that stand for one copy, picked as `regionsOfCopy` picks regions. */
export function regionElementsOf(root: ParentNode, nodeId: NodeId, copy: CopyTrail | null): Element[] {
   const candidates = Array.from(root.querySelectorAll(regionSelector(nodeId)))
   const copyOf = (element: Element): number[] | null => copyOfAttribute(element.getAttribute('data-region-copy'))
   let standing: CopyTrail | null
   if (copy !== null && candidates.some(element => sameCopy(copyOf(element), copy))) standing = copy
   else if (candidates.some(element => !element.hasAttribute('data-region-copy'))) standing = null
   else standing = candidates.length === 0 ? null : copyOf(candidates[0])
   return candidates.filter(element => sameCopy(copyOf(element), standing))
}

/** The first region element of a node under `root` that stands for `copy`. */
export function regionElementOf(root: ParentNode, nodeId: NodeId, copy: CopyTrail | null): Element | null {
   return regionElementsOf(root, nodeId, copy)[0] ?? null
}
