import { describe, expect, it } from 'vitest'

import { FIELD_CHIP_TEXT } from '../../inline'
import { flowDocument, leaf, testMaster } from '../emitTestDocuments'
import hostileText from '../hostileStrings.fixture.json?raw'
import { buildPressFixture, buildRepeatFixture, buildTypstFixture, GIF_DATA_URL, PNG_DATA_URL, PNG_KEY } from '../model/fixtures'
import { TYPST_NODES_MAX_CHARS } from '../model/nodesPayload'
import { walkDocument } from '../model/nodeIndex'
import { parseTypstNodes } from '../model/parse'
import { anchoredRunOf } from '../model/placedAnchors'
import { buildNodesPayload, nodesEnvelope, nodesPlainText, parseNodesText, serializeNodesPayload, verifyPayloadAssets } from './payload'
import type { TypstNodesPayload } from '../model/nodesPayload'
import type { FlowNode, TypstDocument } from '../model/types'

// The payload a copy writes: its content, and the strict reader that refuses everything a file would.

const chip = (path: string) => ({ text: FIELD_CHIP_TEXT, field: path })

function payloadOf(document: TypstDocument, nodeId: string): TypstNodesPayload {
   const payload = buildNodesPayload(document, nodeId)
   if (payload === null) throw new Error(`no node ${nodeId}`)
   return payload
}

function read(payload: TypstNodesPayload): TypstNodesPayload {
   const result = parseNodesText(serializeNodesPayload(payload))
   if (result.status !== 'ok') throw new Error(`payload refused: ${JSON.stringify(result)}`)
   return result.payload
}

/** The envelope as plain JSON with `edits` applied (a path of keys, then the value to set). */
function envelopeWith(payload: TypstNodesPayload, ...edits: [readonly (string | number)[], unknown][]): Record<string, unknown> {
   const envelope = JSON.parse(JSON.stringify(nodesEnvelope(payload))) as Record<string, unknown>
   for (const [path, value] of edits) {
      let target = envelope as Record<string | number, unknown>
      for (const key of path.slice(0, -1)) target = target[key] as Record<string | number, unknown>
      target[path[path.length - 1]] = value
   }
   return envelope
}

const documents: [string, TypstDocument][] = [
   ['the node fixture', buildTypstFixture()],
   ['the press fixture', buildPressFixture()],
   ['the repeat fixture', buildRepeatFixture()],
]

// ########
// # COPY #
// ########

describe('the envelope', () => {
   it.each(documents)('round trips every node of %s through JSON text', (_name, document) => {
      let count = 0
      walkDocument(document, ({ node }) => {
         count += 1
         const payload = payloadOf(document, node.id)
         expect(read(payload), `node ${node.id}`).toEqual(payload)
      })
      expect(count).toBeGreaterThan(4)
   })

   it('writes the format, both versions and a typst source', () => {
      const envelope = nodesEnvelope(payloadOf(buildTypstFixture(), 'paragraph'))
      expect(envelope).toMatchObject({
         format: 'documinter.typst-nodes', version: 1, payloadVersion: 2,
         source: { kind: 'typst', region: 'flow', pageItem: false },
      })
      expect(Object.keys(envelope)).toEqual(['format', 'version', 'payloadVersion', 'source', 'nodes', 'assets', 'fields', 'masters'])
   })

   it('names the region of a template node and whether the root is a page item', () => {
      const document = buildTypstFixture()
      expect(payloadOf(document, 'footer-text').source).toEqual({ kind: 'typst', region: 'footer', pageItem: false })
      expect(payloadOf(document, 'stamp').source).toEqual({ kind: 'typst', region: 'items', pageItem: true })
      expect(payloadOf(document, 'stamp-text').source).toEqual({ kind: 'typst', region: 'items', pageItem: false })
   })

   it('is null for an unknown node', () => {
      expect(buildNodesPayload(buildTypstFixture(), 'ghost')).toBeNull()
   })

   it('writes a title as plain text when it has no chip and as rich text when it has one', () => {
      const plain = nodesEnvelope(payloadOf(buildTypstFixture(), 'title'))
      expect((plain.nodes as { text?: string }[])[0].text).toBeDefined()
      const chipped = nodesEnvelope(payloadOf(buildPressFixture(), 'title'))
      expect((chipped.nodes as { richText?: unknown[] }[])[0].richText).toHaveLength(2)
   })

   it('carries a chips-only fragment, whose payload version a file would have written as 1', () => {
      const document = flowDocument([{ kind: 'block', id: 'only-chip', type: 'p', richText: [chip('client.name')] }])
      const payload = payloadOf(document, 'only-chip')
      expect(read(payload).nodes).toEqual(payload.nodes)
   })
})

describe('the anchored items', () => {
   const placed = (id: string): FlowNode => ({ kind: 'placed', id, dx: { unit: 'mm', value: 1 }, dy: { unit: 'mm', value: 2 }, body: [leaf(`${id}-text`, 'p')] })
   const document = flowDocument([leaf('before', 'p'), placed('stamp-a'), placed('stamp-b'), leaf('target', 'p'), leaf('after', 'p')])

   it('goes with the node it is written before, in list order', () => {
      expect(anchoredRunOf(document, 'target')).toEqual(['stamp-a', 'stamp-b'])
      expect(payloadOf(document, 'target').nodes.map(node => node.id)).toEqual(['stamp-a', 'stamp-b', 'target'])
   })

   it('is alone for a node nothing is anchored to and for a placed item itself', () => {
      expect(payloadOf(document, 'before').nodes.map(node => node.id)).toEqual(['before'])
      expect(payloadOf(document, 'stamp-a').nodes.map(node => node.id)).toEqual(['stamp-a'])
   })
})

describe('the assets', () => {
   it('carries the bytes of the images the nodes use and no others', () => {
      const document: TypstDocument = {
         ...buildTypstFixture(),
         press: { fields: [], samples: [], images: [{ path: 'samples/logo.png', asset: 'b'.repeat(32) }] },
      }
      const withSample = { ...document, assets: { ...document.assets, ['b'.repeat(32)]: { src: GIF_DATA_URL } } }
      expect(Object.keys(payloadOf(withSample, 'grid').assets)).toEqual([PNG_KEY])
      expect(payloadOf(withSample, 'grid').assets[PNG_KEY]).toEqual({ src: PNG_DATA_URL, widthPx: 1, heightPx: 1 })
      expect(payloadOf(withSample, 'paragraph').assets).toEqual({})
   })

   it('leaves out an image the document holds no bytes for', () => {
      const document = flowDocument([leaf('picture', 'image', { asset: 'c'.repeat(32) })])
      const payload = payloadOf(document, 'picture')
      expect(payload.assets).toEqual({})
      expect(payload.nodes[0]).toMatchObject({ asset: 'c'.repeat(32) })
   })
})

describe('the declarations', () => {
   it('are the fields the nodes read with the fields above them, and nothing else', () => {
      const payload = payloadOf(buildPressFixture(), 'bill-to')
      expect(payload.fields).toEqual([{ key: 'client', type: 'object', fields: [{ key: 'name', type: 'string' }, { key: 'city', type: 'string' }] }])
   })

   it('keep the properties of the field read, and the row number counts its array', () => {
      const fields = payloadOf(buildPressFixture(), 'items-table').fields
      expect(fields.map(field => field.key)).toEqual(['items', 'total'])
      expect(fields[0].fields).toEqual([
         { key: 'description', type: 'string' },
         { key: 'amount', type: 'number', format: 'money', currency: 'EUR', note: 'Quantity times unit price.' },
      ])
      expect(fields[1]).toEqual({ key: 'total', type: 'number', format: 'money', currency: 'EUR' })
   })

   it('include what a rule and a repeat read', () => {
      const keys = (id: string) => payloadOf(buildRepeatFixture(), id).fields.map(field => field.key)
      expect(keys('paid')).toEqual(['payment'])
      expect(keys('cards')).toEqual(['client', 'items'])
   })

   it('are empty for a document without a data layer', () => {
      expect(payloadOf(buildTypstFixture(), 'grid').fields).toEqual([])
   })
})

describe('the master names', () => {
   it('are carried for a page break that switches template', () => {
      expect(payloadOf(buildTypstFixture(), 'break').masters).toEqual({ 'master-wide': 'Wide' })
      expect(payloadOf(buildTypstFixture(), 'paragraph').masters).toEqual({})
   })
})

describe('the plain text', () => {
   it('reads blocks a line each, chips as {path}, table rows tab-separated', () => {
      expect(nodesPlainText(payloadOf(buildPressFixture(), 'bill-to').nodes)).toBe('Client : {client.name}, {client.city}')
      expect(nodesPlainText(payloadOf(buildPressFixture(), 'items-table').nodes)).toBe('#\tD\u00e9signation\tMontant\n{items[].#}\t{items[].description}\t{items[].amount}\n\tTotal\t{total}')
   })

   it('reads lists indented, checklists with their state, code and raw source as they are, images as nothing', () => {
      const document = flowDocument([
         leaf('list', 'list', { items: [{ id: 'a', richText: [{ text: 'One' }], children: [{ id: 'a1', richText: [{ text: 'Inner' }], children: [] }] }] }),
         leaf('todo', 'checklist', { items: [{ id: 'c', richText: [{ text: 'Done' }], children: [], checked: true }, { id: 'd', richText: [{ text: 'Open' }], children: [] }] }),
         leaf('code', 'code', { code: 'let x = 1' }),
         { kind: 'raw', id: 'raw', source: '#lorem(3)' },
         leaf('picture', 'image'),
      ])
      const text = (id: string) => nodesPlainText(payloadOf(document, id).nodes)
      expect(text('list')).toBe('- One\n  - Inner')
      expect(text('todo')).toBe('[x] Done\n[ ] Open')
      expect(text('code')).toBe('let x = 1')
      expect(text('raw')).toBe('#lorem(3)')
      expect(text('picture')).toBe('')
   })

   it('reads a quote as its passage, then its source after a dash on a line of its own', () => {
      const document = flowDocument([
         leaf('quote', 'quote', { richText: [{ text: 'Less is more.' }], richAttribution: [{ text: 'By ' }, chip('author')] }),
         leaf('bare', 'quote', { richText: [{ text: 'No source' }] }),
      ])
      expect(nodesPlainText(payloadOf(document, 'quote').nodes)).toBe('Less is more.\n-- By {author}')
      expect(nodesPlainText(payloadOf(document, 'bare').nodes)).toBe('No source')
   })

   it('reads a container through the blocks it holds', () => {
      expect(nodesPlainText(payloadOf(buildTypstFixture(), 'grid').nodes)).toBe('Droite')
   })
})

// #########
// # PARSE #
// #########

describe('parseNodesText', () => {
   const payload = payloadOf(buildTypstFixture(), 'paragraph')

   it('refuses text that is not JSON, and JSON that is not an envelope', () => {
      expect(parseNodesText('{not json')).toMatchObject({ status: 'malformed' })
      expect(parseNodesText('[]')).toMatchObject({ status: 'malformed', path: 'clipboard' })
      expect(parseNodesText('"text"')).toMatchObject({ status: 'malformed' })
      expect(parseNodesText('null')).toMatchObject({ status: 'malformed' })
      expect(parseNodesText('{}')).toMatchObject({ status: 'malformed', path: 'clipboard.format' })
   })

   it('refuses text over the cap before parsing it', () => {
      expect(parseNodesText('x'.repeat(TYPST_NODES_MAX_CHARS + 1))).toEqual({ status: 'tooLarge' })
   })

   it('reports a newer envelope and a newer node shape, whatever else they hold', () => {
      expect(parseTypstNodes({ ...envelopeWith(payload), version: 2, surprise: true })).toEqual({ status: 'newer', version: 2 })
      expect(parseTypstNodes({ ...envelopeWith(payload), payloadVersion: 3, surprise: true })).toEqual({ status: 'newer', version: 3 })
   })

   it('refuses a wrong format, a wrong version and a payload version it does not know', () => {
      const refused = (edit: [readonly (string | number)[], unknown]) => parseTypstNodes(envelopeWith(payload, edit)).status
      expect(refused([['format'], 'other'])).toBe('malformed')
      expect(refused([['version'], 0])).toBe('malformed')
      expect(refused([['payloadVersion'], 0])).toBe('malformed')
      expect(refused([['payloadVersion'], '2'])).toBe('malformed')
   })

   it('refuses an extra key anywhere, naming it', () => {
      expect(parseTypstNodes({ ...envelopeWith(payload), extra: 1 })).toMatchObject({ status: 'malformed', path: 'clipboard.extra' })
      expect(parseTypstNodes(envelopeWith(payload, [['source', 'extra'], 1]))).toMatchObject({ status: 'malformed', path: 'clipboard.source.extra' })
      expect(parseTypstNodes(envelopeWith(payloadOf(buildTypstFixture(), 'columns'), [['nodes', 0, 'surprise'], 1]))).toMatchObject({ status: 'malformed', path: 'clipboard.nodes[0].surprise' })
   })

   it('refuses a Documint source', () => {
      expect(parseTypstNodes(envelopeWith(payload, [['source', 'kind'], 'documint']))).toMatchObject({ status: 'malformed', path: 'clipboard.source.kind' })
   })

   it('refuses a region it does not know, and a page item outside a template\'s items', () => {
      expect(parseTypstNodes(envelopeWith(payload, [['source', 'region'], 'margin']))).toMatchObject({ status: 'malformed' })
      expect(parseTypstNodes(envelopeWith(payload, [['source', 'pageItem'], true]))).toMatchObject({ status: 'malformed' })
      expect(parseTypstNodes(envelopeWith(payload, [['source', 'pageItem'], 'yes']))).toMatchObject({ status: 'malformed' })
   })

   it('refuses no nodes, and nodes that are not a list', () => {
      expect(parseTypstNodes(envelopeWith(payload, [['nodes'], []]))).toMatchObject({ status: 'malformed', path: 'clipboard.nodes' })
      expect(parseTypstNodes(envelopeWith(payload, [['nodes'], { id: 'x' }]))).toMatchObject({ status: 'malformed' })
   })

   it('holds the nodes to a file\'s rules and refuses the whole payload for one bad node', () => {
      const document = flowDocument([leaf('good', 'p'), leaf('also-good', 'p')])
      const two = { ...payloadOf(document, 'good'), nodes: [leaf('good', 'p'), leaf('bad', 'p')] }
      const bad = envelopeWith(two, [['nodes', 1, 'type'], 'carousel'])
      expect(parseTypstNodes(bad)).toMatchObject({ status: 'malformed', path: 'clipboard.nodes[1].type' })
      expect(parseTypstNodes(envelopeWith(two, [['nodes', 1, 'src'], 'data:image/png;base64,AA=='])).status).toBe('malformed')
      expect(parseTypstNodes(envelopeWith(two, [['nodes', 1, 'kind'], 'video'])).status).toBe('malformed')
      expect(parseTypstNodes(envelopeWith(two, [['nodes', 1, 'id'], ''])).status).toBe('malformed')
   })

   it('refuses a page break inside a container and a page number in the main flow', () => {
      const nested = { ...payload, nodes: [{ kind: 'columns', id: 'wrapper', count: 2, body: [{ kind: 'break', id: 'inner', break: 'page' }] }] satisfies FlowNode[] }
      expect(parseTypstNodes(envelopeWith(nested))).toMatchObject({ status: 'malformed', path: 'clipboard.nodes[0].body[0]' })
      const number = { ...payload, nodes: [{ kind: 'pageNumber', id: 'number', style: 'plain' }] satisfies FlowNode[] }
      expect(parseTypstNodes(envelopeWith(number)).status).toBe('malformed')
      expect(parseTypstNodes(envelopeWith(number, [['source', 'region'], 'footer'])).status).toBe('ok')
   })

   it('refuses data keys on a payload that says version 1', () => {
      const chipped = { ...payload, nodes: [leaf('chipped', 'p', { richText: [chip('client.name')] })] }
      expect(parseTypstNodes(envelopeWith(chipped)).status).toBe('ok')
      expect(parseTypstNodes(envelopeWith(chipped, [['payloadVersion'], 1]))).toMatchObject({ status: 'malformed' })
   })

   it('refuses a hostile asset table, field list and master map', () => {
      const withAsset = payloadOf(buildTypstFixture(), 'grid')
      expect(parseTypstNodes(envelopeWith(withAsset, [['assets', 'not-a-hash'], { src: 'x' }])).status).toBe('malformed')
      expect(parseTypstNodes(envelopeWith(withAsset, [['assets', PNG_KEY, 'src'], ''])).status).toBe('malformed')
      expect(parseTypstNodes(envelopeWith(withAsset, [['assets', PNG_KEY, 'extra'], 1])).status).toBe('malformed')
      expect(parseTypstNodes(envelopeWith(payload, [['fields'], [{ key: 'bad key', type: 'string' }]])).status).toBe('malformed')
      expect(parseTypstNodes(envelopeWith(payload, [['fields'], 'client'])).status).toBe('malformed')
      expect(parseTypstNodes(envelopeWith(payload, [['masters'], { 'master-x': 7 }])).status).toBe('malformed')
      expect(parseNodesText(serializeNodesPayload(payload).replace('"masters":{}', '"masters":{"__proto__":"x"}')).status).toBe('malformed')
   })

   it('refuses a payload nested deeper than the stack reads', () => {
      const depth = 30000
      const text = `{"format":"documinter.typst-nodes","version":1,"payloadVersion":2,"source":{"kind":"typst","region":"flow","pageItem":false},`
         + `"nodes":[${'{"kind":"columns","id":"c","count":2,"body":['.repeat(depth)}${']}'.repeat(depth)}],"assets":{},"fields":[],"masters":{}}`
      expect(parseNodesText(text).status).toBe('malformed')
   })

   it('repairs a table the way a file is repaired and refuses nothing for it', () => {
      const table = leaf('table', 'table', {
         richHeaders: [[{ text: 'A' }]], richRows: [[[{ text: 'a' }]]],
         rowBindings: [{ row: 5, repeat: 'items' }], columnAlign: ['left', 'right', 'center'],
      })
      const read = parseTypstNodes(envelopeWith({ ...payload, nodes: [table] }))
      expect(read.status).toBe('ok')
      if (read.status !== 'ok') return
      expect(read.payload.nodes[0]).toMatchObject({ columnAlign: ['left'] })
      expect(read.payload.nodes[0]).not.toHaveProperty('rowBindings')
   })

   it('keeps every run of the shared hostile-string corpus', () => {
      const cases = (JSON.parse(hostileText) as { cases: { name: string; runs?: { text: string }[] }[] }).cases.filter(entry => entry.runs !== undefined)
      expect(cases.length).toBeGreaterThan(20)
      const document = flowDocument(cases.map((entry, index) => leaf(`p${index}`, 'p', { richText: entry.runs })))
      cases.forEach((entry, index) => {
         expect(read(payloadOf(document, `p${index}`)).nodes, entry.name).toEqual([leaf(`p${index}`, 'p', { richText: entry.runs })])
      })
   })

   it('keeps every hostile string a paragraph can hold', () => {
      const strings = ['\u2028', '\u0000', '</script>', '{path}', '#let x = 1', '\ud83d\ude00', '"quoted"', '\\', 'a\r\nb']
      const document = flowDocument(strings.map((text, index) => leaf(`p${index}`, 'p', { richText: [{ text }] })))
      for (const [index, text] of strings.entries()) {
         expect(read(payloadOf(document, `p${index}`)).nodes).toEqual([leaf(`p${index}`, 'p', { richText: [{ text }] })])
      }
   })
})

// ##########
// # ASSETS #
// ##########

describe('verifyPayloadAssets', () => {
   it('keeps an honest key', async () => {
      const payload = payloadOf(buildTypstFixture(), 'grid')
      const verified = await verifyPayloadAssets(read(payload))
      expect(verified.assetsVerified).toBe(true)
      expect(verified.assets).toEqual(payload.assets)
      expect(verified.nodes).toEqual(payload.nodes)
   })

   it('re-points a node at the hash of its own bytes when the payload lies about the key', async () => {
      const lie = 'f'.repeat(32)
      const document = flowDocument([leaf('picture', 'image', { asset: lie })], { })
      const lying: TypstDocument = { ...document, assets: { [lie]: { src: PNG_DATA_URL, widthPx: 1, heightPx: 1 } } }
      const verified = await verifyPayloadAssets(read(payloadOf(lying, 'picture')))
      expect(Object.keys(verified.assets)).toEqual([PNG_KEY])
      expect(verified.assets[PNG_KEY]).toEqual({ src: PNG_DATA_URL, widthPx: 1, heightPx: 1 })
      expect(verified.nodes[0]).toMatchObject({ asset: PNG_KEY })
   })

   it('never lets a lying key take the place of the honest bytes under that hash', async () => {
      const document = flowDocument([
         leaf('honest', 'image', { asset: PNG_KEY }),
         leaf('liar', 'image', { asset: PNG_KEY }),
      ])
      const liar = { ...document, assets: { [PNG_KEY]: { src: GIF_DATA_URL } } }
      const verified = await verifyPayloadAssets(read(payloadOf(liar, 'liar')))
      expect(PNG_KEY in verified.assets).toBe(false)
      const [key] = Object.keys(verified.assets)
      expect(verified.assets[key].src).toBe(GIF_DATA_URL)
      expect(verified.nodes[0]).toMatchObject({ asset: key })
   })

   it('drops an image no node names', async () => {
      const payload = read(payloadOf(buildTypstFixture(), 'grid'))
      const verified = await verifyPayloadAssets({ ...payload, nodes: [leaf('text', 'p')] })
      expect(verified.assets).toEqual({})
   })

   it('keys bytes that do not decode as an image by the hash of their text, and still carries them', async () => {
      const broken = 'data:image/png;base64,@@@@'
      const document = flowDocument([leaf('picture', 'image', { asset: 'a'.repeat(32) })])
      const verified = await verifyPayloadAssets(read(payloadOf({ ...document, assets: { ['a'.repeat(32)]: { src: broken } } }, 'picture')))
      expect(Object.keys(verified.assets)).toHaveLength(1)
      expect(Object.values(verified.assets)[0].src).toBe(broken)
   })
})

describe('a template master', () => {
   it('is not needed to copy', () => {
      const document = flowDocument([leaf('text', 'p')], { masters: [testMaster()] })
      expect(payloadOf(document, 'text').masters).toEqual({})
   })
})
