/*
 * Where a field is used, counted the way the Data panel says it: the places a chip or a repeat reads it (one
 * per node, however many chips it holds) and the rules whose conditions read it (one per rule target). A field
 * read only by a rule is still used: deleting it would leave that rule incomplete.
 */

// -- Utils Imports --
import { fieldUsages } from '../model/pressFieldOperations'

// -- Type Imports --
import type { RuleTarget } from '../model/ruleSites'
import type { DataPath, NodeId, TypstDocument } from '../model/types'

export interface FieldUses {
   /** Nodes that print the field or repeat over it, in document order, each once. */
   places: NodeId[]
   /** Rule targets whose conditions read it, each once. */
   rules:  RuleTarget[]
}

function targetKey(target: RuleTarget): string {
   return JSON.stringify(target)
}

export function fieldUses(document: TypstDocument, path: DataPath): FieldUses {
   const places: NodeId[] = []
   const rules: RuleTarget[] = []
   const seenRules = new Set<string>()
   for (const usage of fieldUsages(document, path)) {
      if (usage.kind === 'chip' || usage.kind === 'repeat') {
         if (!places.includes(usage.nodeId)) places.push(usage.nodeId)
      } else if (usage.target !== undefined && !seenRules.has(targetKey(usage.target))) {
         seenRules.add(targetKey(usage.target))
         rules.push(usage.target)
      }
   }
   return { places, rules }
}
