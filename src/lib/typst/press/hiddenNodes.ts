/*
 * The nodes the active sample hides: a node whose visibility does not let it print with that sample's data.
 * Structure dims them with "Hidden in this sample", so a node selected there and missing from the page explains
 * itself; the page keeps a place for each between the blocks around it, so a block can still land on either side.
 */

// -- Utils Imports --
import { targetOutcomes } from '../model/ruleEvaluation'
import { activeSampleOf } from './sampleValues'

// -- Type Imports --
import type { NodeId, TypstDocument } from '../model/types'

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

/** The indices in the main flow of the top-level nodes the active sample hides. */
export function hiddenFlowIndices(document: TypstDocument): ReadonlySet<number> {
   const hidden = nodesHiddenInActiveSample(document)
   const indices = new Set<number>()
   document.flow.forEach((node, index) => { if (hidden.has(node.id)) indices.add(index) })
   return indices
}
