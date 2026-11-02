/*
 * The parity probe of the rules pass test: a document whose every rule is one comparison (or a small group) on
 * one value of a hostile list, printed as a marker when it holds. Each value is declared under every field type,
 * so every operator meets missing, null and mistyped values, boundaries, an integer against a float, a date
 * with a time part, impossible dates, case and accents in text, empty text, arrays and objects, and a field on
 * the right. The markers are text ranges shown by their rule (the inline form) and, for the first ones,
 * paragraphs shown by it (the block form). Flagged comparisons (a field no one declares, though the data holds
 * it; an operator its type does not take; an item read outside its repeat) must read as data lacking the value.
 * Tables repeat over hostile items and over arrays of plain values, their items picked before they are numbered.
 * The TypeScript evaluator answers the same questions; the native suite compiles the probe and holds the page
 * to those answers.
 *
 * The value probe does the same for what a Color and an Image field's value must be: one line per hostile value,
 * the color `color-at` reads from it (as `to-hex()` writes it) and whether `image-path-at` takes it as a path or a data
 * URI, held to dataValues.ts hexColorOf and safeImagePath (every hex form, every white space, Sable's 19 path cases,
 * every data URI type and the data URIs that fall back).
 */

// -- Utils Imports --
import { FIELD_CHIP_TEXT } from '../../inline'
import { hexColorOf, isImageDataUri, safeImagePath } from '../model/dataValues'
import { VALUE_HELPERS } from '../pressEmit'
import { allOf, anyOf, compare, styleRule, visibility } from '../model/fixtures'
import { typstPageWords } from '../pageWords'

// -- Type Imports --
import type { InlineRun } from '../../../types'
import type { JsonValue } from '../model/jsonText'
import type { TypstEnvelope } from '../emitDocument'
import type { Condition, TextRange, VisibilityMode } from '../model/ruleTypes'
import type { ArrayItemType, DataField, FlowNode, TrackSize, TypstDocument } from '../model/types'

/** One probe case: its marker and the condition that shows it. */
export interface ParityCase {
   marker:    string
   condition: Condition
   /** Absent: shown when the condition holds. */
   mode?:     VisibilityMode
}

// #############
// # CONSTANTS #
// #############

/** A column as wide as its content. */
const CONTENT: TrackSize = { kind: 'auto' }

/** The hostile values, as JSON text; null stands for a key the data does not hold. */
const VALUES: readonly (string | null)[] = [
   null, 'null', 'true', 'false', '0', '1', '-1', '5', '5.0', '1000', '999.99', '1e-7', '1e300', '-0.0', '""', '"5"',
   '"12,50"', '"paid"', '"Paid"', '"overdue"', '"\\u00e9t\\u00e9"', '"2026-10-14"', '"2026-10-14T23:59:00Z"', '"2026-02-30"',
   '"2024-02-29"', '"2100-02-29"', '"14/10/2026"', '"2026-9-30"', '[]', '[1, 2]', '[2.0, "2"]', '["a", "paid"]',
   '["2026-10-14T08:00:00Z"]', '{}', '{"a": 1}',
]

const MISSING = VALUES.indexOf(null)
const PAID = VALUES.indexOf('"paid"')
const FIVE = VALUES.indexOf('5')
const DATE = VALUES.indexOf('"2026-10-14"')

// A key the data holds and no field declares: a comparison on it is flagged and reads as missing data.
const GHOST = 'ghost'

/** The field types every value is declared under, by key prefix. */
const TYPES: readonly { prefix: string; type: DataField['type']; itemType?: ArrayItemType }[] = [
   { prefix: 's', type: 'string' },
   { prefix: 'n', type: 'number' },
   { prefix: 'd', type: 'date' },
   { prefix: 'b', type: 'boolean' },
   { prefix: 'as', type: 'array', itemType: 'string' },
   { prefix: 'an', type: 'array', itemType: 'number' },
   { prefix: 'ad', type: 'array', itemType: 'date' },
]

// Markers shown as whole paragraphs (the block form); the others are ranges of text.
const PARAGRAPH_CASES = 60

// Markers per paragraph of ranges.
const RANGES_PER_PARAGRAPH = 12

/** The items the repeated tables read: objects with a hostile amount, and arrays of plain values. */
const ITEMS_JSON = `[{"id": "I1", "amount": 5}, {"id": "I2", "amount": "7"}, {"id": "I3"}, {"id": "I4", "amount": 5.0},
    {"id": "I5", "amount": null}, {"id": "I6", "amount": 1e300}, "I7", {"id": "I8", "amount": 4.99}, {"id": "I9", "amount": 12}]`
const LEVELS_JSON = '[1, "2", 3.5, null, true, 7, 5.0, -0.0, [3]]'
const TAGS_JSON = '["paid", 1, "open", "paid", null]'

// ###########
// # HELPERS #
// ###########

function key(prefix: string, index: number): string {
   return `${prefix}${index}`
}

function single(comparison: ReturnType<typeof compare>): Condition {
   return allOf(comparison)
}

function chip(path: string): InlineRun {
   return { text: FIELD_CHIP_TEXT, field: path }
}

/** The cases of one value, in a fixed order. */
function valueCases(index: number): Condition[] {
   const text = key('s', index)
   const number = key('n', index)
   const date = key('d', index)
   const flag = key('b', index)
   const texts = key('as', index)
   const numbers = key('an', index)
   const dates = key('ad', index)
   return [
      single(compare(text, 'present')), single(compare(text, 'absent')), single(compare(text, 'equals', 'paid')),
      single(compare(text, 'notEquals', 'paid')), single(compare(text, 'oneOf', ['paid', 'overdue'])),
      single(compare(text, 'notOneOf', ['paid', 'overdue'])), single(compare(text, 'equals', '')), single(compare(text, 'oneOf', ['paid'])),
      single(compare(number, 'present')), single(compare(number, 'equals', 5)), single(compare(number, 'notEquals', 5)),
      single(compare(number, 'greater', 5)), single(compare(number, 'greaterOrEqual', 5)), single(compare(number, 'less', 5)),
      single(compare(number, 'lessOrEqual', 5)), single(compare(number, 'equals', 0)), single(compare(number, 'greater', -1)),
      single(compare(number, 'less', 0.000001)), single(compare(number, 'greaterOrEqual', 1000)), single(compare(number, 'less', 5.5)),
      single(compare(date, 'present')), single(compare(date, 'on', '2026-10-14')), single(compare(date, 'notOn', '2026-10-14')),
      single(compare(date, 'before', '2026-10-15')), single(compare(date, 'after', '2026-10-13')),
      single(compare(date, 'onOrBefore', '2026-10-14')), single(compare(date, 'onOrAfter', '2026-10-14')),
      single(compare(date, 'before', '2024-03-01')),
      single(compare(flag, 'present')), single(compare(flag, 'absent')), single(compare(flag, 'isTrue')), single(compare(flag, 'isFalse')),
      single(compare(texts, 'present')), single(compare(texts, 'contains', 'paid')), single(compare(texts, 'notContains', 'paid')),
      single(compare(numbers, 'contains', 2)), single(compare(numbers, 'notContains', 2)), single(compare(numbers, 'contains', 1)),
      single(compare(dates, 'contains', '2026-10-14')), single(compare(dates, 'notContains', '2026-10-14')),
      single(compare(text, 'equals', { field: key('s', PAID) })), single(compare(text, 'notEquals', { field: key('s', MISSING) })),
      single(compare(number, 'greater', { field: key('n', FIVE) })), single(compare(number, 'equals', { field: number })),
      single(compare(date, 'onOrBefore', { field: key('d', DATE) })), single(compare(texts, 'contains', { field: key('s', PAID) })),
      anyOf(compare(number, 'greater', 5), { join: 'all', comparisons: [compare(text, 'present'), compare(flag, 'isTrue')] }),
      allOf(compare(number, 'present'), { join: 'any', comparisons: [compare(number, 'less', 0), compare(number, 'greater', 100)] }),
   ]
}

// ############
// # DOCUMENT #
// ############

/** Every case of the probe, markers C1, C2, ... in order. */
export function parityFlaggedCases(): ParityCase[] {
   const paid = key('s', PAID)
   const five = key('n', FIVE)
   const flagged: [Condition, VisibilityMode?][] = [
      [single(compare(GHOST, 'equals', 'x'))], [single(compare(GHOST, 'notEquals', 'x'))],
      [single(compare(GHOST, 'present'))], [single(compare(GHOST, 'absent'))],
      [single(compare(paid, 'before', '2026-10-15'))], [single(compare(paid, 'notOn', '2026-10-14'))],
      [single(compare('items[].amount', 'greater', 1))], [single(compare('items[].amount', 'notEquals', 1))],
      [single(compare(five, 'greater', { field: GHOST }))],
      [allOf(compare(paid, 'present'), compare(GHOST, 'absent'))],
      [anyOf(compare(GHOST, 'equals', 'x'), compare(five, 'equals', 5))],
      [single(compare(GHOST, 'present')), 'hideWhen'],
   ]
   return flagged.map(([condition, mode], index) => ({ marker: `F${index + 1}`, condition, ...(mode === undefined ? {} : { mode }) }))
}

export function parityCases(): ParityCase[] {
   return VALUES.flatMap((_, index) => valueCases(index)).map((condition, position) => ({ marker: `C${position + 1}`, condition }))
}

/** The probe's data: every value under every type's key (none for the missing value), and the repeated items. */
export function parityData(): string {
   const members: string[] = []
   VALUES.forEach((value, index) => {
      if (value === null) return
      for (const { prefix } of TYPES) members.push(`  "${key(prefix, index)}": ${value}`)
   })
   members.push(`  "items": ${ITEMS_JSON}`, `  "levels": ${LEVELS_JSON}`, `  "tags": ${TAGS_JSON}`, `  "${GHOST}": "x"`)
   return `{\n${members.join(',\n')}\n}\n`
}

function parityFields(): DataField[] {
   const fields: DataField[] = []
   VALUES.forEach((_, index) => {
      for (const { prefix, type, itemType } of TYPES) fields.push({ key: key(prefix, index), type, ...(itemType === undefined ? {} : { itemType }) })
   })
   fields.push(
      { key: 'items', type: 'array', itemType: 'object', fields: [{ key: 'id', type: 'string' }, { key: 'amount', type: 'number' }] },
      { key: 'levels', type: 'array', itemType: 'number' },
      { key: 'tags', type: 'array', itemType: 'string' },
   )
   return fields
}

function caseParagraphs(cases: readonly ParityCase[]): FlowNode[] {
   const paragraphs: FlowNode[] = cases.slice(0, PARAGRAPH_CASES).map(entry => ({
      kind: 'block', id: `case-${entry.marker}`, type: 'p', richText: [{ text: entry.marker }], rules: visibility('showWhen', entry.condition),
   }))
   const inline = cases.slice(PARAGRAPH_CASES)
   for (let start = 0; start < inline.length; start += RANGES_PER_PARAGRAPH) {
      const group = inline.slice(start, start + RANGES_PER_PARAGRAPH)
      const richText: InlineRun[] = group.flatMap((entry, index) => [
         ...(index === 0 ? [] : [{ text: ' ' }]),
         { text: entry.marker, range: entry.marker },
      ])
      const ranges: TextRange[] = group.map(entry => ({ id: entry.marker, rules: visibility('showWhen', entry.condition) }))
      paragraphs.push({ kind: 'block', id: `ranges-${start}`, type: 'p', richText, ranges })
   }
   return paragraphs
}

function repeatedTables(): FlowNode[] {
   return [
      {
         kind: 'block', id: 'items', type: 'table',
         richHeaders: [[{ text: 'No.' }], [{ text: 'Item' }]],
         richRows: [[[chip('items[].#')], [chip('items[].id')]]],
         columnWidths: [CONTENT, CONTENT],
         rowBindings: [{
            row: 0, repeat: 'items',
            rules: {
               ...visibility('showWhen', compare('items[].amount', 'greaterOrEqual', 5)),
               styles: [styleRule(compare('items[].#', 'equals', 1), { bold: true })],
            },
         }],
      },
      {
         kind: 'block', id: 'levels', type: 'table',
         richHeaders: [[{ text: 'Level no.' }], [{ text: 'Level' }]],
         richRows: [[[chip('levels[].#')], [chip('levels[]')]]],
         columnWidths: [CONTENT, CONTENT],
         rowBindings: [{ row: 0, repeat: 'levels', rules: visibility('showWhen', compare('levels[]', 'greater', 2)) }],
      },
      {
         kind: 'block', id: 'tags', type: 'table',
         richHeaders: [[{ text: 'Tag no.' }], [{ text: 'Tag' }]],
         richRows: [[[chip('tags[].#')], [chip('tags[]')]]],
         columnWidths: [CONTENT, CONTENT],
         rowBindings: [{ row: 0, repeat: 'tags', rules: visibility('hideWhen', compare('tags[]', 'notEquals', 'paid')) }],
      },
   ]
}

/** The flagged cases, each a paragraph shown or hidden by its rule. */
function flaggedParagraphs(): FlowNode[] {
   return parityFlaggedCases().map(entry => ({
      kind: 'block', id: `flagged-${entry.marker}`, type: 'p', richText: [{ text: entry.marker }], rules: visibility(entry.mode ?? 'showWhen', entry.condition),
   }))
}

/** A chip hidden by its rule, then the word "else": the sentence must print whole, one space kept. */
function elseParagraphs(): FlowNode[] {
   const hiddenWhenPaid = (path: string): InlineRun => ({ ...chip(path), rules: visibility('hideWhen', compare(path, 'equals', 'paid')) })
   return [
      { kind: 'block', id: 'else-hidden', type: 'p', richText: [{ text: 'Before ' }, hiddenWhenPaid(key('s', PAID)), { text: ' else after.' }] },
      { kind: 'block', id: 'else-shown', type: 'p', richText: [{ text: 'Before ' }, hiddenWhenPaid(key('s', VALUES.indexOf('"overdue"'))), { text: ' else after.' }] },
   ]
}

/** The probe document, its data the active sample. */
export function buildParityProbe(): TypstDocument {
   return {
      styles:  { base: 'plain', text: { lang: 'en', sizePt: 9 } },
      masters: [{ id: 'probe-master', name: 'Probe', paper: 'a4', margins: { top: 15, right: 15, bottom: 15, left: 15 }, items: [] }],
      flow:    [...caseParagraphs(parityCases()), ...flaggedParagraphs(), ...repeatedTables(), ...elseParagraphs()],
      assets:  {},
      press: {
         fields:       parityFields(),
         samples:      [{ id: 'probe', name: 'probe', json: parityData() }],
         activeSample: 'probe',
      },
   }
}

export function parityEnvelope(): TypstEnvelope {
   return { title: 'Parity', docTheme: 'light', docAccent: '#2dcea8', pageWords: typstPageWords('en', 'en') }
}

// ###############
// # VALUE PROBE #
// ###############

/** A long path in bytes: ASCII letters, or a two-byte letter repeated (`é`), under a folder. */
function longPath(unit: string, count: number): string {
   return JSON.stringify(unit.repeat(count))
}

/** A PNG data URI whose payload is `unit` repeated `count` times, as JSON text. */
function dataUri(unit: string, count: number): string {
   return JSON.stringify(`data:image/png;base64,${unit.repeat(count)}`)
}

/** The hostile values of the value probe, as JSON text; null stands for a key the case does not hold. */
const VALUE_CASES: readonly (string | null)[] = [
   // Colors: every form Typst reads, with and without `#`, any case, white space around, and what it refuses.
   '"#1a7f5a"', '"1a7f5a"', '"#ABC"', '"abc"', '"#abcd"', '"#1a7f5a80"', '"1A7F5AFF"', '"#1a7f5a00"', '" #1a7f5a "',
   '"\\t#abc\\n"', '"\\u00a0#abc"', '"\\u2003abc\\u3000"', '"\\ufeff#abc"', '"#zzzzzz"', '"red"', '"#12345"', '"#1234567"', '"#"', '""',
   '"# abc"', '"##abc"', '"#\\uff11\\uff12\\uff13"', '123', '0', 'null', 'true', '[]', '{}', '["#abc"]', null,
   // Image paths: Sable's 19 cases, then every other rule of the helper.
   '"samples/acme.png"', '"samples/caf\\u00e9.png"', '5', '"../x.png"', '"a/../a.png"', '"/x.png"', '"samples\\\\x.png"', '"C:/x.png"',
   '"https://x.com/a.png"', '"data:image/png;base64,AAAA"', '"samples/a\\u0001.png"', '"con.png"', '"samples/nul"', '"a|b.png"',
   '"samples/x.png "', '"./x.png"', '"samples//x.png"', '"samples/x."', '"x/."', '"COM1.txt"', '"Lpt9"', '"samples/aux.tar.gz"', '"comx.png"',
   '"logos/acme"', '"a?b.png"', '"a*b.png"', '"a<b.png"', '"a>b.png"', '"a\\"b.png"', '"a\\u007fb.png"', '"con.\\u2028x"', '"samples/ x.png"',
   '"samples/LOGO.SVG"', '"COM\\u00b9.png"', '"samples/lpt\\u00b2"', '"a/Com\\u00b3.txt"', '"com\\u2074.png"', '"samples/com\\u00b9x.png"', longPath('a', 1024), longPath('a', 1025), longPath('\u00e9', 512), longPath('\u00e9', 513),
   // Data URIs: each type drawn, padding, a payload far past the path limit; then another or an unknown type, a type
   // in upper case, a value that is not an image, no base64 marker, an empty payload, a character outside base64,
   // white space, the URL-safe alphabet, padding out of place, and bare base64, which reads as a path.
   '"data:image/png;base64,iVBORw0KGgo="', '"data:image/jpeg;base64,/9j/4AAQ"', '"data:image/gif;base64,R0lGODdh"', '"data:image/webp;base64,UklGRhwA"',
   '"data:image/svg+xml;base64,PHN2Zz4="', '"data:image/png;base64,iVBORw0KGgo=="', dataUri('A', 2048),
   '"data:image/jpg;base64,/9j/4AAQ"', '"data:image/bmp;base64,Qk0="', '"data:image/svg;base64,PHN2Zz4="', '"data:IMAGE/PNG;base64,iVBORw0KGgo="',
   '"Data:image/png;base64,iVBORw0KGgo="', '"data:text/plain;base64,aGVsbG8="', '"data:application/pdf;base64,JVBERi0="', '"data:image/png,iVBORw0KGgo="',
   '"data:image/png;charset=utf-8;base64,iVBORw0KGgo="', '"data:image/png;base64,"', '"data:"', '"data:image/png;base64,iVBOR\\"/>"', '"data:image/png;base64,iVBOR w0KGgo="',
   '"data:image/png;base64,iVBORw0KGgo=\\n"', '" data:image/png;base64,iVBORw0KGgo="', '"data:image/png;base64,iVBORw0K-_go="', '"data:image/png;base64,iVBORw0KGgo==="',
   '"data:image/png;base64,iVBO=Rw0K"', '"iVBORw0KGgoAAAANSUhEUgAAAAUAAAAC"',
]

/** The value probe's data: one case per hostile value, under `value` (none for the missing one). */
export function valueProbeData(): string {
   const cases = VALUE_CASES.map(value => (value === null ? '    {}' : `    {"value": ${value}}`))
   return `{\n  "cases": [\n${cases.join(',\n')}\n  ]\n}\n`
}

function imageAnswer(value: JsonValue | undefined): string {
   if (safeImagePath(value) === null) return 'no'
   return isImageDataUri(value) ? 'uri' : 'yes'
}

/** What the probe prints for each case, by the TypeScript rules: the color as Typst writes it back (or none), and
 *  whether the value is a safe image path ('yes'), an image data URI ('uri') or neither ('no'). */
export function valueProbeAnswers(): string[] {
   const data = JSON.parse(valueProbeData()) as { cases: { value?: JsonValue }[] }
   return data.cases.map((entry, index) => `V${index} ${hexColorOf(entry.value) ?? 'none'} ${imageAnswer(entry.value)}`)
}

/** The value probe's source, reading data.json beside it: the helpers exactly as a document writes them, then one
 *  line per case. */
export function valueProbeSource(): string {
   return [
      '// The value probe: what color-at and image-path-at read from each hostile value (parityProbe.ts).',
      '#let data = json("data.json")',
      ...VALUE_HELPERS,
      '#set page(width: 210mm, height: auto, margin: 10mm)',
      '#set text(size: 8pt)',
      '#for (index, case) in data.cases.enumerate() {',
      '  let color = color-at("value", from: case)',
      '  let path = image-path-at("value", from: case)',
      '  [#("V" + str(index)) #(if color == none { "none" } else { color.to-hex() }) #(if path == none { "no" } else if path.starts-with("data:") { "uri" } else { "yes" })]',
      '  parbreak()',
      '}',
      '',
   ].join('\n')
}
