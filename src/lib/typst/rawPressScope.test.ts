import { describe, it, expect } from 'vitest'

import { emitTypstDocument, previewEmitOptions, projectEmitOptions, typstDocumentSource, type QuarantinedNode } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import { PRESS_IMPORT } from './pressEmit'
import { buildRawDocument, RAW_DATA_ID, RAW_ENVELOPE, RAW_FIELDS, RAW_ITEM_ID, RAW_SAMPLE_JSON } from './pressGate/rawDocument'
import { rawBodyCall, rawBodyFunction, rawEvalCall, rawScopeBinding } from './rawPressScope'
import { locateInSourceMap } from './sourceMap'
import type { WrittenSource } from './sourceWriter'
import type { FlowNode, NodeId, PressLayer, RawNode, TypstDocument } from './model/types'

// ###########
// # HELPERS #
// ###########

const PRESS: PressLayer = { fields: RAW_FIELDS, samples: [{ id: 'sample', name: 'Sample', json: RAW_SAMPLE_JSON }], activeSample: 'sample' }

const raw = (id: string, source: string): RawNode => ({ kind: 'raw', id, source })

function pressDocument(flow: FlowNode[]): TypstDocument {
   return { ...flowDocument(flow), press: PRESS }
}

function preview(document: TypstDocument, quarantine?: ReadonlyMap<NodeId, QuarantinedNode>): WrittenSource {
   return emitTypstDocument(document, TEST_ENVELOPE, previewEmitOptions(() => null, quarantine))
}

function sideFile(written: WrittenSource, path: string): string {
   const file = written.sideFiles.find(candidate => candidate.path === path)
   if (file === undefined) throw new Error(`no side file ${path}`)
   return file.text
}

const inRepeat = (body: FlowNode[]): FlowNode => ({ kind: 'repeat', id: 'lines', array: 'items', body })

// #########
// # SCOPE #
// #########

describe('rawScopeBinding', () => {
   it('binds every name the helpers define at their top level once, in order', () => {
      const helpers = '#let data = json("data.json")\n#let value-at(path, from: data) = {\n  let value = from\n}\n#let value-at(path) = none\n#let field(path) = none\n'
      expect(rawScopeBinding(helpers)).toBe('// The names a raw Typst block reads.\n#let raw-scope = (\n  data: data,\n  value-at: value-at,\n  field: field,\n)\n')
   })
})

describe('rawEvalCall', () => {
   it('writes no scope without a Press, the Press names with one, and the item inside a template', () => {
      expect(rawEvalCall('#x', false, null)).toBe('eval("#x", mode: "markup")')
      expect(rawEvalCall('#x', true, null)).toBe('eval("#x", mode: "markup", scope: raw-scope)')
      expect(rawEvalCall('#x', true, 'row-2')).toBe('eval("#x", mode: "markup", scope: raw-scope + (item: row-2))')
   })
})

// ###################
// # PROJECT LAYOUT  #
// ###################

describe('a raw block in the project layout', () => {
   it('imports the Press helpers at the head of its side file, the main source unchanged', () => {
      const withPress = preview(pressDocument([raw('r', 'Client: #data.client')]))
      const without = preview(flowDocument([raw('r', 'Client: #data.client')]))
      expect(sideFile(withPress, '/raw/r.typ')).toBe(`${PRESS_IMPORT}\nClient: #data.client`)
      expect(sideFile(without, '/raw/r.typ')).toBe('Client: #data.client')
      expect(withPress.main).toContain('#block(include "/raw/r.typ")')
      expect(without.main).toContain('#block(include "/raw/r.typ")')
   })

   it('keeps the import out of the node, so the node\'s lines are the source\'s', () => {
      const written = preview(pressDocument([raw('r', 'One\n#oops')]))
      const at = sideFile(written, '/raw/r.typ').indexOf('#oops')
      expect(locateInSourceMap(written.sourceMap, '/raw/r.typ', at, 3)).toEqual({ blockId: 'r', blockLine: 2 })
      expect(locateInSourceMap(written.sourceMap, '/raw/r.typ', 0, 1).blockId).toBeNull()
   })

   it('defines a function of the item inside a template, which the main source calls with the item', () => {
      const written = preview(pressDocument([inRepeat([raw('r', 'Line #item.name')])]))
      expect(sideFile(written, '/raw/r.typ')).toBe(`${PRESS_IMPORT}\n${rawBodyFunction('Line #item.name')}`)
      expect(rawBodyFunction('Line #item.name')).toBe('#let raw-body(item) = [Line #item.name\n]')
      expect(written.main).toContain(`#block(${rawBodyCall('/raw/r.typ', 'row')})`)
      expect(rawBodyCall('/raw/r.typ', 'row')).toBe('{ import "/raw/r.typ": raw-body; raw-body(row) }')
   })

   it('calls the function with the innermost item in a repeat inside a repeat', () => {
      const document: TypstDocument = {
         ...flowDocument([{ kind: 'repeat', id: 'outer', array: 'groups', body: [{ kind: 'repeat', id: 'inner', array: 'groups[].items', body: [raw('r', '#item')] }] }]),
         press: { fields: [{ key: 'groups', type: 'array', itemType: 'object', fields: [{ key: 'items', type: 'array', itemType: 'object', fields: [{ key: 'name', type: 'string' }] }] }], samples: [] },
      }
      expect(preview(document).main).toContain('raw-body(row-2)')
   })

   it('lays the whole function on the node: an error on its opening bracket stays there, on the source\'s first line', () => {
      const written = preview(pressDocument([inRepeat([raw('r', '#text(red)[open\nnext')])]))
      const text = sideFile(written, '/raw/r.typ')
      const opening = text.indexOf('[')
      expect(locateInSourceMap(written.sourceMap, '/raw/r.typ', opening, 2)).toEqual({ blockId: 'r', blockLine: 1 })
      expect(locateInSourceMap(written.sourceMap, '/raw/r.typ', text.length - 1, 4)).toEqual({ blockId: 'r', blockLine: 3 })
   })

   it('writes the stub of a block in a template inside the same function, the main source unchanged', () => {
      const document = pressDocument([inRepeat([raw('r', '#(1 +')])])
      const stubbed = preview(document, new Map([['r', { kind: 'stub', heightPt: 22 }]]))
      expect(sideFile(stubbed, '/raw/r.typ')).toBe(`${PRESS_IMPORT}\n#let raw-body(item) = [#block(width: 100%, height: 22pt)[] <blk-r>\n]`)
      expect(stubbed.main).toBe(preview(document).main)
   })
})

// ######################
// # STANDALONE LAYOUT  #
// ######################

describe('a raw block in the standalone layout', () => {
   it('takes the Press names through the scope bound once after the helpers, and the item inside a template', () => {
      const source = typstDocumentSource(buildRawDocument(), RAW_ENVELOPE)
      expect(source.match(/#let raw-scope = \(/g)).toHaveLength(1)
      expect(source.indexOf('#let raw-scope')).toBeGreaterThan(source.indexOf('#let field('))
      expect(source).toContain('#block(eval("Client: #data.client, again #value-at(\\"client\\").", mode: "markup", scope: raw-scope))')
      expect(source).toContain('#block(eval("Line #item.name x #item.qty", mode: "markup", scope: raw-scope + (item: row)))')
   })

   it('binds data and value-at whatever the chips use', () => {
      const source = typstDocumentSource(pressDocument([raw('r', '#data')]), TEST_ENVELOPE)
      expect(source).toContain('  data: data,\n  locale: locale,\n  value-at: value-at,\n')
   })

   it('writes no scope binding for a document with a Press and no raw block', () => {
      const document = pressDocument([leaf('p', 'p', { richText: [{ text: 'Plain' }] })])
      expect(typstDocumentSource(document, TEST_ENVELOPE)).not.toContain('raw-scope')
      expect((emitTypstDocument(document, TEST_ENVELOPE, { layout: 'standalone', pressData: 'file' })).main).not.toContain('raw-scope')
   })
})

// ##################
// # NO PRESS, ALIKE #
// ##################

describe('a raw document with no Press', () => {
   it('writes every raw block as before: a plain include and a plain eval, no import, no scope', () => {
      const document = buildRawDocument(false)
      const project = emitTypstDocument(document, TEST_ENVELOPE, projectEmitOptions(() => null))
      expect(project.main).toContain(`#block(include "/raw/${RAW_DATA_ID}.typ")`)
      expect(project.sideFiles.some(file => file.text.includes(PRESS_IMPORT))).toBe(false)
      const standalone = typstDocumentSource(document, TEST_ENVELOPE)
      expect(standalone).toContain('#block(eval("Client: #data.client, again #value-at(\\"client\\").", mode: "markup"))')
      expect(standalone).not.toContain('raw-scope')
      expect(project.main).toContain(`#block(include "/raw/${RAW_ITEM_ID}.typ")`)
      expect(project.main).not.toContain('raw-body')
   })
})
