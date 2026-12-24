/*
 * What an update does with each change of the schema, and the fields the document would then hold. Only the schema
 * changed: it applies. Only the author changed: nothing is said. Both changed: a question, the author's kept until
 * answered. A field the author deleted stays deleted, one the schema dropped stays while the document reads it, and
 * both are offered. `held` names the rows a conflict takes back (updateTarget.ts, applySteps.ts): they change nothing.
 */

// -- Utils Imports --
import { isPathAtOrUnder } from '../model/dataPath'
import { holdsFields } from '../model/pressFields'
import { patchedField } from '../model/pressFieldRetype'
import {
   areSameSettings, compareSchemas, isSamePlace, isSameType, placedById, placedFields, settingsOf, shapePatchOf,
} from './compareSchemas'

// -- Type Imports --
import type { FieldUsage } from '../model/pressCascade'
import type { DataField, DataPath } from '../model/types'
import type { PlacedField, SchemaChange, SchemaChangeKind } from './compareSchemas'

// #########
// # TYPES #
// #########

export type UpdateVerdict = 'applies' | 'kept' | 'question' | 'blocked'

/** 'mine' keeps what the document has. */
export type UpdateAnswer = 'mine' | 'schema'

/** Why a row does not simply apply. `readAcrossList`: a move into or out of a list's items while something reads the
 *  field. `parentGone`: the field it belongs in is not here, or holds no fields. `holdsKept`: the field holds one that
 *  stays. */
export type UpdateReason = 'changedHere' | 'deletedHere' | 'stillUsed' | 'takenKey' | 'sampleHoldsKey' | 'readAcrossList' | 'parentGone' | 'holdsKept'

/** The author's answers by row (updateRowKey). */
export type UpdateAnswers = Readonly<Record<string, UpdateAnswer>>

export interface DecidedRow {
   change:  SchemaChange
   verdict: UpdateVerdict
   reason?: UpdateReason
   /** What the document has now. */
   mine?:   PlacedField
   /** The places of the document reading the field or one under it; for a dropped field, not those reading a field in it
    *  that the schema still has or the author added. */
   uses:    FieldUsage[]
   answer:  UpdateAnswer
}

/** A row that changes nothing, and why. */
export interface HeldRow {
   verdict: 'kept' | 'blocked'
   reason:  UpdateReason
}

/** One field the document would hold, without the fields under it. */
export interface TargetNode {
   ref:       string
   parentRef: string | null
   field:     DataField
   /** Placed by the schema: added, or moved into another field. */
   isPlaced:  boolean
}

export interface UpdateContext {
   mine:   readonly DataField[]
   base:   readonly DataField[]
   theirs: readonly DataField[]
   /** The places reading the field at a path or one under it. */
   usesOf: (path: DataPath) => FieldUsage[]
}

export interface UpdateDecisions {
   rows:    DecidedRow[]
   nodes:   TargetNode[]
   /** The refs of the fields that go, with the row removing each. */
   removed: Map<string, string>
   /** The rows changing each field, by schema id. A field brought back with the one it sits in names that one's row. */
   active:  Map<string, Map<SchemaChangeKind, string>>
}

// ###########
// # HELPERS #
// ###########

export function updateRowKey(change: Pick<SchemaChange, 'fieldId' | 'kind'>): string {
   return `${change.kind}:${change.fieldId}`
}

export function refOfId(fieldId: string): string {
   return `id:${fieldId}`
}

export function takesFields(field: DataField): boolean {
   return holdsFields(field) && field.recursive !== true
}

function withoutChildren(field: DataField): DataField {
   const { fields: _children, ...rest } = field
   return rest
}

function isChangedHere(mine: PlacedField, base: PlacedField): boolean {
   return mine.field.key !== base.field.key || !isSamePlace(mine, base) || !isSameType(mine.field, base.field)
      || !areSameSettings(settingsOf(mine.field), settingsOf(base.field))
}

// ##########
// # DECIDE #
// ##########

export function decideUpdate(context: UpdateContext, answers: UpdateAnswers, held: ReadonlyMap<string, HeldRow>): UpdateDecisions {
   const placedMine = placedFields(context.mine)
   const mineById = placedById(placedMine)
   const theirs = placedById(placedFields(context.theirs))
   const changes = compareSchemas(context.base, context.theirs)
   const changesOf = (kind: SchemaChangeKind): SchemaChange[] => changes.filter(change => change.kind === kind)
   const rows = new Map<string, DecidedRow>()
   const active: UpdateDecisions['active'] = new Map()

   const activate = (fieldId: string, kind: SchemaChangeKind, rowKey: string): void => {
      active.set(fieldId, (active.get(fieldId) ?? new Map<SchemaChangeKind, string>()).set(kind, rowKey))
   }
   /** Files a row, held when a conflict took it back, and says whether the schema's side is taken. */
   const settle = ({ uses, ...decision }: Omit<DecidedRow, 'uses'> & { uses?: FieldUsage[] }): boolean => {
      const row: DecidedRow = { ...decision, uses: uses ?? (decision.mine === undefined ? [] : context.usesOf(decision.mine.path)) }
      const key = updateRowKey(row.change)
      const hold = held.get(key)
      rows.set(key, hold === undefined ? row : { ...row, ...hold, answer: 'mine' })
      return hold === undefined && row.answer === 'schema'
   }
   /** Settles one property of a field both sides hold. */
   const settleProperty = (change: SchemaChange, mine: PlacedField, isMineChanged: boolean): boolean => {
      const isTaken = settle(isMineChanged
         ? { change, verdict: 'question', reason: 'changedHere', mine, answer: answers[updateRowKey(change)] ?? 'mine' }
         : { change, verdict: 'applies', mine, answer: 'schema' })
      if (isTaken) activate(change.fieldId, change.kind, updateRowKey(change))
      return isTaken
   }

   // ==================
   //  Type, settings and name of the fields both sides hold
   // ==================
   const decided = new Map<string, DataField>()
   for (const [fieldId, { field }] of mineById) decided.set(fieldId, withoutChildren(field))
   for (const change of changesOf('retyped')) {
      const mine = mineById.get(change.fieldId)
      if (mine === undefined || change.before === undefined || change.after === undefined || isSameType(mine.field, change.after.field)) continue
      if (settleProperty(change, mine, !isSameType(mine.field, change.before.field))) {
         decided.set(change.fieldId, withoutChildren(patchedField(mine.field, shapePatchOf(change.after.field))))
      }
   }
   for (const change of changesOf('settings')) {
      const mine = mineById.get(change.fieldId)
      const shaped = decided.get(change.fieldId)
      if (mine === undefined || shaped === undefined || change.before === undefined || change.after === undefined) continue
      const next = settingsOf(change.after.field, shaped)
      if (areSameSettings(settingsOf(shaped), next)) continue
      if (settleProperty(change, mine, !areSameSettings(settingsOf(shaped), settingsOf(change.before.field, shaped)))) {
         decided.set(change.fieldId, withoutChildren(patchedField(shaped, next)))
      }
   }
   for (const change of changesOf('renamed')) {
      const mine = mineById.get(change.fieldId)
      if (mine === undefined || change.before === undefined || change.after === undefined || mine.field.key === change.after.field.key) continue
      if (settleProperty(change, mine, mine.field.key !== change.before.field.key)) {
         decided.set(change.fieldId, { ...decided.get(change.fieldId) ?? mine.field, key: change.after.field.key })
      }
   }

   // ==================
   //  Fields the schema dropped: one that goes takes the dropped fields in it along, unless answered otherwise
   // ==================
   const removed: UpdateDecisions['removed'] = new Map()
   for (const change of changesOf('removed')) {
      const mine = mineById.get(change.fieldId)
      if (mine === undefined || change.before === undefined) continue
      const key = updateRowKey(change)
      const staying = placedMine.filter(({ field, path }) => (
         path !== mine.path && isPathAtOrUnder(path, mine.path) && (field.schemaFieldId === undefined || theirs.has(field.schemaFieldId))
      ))
      const uses = context.usesOf(mine.path).filter(usage => !staying.some(({ path }) => isPathAtOrUnder(usage.path, path)))
      const isParentChosen = mine.parentId !== null && answers[updateRowKey({ fieldId: mine.parentId, kind: 'removed' })] === 'schema' && removed.has(refOfId(mine.parentId))
      const answer = answers[key] ?? (isParentChosen ? 'schema' : 'mine')
      const isTaken = settle(uses.length > 0 ? { change, verdict: 'kept', reason: 'stillUsed', mine, uses, answer }
         : isChangedHere(mine, change.before) ? { change, verdict: 'question', reason: 'changedHere', mine, uses, answer }
            : { change, verdict: 'applies', mine, uses, answer: 'schema' })
      if (!isTaken) continue
      activate(change.fieldId, 'removed', key)
      removed.set(refOfId(change.fieldId), key)
   }

   // ==================
   //  Fields the document lacks, in the schema's order so a field comes after the one it sits in
   // ==================
   const incoming = new Set<string>()
   const returned = new Map<string, string>()
   const canHold = (place: PlacedField): boolean => {
      if (place.parentPath === null) return true
      if (place.parentId === null) return false
      const parent = decided.get(place.parentId)
      return parent === undefined ? incoming.has(place.parentId) : takesFields(parent)
   }
   for (const [fieldId, place] of theirs) {
      if (mineById.has(fieldId)) continue
      const returnedParent = place.parentId === null ? undefined : returned.get(place.parentId)
      const change = changes.find(candidate => candidate.fieldId === fieldId)
      if (change === undefined && returnedParent === undefined) continue
      let rowKey = returnedParent
      if (change !== undefined) {
         rowKey = updateRowKey(change)
         let row: Omit<DecidedRow, 'uses'> = change.kind === 'added'
            ? { change, verdict: 'applies', answer: 'schema' }
            : { change, verdict: 'kept', reason: 'deletedHere', answer: answers[rowKey] ?? (returnedParent === undefined ? 'mine' : 'schema') }
         // Where the author holds no place for a new field there is nothing to ask.
         if (row.answer === 'schema' && !canHold(place)) row = { change, verdict: change.kind === 'added' ? 'kept' : 'blocked', reason: 'parentGone', answer: 'mine' }
         if (!settle(row)) continue
      }
      if (rowKey === undefined || !canHold(place)) continue
      incoming.add(fieldId)
      if (change?.kind !== 'added') returned.set(fieldId, rowKey)
      activate(fieldId, 'added', rowKey)
   }

   // ==================
   //  Moves, and the fields the document then holds
   // ==================
   const moved = new Set<string>()
   for (const change of changesOf('moved')) {
      const mine = mineById.get(change.fieldId)
      if (mine === undefined || change.before === undefined || change.after === undefined || isSamePlace(mine, change.after)) continue
      const isTaken = settleProperty(change, mine, !isSamePlace(mine, change.before))
      if (!isTaken) continue
      if (canHold(change.after)) {
         moved.add(change.fieldId)
         continue
      }
      rows.set(updateRowKey(change), { change, verdict: 'blocked', reason: 'parentGone', mine, uses: context.usesOf(mine.path), answer: 'mine' })
      active.get(change.fieldId)?.delete('moved')
   }
   const refs = new Map(placedMine.map(({ field, path }) => [path, field.schemaFieldId === undefined ? `own:${path}` : refOfId(field.schemaFieldId)]))
   const schemaParentRef = (fieldId: string): string | null => {
      const parentId = theirs.get(fieldId)?.parentId ?? null
      return parentId === null ? null : refOfId(parentId)
   }
   const nodes: TargetNode[] = []
   for (const { field, path, parentPath } of placedMine) {
      const ref = refs.get(path) ?? path
      if (removed.has(ref)) continue
      const fieldId = field.schemaFieldId
      const isMoved = fieldId !== undefined && moved.has(fieldId)
      nodes.push({
         ref,
         parentRef: isMoved ? schemaParentRef(fieldId) : parentPath === null ? null : refs.get(parentPath) ?? null,
         field:     fieldId === undefined ? withoutChildren(field) : decided.get(fieldId) ?? withoutChildren(field),
         isPlaced:  isMoved,
      })
   }
   for (const [fieldId, { field }] of theirs) {
      if (incoming.has(fieldId)) nodes.push({ ref: refOfId(fieldId), parentRef: schemaParentRef(fieldId), field: withoutChildren(field), isPlaced: true })
   }
   return { rows: changes.flatMap(change => rows.get(updateRowKey(change)) ?? []), nodes, removed, active }
}
