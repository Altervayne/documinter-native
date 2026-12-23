/*
 * Where a field is used, counted the way the Data panel says it: the places a chip or a repeat reads it (one
 * per node, however many chips it holds), the rules whose conditions read it (one per rule target) and the
 * properties it sets (a frame's fill read from the data, one per property). A field read only by a rule or a
 * property is still used: deleting it would leave that rule incomplete, or that property back on its own value.
 */

// -- Utils Imports --
import { fieldUsages } from '../model/pressFieldOperations'

// -- Type Imports --
import type { RuleTarget } from '../model/ruleSites'
import type { DataPath, NodeId, TypstDocument } from '../model/types'

export interface FieldUses {
   /** Nodes that print the field or repeat over it, in document order, each once. */
   places:   NodeId[]
   /** Rule targets whose conditions read it, each once. */
   rules:    RuleTarget[]
   /** The nodes of the properties it sets, one entry per property (a grid's for a cell's fill, a table's for its rows'
    *  color); null for the document's accent. */
   bindings: (NodeId | null)[]
}

function targetKey(target: RuleTarget): string {
   return JSON.stringify(target)
}

export function fieldUses(document: TypstDocument, path: DataPath): FieldUses {
   const places: NodeId[] = []
   const rules: RuleTarget[] = []
   const bindings: (NodeId | null)[] = []
   const seenRules = new Set<string>()
   for (const usage of fieldUsages(document, path)) {
      if (usage.kind === 'property') {
         bindings.push(usage.nodeId)
      } else if (usage.nodeId === null) {
         continue
      } else if (usage.kind === 'chip' || usage.kind === 'repeat' || usage.kind === 'nested') {
         if (!places.includes(usage.nodeId)) places.push(usage.nodeId)
      } else if (usage.target !== undefined && !seenRules.has(targetKey(usage.target))) {
         seenRules.add(targetKey(usage.target))
         rules.push(usage.target)
      }
   }
   return { places, rules, bindings }
}
