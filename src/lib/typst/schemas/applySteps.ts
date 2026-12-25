/*
 * Turns a document's fields into a planned tree through the field operations, so chips, rules, repeats, bindings and
 * samples follow as they do by hand. Fields are found by their schema id, since every step can change paths. The order
 * matters: a field first becomes able to hold others, then fields are added that hold others, moved, and removed, and only
 * then do types that hold no fields, names, the remaining fields and settings follow. A name another field is about to
 * give up is reached through a temporary one. An operation refuses by handing the same document back: every step is
 * checked, and the first refusal ends the run with its reason.
 */

// -- Utils Imports --
import { childPath, fieldAt } from '../model/dataPath'
import { siblingsAt } from '../model/pressFields'
import { moveField, planFieldMove, reparentField } from '../model/pressFieldMoves'
import { addField, removeField, renameField, renameFieldProblem, updateField } from '../model/pressFieldOperations'
import { uniqueFieldKey } from '../model/pressFieldSeeding'
import { pressOf } from '../model/pressLayer'
import { sampleHoldsKey, sampleSegments } from '../model/sampleReshape'
import { areSameSettings, isSamePlace, isSameType, placedById, placedFields, settingsOf, shapePatchOf } from './compareSchemas'
import { stepLosses } from './updateLosses'

// -- Type Imports --
import type { MoveFieldProblem } from '../model/pressFieldMoves'
import type { DataField, DataPath, OperationResult, TypstDocument } from '../model/types'
import type { PlacedField, SchemaChangeKind } from './compareSchemas'
import type { UpdateReason } from './updateDecisions'
import type { StepLosses } from './updateLosses'

// #########
// # TYPES #
// #########

export interface StepRefusal {
   fieldId: string
   step:    SchemaChangeKind
   reason:  UpdateReason
}

export type StepsResult = { document: TypstDocument; losses: StepLosses[] } | { refusal: StepRefusal }

/** Ends the run: caught by applySteps alone. */
class RefusedStep extends Error {
   readonly refusal: StepRefusal

   constructor(refusal: StepRefusal) {
      super('refused')
      this.refusal = refusal
   }
}

// ###########
// # HELPERS #
// ###########

function moveReason(problem: MoveFieldProblem): UpdateReason {
   switch (problem.kind) {
      case 'takenKey':       return 'takenKey'
      case 'sampleConflict': return 'sampleHoldsKey'
      case 'itemScope':      return 'readAcrossList'
      case 'self':           return 'changedHere'
      default:               return 'parentGone'
   }
}

/** A key no field and no sample holds beside the field at `path`, nor in the field at `target`. */
function temporaryKey(document: TypstDocument, path: DataPath, target: { path: DataPath | null; isArray: boolean } | null): string {
   const press = pressOf(document)
   const { key, parentPath, siblings: own } = siblingsOf(document, path)
   const places = [{ path: parentPath, isArray: parentPath !== null && fieldAt(press.fields, parentPath)?.type === 'array' }, ...(target === null ? [] : [target])]
   const taken: DataField[] = [...own, ...(target === null ? [] : siblingsAt(press.fields, target.path) ?? [])]
   for (;;) {
      const candidate = uniqueFieldKey(taken, `${key}_moving`)
      const isHeld = places.some(place => {
         const segments = sampleSegments(press.fields, childPath(place.path, place.isArray, candidate))
         return press.samples.some(sample => sampleHoldsKey(sample.json, segments, candidate))
      })
      if (!isHeld) return candidate
      taken.push({ key: candidate, type: 'string' })
   }
}

function siblingsOf(document: TypstDocument, path: DataPath): { key: string; parentPath: DataPath | null; siblings: readonly DataField[] } {
   const fields = pressOf(document).fields
   const placed = placedFields(fields).find(entry => entry.path === path)
   const parentPath = placed?.parentPath ?? null
   return { key: placed?.field.key ?? '', parentPath, siblings: siblingsAt(fields, parentPath) ?? [] }
}

// ########
// # RUN  #
// ########

/** The document as the steps change it. */
class UpdateRun {
   document: TypstDocument
   readonly losses: StepLosses[] = []
   private readonly targets: Map<string, PlacedField>

   constructor(document: TypstDocument, target: readonly DataField[]) {
      this.document = document
      this.targets = placedById(placedFields(target))
   }

   private current(): Map<string, PlacedField> {
      return placedById(placedFields(pressOf(this.document).fields))
   }

   private take(result: OperationResult, refusal: StepRefusal): void {
      if (result.document === this.document) throw new RefusedStep(refusal)
      const losses = stepLosses(this.document, result.document, refusal)
      if (losses !== null) this.losses.push(losses)
      this.document = result.document
   }

   /** Where a field with this place in the target goes now; undefined when the field it sits in is not here. */
   private parentPathNow(target: PlacedField): DataPath | null | undefined {
      if (target.parentPath === null) return null
      return target.parentId === null ? undefined : this.current().get(target.parentId)?.path
   }

   retype(which: 'opening' | 'rest'): void {
      for (const [fieldId, target] of this.targets) {
         const mine = this.current().get(fieldId)
         if (mine === undefined || isSameType(mine.field, target.field)) continue
         if (which === 'opening' && (target.field.fields === undefined || mine.field.fields !== undefined)) continue
         this.take(updateField(this.document, mine.path, shapePatchOf(target.field)), { fieldId, step: 'retyped', reason: 'parentGone' })
      }
   }

   add(which: 'holders' | 'rest'): void {
      for (const [fieldId, target] of this.targets) {
         if (this.current().has(fieldId) || (which === 'holders' && target.field.fields === undefined)) continue
         const refusal: StepRefusal = { fieldId, step: 'added', reason: 'parentGone' }
         const parentPath = this.parentPathNow(target)
         const siblings = parentPath === undefined ? null : siblingsAt(pressOf(this.document).fields, parentPath)
         if (parentPath === undefined || siblings === null) throw new RefusedStep(refusal)
         const isTaken = siblings.some(sibling => sibling.key === target.field.key)
         const field: DataField = {
            ...target.field,
            ...(isTaken ? { key: this.freeKeyIn(parentPath, target.field.key) } : {}),
            ...(target.field.fields === undefined ? {} : { fields: [] }),
         }
         this.take(addField(this.document, parentPath, siblings.length, field), refusal)
      }
   }

   /** A temporary key for a field that joins the children of `parentPath`. */
   private freeKeyIn(parentPath: DataPath | null, key: string): string {
      const fields = pressOf(this.document).fields
      const isArray = parentPath !== null && fieldAt(fields, parentPath)?.type === 'array'
      return temporaryKey(this.document, childPath(parentPath, isArray, key), null)
   }

   /** A move can wait for another: out of a field that itself moves, or away from a field it would sit in. */
   move(): void {
      const isMisplaced = ([fieldId, target]: [string, PlacedField]): boolean => {
         const mine = this.current().get(fieldId)
         return mine !== undefined && (target.parentPath === null || target.parentId !== null) && !isSamePlace(mine, target)
      }
      let pending = [...this.targets].filter(isMisplaced)
      while (pending.length > 0) {
         const refusals = pending.flatMap(([fieldId, target]) => this.tryMove(fieldId, target) ?? [])
         if (refusals.length === pending.length) throw new RefusedStep(refusals.find(refusal => refusal.reason !== 'changedHere') ?? refusals[0])
         pending = pending.filter(isMisplaced)
      }
   }

   /** Moves the field where the target has it, or says why it cannot go now. */
   private tryMove(fieldId: string, target: PlacedField): StepRefusal | null {
      const refusal = (reason: UpdateReason): StepRefusal => ({ fieldId, step: 'moved', reason })
      const parentPath = this.parentPathNow(target)
      const mine = this.current().get(fieldId)
      const siblings = parentPath === undefined ? null : siblingsAt(pressOf(this.document).fields, parentPath)
      if (parentPath === undefined || mine === undefined || siblings === null) return refusal('parentGone')
      const plan = planFieldMove(this.document, mine.path, parentPath, siblings.length)
      if (plan.problem === null) {
         this.take(reparentField(this.document, mine.path, parentPath, siblings.length), refusal('parentGone'))
         return null
      }
      if (plan.problem.kind !== 'takenKey') return refusal(moveReason(plan.problem))
      const isArray = parentPath !== null && fieldAt(pressOf(this.document).fields, parentPath)?.type === 'array'
      const before = this.document
      this.take(renameField(before, mine.path, temporaryKey(before, mine.path, { path: parentPath, isArray })), refusal('takenKey'))
      const blocked = this.tryMove(fieldId, target)
      if (blocked !== null) this.document = before
      return blocked
   }

   remove(): void {
      for (const [fieldId] of [...this.current()].reverse()) {
         if (this.targets.has(fieldId)) continue
         const path = this.current().get(fieldId)?.path
         if (path !== undefined) this.take(removeField(this.document, path), { fieldId, step: 'removed', reason: 'holdsKept' })
      }
   }

   rename(): void {
      for (;;) {
         const pending = [...this.current()].flatMap(([fieldId, mine]) => {
            const key = this.targets.get(fieldId)?.field.key
            return key === undefined || key === mine.field.key ? [] : [{ fieldId, path: mine.path, key }]
         })
         if (pending.length === 0) return
         const free = pending.find(({ path, key }) => !siblingsOf(this.document, path).siblings.some(sibling => sibling.key === key))
         // Every name is held by a field waiting for another: one steps aside and the rest follow.
         const { fieldId, path, key } = free ?? { ...pending[0], key: temporaryKey(this.document, pending[0].path, null) }
         const reason = renameFieldProblem(this.document, path, key) === 'sampleConflict' ? 'sampleHoldsKey' : 'takenKey'
         this.take(renameField(this.document, path, key), { fieldId, step: 'renamed', reason })
      }
   }

   set(): void {
      for (const [fieldId, target] of this.targets) {
         const mine = this.current().get(fieldId)
         const settings = settingsOf(target.field)
         if (mine === undefined || areSameSettings(settingsOf(mine.field), settings)) continue
         this.take(updateField(this.document, mine.path, settings), { fieldId, step: 'settings', reason: 'changedHere' })
      }
   }

   /** Puts every list of siblings in the target's order: paths and names are the target's by now. */
   order(target: readonly DataField[], parentPath: DataPath | null = null, parentIsArray = false): void {
      target.forEach((field, index) => {
         const path = childPath(parentPath, parentIsArray, field.key)
         if (siblingsAt(pressOf(this.document).fields, parentPath)?.[index]?.key !== field.key) this.document = moveField(this.document, path, index).document
         if (field.fields !== undefined) this.order(field.fields, path, field.type === 'array')
      })
   }
}

/** The document with its fields made into `target`, step by step, or the first step that was refused. */
export function applySteps(document: TypstDocument, target: readonly DataField[]): StepsResult {
   const run = new UpdateRun(document, target)
   try {
      run.retype('opening')
      run.add('holders')
      run.move()
      run.remove()
      run.retype('rest')
      run.rename()
      run.add('rest')
      run.set()
      run.order(target)
      return { document: run.document, losses: run.losses }
   } catch (error) {
      if (error instanceof RefusedStep) return { refusal: error.refusal }
      throw error
   }
}
