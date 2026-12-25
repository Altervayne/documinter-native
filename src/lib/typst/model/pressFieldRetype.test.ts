import { describe, it, expect } from 'vitest'
import { translations } from '../../i18n'
import { retypeMessage } from '../press/fieldMoveText'
import { buildTextColorsDocument, JOB_TABLE_ID } from '../pressGate/textColorsDocument'
import { fieldAt } from './dataPath'
import { allOf, buildPressFixture, compare, visibility, LONG_SAMPLE_JSON, SHORT_SAMPLE_JSON } from './fixtures'
import { findNode } from './nodeIndex'
import { addField, updateField } from './pressFieldOperations'
import { retypeConsequences } from './pressFieldRetype'
import { isRuleComplete } from './ruleChecks'
import { setVisibility } from './ruleOperations'
import type { RetypeConsequences } from './pressFieldRetype'
import type { Comparison, Visibility } from './ruleTypes'
import type { BlockNode, DataFieldType, TypstDocument } from './types'

function block(document: TypstDocument, id: string): BlockNode {
   return findNode(document, id)!.node as BlockNode
}

function ruleOf(document: TypstDocument): Visibility {
   return block(document, 'paid').rules!.visibility!
}

/** The consequences as counts and places, the way the confirm reads them. */
function summary(consequences: RetypeConsequences | null) {
   if (consequences === null) return null
   return {
      shapes:   `${consequences.before} -> ${consequences.after}`,
      removed:  consequences.removedFields,
      kept:     consequences.keptFields,
      chips:    consequences.removedChips.map(usage => `${usage.nodeId}:${usage.path}`),
      repeats:  consequences.removedRepeats.map(usage => `${usage.nodeId}:${usage.path}`),
      rules:    consequences.flaggedRules.map(target => target.nodeId),
      samples:  consequences.samples,
      asks:     consequences.asks,
   }
}

function samplesOf(document: TypstDocument): { long: Record<string, unknown>; short: Record<string, unknown> } {
   const [long, short] = document.press!.samples
   return { long: JSON.parse(long.json), short: JSON.parse(short.json) }
}

// ########################
// # OBJECT <-> OBJECTS   #
// ########################

describe('an object and a list of objects turned into each other', () => {
   it('object to objects: keeps the fields as each item\'s, removes the chips reading them, wraps the samples', () => {
      const document = buildPressFixture()
      expect(summary(retypeConsequences(document, 'payment', { type: 'array' }))).toEqual({
         shapes: 'object -> objects', removed: 0, kept: 2, chips: ['paid:payment.date'], repeats: [], rules: [], samples: 'wrap', asks: true,
      })
      const result = updateField(document, 'payment', { type: 'array' })
      expect(fieldAt(result.document.press!.fields, 'payment')).toEqual({ key: 'payment', type: 'array', itemType: 'object', fields: document.press!.fields[4].fields })
      expect(block(result.document, 'paid').richText).toEqual([{ text: 'Pay' + String.fromCodePoint(0x00E9) + ' le ' }])
      expect(result.document.press!.samples[0].json).toBe(LONG_SAMPLE_JSON.replace('{ "date": "2026-10-09", "amount": 3700 }', '[{ "date": "2026-10-09", "amount": 3700 }]'))
      expect(result.document.press!.samples[1].json).toBe(SHORT_SAMPLE_JSON)
   })

   it('objects to object: keeps the fields, stops the repeat, reads the row\'s chips once, keeps each sample\'s first item', () => {
      const document = buildPressFixture()
      expect(summary(retypeConsequences(document, 'items', { type: 'object' }))).toEqual({
         shapes: 'objects -> object', removed: 0, kept: 4, chips: ['items-table:items[].#'], repeats: ['items-table:items'], rules: [], samples: 'firstItem', asks: true,
      })
      const result = updateField(document, 'items', { type: 'object' })
      const table = block(result.document, 'items-table')
      expect(table.rowBindings).toBeUndefined()
      expect(table.richRows?.[0].map(cell => cell[0]?.field)).toEqual([undefined, 'items.description', 'items.amount'])
      const samples = samplesOf(result.document)
      expect(samples.long.items).toEqual({ description: 'Label design', quantity: 1, unitPrice: 1400, amount: 1400 })
      expect(samples.short.items).toEqual({ description: 'Affiche *mat* #P_12 [v2]', quantity: 2.5, unitPrice: 65, amount: 162.5 })
   })
})

// ##################
// # OTHER RESHAPES #
// ##################

describe('any other change of shape', () => {
   it('object to value: its fields, the chips reading them, samples cleared', () => {
      const document = buildPressFixture()
      expect(summary(retypeConsequences(document, 'client', { type: 'string' }))).toEqual({
         shapes: 'object -> value', removed: 3, kept: 0, chips: ['bill-to:client.name', 'bill-to:client.city'], repeats: [], rules: [], samples: 'clear', asks: true,
      })
      const result = updateField(document, 'client', { type: 'string' })
      expect(fieldAt(result.document.press!.fields, 'client')).toEqual({ key: 'client', type: 'string' })
      expect(block(result.document, 'bill-to').richText?.some(run => run.field !== undefined)).toBe(false)
      expect(samplesOf(result.document).long).not.toHaveProperty('client')
      expect(samplesOf(result.document).short).not.toHaveProperty('client')
   })

   it('objects to values: its fields, the item chips and the repeat', () => {
      expect(summary(retypeConsequences(buildPressFixture(), 'items', { itemType: 'string' }))).toEqual({
         shapes: 'objects -> values', removed: 4, kept: 0,
         chips: ['items-table:items[].#', 'items-table:items[].description', 'items-table:items[].amount'], repeats: ['items-table:items'], rules: [],
         samples: 'clear', asks: true,
      })
   })

   it('value to object: the chips reading it, samples cleared', () => {
      const document = buildPressFixture()
      expect(summary(retypeConsequences(document, 'total', { type: 'object' }))).toEqual({
         shapes: 'value -> object', removed: 0, kept: 0, chips: ['items-table:total'], repeats: [], rules: [], samples: 'clear', asks: true,
      })
      expect(summary(retypeConsequences(document, 'payment.date', { type: 'array' }))?.rules).toEqual([])
      const result = updateField(document, 'total', { type: 'object' })
      expect(fieldAt(result.document.press!.fields, 'total')).toEqual({ key: 'total', type: 'object', fields: [] })
      expect(block(result.document, 'items-table').richRows?.[1][2]).toEqual([])
   })

   it('flags a rule the new type stops, and not one that only tests that the field is there', () => {
      const withRule = (comparison: Comparison): TypstDocument =>
         setVisibility(buildPressFixture(), { kind: 'node', nodeId: 'paid' }, visibility('showWhen', allOf(comparison)).visibility!).document
      const flagged = (document: TypstDocument, path: string, type: DataFieldType): string[] | undefined => summary(retypeConsequences(document, path, { type }))?.rules as string[]
      const comparing = withRule(compare('total', 'greater', 100))
      const present = withRule(compare('total', 'present'))
      for (const type of ['string', 'boolean', 'date', 'object', 'array'] as const) {
         expect([type, flagged(comparing, 'total', type)]).toEqual([type, ['paid']])
         expect([type, flagged(present, 'total', type)]).toEqual([type, []])
         expect(isRuleComplete(updateField(present, 'total', { type }).document.press!.fields, ruleOf(present), { array: null, numbered: true })).toBe(true)
      }
      // The object goes with its fields: what tested one of them reads nothing.
      expect(flagged(withRule(compare('payment.date', 'present')), 'payment', 'string')).toEqual(['paid'])
      expect(flagged(buildPressFixture(), 'payment', 'string')).toEqual([])
      // One that already read nothing is not stopped by the change.
      expect(flagged(updateField(comparing, 'total', { type: 'string' }).document, 'total', 'date')).toEqual([])
   })

   it('a plain value and a list of values: a chip naming the value goes, the samples stay', () => {
      const document = buildPressFixture()
      expect(summary(retypeConsequences(document, 'invoice.number', { type: 'array', itemType: 'string' }))).toEqual({
         shapes: 'value -> values', removed: 0, kept: 0, chips: ['footer-text:invoice.number', 'title:invoice.number'], repeats: [], rules: [], samples: null, asks: true,
      })
      const tagged = addField(document, null, 5, { key: 'tags', type: 'array', itemType: 'string' }).document
      expect(summary(retypeConsequences(tagged, 'tags', { type: 'string' }))).toMatchObject({ shapes: 'values -> value', asks: false, samples: null })
   })

   it('asks nothing for an unused field with nothing under it, and leaves its samples', () => {
      const document = addField(buildPressFixture(), null, 0, { key: 'notes', type: 'string' }).document
      expect(summary(retypeConsequences(document, 'notes', { type: 'array' }))).toMatchObject({ shapes: 'value -> objects', asks: false, samples: null })
      const result = updateField(document, 'notes', { type: 'array' })
      expect(fieldAt(result.document.press!.fields, 'notes')).toEqual({ key: 'notes', type: 'array', itemType: 'object', fields: [] })
      expect(result.document.press!.samples).toBe(document.press!.samples)
   })

   it('a change within one shape is no change of shape', () => {
      expect(summary(retypeConsequences(buildPressFixture(), 'total', { type: 'string' }))).toMatchObject({ shapes: 'value -> value', asks: false, chips: [] })
      expect(retypeConsequences(buildPressFixture(), 'ghost', { type: 'string' })).toBeNull()
   })
})

// ############
// # BINDINGS #
// ############

describe('the properties a change of type stops', () => {
   const document = buildTextColorsDocument()
   const stopped = (path: string, patch: Parameters<typeof retypeConsequences>[2]) => (
      retypeConsequences(document, path, patch)?.bindings.map(usage => `${usage.nodeId}:${usage.property}`)
   )

   it('counts each one, the accent and a repeated row included, and asks', () => {
      expect(stopped('sheet.accent', { type: 'string' })).toEqual(['null:accent'])
      expect(stopped('sheet.ink', { type: 'image' })).toEqual(['title:color', 'own:color', 'body:color', 'quote:color', 'ruled:color'])
      expect(stopped('jobs[].color', { type: 'string' })).toEqual(['job-name:color', `${JOB_TABLE_ID}:color`])
      expect(retypeConsequences(document, 'sheet.accent', { type: 'string' })).toMatchObject({ asks: true, samples: null })
   })

   it('counts those under an object that becomes a list, and none a change leaves reading', () => {
      expect(stopped('sheet', { type: 'array' })?.length).toBe(6)
      expect(stopped('sheet.accent', { label: 'Accent' })).toEqual([])
      expect(stopped('jobs[].name', { type: 'number' })).toEqual([])
   })

   it('leaves out one that already read nothing', () => {
      const broken = updateField(document, 'sheet.accent', { type: 'string' }).document
      expect(retypeConsequences(broken, 'sheet.accent', { type: 'number' })).toMatchObject({ bindings: [], asks: false })
   })

   it('says so in both languages', () => {
      const one = retypeConsequences(document, 'sheet.accent', { type: 'string' })!
      const many = retypeConsequences(document, 'sheet.ink', { type: 'string' })!
      const names = (nodeIds: readonly (string | null)[]): string => nodeIds.map(nodeId => nodeId ?? 'Accent').join(', ')
      const said = retypeMessage(one, 'sheet.accent', 'String', names, translations.en)
      expect(said.template).toContain('The property that reads it ({places2}) prints its own value again.')
      expect(said.values.places2).toBe('Accent')
      expect(retypeMessage(many, 'sheet.ink', 'Texte', names, translations.fr).template).toContain('Les 5 propriétés qui le lisent ({places2}) impriment de nouveau leur propre valeur.')
   })
})
