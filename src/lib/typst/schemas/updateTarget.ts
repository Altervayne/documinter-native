/*
 * The field tree an update leads to, or the one row that keeps it from standing: a field that would go while it holds one
 * that stays, a field moved into its own fields, a type that holds no fields given to a field that keeps some, two
 * fields of one name in one place, or a field repeating a list that is not around it.
 */

// -- Utils Imports --
import { fieldAt } from '../model/dataPath'
import { clearMisplacedRecursion } from '../model/pressFields'
import { refOfId, takesFields } from './updateDecisions'

// -- Type Imports --
import type { DataField } from '../model/types'
import type { SchemaChangeKind } from './compareSchemas'
import type { HeldRow, TargetNode, UpdateDecisions } from './updateDecisions'

// #########
// # TYPES #
// #########

/** The row to hold back before deciding again. */
export interface UpdateConflict extends HeldRow {
   rowKey: string
}

export type UpdateTarget = { conflict: UpdateConflict } | { fields: DataField[] }

// #############
// # CONFLICTS #
// #############

function activeRow(decisions: UpdateDecisions, node: TargetNode, kinds: readonly SchemaChangeKind[]): string | null {
   const rows = node.field.schemaFieldId === undefined ? undefined : decisions.active.get(node.field.schemaFieldId)
   for (const kind of kinds) {
      const rowKey = rows?.get(kind)
      if (rowKey !== undefined) return rowKey
   }
   return null
}

function isInItself(node: TargetNode, byRef: ReadonlyMap<string, TargetNode>): boolean {
   const seen = new Set<string>()
   for (let above = node.parentRef; above !== null && !seen.has(above); above = byRef.get(above)?.parentRef ?? null) {
      if (above === node.ref) return true
      seen.add(above)
   }
   return false
}

function findConflict(decisions: UpdateDecisions, byRef: ReadonlyMap<string, TargetNode>): UpdateConflict | null {
   const { nodes, removed, rows } = decisions
   for (const node of nodes) {
      const rowKey = node.parentRef === null ? undefined : removed.get(node.parentRef)
      if (rowKey !== undefined) return { rowKey, verdict: 'kept', reason: 'holdsKept' }
   }
   for (const node of nodes) {
      const rowKey = node.isPlaced && isInItself(node, byRef) ? activeRow(decisions, node, ['moved']) : null
      if (rowKey !== null) return { rowKey, verdict: 'blocked', reason: 'changedHere' }
   }
   const stillUsed = new Set(rows.filter(row => row.reason === 'stillUsed').map(row => refOfId(row.change.fieldId)))
   for (const node of nodes) {
      const parent = node.parentRef === null ? undefined : byRef.get(node.parentRef)
      if (parent === undefined || takesFields(parent.field)) continue
      const rowKey = activeRow(decisions, parent, ['retyped'])
      const staying = nodes.filter(candidate => candidate.parentRef === parent.ref)
      if (rowKey !== null) return { rowKey, verdict: 'blocked', reason: staying.every(child => stillUsed.has(child.ref)) ? 'stillUsed' : 'holdsKept' }
   }
   const holders = new Map<string, TargetNode>()
   for (const node of nodes) {
      const place = JSON.stringify([node.parentRef, node.field.key])
      const holder = holders.get(place)
      holders.set(place, node)
      if (holder === undefined) continue
      const rowKey = activeRow(decisions, node, ['renamed', 'moved', 'added']) ?? activeRow(decisions, holder, ['renamed', 'moved', 'added'])
      if (rowKey !== null) return { rowKey, verdict: 'blocked', reason: 'takenKey' }
   }
   return null
}

// ########
// # TREE #
// ########

/** The order the schema lists the fields of each parent in, by the parent's ref ('' for the root). */
function schemaOrder(theirs: readonly DataField[]): Map<string, string[]> {
   const order = new Map<string, string[]>()
   const visit = (level: readonly DataField[], parent: string): void => {
      order.set(parent, level.flatMap(field => (field.schemaFieldId === undefined ? [] : [refOfId(field.schemaFieldId)])))
      for (const field of level) if (field.fields !== undefined && field.schemaFieldId !== undefined) visit(field.fields, refOfId(field.schemaFieldId))
   }
   visit(theirs, '')
   return order
}

/** Siblings in the author's order, each field the schema placed after the closest one the schema lists before it, else
 *  first. */
function orderedSiblings(siblings: readonly TargetNode[], listed: readonly string[]): TargetNode[] {
   const ordered = siblings.filter(node => !node.isPlaced)
   const placed = siblings.filter(node => node.isPlaced).sort((first, second) => listed.indexOf(first.ref) - listed.indexOf(second.ref))
   for (const node of placed) {
      const at = listed.indexOf(node.ref)
      const before = listed.slice(0, at).findLast(ref => ordered.some(sibling => sibling.ref === ref))
      ordered.splice(ordered.findIndex(sibling => sibling.ref === before) + 1, 0, node)
   }
   return ordered
}

export function buildUpdateTarget(decisions: UpdateDecisions, theirs: readonly DataField[]): UpdateTarget {
   const byRef = new Map(decisions.nodes.map(node => [node.ref, node]))
   const conflict = findConflict(decisions, byRef)
   if (conflict !== null) return { conflict }
   const listed = schemaOrder(theirs)
   const childrenOf = (parentRef: string | null): DataField[] => {
      const siblings = decisions.nodes.filter(node => node.parentRef === parentRef)
      return orderedSiblings(siblings, listed.get(parentRef ?? '') ?? []).map(node => (
         takesFields(node.field) ? { ...node.field, fields: childrenOf(node.ref) } : node.field
      ))
   }
   const planned = childrenOf(null)
   const { fields, cleared } = clearMisplacedRecursion(planned)
   for (const path of cleared) {
      const field = fieldAt(planned, path)
      const node = field?.schemaFieldId === undefined ? undefined : byRef.get(refOfId(field.schemaFieldId))
      if (node === undefined) continue
      const addedRow = activeRow(decisions, node, ['added'])
      const rowKey = addedRow ?? activeRow(decisions, node, ['retyped', 'moved'])
      if (rowKey !== null) return { conflict: { rowKey, verdict: addedRow === null ? 'blocked' : 'kept', reason: 'parentGone' } }
   }
   return { fields }
}
