import { describe, expect, it } from 'vitest'

import { emitTypstDocument, previewEmitOptions, typstDocumentSource } from '../emitDocument'
import { FIELD_CHIP_TEXT } from '../../inline'
import { buildNodesPayload, parseNodesText, serializeNodesPayload, verifyPayloadAssets } from '../clipboard/payload'
import { pasteNodes } from '../clipboard/paste'
import { usageCounts } from '../press/fieldMoveText'
import { fieldUses } from '../press/fieldUses'
import { buildTextColorsDocument, JOB_ROW_COLOR, JOB_TABLE_ID, JOBS_ID, PLAIN_TABLE_ID, textColorsEnvelope } from '../pressGate/textColorsDocument'
import { templateContent } from '../templateLibrary/typstTemplate'
import { clearRowBinding, setRowBinding, setRowColor, stopNesting } from './bindingOperations'
import { sequentialIds } from './fixtures'
import { findNode } from './nodeIndex'
import { moveNode, updateLeaf } from './operations'
import { parseTypstDocument } from './parse'
import { reparentField } from './pressFieldMoves'
import { fieldUsages, removeField, renameField, updateField } from './pressFieldOperations'
import { ACCENT_TARGET, bindingPathOf, bindingProblem, clearPropertyBinding, setPropertyBinding, type BindingTarget } from './propertyBindings'
import { nodeBindings } from './propertyFrom'
import { setRepeatArray, stopRepeating } from './repeatOperations'
import { serializeTypstDocument } from './serialize'
import { splitTextField } from './textStructure'
import { withoutRepeat } from './treeBinding'
import { validateTypstDocument } from './validate'
import type { BlockNode, FlowNode, TitleNode, TypstDocument } from './types'

// The text color of a text block, the title and a table's repeated rows, and the document's accent, read from the data:
// every operation on the fields and on what repeats reaches each of the four.

const ROW: BindingTarget = { nodeId: JOB_TABLE_ID, row: 0, property: 'color' }
const TITLE: BindingTarget = { nodeId: 'title', property: 'color' }
const TEXT: BindingTarget = { nodeId: 'own', property: 'color' }
const CARD: BindingTarget = { nodeId: 'job-name', property: 'color' }

function nodeOf<Node extends FlowNode>(document: TypstDocument, id: string): Node {
   const node = findNode(document, id)?.node
   if (node === undefined) throw new Error(`no node ${id}`)
   return node as Node
}

function reads(document: TypstDocument): (string | undefined)[] {
   return [ACCENT_TARGET, TITLE, TEXT, CARD, ROW].map(target => bindingPathOf(document, target))
}

const BOUND = ['sheet.accent', 'sheet.ink', 'sheet.ink', 'jobs[].color', 'jobs[].color']

/** The sheet with a second array of colored items and a second color in the sheet. */
function withPeople(): TypstDocument {
   const sheet = buildTextColorsDocument()
   return { ...sheet, press: { ...sheet.press!, fields: [
      ...sheet.press!.fields, { key: 'people', type: 'array', itemType: 'object', fields: [{ key: 'name', type: 'string' }, { key: 'tone', type: 'color' }] },
   ] } }
}

function compiles(document: TypstDocument): string {
   return emitTypstDocument(document, textColorsEnvelope(), previewEmitOptions(() => null)).main
}

describe('a text color and the accent read from the data', () => {
   it('are stored and read back as they were', () => {
      const document = buildTextColorsDocument()
      expect(reads(document)).toEqual(BOUND)
      const parsed = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(document))))
      expect(parsed.status).toBe('ok')
      if (parsed.status !== 'ok') return
      expect(reads(parsed.document)).toEqual(BOUND)
      expect(JSON.stringify(serializeTypstDocument(parsed.document))).toBe(JSON.stringify(serializeTypstDocument(document)))
      expect(validateTypstDocument(parsed.document, sequentialIds('v')).notices).toEqual([])
   })

   it('make the payload one that holds data, the accent alone included, which an older payload never carries', () => {
      const plain: TypstDocument = { ...buildTextColorsDocument(), flow: [{ kind: 'title', id: 'title', richText: [{ text: 'Plain' }] }], press: undefined }
      expect(serializeTypstDocument(plain).version).toBe(2)
      const payload = JSON.parse(JSON.stringify(serializeTypstDocument({ ...plain, styles: { base: 'plain' } })))
      expect(parseTypstDocument({ ...payload, version: 1, flow: [], styles: { base: 'plain', from: { accent: 'sheet.accent' } } }).status).toBe('malformed')
      expect(parseTypstDocument({ ...payload, version: 2, styles: { base: 'plain', from: { accent: 'not a path' } } }).status).toBe('malformed')
      expect(parseTypstDocument({ ...payload, version: 2, styles: { base: 'plain', from: { ink: 'sheet.accent' } } }).status).toBe('malformed')
   })

   it('are set only to a color readable where they print, and cleared back to the stored color', () => {
      const document = withPeople()
      for (const target of [ACCENT_TARGET, TITLE, TEXT]) {
         expect(setPropertyBinding(document, target, 'jobs[].color').document).toBe(document)
         expect(setPropertyBinding(document, target, 'jobs').document).toBe(document)
      }
      expect(setPropertyBinding(document, ACCENT_TARGET, 'sheet.accent').document).toBe(document)
      expect(setPropertyBinding(document, ROW, 'people[].tone').document).toBe(document)
      expect(setPropertyBinding(document, { ...ROW, row: 1 } as BindingTarget, 'sheet.ink').document).toBe(document)
      expect(setPropertyBinding(document, { nodeId: JOB_TABLE_ID, property: 'color' }, 'sheet.ink').document).toBe(document)
      const rooted = setPropertyBinding(document, ROW, 'sheet.ink').document
      expect(bindingPathOf(rooted, ROW)).toBe('sheet.ink')
      const cleared = [ACCENT_TARGET, TITLE, TEXT, CARD, ROW].reduce((current, target) => clearPropertyBinding(current, target).document, document)
      expect(reads(cleared)).toEqual([undefined, undefined, undefined, undefined, undefined])
      expect(cleared.styles).toEqual({ ...document.styles, from: undefined })
      expect('from' in cleared.styles).toBe(false)
      expect(nodeOf<BlockNode>(cleared, 'own').color).toBe('#445566')
      expect(nodeOf<BlockNode>(cleared, JOB_TABLE_ID).rowBindings?.[0]).not.toHaveProperty('from')
      expect(nodeOf<BlockNode>(cleared, JOB_TABLE_ID).rowBindings?.[0].color).toBe(JOB_ROW_COLOR)
   })

   it('follow a renamed field, and go with a deleted one, their stored colors kept', () => {
      const renamed = renameField(renameField(buildTextColorsDocument(), 'sheet', 'page').document, 'jobs[].color', 'tone').document
      expect(reads(renamed)).toEqual(['page.accent', 'page.ink', 'page.ink', 'jobs[].tone', 'jobs[].tone'])
      const moved = renameField(buildTextColorsDocument(), 'jobs', 'tasks').document
      expect(reads(moved).slice(3)).toEqual(['tasks[].color', 'tasks[].color'])
      const withoutSheet = removeField(buildTextColorsDocument(), 'sheet').document
      expect(reads(withoutSheet)).toEqual([undefined, undefined, undefined, 'jobs[].color', 'jobs[].color'])
      expect(withoutSheet.styles.accent).toBe('#33691e')
      const withoutColor = removeField(buildTextColorsDocument(), 'jobs[].color').document
      expect(reads(withoutColor).slice(3)).toEqual([undefined, undefined])
      const withoutJobs = removeField(withoutSheet, 'jobs').document
      expect(reads(withoutJobs)).toEqual([undefined, undefined, undefined, undefined, undefined])
      expect(nodeOf<BlockNode>(withoutJobs, JOB_TABLE_ID).rowBindings?.[0]).toEqual({ row: 0, rules: expect.anything() })
      expect(typstDocumentSource(withoutJobs, textColorsEnvelope())).not.toContain('color-at("')
   })

   it('follow a field moved into another object', () => {
      const document = withPeople()
      const grouped: TypstDocument = { ...document, press: { ...document.press!, fields: [...document.press!.fields, { key: 'look', type: 'object', fields: [{ key: 'paper', type: 'string' }] }] } }
      const moved = reparentField(reparentField(grouped, 'sheet.accent', 'look', 0).document, 'sheet.ink', 'look', 0).document
      expect(reads(moved)).toEqual(['look.accent', 'look.ink', 'look.ink', 'jobs[].color', 'jobs[].color'])
   })

   it('are counted among the uses of their field, the accent with no block to go to', () => {
      const document = buildTextColorsDocument()
      expect(fieldUses(document, 'sheet.accent').bindings).toEqual([null])
      expect(usageCounts(fieldUsages(document, 'sheet.accent'))).toMatchObject({ bindings: 1, total: 1 })
      expect(fieldUses(document, 'sheet.ink').bindings).toEqual(['title', 'own', 'body', 'quote', 'ruled'])
      expect(fieldUses(document, 'jobs[].color').bindings).toEqual(['job-name', JOB_TABLE_ID])
   })

   it('stay through a change of their field\'s type, flagged, printing the stored color', () => {
      const retyped = updateField(updateField(buildTextColorsDocument(), 'sheet.accent', { type: 'string' }).document, 'jobs[].color', { type: 'string' }).document
      expect(reads(retyped)).toEqual(BOUND)
      expect(bindingProblem(retyped, { nodeId: JOB_TABLE_ID, row: 0, property: 'color', path: 'jobs[].color' })).toBe('wrongType')
      const source = compiles(retyped)
      expect(source).not.toContain('color-at("color"')
      expect(typstDocumentSource(retyped, textColorsEnvelope())).toContain('#let accent = rgb("#33691e")')
      const back = updateField(retyped, 'jobs[].color', { type: 'color' }).document
      expect(bindingProblem(back, { nodeId: JOB_TABLE_ID, row: 0, property: 'color', path: 'jobs[].color' })).toBeNull()
   })
})

describe('the color of a table\'s repeated rows', () => {
   const table = (document: TypstDocument): BlockNode => nodeOf<BlockNode>(document, JOB_TABLE_ID)

   it('is pruned and counted when the rows repeat over another array, and kept over the same one', () => {
      const document = withPeople()
      const same = setRowBinding(document, JOB_TABLE_ID, { ...table(document).rowBindings![0], rules: undefined })
      expect(bindingPathOf(same.document, ROW)).toBe('jobs[].color')
      const other = setRowBinding(document, JOB_TABLE_ID, { row: 0, repeat: 'people', from: { color: 'jobs[].color' } })
      expect(bindingPathOf(other.document, ROW)).toBeUndefined()
      expect(other.prunedBindings).toBe(1)
      const rooted = setPropertyBinding(document, ROW, 'sheet.ink').document
      const kept = setRowBinding(rooted, JOB_TABLE_ID, { ...table(rooted).rowBindings![0], repeat: 'people', nested: undefined })
      expect(bindingPathOf(kept.document, ROW)).toBe('sheet.ink')
      expect(kept.prunedBindings).toBeUndefined()
   })

   it('goes, counted, with the repeat, and stays when the items stop nesting', () => {
      const stopped = clearRowBinding(buildTextColorsDocument(), JOB_TABLE_ID, 0)
      expect(nodeBindings(table(stopped.document))).toEqual([])
      expect(stopped.prunedBindings).toBe(1)
      expect(table(stopped.document).rowBindings).toBeUndefined()
      expect(bindingPathOf(stopNesting(buildTextColorsDocument(), JOB_TABLE_ID).document, ROW)).toBe('jobs[].color')
   })

   it('is the range\'s own beside the data\'s, set and reset with every other key kept', () => {
      const document = buildTextColorsDocument()
      const range = table(document).rowBindings![0]
      const accented = setRowColor(document, JOB_TABLE_ID, 0, 'accent').document
      expect(table(accented).rowBindings).toEqual([{ ...range, color: 'accent' }])
      const { color: _color, ...unset } = range
      expect(table(setRowColor(document, JOB_TABLE_ID, 0, undefined).document).rowBindings).toEqual([unset])
      expect(setRowColor(document, JOB_TABLE_ID, 0, JOB_ROW_COLOR).document).toBe(document)
      expect(setRowColor(document, JOB_TABLE_ID, 1, 'accent').document).toBe(document)
      // The color alone, with its repeat, is a range that stands.
      const plain = nodeOf<BlockNode>(document, PLAIN_TABLE_ID).rowBindings
      expect(plain).toEqual([{ row: 0, repeat: 'jobs', color: 'accent' }])
      const bound = setPropertyBinding(document, { nodeId: PLAIN_TABLE_ID, row: 0, property: 'color' }, 'jobs[].color').document
      const cleared = clearPropertyBinding(bound, { nodeId: PLAIN_TABLE_ID, row: 0, property: 'color' }).document
      expect(nodeOf<BlockNode>(cleared, PLAIN_TABLE_ID).rowBindings).toEqual(plain)
   })

   it('stays, the range\'s own, over another array, through a rename and in a copy, and goes with the repeat', () => {
      const document = withPeople()
      const range = table(document).rowBindings![0]
      const other = setRowBinding(document, JOB_TABLE_ID, { ...range, repeat: 'people' }).document
      expect(table(other).rowBindings?.[0].color).toBe(JOB_ROW_COLOR)
      const renamed = renameField(document, 'jobs', 'tasks').document
      expect(table(renamed).rowBindings?.[0]).toMatchObject({ repeat: 'tasks', color: JOB_ROW_COLOR })
      // Rules keep the range, static, without the color.
      const stopped = setRowBinding(document, JOB_TABLE_ID, withoutRepeat(range)).document
      expect(table(stopped).rowBindings).toEqual([{ row: 0, rules: range.rules }])
   })

   it('is on a repeated range only: a table takes none', () => {
      const payload = JSON.parse(JSON.stringify(serializeTypstDocument(buildTextColorsDocument())))
      const stored = payload.flow.find((node: { id: string }) => node.id === JOB_TABLE_ID)
      expect(stored.rowBindings[0].color).toBe(JOB_ROW_COLOR)
      stored.rowBindings[0].color = 'red'
      expect(parseTypstDocument(payload).status).toBe('malformed')
      stored.rowBindings[0].color = JOB_ROW_COLOR
      stored.color = JOB_ROW_COLOR
      expect(parseTypstDocument(payload).status).toBe('malformed')
   })

   it('is cleared with a notice on a stored range that does not repeat', () => {
      const document = buildTextColorsDocument()
      const stray: TypstDocument = { ...document, flow: document.flow.map(node => (node.id === JOB_TABLE_ID && node.kind === 'block' ? { ...node, cellRules: undefined, rowBindings: [{ row: 0, color: 'accent' as const, from: { color: 'sheet.ink' } }] } : node)) }
      const checked = validateTypstDocument(stray, sequentialIds('v'))
      expect(checked.notices).toContainEqual({ kind: 'rangeBindingsCleared', nodeId: JOB_TABLE_ID, row: 0 })
      expect(table(checked.document).rowBindings).toEqual([{ row: 0 }])
   })
})

describe('the color of a text block', () => {
   it('is pruned and counted out of its Repeat, over another array, and once the Repeat stops', () => {
      const document = withPeople()
      const moved = moveNode(document, 'job-name', { kind: 'flow' }, 0)
      expect([moved.prunedBindings, bindingPathOf(moved.document, CARD)]).toEqual([1, undefined])
      const switched = setRepeatArray(document, JOBS_ID, 'people')
      expect([switched.prunedBindings, bindingPathOf(switched.document, CARD)]).toEqual([1, undefined])
      const stopped = stopRepeating(document, JOBS_ID)
      expect([stopped.prunedBindings, bindingPathOf(stopped.document, CARD)]).toEqual([1, undefined])
   })

   it('stays through a change of kind that keeps a text color, and goes with one that does not', () => {
      const document = buildTextColorsDocument()
      expect(nodeOf<BlockNode>(updateLeaf(document, 'own', { type: 'h3' }).document, 'own').from).toEqual({ color: 'sheet.ink' })
      expect(nodeOf<BlockNode>(updateLeaf(document, 'own', { type: 'code' }).document, 'own')).not.toHaveProperty('from')
   })

   it('is shared by the two halves of a split', () => {
      const split = splitTextField(buildTextColorsDocument(), { nodeId: 'body', field: { kind: 'richText' }, start: 3, end: 3 }, { node: 'half', list: 'list', item: 'item' }, false)
      expect(nodeOf<BlockNode>(split!.result.document, 'half').from).toEqual({ color: 'sheet.ink' })
   })
})

describe('copies and templates', () => {
   async function pasted(nodeId: string, target: TypstDocument) {
      const payload = buildNodesPayload(buildTextColorsDocument(), nodeId)
      const read = parseNodesText(serializeNodesPayload(payload!))
      if (read.status !== 'ok') throw new Error('refused')
      return pasteNodes(target, await verifyPayloadAssets(read.payload), { kind: 'after', nodeId: 'body' }, sequentialIds('n'))
   }

   it('carry the color of a block, the title and the rows where it can be read, and count it where it cannot', async () => {
      const document = buildTextColorsDocument()
      const text = await pasted('own', document)
      expect(nodeOf<BlockNode>(text.document, 'n-1').from).toEqual({ color: 'sheet.ink' })
      const table = await pasted(JOB_TABLE_ID, document)
      expect(nodeOf<BlockNode>(table.document, 'n-1').rowBindings?.[0]).toMatchObject({ color: JOB_ROW_COLOR, from: { color: 'jobs[].color' } })
      const card = await pasted('job-name', document)
      expect(card.prunedBindings).toBe(1)
      expect(nodeOf<BlockNode>(card.document, 'n-1')).not.toHaveProperty('from')
   })

   it('keep the accent\'s field in a template of the pages alone', () => {
      const document: TypstDocument = { ...buildTextColorsDocument(), flow: [{ kind: 'title', id: 'title', richText: [{ text: FIELD_CHIP_TEXT, field: 'jobs[].name' }] } as TitleNode] }
      const kept = templateContent(document, 'pageTemplate', () => 'empty')
      expect(kept.styles.from).toEqual({ accent: 'sheet.accent' })
      expect(kept.press?.fields).toEqual([{ key: 'sheet', type: 'object', fields: [{ key: 'accent', type: 'color' }] }])
      expect(reads(templateContent(buildTextColorsDocument(), 'pageTemplateAndText', () => 'empty'))).toEqual(BOUND)
   })
})
