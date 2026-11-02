import { describe, expect, it } from 'vitest'

import { translations } from '../../i18n'
import { emitTypstDocument, previewEmitOptions } from '../emitDocument'
import { usageCounts, usesText, withPrunedBindings } from '../press/fieldMoveText'
import { fieldUses } from '../press/fieldUses'
import { problemMessage } from '../press/sampleProblems'
import { dataTypeLabel } from '../press/dataLabels'
import { operatorMenu } from '../rules/ruleOperatorMenu'
import { ACCENT_TABLE_ID, buildColorsDocument, CALLOUT_ID, OUTLINE_ID, PAPER_ROW_ID, PAPER_TABLE_ID, SWATCH_ID } from '../pressGate/colorsDocument'
import { clearRowBinding } from './bindingOperations'
import { hexColorOf, imageFilePath, imageValueLabel, isHexColor, isImageDataUri, looksLikeColor, looksLikeImagePath, safeImagePath } from './dataValues'
import { sequentialIds } from './fixtures'
import { findNode } from './nodeIndex'
import { moveNode } from './operations'
import { parseTypstDocument } from './parse'
import { jsonSchema, validateSample } from './pressData'
import { fieldUsages, removeField, renameField, updateField } from './pressFieldOperations'
import { seedValue } from './pressFieldSeeding'
import { inferFields } from './pressInference'
import { bindingProblem, clearPropertyBinding, setPropertyBinding } from './propertyBindings'
import { nodeBindings } from './propertyFrom'
import { stopRepeating } from './repeatOperations'
import { operatorsFor } from './ruleOperators'
import { serializeTypstDocument } from './serialize'
import { typstBindingUndoKind } from './undoKinds'
import { validateTypstDocument } from './validate'
import type { JsonObject } from './jsonText'
import type { BlockNode, FlowNode, GridNode, PlacedNode, RepeatNode, TypstDocument } from './types'

// ###########
// # HELPERS #
// ###########

const en = translations.en
const fr = translations.fr

function nodeOf<Node extends FlowNode>(document: TypstDocument, id: string): Node {
   const node = findNode(document, id)?.node
   if (node === undefined) throw new Error(`no node ${id}`)
   return node as Node
}

function previewMain(document: TypstDocument): string {
   return emitTypstDocument(document, { title: 'Sheet', docTheme: 'light', docAccent: '#2dcea8' }, previewEmitOptions(() => null)).main
}

/** The brand sheet with a free frame in the main flow, outside every template. */
function withFreeFrame(): TypstDocument {
   const sheet = buildColorsDocument()
   const frame: PlacedNode = { kind: 'placed', id: 'free', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, width: { unit: 'mm', value: 10 }, height: { unit: 'mm', value: 10 }, body: [] }
   const paragraph: BlockNode = { kind: 'block', id: 'free-text', type: 'p', richText: [{ text: 'After' }] }
   return { ...sheet, flow: [...sheet.flow, frame, paragraph] }
}

// ###############
// # FIELD TYPES #
// ###############

describe('the Color and Image field types', () => {
   it('read a hex color in every form Typst reads, and a safe image path', () => {
      for (const value of ['#2f6b4f', '2f6b4f', '#abc', 'ABC', '#abcd', '#2f6b4f80', ' #2f6b4f ']) expect(isHexColor(value), value).toBe(true)
      for (const value of ['red', '#12345', '#', '', '# abc', '\ufeff#abc', 12]) expect(isHexColor(value), String(value)).toBe(false)
      expect(hexColorOf('#ABCD')).toBe('#aabbccdd')
      expect(hexColorOf('2F6B4FFF')).toBe('#2f6b4f')
      expect(safeImagePath('samples/acme.png')).toBe('samples/acme.png')
      for (const value of ['../x.png', '/x.png', 'samples\\x.png', 'C:/x.png', 'con.png', 'samples/x.png ', 'x/.', '']) expect(safeImagePath(value), value).toBeNull()
      // COM and LPT followed by a superscript 1, 2 or 3 are reserved device names on Windows 10+; a superscript 4 is not.
      for (const value of ['com\u00B9.png', 'LPT\u00B2', 'samples/Com\u00B3.txt', 'lpt\u00B9.tar.gz']) expect(safeImagePath(value), value).toBeNull()
      for (const value of ['com\u2074.png', 'samples/com\u00B9x.png']) expect(safeImagePath(value), value).toBe(value)
      expect(safeImagePath('\u00e9'.repeat(512))).not.toBeNull()
      expect(safeImagePath('\u00e9'.repeat(513))).toBeNull()
   })

   it('read an image data URI as the image itself, never as a file of the folder', () => {
      const uri = `data:image/webp;base64,${'A'.repeat(2000)}==`
      expect(safeImagePath(uri)).toBe(uri)
      expect(isImageDataUri(uri)).toBe(true)
      expect(imageFilePath(uri)).toBeNull()
      expect(imageFilePath('samples/acme.png')).toBe('samples/acme.png')
      expect(looksLikeImagePath(uri)).toBe(false)
      expect(imageValueLabel(uri)).toBe('data:image/webp;base64,...')
      expect(imageValueLabel('samples/acme.png')).toBe('samples/acme.png')
      for (const value of ['data:image/jpg;base64,AAAA', 'data:image/png,AAAA', 'data:image/png;base64,', 'data:image/png;base64,AA AA', 'data:text/plain;base64,AAAA']) {
         expect(safeImagePath(value), value).toBeNull()
         expect(isImageDataUri(value), value).toBe(false)
      }
   })

   it('are proposed from the data only in their own forms, a mix of them with text being text', () => {
      const inferred = inferFields([{
         brand: '#2f6b4f', short: '#abc', bare: '2f6b4f', digits: 123, logo: 'samples/logo.png', notes: 'notes.txt',
         mixed: '#2f6b4f', palette: ['#c01c28', '#26a269'], photos: ['a.jpg', 'b.webp'],
         inline: 'data:image/png;base64,iVBORw0KGgo=', both: 'samples/logo.png', badUri: 'data:text/plain;base64,aGk=',
      } as JsonObject, { mixed: 'Mixed', bare: 'abc', both: 'data:image/svg+xml;base64,PHN2Zy8+' } as JsonObject]).fields
      const typeOf = (key: string): string => {
         const field = inferred.find(candidate => candidate.key === key)
         return field?.type === 'array' ? `array:${field.itemType}` : field?.type ?? 'missing'
      }
      expect(['brand', 'short', 'bare', 'digits', 'logo', 'notes', 'mixed', 'palette', 'photos'].map(typeOf)).toEqual([
         'color', 'color', 'string', 'number', 'image', 'string', 'string', 'array:color', 'array:image',
      ])
      // A pasted data URI is an image, alone or beside paths; a data URI of another type is text.
      expect(['inline', 'both', 'badUri'].map(typeOf)).toEqual(['image', 'image', 'string'])
      expect(looksLikeColor('2f6b4f')).toBe(false)
      expect(looksLikeImagePath('samples/logo')).toBe(false)
   })

   it('take presence tests only, on their own and as the items of an array', () => {
      expect(operatorsFor('color')).toEqual(['present', 'absent'])
      expect(operatorsFor('image')).toEqual(['present', 'absent'])
      const fields = buildColorsDocument().press!.fields
      expect(operatorMenu(fields, 'tiles').map(entry => (entry.kind === 'operator' ? entry.operator : '-'))).toEqual(['present', 'absent'])
      expect(operatorMenu(fields, 'brands[].brand').map(entry => (entry.kind === 'operator' ? entry.operator : '-'))).toEqual(['present', 'absent'])
   })

   it('are seeded, named, described in the schema and checked in the samples', () => {
      expect(seedValue({ key: 'brand', type: 'color' }, '2026-10-15')).toBe('#2f6b4f')
      expect(seedValue({ key: 'logo', type: 'image' }, '2026-10-15')).toBe('samples/logo.png')
      expect(seedValue({ key: 'photos', type: 'array', itemType: 'image' }, '2026-10-15')).toEqual(['samples/photos-1.png', 'samples/photos-2.png', 'samples/photos-3.png'])
      expect([dataTypeLabel('color', en), dataTypeLabel('image', en), dataTypeLabel('color', fr), dataTypeLabel('image', fr)]).toEqual(['Color', 'Image', 'Couleur', 'Image'])
      const press = { fields: [{ key: 'brand', type: 'color' as const }, { key: 'logo', type: 'image' as const, required: false }], samples: [] }
      const schema = jsonSchema(press).properties as JsonObject
      expect(schema.brand).toMatchObject({ type: 'string', pattern: '^#?([0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$' })
      expect((schema.brand as JsonObject).description).toContain('hex color')
      expect((schema.logo as JsonObject).type).toEqual(['string', 'null'])
      const problems = validateSample(press, '{"brand": "red", "logo": "../logo.png"}')
      expect(problems.map(problem => problem.kind === 'type' ? [problem.path, problem.expected] : [])).toEqual([['brand', 'color'], ['logo', 'image']])
      expect(problems.map(problem => (problem.kind === 'type' ? problemMessage(problem, en) : ''))).toEqual([
         'brand: expected a hex color (#2f6b4f, #abc, or with opacity #2f6b4f80), found "red".',
         'logo: expected the path of an image inside the folder (samples/logo.png), found "../logo.png".',
      ])
      const held = { ...press, images: [{ path: 'samples/logo.png', asset: 'a1abfd410973b0111c215baa879b9edc' }] }
      expect(validateSample(held, '{"brand": " #abc ", "logo": "samples/logo.png"}')).toEqual([])
      expect(validateSample(press, '{"brand": " #abc ", "logo": "samples/logo.png"}')).toEqual([
         { kind: 'unknownImage', path: 'logo', fieldPath: 'logo', file: 'samples/logo.png' },
      ])
   })
})

// ############
// # BINDINGS #
// ############

describe('property bindings', () => {
   it('round-trip through the payload, their keys in a fixed order, the payload on version 2', () => {
      const sheet = buildColorsDocument()
      const swatch = nodeOf<PlacedNode>(sheet, SWATCH_ID)
      const reordered: TypstDocument = {
         ...sheet,
         flow: sheet.flow.map(node => (node.kind === 'repeat' ? { ...node, body: node.body.map(child => (child.id === SWATCH_ID ? { ...swatch, from: { strokeColor: 'brands[].brand', fill: 'brands[].tint' } } : child)) } : node)),
      }
      const payload = serializeTypstDocument(reordered)
      const stored = JSON.stringify(payload)
      expect(stored).toContain('"from":{"fill":"brands[].tint","strokeColor":"brands[].brand"}')
      const parsed = parseTypstDocument(JSON.parse(stored))
      expect(parsed.status).toBe('ok')
      if (parsed.status === 'ok') expect(JSON.stringify(serializeTypstDocument(parsed.document))).toBe(JSON.stringify(serializeTypstDocument(sheet)))
      const { press: _press, ...withoutPress } = withFreeFrame()
      const bound = setPropertyBinding(withFreeFrame(), { nodeId: 'free', property: 'fill' }, 'sheet.accent').document
      expect(serializeTypstDocument({ ...bound, press: undefined }).version).toBe(2)
      expect(serializeTypstDocument(withoutPress).version).toBe(2)
   })

   it('are refused by the parser where no property of that name exists, empty, or in a version 1 payload', () => {
      const payload = JSON.parse(JSON.stringify(serializeTypstDocument(buildColorsDocument()))) as { version: number; masters: unknown[]; flow: Record<string, unknown>[] }
      const paragraph = { kind: 'block', id: 'bad', type: 'p', richText: [{ text: 'x' }] }
      const parse = (flow: unknown[], version = 2) => parseTypstDocument({ ...payload, version, flow })
      expect(parse([...payload.flow, { ...paragraph, from: { calloutColor: 'sheet.accent' } }]).status).toBe('malformed')
      expect(parse([...payload.flow, { ...paragraph, type: 'callout', from: {} }]).status).toBe('malformed')
      expect(parse([...payload.flow, { ...paragraph, type: 'callout', from: { color: 'sheet.accent' } }]).status).toBe('malformed')
      expect(parse([...payload.flow, { ...paragraph, type: 'callout', from: { calloutColor: 'not a path' } }]).status).toBe('malformed')
      expect(parse([...payload.flow, { ...paragraph, type: 'callout', from: { calloutColor: 'sheet.accent' } }]).status).toBe('ok')
      const plain = { styles: { base: 'plain' }, masters: payload.masters, assets: {} }
      expect(parseTypstDocument({ ...plain, version: 1, flow: [{ ...paragraph, type: 'callout' }] }).status).toBe('ok')
      expect(parseTypstDocument({ ...plain, version: 1, flow: [{ ...paragraph, type: 'callout', from: { calloutColor: 'sheet.accent' } }] }).status).toBe('malformed')
   })

   it('report a path no field declares when the document is read', () => {
      const sheet = buildColorsDocument()
      const unknown = setPropertyBinding(sheet, { nodeId: CALLOUT_ID, property: 'calloutColor' }, 'brands[].brand').document
      const stray: TypstDocument = { ...unknown, flow: unknown.flow.map(node => (node.kind === 'repeat' ? { ...node, body: node.body.map(child => (child.id === CALLOUT_ID ? { ...child, from: { calloutColor: 'brands[].ghost' } } as FlowNode : child)) } : node)) }
      const notices = validateTypstDocument(stray, sequentialIds('v')).notices
      expect(notices).toContainEqual({ kind: 'unknownFieldPath', nodeId: CALLOUT_ID, path: 'brands[].ghost' })
   })

   it('are set only to a field of the property\'s type that can be read where the property prints, and cleared back to the stored value', () => {
      const document = withFreeFrame()
      const free = { nodeId: 'free', property: 'fill' as const }
      expect(setPropertyBinding(document, free, 'sheet.title').document).toBe(document)
      expect(setPropertyBinding(document, free, 'sheet.ghost').document).toBe(document)
      expect(setPropertyBinding(document, free, 'brands[].tint').document).toBe(document)
      expect(setPropertyBinding(document, { nodeId: 'free-text', property: 'calloutColor' }, 'sheet.accent').document).toBe(document)
      expect(setPropertyBinding(document, { nodeId: CALLOUT_ID, property: 'lineColor' }, 'brands[].brand').document).toBe(document)
      expect(setPropertyBinding(document, { nodeId: ACCENT_TABLE_ID, property: 'lineColor' }, 'papers[].color').document).toBe(document)
      expect(setPropertyBinding(document, { nodeId: 'free', property: 'image' }, 'sheet.accent').document).toBe(document)
      const bound = setPropertyBinding(document, free, 'sheet.accent')
      expect(bound.touched).toEqual(['free'])
      expect(nodeOf<PlacedNode>(bound.document, 'free').from).toEqual({ fill: 'sheet.accent' })
      expect(setPropertyBinding(bound.document, free, 'sheet.accent').document).toBe(bound.document)
      const cleared = clearPropertyBinding(bound.document, free).document
      expect(nodeOf<PlacedNode>(cleared, 'free')).toEqual(nodeOf<PlacedNode>(document, 'free'))
      expect(clearPropertyBinding(cleared, free).document).toBe(cleared)
      // A table's line color may read the items of its own repeated rows; a cell's fill its repeated row's item.
      const swatchCell = { nodeId: PAPER_ROW_ID, cellId: 'paper-name', property: 'fill' as const }
      const named = setPropertyBinding(document, swatchCell, 'papers[].color').document
      expect(nodeOf<GridNode>(named, PAPER_ROW_ID).cells[1].from).toEqual({ fill: 'papers[].color' })
      expect(nodeOf<GridNode>(named, PAPER_ROW_ID).cells[1].fill).toBe('#fafafa')
      expect(setPropertyBinding(document, { ...swatchCell, cellId: 'ghost' }, 'papers[].color').document).toBe(document)
      expect(typstBindingUndoKind(PAPER_ROW_ID, 'fill', 'paper-name')).not.toBe(typstBindingUndoKind(PAPER_ROW_ID, 'fill'))
   })

   it('follow a renamed field, go with a deleted one, counted before it goes', () => {
      const sheet = buildColorsDocument()
      const renamed = renameField(sheet, 'brands[].brand', 'primary').document
      expect(nodeOf<PlacedNode>(renamed, SWATCH_ID).from).toEqual({ fill: 'brands[].tint', strokeColor: 'brands[].primary' })
      expect(nodeOf<PlacedNode>(renamed, OUTLINE_ID).from).toEqual({ strokeColor: 'brands[].primary' })
      expect(nodeOf<BlockNode>(renamed, CALLOUT_ID).from).toEqual({ calloutColor: 'brands[].primary' })
      expect(previewMain(renamed)).toContain('color-at("primary", from: row')

      const uses = fieldUses(sheet, 'brands[].brand')
      expect(uses.bindings).toEqual([SWATCH_ID, OUTLINE_ID, CALLOUT_ID])
      const counts = usageCounts(fieldUsages(sheet, 'brands[].brand'))
      expect([counts.bindings, counts.total]).toEqual([3, 3])
      expect(usesText(counts, en)).toBe('3 properties')
      expect(usesText(usageCounts(fieldUsages(sheet, 'papers[].color')), fr)).toBe('1 pastille et 2 propriétés')

      const deleted = removeField(sheet, 'brands[].tint').document
      expect(nodeOf<PlacedNode>(deleted, SWATCH_ID).from).toEqual({ strokeColor: 'brands[].brand' })
      expect(nodeOf<PlacedNode>(deleted, SWATCH_ID).frame).toEqual(nodeOf<PlacedNode>(sheet, SWATCH_ID).frame)
      const gone = removeField(sheet, 'papers').document
      expect(nodeBindings(nodeOf(gone, PAPER_TABLE_ID))).toEqual([])
      expect(nodeBindings(nodeOf(gone, PAPER_ROW_ID)).map(binding => binding.path)).toEqual(['sheet.accent'])
   })

   it('stay through a change of their field\'s type, flagged and printing the fallback', () => {
      const sheet = buildColorsDocument()
      const retyped = updateField(sheet, 'brands[].brand', { type: 'string' }).document
      expect(nodeOf<PlacedNode>(retyped, SWATCH_ID).from).toEqual({ fill: 'brands[].tint', strokeColor: 'brands[].brand' })
      expect(bindingProblem(retyped, { nodeId: SWATCH_ID, property: 'strokeColor', path: 'brands[].brand' })).toBe('wrongType')
      expect(bindingProblem(sheet, { nodeId: SWATCH_ID, property: 'strokeColor', path: 'brands[].brand' })).toBeNull()
      const main = previewMain(retyped)
      expect(main).not.toContain('color-at("brand"')
      expect(main).toContain('stroke: 2pt + rgb("#000000"), fill: color-at("tint", from: row, fallback: rgb("#eeeeee"))')
      // The outline has no border of its own: with its binding flagged it prints none.
      expect(main).toMatch(/#box\(width: 8mm, height: 8mm\)/)
      const back = updateField(retyped, 'brands[].brand', { type: 'color' }).document
      expect(bindingProblem(back, { nodeId: SWATCH_ID, property: 'strokeColor', path: 'brands[].brand' })).toBeNull()
   })

   it('are pruned and counted when their node leaves the scope they read, in the same step', () => {
      const sheet = buildColorsDocument()
      const moved = moveNode(sheet, OUTLINE_ID, { kind: 'flow' }, 0)
      expect(moved.prunedBindings).toBe(1)
      expect(moved.pruned).toBeUndefined()
      expect(nodeOf<PlacedNode>(moved.document, OUTLINE_ID).from).toBeUndefined()
      expect(withPrunedBindings(null, moved.prunedBindings, en)).toBe('1 property stopped reading from the data and prints its own value again.')

      const swatchMoved = moveNode(sheet, SWATCH_ID, { kind: 'flow' }, 0)
      expect(swatchMoved.prunedBindings).toBe(2)
      expect(nodeOf<PlacedNode>(swatchMoved.document, SWATCH_ID).frame).toEqual(nodeOf<PlacedNode>(sheet, SWATCH_ID).frame)
      expect(withPrunedBindings('2 item chips were removed.', 2, fr)).toBe('2 item chips were removed. 2 propriétés ne lisent plus les données et impriment de nouveau leur propre valeur.')

      const stopped = stopRepeating(sheet, PAPER_ROW_ID)
      expect([stopped.pruned, stopped.prunedBindings]).toEqual([1, 1])
      expect(nodeBindings(nodeOf(stopped.document, PAPER_ROW_ID)).map(binding => binding.path)).toEqual(['sheet.accent'])

      const unbound = clearRowBinding(sheet, PAPER_TABLE_ID, 0)
      expect([unbound.pruned, unbound.prunedBindings]).toEqual([2, 1])
      expect(nodeOf<BlockNode>(unbound.document, PAPER_TABLE_ID).from).toBeUndefined()

      const cards = nodeOf<RepeatNode>(sheet, 'brand-cards')
      expect(cards.body.map(node => nodeBindings(node).length)).toEqual([2, 1, 0, 1])
   })
})
