/*
 * The nodes the active sample hides: a node whose visibility does not let it print with that sample's data.
 * Structure dims them with "Hidden in this sample", so a node selected there and missing from the page explains
 * itself; the page keeps a place for each between the blocks around it, so a block can still land on either side.
 * Inside the template of a Repeat or a repeated grid row a node is tested once per printed item: hidden in every
 * copy it is hidden, hidden in some it is counted ("Hidden in 2 of 6 items"). A repeat that prints no copy (no array
 * chosen, an empty array, every item filtered out) takes no room on the page either, so it gets the same place.
 */

// -- Utils Imports --
import { walkDocument } from '../model/nodeIndex'
import { ownRepeatSource } from '../model/pressScope'
import { printedItems, targetOutcomes } from '../model/ruleEvaluation'
import { holdsTemplate } from '../model/repeatPlacement'
import { activeSampleOf, sampleRoot } from './sampleValues'

// -- Type Imports --
import type { JsonValue } from '../model/jsonText'
import type { NodeId, TypstDocument } from '../model/types'

// #########
// # TYPES #
// #########

/** How many of the printed items hide a node of a template, and how many print. */
export interface ItemsHidden {
   hidden: number
   of:     number
}

/** Why a repeat prints no copy: no array chosen yet, an empty (or missing) array, or no item left by its filter. */
export type NoCopyReason = 'noArray' | 'empty' | 'filtered'

// ##########
// # HIDDEN #
// ##########

export function nodesHiddenInActiveSample(document: TypstDocument): ReadonlySet<NodeId> {
   const sample = activeSampleOf(document.press)
   if (sample === null) return new Set()
   const hidden = new Set<NodeId>()
   for (const outcome of targetOutcomes(document, sample.json) ?? []) {
      if (outcome.site.target.kind !== 'node' || outcome.visibility === null) continue
      if (outcome.visibility.of > 0 && outcome.visibility.matches === 0) hidden.add(outcome.site.target.nodeId)
   }
   return hidden
}

/** The nodes of a template that the active sample hides in some of the printed items but not in all, each with
 *  its count. A node hidden in every copy is in nodesHiddenInActiveSample instead. */
export function nodesHiddenInSomeItems(document: TypstDocument): ReadonlyMap<NodeId, ItemsHidden> {
   const sample = activeSampleOf(document.press)
   const counts = new Map<NodeId, ItemsHidden>()
   if (sample === null) return counts
   for (const outcome of targetOutcomes(document, sample.json) ?? []) {
      if (outcome.site.target.kind !== 'node' || outcome.site.visibilityScope.array === null || outcome.visibility === null) continue
      const { matches, of } = outcome.visibility
      if (matches > 0 && matches < of) counts.set(outcome.site.target.nodeId, { hidden: of - matches, of })
   }
   return counts
}

/** The indices in the main flow of the top-level nodes the active sample hides. */
export function hiddenFlowIndices(document: TypstDocument): ReadonlySet<number> {
   const hidden = nodesHiddenInActiveSample(document)
   const indices = new Set<number>()
   document.flow.forEach((node, index) => { if (hidden.has(node.id)) indices.add(index) })
   return indices
}

// ###########
// # NO COPY #
// ###########

/** The Repeats and repeated grid rows that print no copy with the active sample, each with its reason. A Repeat
 *  with no array prints nothing whatever the sample; without a sample, or with one that is not a JSON object,
 *  nothing else is known. */
export function repeatsPrintingNoCopy(document: TypstDocument): ReadonlyMap<NodeId, NoCopyReason> {
   const sample = activeSampleOf(document.press)
   const root: JsonValue | null = sample === null ? null : sampleRoot(sample.json)
   const fields = document.press?.fields ?? []
   const reasons = new Map<NodeId, NoCopyReason>()
   walkDocument(document, ({ node }) => {
      if (!holdsTemplate(node)) return
      const source = ownRepeatSource(node)
      if (source === null) {
         reasons.set(node.id, 'noArray')
         return
      }
      if (root === null) return
      if (printedItems(fields, { array: source.array }, root).length === 0) reasons.set(node.id, 'empty')
      else if (printedItems(fields, source, root).length === 0) reasons.set(node.id, 'filtered')
   })
   return reasons
}
