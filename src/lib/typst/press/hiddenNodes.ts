/*
 * The nodes the active sample hides: a node whose visibility does not let it print with that sample's data.
 * Structure dims them with "Hidden in this sample", so a node selected there and missing from the page explains
 * itself.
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
