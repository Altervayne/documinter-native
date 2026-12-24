/*
 * The one plan of an update: what a document would become with a newer version of the schema it follows, row by row, and
 * that document. The screen shows the rows and the apply takes the result, so they cannot disagree. A row that cannot
 * stand is held back with its reason and the plan is made again without it, until every step goes through; the fields
 * reached are then checked against the ones planned.
 */

// -- Utils Imports --
import { serializeField } from '../model/serialize'
import { fieldUsages } from '../model/pressFieldOperations'
import { retypeConsequences } from '../model/pressFieldRetype'
import { pressOf, withPress } from '../model/pressLayer'
import { sampleHoldsKey, sampleSegments } from '../model/sampleReshape'
import { applySteps } from './applySteps'
import { shapePatchOf } from './compareSchemas'
import { clearSchemaIds, schemaIdsOf } from './fieldIds'
import { linkToVersion } from './schemaVersion'
import { decideUpdate } from './updateDecisions'
import { buildUpdateTarget } from './updateTarget'

// -- Type Imports --
import type { DataField, TypstDocument } from '../model/types'
import type { StepRefusal } from './applySteps'
import type { SchemaChangeKind } from './compareSchemas'
import type { SchemaVersion } from './schemaVersion'
import type { DecidedRow, HeldRow, UpdateAnswers, UpdateDecisions } from './updateDecisions'

export { updateRowKey } from './updateDecisions'
export type { UpdateAnswer, UpdateAnswers, UpdateReason, UpdateVerdict } from './updateDecisions'

// #########
// # TYPES #
// #########

export interface UpdateRow extends DecidedRow {
   /** How many samples hold a value for the field, and keep it or lose it to a change of type. */
   samples: { kept: number; cleared: number }
}

export interface UpdatePlan {
   rows:    UpdateRow[]
   /** Nothing to answer and nothing blocked: "Update all" may take the document. */
   isReady: boolean
   /** The updated document, its link the new version's. Null when it follows another schema or none, or when a step
    *  failed: then nothing may be written. */
   result:  TypstDocument | null
}

// ###########
// # HELPERS #
// ###########

/** The rows a refused step can belong to, the likeliest first. */
const ROWS_OF_STEP: Record<SchemaChangeKind, readonly SchemaChangeKind[]> = {
   added:    ['added'],
   renamed:  ['renamed', 'moved', 'added'],
   moved:    ['moved'],
   retyped:  ['retyped', 'added'],
   settings: ['settings', 'retyped'],
   removed:  ['removed'],
}

function rowOfRefusal(decisions: UpdateDecisions, refusal: StepRefusal): string | null {
   const rows = decisions.active.get(refusal.fieldId)
   for (const kind of ROWS_OF_STEP[refusal.step]) {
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

function describedRow(document: TypstDocument, row: DecidedRow): UpdateRow {
   if (row.mine === undefined) return { ...row, samples: { kept: 0, cleared: 0 } }
   const { path, field } = row.mine
   const press = pressOf(document)
   const segments = sampleSegments(press.fields, path)
   const holding = press.samples.filter(sample => sampleHoldsKey(sample.json, segments, field.key)).length
   const isCleared = row.change.kind === 'retyped' && row.change.after !== undefined
      && retypeConsequences(document, path, shapePatchOf(row.change.after.field))?.samples === 'clear'
   return { ...row, samples: isCleared ? { kept: 0, cleared: holding } : { kept: holding, cleared: 0 } }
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
   const planOf = (decisions: UpdateDecisions, result: TypstDocument | null): UpdatePlan => ({
      rows:    decisions.rows.map(row => describedRow(document, row)),
      isReady: result !== null && decisions.rows.every(row => row.verdict === 'applies' || row.verdict === 'kept'),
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
         const rowKey = rowOfRefusal(decisions, steps.refusal)
         if (rowKey === null || held.has(rowKey)) return planOf(decisions, null)
         held.set(rowKey, { verdict: 'blocked', reason: steps.refusal.reason })
         continue
      }
      const isReached = areSameFields(pressOf(steps.document).fields, target.fields)
      return planOf(decisions, isReached ? followingVersion(steps.document, schema) : null)
   }
}
