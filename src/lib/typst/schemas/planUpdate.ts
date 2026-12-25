/*
 * The one plan of an update: what a document would become with a newer version of the schema it follows, row by row, and
 * that document. The screen shows the rows and the apply takes the result, so they cannot disagree. A row that cannot
 * stand is held back with its reason and the plan is made again without it, until every step goes through; the fields
 * reached are then checked against the ones planned.
 */

// -- Utils Imports --
import { isPathAtOrUnder } from '../model/dataPath'
import { serializeField } from '../model/serialize'
import { fieldUsages } from '../model/pressFieldOperations'
import { pressOf, withPress } from '../model/pressLayer'
import { sampleHoldsKey, sampleSegments } from '../model/sampleReshape'
import { applySteps } from './applySteps'
import { clearSchemaIds, schemaIdsOf } from './fieldIds'
import { linkToVersion } from './schemaVersion'
import { decideUpdate, updateRowKey } from './updateDecisions'
import { buildUpdateTarget } from './updateTarget'

// -- Type Imports --
import type { DataField, TypstDocument } from '../model/types'
import type { StepRefusal } from './applySteps'
import type { SchemaChangeKind } from './compareSchemas'
import type { SchemaVersion } from './schemaVersion'
import type { FieldUsage } from '../model/pressCascade'
import type { DecidedRow, HeldRow, UpdateAnswers, UpdateDecisions } from './updateDecisions'
import type { LossKind, StepLosses } from './updateLosses'

export { updateRowKey } from './updateDecisions'
export type { UpdateAnswer, UpdateAnswers, UpdateReason, UpdateVerdict } from './updateDecisions'
export type { LossKind } from './updateLosses'

// #########
// # TYPES #
// #########

export interface UpdateRow extends DecidedRow {
   /** How many samples hold a value for the field: those that keep it whole, lose it, or keep its first item alone. */
   samples: { kept: number; cleared: number; shortened: number }
   /** The places that stop reading the field with this change. */
   lost:    Record<LossKind, FieldUsage[]>
}

export interface UpdatePlan {
   rows:    UpdateRow[]
   /** Nothing to answer, nothing blocked and nothing taken away: "Update all" may take the document. */
   isReady: boolean
   /** The updated document, its link the new version's. Null when it follows another schema or none, or when a step
    *  failed: then nothing may be written. */
   result:  TypstDocument | null
}

// ###########
// # HELPERS #
// ###########

/** The rows a step can belong to, the likeliest first. */
const ROWS_OF_STEP: Record<SchemaChangeKind, readonly SchemaChangeKind[]> = {
   added:    ['added'],
   renamed:  ['renamed', 'moved', 'added'],
   moved:    ['moved'],
   retyped:  ['retyped', 'added'],
   settings: ['settings', 'retyped'],
   removed:  ['removed'],
}

function rowOfStep(decisions: UpdateDecisions, { fieldId, step }: Pick<StepRefusal, 'fieldId' | 'step'>): string | null {
   const rows = decisions.active.get(fieldId)
   for (const kind of ROWS_OF_STEP[step]) {
      const rowKey = rows?.get(kind)
      if (rowKey !== undefined) return rowKey
   }
   return null
}

function areSameFields(first: readonly DataField[], second: readonly DataField[]): boolean {
   const written = (fields: readonly DataField[]): string => JSON.stringify(fields.map(field => serializeField(field, { withSchemaIds: true })))
   return written(first) === written(second)
}

/** The updated document: the schema's new version is what it follows, and a field the schema dropped is its own. */
function followingVersion(document: TypstDocument, schema: SchemaVersion): TypstDocument {
   const press = pressOf(document)
   const known = schemaIdsOf(schema.fields)
   return withPress(document, { ...press, fields: clearSchemaIds(press.fields, id => known.has(id)).fields, schema: linkToVersion(schema) })
}

/** The rows with what their steps take. A sample that loses a value above the field counts as keeping nothing whole. */
function describedRows(document: TypstDocument, decisions: UpdateDecisions, losses: readonly StepLosses[]): UpdateRow[] {
   const press = pressOf(document)
   const pathOf = new Map(decisions.rows.map(row => [row.change.fieldId, row.mine?.path]))
   return decisions.rows.map(row => {
      const key = updateRowKey(row.change)
      const own = losses.filter(loss => rowOfStep(decisions, loss) === key)
      const lostBy = (kind: LossKind): FieldUsage[] => own.flatMap(loss => loss.uses[kind])
      const lost = { chip: lostBy('chip'), property: lostBy('property'), repeat: lostBy('repeat'), nested: lostBy('nested'), rule: lostBy('rule') }
      if (row.mine === undefined) return { ...row, samples: { kept: 0, cleared: 0, shortened: 0 }, lost }
      const { path, field } = row.mine
      const segments = sampleSegments(press.fields, path)
      const isTouched = new Set(losses.flatMap(loss => {
         const above = pathOf.get(loss.fieldId)
         return above !== undefined && isPathAtOrUnder(path, above) ? [...loss.cleared, ...loss.shortened] : []
      }))
      const samples = {
         kept:      press.samples.filter(sample => !isTouched.has(sample.id) && sampleHoldsKey(sample.json, segments, field.key)).length,
         cleared:   new Set(own.flatMap(loss => loss.cleared)).size,
         shortened: new Set(own.flatMap(loss => loss.shortened)).size,
      }
      return { ...row, samples, lost }
   })
}

// ########
// # PLAN #
// ########

/** What updating `document` to `schema` does, under the author's `answers` (updateRowKey). Nothing is written. */
export function planUpdate(document: TypstDocument, schema: SchemaVersion, answers: UpdateAnswers = {}): UpdatePlan {
   const press = pressOf(document)
   if (press.schema?.id !== schema.id) return { rows: [], isReady: false, result: null }
   const context = { mine: press.fields, base: press.schema.base, theirs: schema.fields, usesOf: (path: string) => fieldUsages(document, path) }
   const held = new Map<string, HeldRow>()
   const planOf = (decisions: UpdateDecisions, result: TypstDocument | null, losses: readonly StepLosses[] = []): UpdatePlan => ({
      rows:    describedRows(document, decisions, losses),
      isReady: result !== null && losses.length === 0 && decisions.rows.every(row => row.verdict === 'applies' || row.verdict === 'kept'),
      result,
   })
   for (;;) {
      const decisions = decideUpdate(context, answers, held)
      const target = buildUpdateTarget(decisions, schema.fields)
      if ('conflict' in target) {
         const { rowKey, verdict, reason } = target.conflict
         // A row already held changes nothing, so holding it again would never end.
         if (held.has(rowKey)) return planOf(decisions, null)
         held.set(rowKey, { verdict, reason })
         continue
      }
      const steps = applySteps(document, target.fields)
      if ('refusal' in steps) {
         const rowKey = rowOfStep(decisions, steps.refusal)
         if (rowKey === null || held.has(rowKey)) return planOf(decisions, null)
         held.set(rowKey, { verdict: 'blocked', reason: steps.refusal.reason })
         continue
      }
      const isReached = areSameFields(pressOf(steps.document).fields, target.fields)
      return planOf(decisions, isReached ? followingVersion(steps.document, schema) : null, steps.losses)
   }
}
