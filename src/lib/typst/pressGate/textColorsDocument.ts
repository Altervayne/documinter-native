/*
 * The text colors of the data-bound properties pass test, built by hand as a model (no UI): a work sheet whose accent,
 * title, text blocks and table rows read their color from the data. The title and a quote fall back to their style, a
 * paragraph to its own color, another to Body's; one holds words of a color of their own, one a style rule. Its jobs
 * repeat, and print again as table rows, each followed by its steps, with a row rule and a cell rule over the row's
 * color; another table's rows take the accent without reading an item. Two samples: Colors, and Unusable, where no color
 * reads: words, markup and code, a number, a list, null and nothing at all.
 */

// -- Utils Imports --
import { FIELD_CHIP_TEXT } from '../../inline'
import { typstPageWords } from '../pageWords'

// -- Type Imports --
import type { InlineRun } from '../../../types'
import type { TypstEnvelope } from '../emitDocument'
import type { StyleRule } from '../model/ruleTypes'
import type { BlockNode, DataField, DataSample, TypstDocument } from '../model/types'

// #############
// # CONSTANTS #
// #############

export const JOBS_ID = 'jobs'
export const JOB_TABLE_ID = 'job-table'
/** The color of the job table's repeated rows where an item gives none. */
export const JOB_ROW_COLOR = '#5d4037'

export const PLAIN_TABLE_ID = 'plain-table'

/** The ids of the two samples. */
export const TEXT_COLOR_SAMPLES = { colors: 'colors', unusable: 'unusable' } as const

const FIELDS: DataField[] = [
   { key: 'sheet', type: 'object', fields: [{ key: 'accent', type: 'color' }, { key: 'ink', type: 'color' }] },
   { key: 'jobs', type: 'array', itemType: 'object', fields: [
      { key: 'name', type: 'string' },
      { key: 'line', type: 'string' },
      { key: 'state', type: 'string' },
      { key: 'color', type: 'color' },
      { key: 'steps', type: 'array', itemType: 'object', recursive: true },
   ] },
]

const JOBS = [
   { name: 'Binding', line: 'LineA', state: 'open', color: '#1f5f4f', steps: [{ line: 'StepA', color: '#7f1d1d' }, { line: 'StepB', color: 'abc' }] },
   { name: 'Gilding', line: 'LineB', state: 'late', color: ' 1a5fb4 ', steps: [{ line: 'StepC', state: 'late', color: '#613583ff' }] },
   { name: 'Casing', line: 'LineC', state: 'open', color: 'red', steps: [{ line: 'StepD' }] },
   { name: 'Boxing', line: 'LineD', state: 'late', steps: [] },
]

/** Values that are no color: a word, a quote closing the string it is in, markup and code, an escape. */
const UNUSABLE = ['red', '#000") + panic("read', '#panic("read")', '\\u{23}000000']

function sampleJson(data: object): string {
   return `${JSON.stringify(data, null, 2)}\n`
}

const SAMPLES: DataSample[] = [
   { id: TEXT_COLOR_SAMPLES.colors, name: 'Colors', json: sampleJson({ sheet: { accent: '#b3261e', ink: '#1c71d8' }, jobs: JOBS }) },
   { id: TEXT_COLOR_SAMPLES.unusable, name: 'Unusable', json: sampleJson({
      sheet: { accent: UNUSABLE[1], ink: UNUSABLE[2] },
      jobs:  JOBS.map((job, index) => ({ ...job, color: [UNUSABLE[0], 42, null, ['#1f5f4f']][index], steps: job.steps.map(step => ({ ...step, color: UNUSABLE[3] })) })),
   }) },
]

// ###########
// # HELPERS #
// ###########

function chip(path: string): InlineRun {
   return { text: FIELD_CHIP_TEXT, field: path }
}

function text(id: string, richText: InlineRun[], fields: Partial<BlockNode> = {}): BlockNode {
   return { kind: 'block', id, type: 'p', richText, ...fields }
}

function lateRule(color: string): StyleRule {
   return { condition: { join: 'all', terms: [{ path: 'jobs[].state', operator: 'equals', operand: { value: 'late' } }] }, effects: { color } }
}

/** The jobs as a table: the row's color from the job over the rows' own, a late job's row and last cell by a rule. */
function jobTable(): BlockNode {
   return {
      kind: 'block', id: JOB_TABLE_ID, type: 'table',
      richHeaders: [[{ text: 'Heading' }], [{ text: 'State' }]],
      richRows: [[[chip('jobs[].line')], [{ text: 'State ' }, chip('jobs[].line')]], [[{ text: 'Closing' }], [{ text: 'row' }]]],
      rowBindings: [{ row: 0, repeat: 'jobs', nested: 'jobs[].steps', color: JOB_ROW_COLOR, from: { color: 'jobs[].color' }, rules: { styles: [lateRule('#00695c')] } }],
      cellRules: [{ row: 0, column: 1, rules: { styles: [lateRule('#4a148c')] } }],
   }
}

/** One row per job in the accent, no item read for it, between a header and a closing row. */
function plainTable(): BlockNode {
   return {
      kind: 'block', id: PLAIN_TABLE_ID, type: 'table', richHeaders: [[{ text: 'Topped' }]],
      richRows: [[[{ text: 'Plainly' }]], [[{ text: 'Ended' }]]], rowBindings: [{ row: 0, repeat: 'jobs', color: 'accent' }],
   }
}

// ##############
// # PUBLIC API #
// ##############

/** The work sheet, showing `activeSample` (Colors by default). */
export function buildTextColorsDocument(activeSample: string = TEXT_COLOR_SAMPLES.colors): TypstDocument {
   const ink = { color: 'sheet.ink' }
   return {
      styles:  {
         base: 'plain', accent: '#33691e', from: { accent: 'sheet.accent' }, text: { lang: 'en', sizePt: 10, color: '#22303c' },
         named: { title: { color: 'accent' }, h1: { color: 'accent' }, quote: { color: '#44506b' } },
      },
      masters: [{ id: 'sheet', name: 'Sheet', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [] }],
      flow:    [
         { kind: 'title', id: 'title', richText: [{ text: 'Worksheet' }], from: ink },
         { kind: 'block', id: 'heading', type: 'h2', richText: [{ text: 'Accented' }] },
         text('own', [{ text: 'Owned ' }, { text: 'Picked', color: '#aa1100' }], { color: '#445566', from: ink }),
         text('body', [{ text: 'Followed' }], { from: ink }),
         text('quote', [{ text: 'Quoted' }], { type: 'quote', from: ink }),
         text('ruled', [{ text: 'Ruled' }], {
            from: ink, rules: { styles: [{ condition: { join: 'all', terms: [{ path: 'sheet.ink', operator: 'present' }] }, effects: { color: '#e65100' } }] },
         }),
         { kind: 'repeat', id: JOBS_ID, array: 'jobs', body: [
            text('job-name', [chip('jobs[].name')], { from: { color: 'jobs[].color' } }),
         ] },
         jobTable(),
         plainTable(),
      ],
      assets:  {},
      press:   { fields: FIELDS, samples: SAMPLES, activeSample },
   }
}

/** The envelope the sheet is exported under. */
export function textColorsEnvelope(): TypstEnvelope {
   return { title: 'Work sheet', docTheme: 'light', docAccent: '#2dcea8', pageWords: typstPageWords('en', 'en') }
}
