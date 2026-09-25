import { describe, it, expect } from 'vitest'

import { emitTypstDocument, typstDocumentSource } from './emitDocument'
import { buildTypstFolder, type TypstFolder } from './exportFolder'
import { typstExportSlug } from './exportHeader'
import { jsonSchema } from './model/pressData'
import { removeField } from './model/pressFieldOperations'
import { isRowNumberPath, itemValueArray } from './model/dataPath'
import { conditionComparisons } from './model/ruleChecks'
import { evaluateCondition, isShown, printedItems, targetOutcomes } from './model/ruleEvaluation'
import { documentRuleSites } from './model/ruleSites'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { buildInvoiceDocument, invoiceEnvelope, LONG_SAMPLE_JSON, SHORT_SAMPLE_JSON } from './pressGate/invoiceDocument'
import { buildParityProbe, parityCases, parityData, parityEnvelope, parityFlaggedCases } from './pressGate/parityProbe'
import { buildReminderDocument, reminderEnvelope, REMINDER_SAMPLE_JSON } from './pressGate/reminderDocument'
import { buildStatementDocument, statementEnvelope, STATEMENT_SAMPLE_JSON } from './pressGate/statementDocument'
import type { TypstEnvelope } from './emitDocument'
import type { JsonObject, JsonValue } from './model/jsonText'
import type { RuleOutcome, SiteOutcome } from './model/ruleEvaluation'
import type { BlockNode, TypstDocument } from './model/types'

// The rules pass test, first half: the invoice cases as data variants of the pass-test samples (short.json and
// long.json themselves unchanged), the statement of account and the payment reminder as Folder exports with
// their variants, the parity probe over hostile values, and an invoice whose rule lost its field.
// Each variant's expected outcome is checked here against the TypeScript evaluator, and written beside the data
// so the native suite (typst_rules_gate_tests.rs) holds the compiled pages to the same answers. Run with
// UPDATE_PRESS_GATE=1 to write the folders again after a deliberate change.

const encoder = new TextEncoder()

const RULES_FOLDER = new URL('rules/', GATE_FOLDER)

type Variants = Record<string, string>

// ############
// # VARIANTS #
// ############

function sample(json: string): JsonObject {
   return JSON.parse(json) as JsonObject
}

function variant(json: string, edit: (data: JsonObject) => void): string {
   const data = sample(json)
   edit(data)
   return `${JSON.stringify(data, null, 2)}\n`
}

function objectAt(data: JsonObject, key: string): JsonObject {
   return data[key] as JsonObject
}

/** The invoice variants, by file name. */
function invoiceVariants(): Variants {
   const withStatus = (status: string): string => variant(SHORT_SAMPLE_JSON, data => { objectAt(data, 'invoice').status = status })
   const withDiscount = (discount: JsonValue): string => variant(SHORT_SAMPLE_JSON, data => { data.discount = discount })
   const withTaxes = (taxes: JsonValue): string => variant(SHORT_SAMPLE_JSON, data => { data.taxes = taxes })
   const withClient = (edit: (client: JsonObject) => void): string => variant(LONG_SAMPLE_JSON, data => edit(objectAt(data, 'client')))
   const zeroVat = withTaxes([{ rate: 20, amount: 132.5 }, { rate: 5.5, amount: 34.1 }, { rate: 0, amount: 0 }])
   return {
      'short.json':               SHORT_SAMPLE_JSON,
      'long.json':                LONG_SAMPLE_JSON,
      'r1-empty-payment.json':    variant(LONG_SAMPLE_JSON, data => { data.payment = {} }),
      'r2-overdue.json':          withStatus('overdue'),
      'r2-disputed.json':         withStatus('disputed'),
      'r2-draft.json':            withStatus('draft'),
      'r2-capital.json':          withStatus('Overdue'),
      'r3-discount.json':         withDiscount(125.5),
      'r3-zero.json':             withDiscount(0),
      'r3-negative.json':         withDiscount(-10),
      'r3-string.json':           withDiscount('12'),
      'r4-boundary.json':         variant(SHORT_SAMPLE_JSON, data => { ((data.items as JsonObject[])[2]).amount = 1000 }),
      'r5-zero.json':             zeroVat,
      // A JSON float zero, which the text above writes as an integer.
      'r5-zero-float.json':       zeroVat.replace('"amount": 0\n', '"amount": 0.0\n'),
      'r5-missing.json':          withTaxes([{ rate: 20, amount: 132.5 }, { rate: 5.5, amount: 34.1 }, { rate: 0 }]),
      'r6-be.json':               withClient(client => Object.assign(client, { countryCode: 'BE', vatNumber: 'BE0123456789', isEU: true })),
      'r6-fr.json':               withClient(client => Object.assign(client, { countryCode: 'FR', isEU: true })),
      'r6-ch.json':               withClient(client => Object.assign(client, { countryCode: 'CH', vatNumber: 'CHE-123.456.789', isEU: false })),
      'r6-consumer.json':         withClient(client => { Object.assign(client, { countryCode: 'BE', isEU: true }); delete client.vatNumber }),
      'r6-no-eu.json':            withClient(client => Object.assign(client, { countryCode: 'BE', vatNumber: 'BE0123456789' })),
      'r6-string-eu.json':        withClient(client => Object.assign(client, { countryCode: 'BE', vatNumber: 'BE0123456789', isEU: 'true' })),
   }
}

function statementVariants(): Variants {
   return {
      'statement.json':         STATEMENT_SAMPLE_JSON,
      'r7-no-date.json':        variant(STATEMENT_SAMPLE_JSON, data => { delete objectAt(data, 'statement').date }),
   }
}

function reminderVariants(): Variants {
   const reminder = (level: JsonValue | undefined, balanceDue: number): string => variant(REMINDER_SAMPLE_JSON, data => {
      if (level === undefined) delete objectAt(data, 'reminder').level
      else objectAt(data, 'reminder').level = level
      data.balanceDue = balanceDue
   })
   return {
      'r8-level1.json':            reminder(1, 19890),
      'r8-level2-high.json':       reminder(2, 19890),
      'r8-level2-low.json':        reminder(2, 800),
      'r8-level3-low.json':        reminder(3, 800),
      'r8-level-missing.json':     reminder(undefined, 19890),
      'r8-level-string.json':      reminder('3', 800),
      'r8-no-invoice-number.json': variant(REMINDER_SAMPLE_JSON, data => { delete objectAt(data, 'invoice').number }),
   }
}

// ############
// # OUTCOMES #
// ############

/** The outcome of the rule named `name` (a visibility or a style rule) on a sample. */
function outcomeOf(document: TypstDocument, json: string, name: string): RuleOutcome {
   const outcomes = targetOutcomes(document, json) ?? []
   for (const { site, visibility, styles } of outcomes) {
      if (site.rules.visibility?.name === name && visibility !== null) return visibility
      const index = site.rules.styles?.findIndex(rule => rule.name === name) ?? -1
      if (index !== -1) return styles[index]
   }
   throw new Error(`no rule is named ${name}`)
}

type Answer = [number, number] | [number, number, 'incomplete']

function answer(outcome: RuleOutcome): Answer {
   return outcome.incomplete ? [outcome.matches, outcome.of, 'incomplete'] : [outcome.matches, outcome.of]
}

/** Every named rule's outcome on a sample: [matches, of], 'incomplete' third when flagged. For a visibility,
 *  matches count the instances that print. */
function namedOutcomes(document: TypstDocument, json: string): Record<string, Answer> {
   const named: Record<string, Answer> = {}
   const record = (name: string | undefined, outcome: RuleOutcome | null): void => {
      if (name === undefined || outcome === null) return
      named[name] = answer(outcome)
   }
   const outcomes: SiteOutcome[] = targetOutcomes(document, json) ?? []
   for (const { site, visibility, styles } of outcomes) {
      record(site.rules.visibility?.name, visibility)
      site.rules.styles?.forEach((rule, index) => record(rule.name, styles[index]))
   }
   return named
}

function matches(document: TypstDocument, json: string, name: string): Answer {
   return answer(outcomeOf(document, json, name))
}

// ###########
// # FOLDERS #
// ###########

function folderFiles(envelope: TypstEnvelope, folder: TypstFolder): Map<string, Uint8Array> {
   return new Map([
      [`${typstExportSlug(envelope.title)}.typ`, encoder.encode(folder.source)],
      ...[...folder.dataFiles, ...folder.assets].map(file => [file.path, file.bytes] as const),
   ])
}

function variantFiles(variants: Variants): Map<string, Uint8Array> {
   return new Map(Object.entries(variants).map(([name, json]) => [name, encoder.encode(json)] as const))
}

/** The source with its comment lines left out. */
function codeLines(source: string): string {
   return source.split('\n').filter(line => !line.trimStart().startsWith('//')).join('\n')
}

/** Whether a data path is described by a JSON Schema: through properties, array items and the item itself. */
function isInSchema(schema: JsonObject, path: string): boolean {
   if (isRowNumberPath(path)) return true
   let level: JsonObject | undefined = schema
   const itself = itemValueArray(path)
   const keys = (itself ?? path).split('.')
   for (const part of keys) {
      const isItems = part.endsWith('[]')
      const properties = level?.properties as Record<string, JsonObject> | undefined
      const next: JsonObject | undefined = properties?.[isItems ? part.slice(0, -2) : part]
      level = isItems ? next?.items as JsonObject | undefined : next
   }
   if (itself !== null) level = level?.items as JsonObject | undefined
   return level !== undefined
}

function everyRulePathIsInTheSchema(document: TypstDocument): void {
   const schema = jsonSchema(document.press!)
   for (const site of documentRuleSites(document)) {
      const rules = [...(site.rules.visibility === undefined ? [] : [site.rules.visibility]), ...(site.rules.styles ?? [])]
      for (const comparison of rules.flatMap(rule => conditionComparisons(rule.condition))) {
         expect(isInSchema(schema, comparison.path), comparison.path).toBe(true)
         if (comparison.operand !== undefined && 'field' in comparison.operand) expect(isInSchema(schema, comparison.operand.field)).toBe(true)
      }
   }
}

// #########
// # CASES #
// #########

describe('the invoice rules', () => {
   const document = buildInvoiceDocument('en')
   const variants = invoiceVariants()

   it('writes the variants and the evaluator answers beside them, the pass-test samples unchanged', () => {
      const expected = Object.fromEntries(Object.entries(variants).map(([name, json]) => [name, namedOutcomes(document, json)]))
      expectGolden(new URL('invoice/', RULES_FOLDER), new Map([
         ...variantFiles(variants),
         ['expected.json', encoder.encode(`${JSON.stringify(expected, null, 2)}\n`)],
      ]))
      expect(variants['short.json']).toBe(SHORT_SAMPLE_JSON)
      expect(variants['long.json']).toBe(LONG_SAMPLE_JSON)
   })

   it('prints the due-date line exactly when the payment has no value', () => {
      expect(matches(document, variants['short.json'], 'unpaid')).toEqual([1, 1])
      expect(matches(document, variants['long.json'], 'unpaid')).toEqual([0, 1])
      expect(matches(document, variants['r1-empty-payment.json'], 'unpaid')).toEqual([1, 1])
   })

   it('turns the total red and bold for an overdue or disputed invoice, stamps an overdue one, marks a draft', () => {
      for (const [name, late, overdue, draft] of [
         ['r2-overdue.json', 1, 1, 0], ['r2-disputed.json', 1, 0, 0], ['r2-draft.json', 0, 0, 1], ['r2-capital.json', 0, 0, 0], ['short.json', 0, 0, 0],
      ] as const) {
         expect(matches(document, variants[name], 'late'), name).toEqual([late, 1])
         expect(matches(document, variants[name], 'overdue'), name).toEqual([overdue, 1])
         expect(matches(document, variants[name], 'draft'), name).toEqual([draft, 1])
      }
   })

   it('prints the discount line only for a positive number', () => {
      expect(matches(document, variants['r3-discount.json'], 'has-discount')).toEqual([1, 1])
      for (const name of ['r3-zero.json', 'r3-negative.json', 'r3-string.json', 'short.json']) expect(matches(document, variants[name], 'has-discount'), name).toEqual([0, 1])
   })

   it('sets the lines of 1,000 or more in bold, the boundary included', () => {
      expect(matches(document, variants['long.json'], 'large-amount')).toEqual([6, 18])
      expect(matches(document, variants['r4-boundary.json'], 'large-amount')).toEqual([1, 4])
      expect(matches(document, variants['short.json'], 'large-amount')).toEqual([0, 4])
   })

   it('hides a VAT line of zero, 0.0 included, and keeps one whose amount is missing', () => {
      expect(matches(document, variants['r5-zero.json'], 'zero-vat')).toEqual([2, 3])
      expect(matches(document, variants['r5-zero-float.json'], 'zero-vat')).toEqual([2, 3])
      expect(variants['r5-zero-float.json']).toContain('"amount": 0.0\n')
      expect(matches(document, variants['r5-missing.json'], 'zero-vat')).toEqual([3, 3])
   })

   it('prints the reverse-charge mention only for an EU client with a VAT number outside France', () => {
      expect(matches(document, variants['r6-be.json'], 'reverse-charge')).toEqual([1, 1])
      for (const name of ['long.json', 'r6-fr.json', 'r6-ch.json', 'r6-consumer.json', 'r6-no-eu.json', 'r6-string-eu.json']) {
         expect(matches(document, variants[name], 'reverse-charge'), name).toEqual([0, 1])
      }
      const client = (jsonSchema(document.press!).properties as Record<string, JsonObject>).client
      expect((client.properties as Record<string, JsonObject>).countryCode).toEqual({ type: ['string', 'null'] })
      expect((client.properties as Record<string, JsonObject>).isEU).toEqual({ type: ['boolean', 'null'] })
      expect(client.required).not.toContain('countryCode')
      expect(client.required).not.toContain('isEU')
   })

   it('lists every field a rule reads in the schema', () => {
      everyRulePathIsInTheSchema(document)
   })

   it('writes an invoice whose discount field was deleted: the rule is flagged and reads as missing data, the line never prints', () => {
      const flagged = removeField(document, 'discount').document
      for (const name of ['short.json', 'r3-discount.json']) expect(matches(flagged, variants[name], 'has-discount')).toEqual([0, 1, 'incomplete'])
      const source = typstDocumentSource(flagged, invoiceEnvelope('en'))
      expect(source).toContain('#let has-discount = false\n')
      expect(source).toContain('..if has-discount {(')
      expectGolden(new URL('flagged/', RULES_FOLDER), new Map([['invoice.typ', encoder.encode(source)]]))
   })
})

describe('the statement of account', () => {
   const document = buildStatementDocument()
   const envelope = statementEnvelope()

   it('is its checked-in Folder, with its variants and the evaluator answers', async () => {
      const folder = await buildTypstFolder(document, envelope)
      expectGolden(new URL('statement/', GATE_FOLDER), folderFiles(envelope, folder))
      const variants = statementVariants()
      const expected = Object.fromEntries(Object.entries(variants).map(([name, json]) => [name, namedOutcomes(document, json)]))
      expectGolden(new URL('statement/', RULES_FOLDER), new Map([...variantFiles(variants), ['expected.json', encoder.encode(`${JSON.stringify(expected, null, 2)}\n`)]]))
      expect(folder.source).not.toMatch(/documinter/i)
      expect(codeLines(folder.source)).not.toMatch(/#(import|include)\b|@preview/)
   })

   it('greys the disputed row and reddens the due dates before the statement date, a time part ignored', () => {
      const variants = statementVariants()
      expect(matches(document, variants['statement.json'], 'disputed')).toEqual([1, 6])
      expect(matches(document, variants['statement.json'], 'overdue')).toEqual([3, 6])
      expect(matches(document, variants['r7-no-date.json'], 'overdue')).toEqual([0, 6])
      everyRulePathIsInTheSchema(document)
   })
})

describe('the payment reminder', () => {
   const document = buildReminderDocument()
   const envelope = reminderEnvelope()

   it('is its checked-in Folder, with its variants and the evaluator answers', async () => {
      const folder = await buildTypstFolder(document, envelope)
      expectGolden(new URL('reminder/', GATE_FOLDER), folderFiles(envelope, folder))
      const variants = reminderVariants()
      const expected = Object.fromEntries(Object.entries(variants).map(([name, json]) => [name, namedOutcomes(document, json)]))
      expectGolden(new URL('reminder/', RULES_FOLDER), new Map([...variantFiles(variants), ['expected.json', encoder.encode(`${JSON.stringify(expected, null, 2)}\n`)]]))
      expect(folder.source).not.toMatch(/documinter/i)
   })

   it('escalates by level and amount, one level of groups deep', () => {
      const variants = reminderVariants()
      for (const [name, escalated, warning, finalNotice] of [
         ['r8-level1.json', 0, 0, 0], ['r8-level2-high.json', 1, 1, 0], ['r8-level2-low.json', 1, 0, 0],
         ['r8-level3-low.json', 1, 1, 1], ['r8-level-missing.json', 0, 0, 0], ['r8-level-string.json', 0, 0, 0],
      ] as const) {
         expect(matches(document, variants[name], 'escalated'), name).toEqual([escalated, 1])
         expect(matches(document, variants[name], 'collection-warning'), name).toEqual([warning, 1])
         expect(matches(document, variants[name], 'final-notice'), name).toEqual([finalNotice, 1])
      }
      expect(matches(document, variants['r8-no-invoice-number.json'], 'no-invoice-number')).toEqual([0, 1])
      expect(matches(document, REMINDER_SAMPLE_JSON, 'no-invoice-number')).toEqual([1, 1])
   })
})

describe('the parity probe', () => {
   const document = buildParityProbe()
   const envelope = parityEnvelope()
   const root = JSON.parse(parityData()) as JsonValue
   const fields = document.press!.fields

   it('is its checked-in Folder, with the markers, items and levels the evaluator prints', async () => {
      const folder = await buildTypstFolder(document, envelope)
      expectGolden(new URL('parity/', GATE_FOLDER), folderFiles(envelope, folder))
      const markers = parityCases().filter(entry => evaluateCondition(fields, entry.condition, { root })).map(entry => entry.marker)
      const flagged = parityFlaggedCases()
         .filter(entry => isShown(fields, { mode: entry.mode ?? 'showWhen', condition: entry.condition }, { root }))
         .map(entry => entry.marker)
      const printedLines = (id: string, column: (item: JsonValue) => string): string[] => {
         const table = document.flow.find(node => node.id === id) as BlockNode
         return printedItems(fields, table.rowBindings![0], root).map(context => `${context.itemNumber} | ${column(context.item ?? null)}`)
      }
      expect(flagged).toEqual(['F2', 'F4', 'F6', 'F8', 'F10', 'F11', 'F12'])
      const expected = {
         markers: [...markers, ...flagged],
         items:  printedLines('items', item => String((item as JsonObject).id)),
         levels: printedItems(fields, (document.flow.find(node => node.id === 'levels') as BlockNode).rowBindings![0], root).length,
         tags:   printedItems(fields, (document.flow.find(node => node.id === 'tags') as BlockNode).rowBindings![0], root).length,
      }
      expectGolden(new URL('parity/', RULES_FOLDER), new Map([['expected.json', encoder.encode(`${JSON.stringify(expected, null, 2)}\n`)]]))
      expect(markers.length).toBeGreaterThan(200)
      expect(markers.length).toBeLessThan(parityCases().length)
   })

   it('answers the known cases: missing, null and mistyped values fail every positive test and pass its negation', () => {
      const answer = (condition: Parameters<typeof evaluateCondition>[1]): boolean => evaluateCondition(fields, condition, { root })
      const byMarker = new Map(parityCases().map(entry => [entry.marker, entry.condition]))
      const casesPerValue = parityCases().length / 35
      const first = (valueIndex: number, caseIndex: number): boolean => answer(byMarker.get(`C${valueIndex * casesPerValue + caseIndex + 1}`)!)
      // Value 0 is missing: present false, absent true, equals false, not equals true.
      expect([first(0, 0), first(0, 1), first(0, 2), first(0, 3)]).toEqual([false, true, false, true])
      // Value 7 is 5 and value 8 is 5.0: both equal 5 and are at least 5, neither above it.
      for (const value of [7, 8]) expect([first(value, 9), first(value, 11), first(value, 12)]).toEqual([true, false, true])
   })

   it('numbers the printed items contiguously, the picked ones only', () => {
      const table = document.flow.find(node => node.id === 'items') as BlockNode
      const printed = printedItems(fields, table.rowBindings![0], root)
      expect(printed.map(context => [context.itemNumber, (context.item as JsonObject).id])).toEqual([[1, 'I1'], [2, 'I4'], [3, 'I6'], [4, 'I9']])
   })

   it('emits one definition per condition and only the helpers the probe calls', () => {
      const press = emitTypstDocument(document, envelope, { layout: 'standalone' }).main
      for (const helper of ['#let text-at(', '#let number-at(', '#let date-at(', '#let date-of(', '#let same(', '#let includes(', '#let when(', '#let comparable(', '#let above(', '#let below(', '#let at-least(', '#let at-most(']) {
         expect(press).toContain(helper)
      }
      expect(press).toContain('  if path == none { return from }\n')
   })
})
