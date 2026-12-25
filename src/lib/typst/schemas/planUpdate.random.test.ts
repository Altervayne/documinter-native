import { describe, expect, it } from 'vitest'

import { FIELD_CHIP_TEXT } from '../../inline'
import { walkFields } from '../model/dataPath'
import { moveField, reparentField } from '../model/pressFieldMoves'
import { addField, removeField, renameField, updateField } from '../model/pressFieldOperations'
import { pathUsages } from '../model/pressCascade'
import { pressOf } from '../model/pressLayer'
import { areFieldsValid, clearMisplacedRecursion } from '../model/pressFields'
import { parseTypstDocument } from '../model/parse'
import { serializeTypstDocument } from '../model/serialize'
import { matchFields } from './matchFields'
import { planUpdate, updateRowKey } from './planUpdate'
import { placedFields } from './compareSchemas'
import { following, linkTo, versionOf } from './schemaFixtures'

import type { DataField, DataPath, DataFieldType, FlowNode, TypstDocument } from '../model/types'
import type { UpdateAnswer } from './planUpdate'

// Random edits of a schema and of a document that follows it, from a fixed seed: whatever both did, the update never
// throws, always reaches the fields it planned, and never loses a field of the author's own.

const SEED = 3
const ROUNDS = 400
const KEYS = ['a', 'b', 'c', 'd', 'e', 'f']
const TYPES: DataFieldType[] = ['string', 'number', 'date', 'color', 'object', 'array']

class Dice {
   private state: number

   constructor(seed: number) {
      this.state = seed
   }

   /** A whole number from 0 to `count` - 1 (mulberry32). */
   below(count: number): number {
      this.state = (this.state + 0x6d2b79f5) | 0
      let mixed = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state)
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
      return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296) * count)
   }

   pick<Item>(items: readonly Item[]): Item {
      return items[this.below(items.length)]
   }
}

function randomField(dice: Dice, key: string, isInItem: boolean): DataField {
   const type = dice.pick(TYPES)
   if (type === 'object') return { key, type, fields: [] }
   if (type !== 'array') return { key, type, ...(dice.below(3) === 0 ? { label: dice.pick(KEYS) } : {}) }
   if (isInItem && dice.below(3) === 0) return { key, type, itemType: 'object', recursive: true }
   return dice.below(3) === 0 ? { key, type, itemType: 'string' } : { key, type, itemType: 'object', fields: [] }
}

function randomPath(dice: Dice, document: TypstDocument): DataPath | null {
   const paths = placedFields(pressOf(document).fields).map(({ path }) => path)
   return paths.length === 0 ? null : dice.pick(paths)
}

/** One random field operation; a refused one leaves the document as it is. `mint` names an added field. */
function edited(dice: Dice, document: TypstDocument, mint: () => Partial<DataField>): TypstDocument {
   const path = randomPath(dice, document)
   const parent = dice.below(3) === 0 ? null : randomPath(dice, document)
   switch (path === null ? 0 : dice.below(8)) {
      case 0:
      case 1:
      case 2: return addField(document, parent, 0, { ...randomField(dice, dice.pick(KEYS), parent?.includes('[]') === true), ...mint() }).document
      case 3: return renameField(document, path!, dice.pick(KEYS)).document
      case 4: return reparentField(document, path!, parent, 0).document
      case 5: return updateField(document, path!, { type: dice.pick(TYPES), ...(dice.below(2) === 0 ? { itemType: 'object' as const } : {}) }).document
      case 6: return dice.below(2) === 0 ? removeField(document, path!).document : moveField(document, path!, 0).document
      default: return updateField(document, path!, { label: dice.pick(KEYS) }).document
   }
}

function repeated(count: number, document: TypstDocument, step: (current: TypstDocument) => TypstDocument): TypstDocument {
   let next = document
   for (let index = 0; index < count; index += 1) next = step(next)
   return next
}

/** A sample value for the fields, some missing. */
function randomValue(dice: Dice, fields: readonly DataField[]): Record<string, unknown> {
   return Object.fromEntries(fields.filter(() => dice.below(4) > 0).map(field => {
      const inner = (): unknown => (field.fields === undefined ? dice.below(100) : randomValue(dice, field.fields))
      return [field.key, field.type === 'array' ? [inner(), inner()] : inner()]
   }))
}

function chips(dice: Dice, document: TypstDocument): FlowNode[] {
   return placedFields(pressOf(document).fields).filter(() => dice.below(3) === 0)
      .map(({ path }) => ({ kind: 'block', id: `chip-${path}`, type: 'p', richText: [{ text: FIELD_CHIP_TEXT, field: path }] }))
}

/** The author's own fields, by the note that names them. */
function ownNotes(document: TypstDocument): string[] {
   const notes: string[] = []
   walkFields(pressOf(document).fields, field => { if (field.note?.startsWith('own ') === true) notes.push(`${field.note} ${field.type}`) })
   return notes.sort()
}

/** The different values of the samples, and how many places read a field. */
function heldBy(document: TypstDocument): unknown {
   const values = (value: unknown): string[] => (value !== null && typeof value === 'object' ? Object.values(value).flatMap(values) : [String(value)])
   return [pressOf(document).samples.map(sample => [...new Set(values(JSON.parse(sample.json)))].sort()), pathUsages(document, () => true).length]
}

describe('random edits on both sides', () => {
   it('never throw, always reach the plan, and never lose an author\'s own field', () => {
      const dice = new Dice(SEED)
      const verdicts = new Set<string>()
      const reasons = new Set<string>()
      let readyRounds = 0
      for (let round = 0; round < ROUNDS; round += 1) {
         let minted = 0
         const mintId = (): Partial<DataField> => ({ schemaFieldId: `field-${minted++}` })
         const mintOwn = (): Partial<DataField> => ({ note: `own ${minted++}` })
         const blank: TypstDocument = { styles: { base: 'plain' }, masters: [], flow: [], assets: {}, press: { fields: [{ key: 'z', type: 'string', schemaFieldId: 'z' }], samples: [] } }
         const base = repeated(10, blank, current => edited(dice, current, mintId)).press?.fields ?? []
         const theirs = repeated(1 + dice.below(8), { ...blank, press: { fields: base, samples: [] } }, current => edited(dice, current, mintId)).press?.fields ?? []
         const start = following(base, randomValue(dice, base), randomValue(dice, base))
         const filled = repeated(dice.below(8), { ...start, flow: chips(dice, start) }, current => edited(dice, current, mintOwn))
         const document: TypstDocument = { ...filled, press: { ...pressOf(filled), schema: linkTo(base) } }

         const first = planUpdate(document, versionOf(theirs))
         const answers = Object.fromEntries(first.rows.map(row => [updateRowKey(row.change), dice.pick<UpdateAnswer>(['mine', 'schema'])]))
         for (const plan of [first, planUpdate(document, versionOf(theirs), answers)]) {
            const { result } = plan
            if (result === null) throw new Error(`round ${round}: no result\n${JSON.stringify({ base, theirs, mine: document.press!.fields, answers }, null, 1)}`)
            for (const row of plan.rows) {
               verdicts.add(row.verdict)
               if (row.reason !== undefined) reasons.add(row.reason)
            }
            if (plan.isReady) expect(heldBy(result), `round ${round}`).toEqual(heldBy(document))
            readyRounds += plan.isReady ? 1 : 0
            const { fields, schema } = pressOf(result)
            expect(ownNotes(result), `round ${round}`).toEqual(ownNotes(document))
            expect(JSON.stringify(fields)).not.toContain('_moving')
            expect(JSON.stringify(result.press?.samples)).not.toContain('_moving')
            expect(areFieldsValid(fields) && clearMisplacedRecursion(fields).cleared.length === 0).toBe(true)
            const read = parseTypstDocument({ ...JSON.parse(JSON.stringify(serializeTypstDocument({ ...result, masters: [] }))), masters: [MASTER] })
            expect(read.status === 'ok' && read.notices.filter(notice => notice.kind.startsWith('schema'))).toEqual([])
            if (schema !== undefined) expect(planUpdate(result, versionOf(theirs))).toMatchObject({ rows: [], isReady: true })
         }
         // Taking the same schema by name keeps every field of the author's too.
         const matched = matchFields(document.press!.fields, theirs).fields
         expect(ownNotes({ ...document, press: { fields: matched, samples: [] } })).toEqual(expect.arrayContaining(ownNotes(document)))
         expect(areFieldsValid(matched)).toBe(true)
      }
      // The seed reaches every outcome.
      expect(readyRounds).toBeGreaterThan(20)
      expect([...verdicts].sort()).toEqual(['applies', 'blocked', 'kept', 'question'])
      expect([...reasons].sort()).toEqual(['changedHere', 'deletedHere', 'holdsKept', 'parentGone', 'readAcrossList', 'sampleHoldsKey', 'stillUsed', 'takenKey'])
   })
})

const MASTER = { id: 'master', name: 'Main', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [] }
