import { describe, it, expect } from 'vitest'
import { FIELD_CHIP_TEXT } from '../../inline'
import { NAMED_PAPERS } from '../paperCatalog'
import { buildTypstFixture, PNG_KEY, sequentialIds } from './fixtures'
import { parseTypstDocument } from './parse'
import { readStoredTypstContent, referencedAssetKeys, serializeTypstDocument, typstMintContent } from './serialize'
import type { FlowNode, TypstDocument } from './types'

const ORPHAN_KEY = 'ffffffffffffffffffffffffffffffff'

/** The payload as a file holds it: serialized, then through JSON text and back. */
function throughJson(document: TypstDocument): Record<string, unknown> {
   return JSON.parse(JSON.stringify(serializeTypstDocument(document)))
}

function malformedPath(raw: unknown): string | null {
   const result = parseTypstDocument(raw)
   return result.status === 'malformed' ? result.path : null
}

type PathKey = string | number

const REMOVE = Symbol('remove')

/** A payload with edits applied to its JSON form, each a path and the value to set there (REMOVE deletes). */
function edited(...edits: [readonly PathKey[], unknown][]): Record<string, unknown> {
   const payload = throughJson(buildTypstFixture())
   for (const [path, value] of edits) {
      let target = payload as Record<PathKey, unknown>
      for (const key of path.slice(0, -1)) target = target[key] as Record<PathKey, unknown>
      const last = path[path.length - 1]
      if (value === REMOVE) delete target[last]
      else target[last] = value
   }
   return payload
}

// #############
// # SERIALIZE #
// #############

describe('serializeTypstDocument', () => {
   it('round-trips every node kind through JSON text', () => {
      const document = buildTypstFixture()
      expect(parseTypstDocument(throughJson(document))).toEqual({ status: 'ok', document, notices: [] })
   })

   it('writes a document holding a chip and nothing else data-shaped as version 2, and it opens again', () => {
      const chip = { text: FIELD_CHIP_TEXT, field: 'client.name' }
      const places: [string, FlowNode][] = [
         ['a paragraph', { kind: 'block', id: 'chipped', type: 'p', richText: [{ text: 'Hello ' }, chip] }],
         ['a title', { kind: 'title', id: 'chipped', richText: [chip] }],
         ['a list item', { kind: 'block', id: 'chipped', type: 'list', items: [{ id: 'item', richText: [chip], children: [] }] }],
         ['a table cell', { kind: 'block', id: 'chipped', type: 'table', richHeaders: [[{ text: 'H' }]], richRows: [[[chip]]] }],
      ]
      for (const [name, node] of places) {
         const document: TypstDocument = { ...buildTypstFixture(), flow: [node], assets: {} }
         const raw = throughJson(document)
         expect(raw.version, name).toBe(2)
         const parsed = parseTypstDocument(raw)
         expect(parsed.status, name).toBe('ok')
         if (parsed.status === 'ok') expect(parsed.document.flow, name).toEqual([node])
      }
   })

   it('writes only referenced assets, sorted by key', () => {
      const document = buildTypstFixture()
      const withOrphan = { ...document, assets: { [ORPHAN_KEY]: { src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }, ...document.assets } }
      const extra = { kind: 'block', id: 'second-image', type: 'image', asset: '00000000000000000000000000000000' } as const
      const referencing = {
         ...withOrphan,
         flow: [...withOrphan.flow, extra],
         assets: { ...withOrphan.assets, '00000000000000000000000000000000': { src: 'data:image/png;base64,AAAA' } },
      }
      expect(referencedAssetKeys(referencing)).toEqual(new Set([PNG_KEY, '00000000000000000000000000000000']))
      expect(Object.keys(serializeTypstDocument(referencing).assets)).toEqual(['00000000000000000000000000000000', PNG_KEY])
   })

   it('writes the same bytes for the same document', () => {
      const document = buildTypstFixture()
      expect(JSON.stringify(serializeTypstDocument(document))).toBe(JSON.stringify(serializeTypstDocument(buildTypstFixture())))
   })

   it('keeps a preamble and places the payload under `typst` with no sections', () => {
      const document = { ...buildTypstFixture(), preamble: '#set par(justify: true)' }
      const content = typstMintContent(document)
      expect(Object.keys(content)).toEqual(['typst'])
      expect(content.typst.preamble).toBe('#set par(justify: true)')
      expect(Object.keys(content.typst)).toEqual(['version', 'styles', 'masters', 'flow', 'assets', 'preamble'])
   })
})

// ##########
// # STORED #
// ##########

describe('readStoredTypstContent', () => {
   it('reads a current payload, recognizes the older sections shape and refuses both at once', () => {
      const current = readStoredTypstContent({ kind: 'typst', ...typstMintContent(buildTypstFixture()) })
      expect(current.form === 'current' && current.result.status).toBe('ok')
      expect(readStoredTypstContent({ kind: 'typst', sections: [] })).toEqual({ form: 'legacy', sections: [] })
      expect(readStoredTypstContent({ typst: {}, sections: [] }).form).toBe('invalid')
      expect(readStoredTypstContent({ kind: 'typst' }).form).toBe('invalid')
   })
})

// #########
// # PARSE #
// #########

describe('parseTypstDocument', () => {
   it('reports a newer payload version instead of refusing it silently', () => {
      expect(parseTypstDocument(edited([['version'], 3]))).toEqual({ status: 'newer', version: 3 })
   })

   it('refuses a missing or unsupported version and a non-object', () => {
      expect(malformedPath(edited([['version'], REMOVE]))).toBe('typst.version')
      expect(malformedPath(edited([['version'], 0]))).toBe('typst.version')
      expect(malformedPath('typst')).toBe('typst')
      expect(malformedPath(null)).toBe('typst')
   })

   it('refuses unknown keys, the reserved press layer included', () => {
      expect(malformedPath(edited([['press'], {}]))).toBe('typst.press')
      expect(malformedPath(edited([['sections'], []]))).toBe('typst.sections')
      expect(malformedPath(edited([['styles', 'theme'], 'dark']))).toBe('typst.styles.theme')
      expect(malformedPath(edited([['flow', 3, 'ratio'], 0.5]))).toBe('typst.flow[3].ratio')
   })

   it('opens every field a style can set, and writes the styles back as they were', () => {
      const styles = {
         base: 'documint', accent: '#1f5f4f',
         text: { font: 'serif', sizePt: 10, color: 'accent', lang: 'fr', lineSpacing: 1.15, paragraphSpacingPt: 0, justify: true, hyphenate: false },
         named: {
            title: { font: 'mono', sizePt: 22, weight: 'medium', italic: true, color: '#1f2a44', spaceAbovePt: 0, spaceBelowPt: 4 },
            h1: { lineBelow: false, sideBar: false }, h2: { lineBelow: true }, h3: { capitals: false }, caption: { sizePt: 8, italic: true }, quote: { italic: false },
         },
         headingNumbering: 'all', captionNumbers: false,
      }
      const result = parseTypstDocument(edited([['styles'], styles]))
      expect(result.status).toBe('ok')
      if (result.status === 'ok') expect(JSON.stringify(serializeTypstDocument(result.document).styles)).toBe(JSON.stringify(styles))
   })

   it('refuses a style value the page could not print, and a look setting nothing', () => {
      const refused: [string, Record<string, unknown>][] = [
         ['accent', { accent: 'accent' }],
         ['text.color', { text: { color: 'red' } }],
         ['text.lineSpacing', { text: { lineSpacing: 0.6 } }],
         ['text.paragraphSpacingPt', { text: { paragraphSpacingPt: -1 } }],
         ['text.justify', { text: { justify: 'yes' } }],
         ['headingNumbering', { headingNumbering: 'some' }],
         ['named', { named: {} }],
         ['named.h4', { named: { h4: { sizePt: 10 } } }],
         ['named.caption', { named: { caption: {} } }],
         ['named.caption.lineBelow', { named: { caption: { lineBelow: true } } }],
         ['captionNumbers', { captionNumbers: true }],
         ['named.h1', { named: { h1: {} } }],
         ['named.h1.sizePt', { named: { h1: { sizePt: 0 } } }],
         ['named.h1.weight', { named: { h1: { weight: 700 } } }],
         ['named.h1.sideBar', { named: { h1: { sideBar: false } } }],
         ['named.h3.capitals', { named: { h3: { capitals: false } } }],
         ['named.title.lineBelow', { named: { title: { lineBelow: true } } }],
         ['custom', { custom: [] }],
      ]
      for (const [path, styles] of refused) expect(malformedPath(edited([['styles'], { base: 'plain', ...styles }])), path).toBe(`typst.styles.${path}`)
      expect(malformedPath(edited([['styles'], { base: 'documint', named: { h1: { sideBar: true } } }]))).toBe('typst.styles.named.h1.sideBar')
      expect(malformedPath(edited([['styles'], { base: 'documint', named: { h2: { sideBar: false } } }]))).toBe('typst.styles.named.h2.sideBar')
   })

   it('refuses an empty master list and malformed master fields', () => {
      expect(malformedPath(edited([['masters'], []]))).toBe('typst.masters')
      expect(malformedPath(edited([['masters', 0, 'paper'], 'a0']))).toBe('typst.masters[0].paper')
      expect(malformedPath(edited([['masters', 0, 'paper'], 'us-business-card']))).toBe('typst.masters[0].paper')
      expect(malformedPath(edited([['masters', 0, 'paper'], 'auto']))).toBe('typst.masters[0].paper')
      expect(malformedPath(edited([['masters', 0, 'margins', 'top'], '20']))).toBe('typst.masters[0].margins.top')
      expect(malformedPath(edited([['masters', 0, 'items', 1], { kind: 'block', id: 'x', type: 'p' }]))).toBe('typst.masters[0].items[1].kind')
      expect(malformedPath(edited([['masters', 1, 'items'], REMOVE]))).toBe('typst.masters[1].items')
   })

   it('reads every paper of the catalog and a custom size, and writes them back as they are', () => {
      for (const paper of NAMED_PAPERS) {
         const result = parseTypstDocument(edited([['masters', 1, 'paper'], paper]))
         expect(result.status === 'ok' && result.document.masters[1].paper).toBe(paper)
      }
      const custom = parseTypstDocument(edited([['masters', 0, 'paper'], { width: 170, height: 240 }]))
      expect(custom.status).toBe('ok')
      if (custom.status !== 'ok') return
      expect(custom.document.masters[0].paper).toEqual({ width: 170, height: 240 })
      expect(throughJson(custom.document)).toEqual(edited([['masters', 0, 'paper'], { width: 170, height: 240 }]))
   })

   it('refuses a custom paper out of range, with other keys, or turned by landscape', () => {
      expect(malformedPath(edited([['masters', 0, 'paper'], { width: 19.9, height: 240 }]))).toBe('typst.masters[0].paper.width')
      expect(malformedPath(edited([['masters', 0, 'paper'], { width: 170, height: 5000.5 }]))).toBe('typst.masters[0].paper.height')
      expect(malformedPath(edited([['masters', 0, 'paper'], { width: 170 }]))).toBe('typst.masters[0].paper.height')
      expect(malformedPath(edited([['masters', 0, 'paper'], { width: 170, height: 240, unit: 'mm' }]))).toBe('typst.masters[0].paper.unit')
      expect(malformedPath(edited([['masters', 1, 'paper'], { width: 170, height: 240 }]))).toBe('typst.masters[1].landscape')
   })

   it('refuses a leaf still carrying src or container fields, and an unknown leaf type', () => {
      expect(malformedPath(edited([['flow', 2, 'src'], 'data:image/png;base64,AAAA']))).toBe('typst.flow[2].src')
      expect(malformedPath(edited([['flow', 2, 'left'], []]))).toBe('typst.flow[2].left')
      expect(malformedPath(edited([['flow', 2, 'type'], 'container']))).toBe('typst.flow[2].type')
      expect(malformedPath(edited([['flow', 2, 'richText'], [{ bold: true }]]))).toBe('typst.flow[2].richText[0].text')
      expect(malformedPath(edited([['flow', 3, 'cells', 0, 'body', 0, 'asset'], 'not-a-key']))).toBe('typst.flow[3].cells[0].body[0].asset')
   })

   it('reads spacing in points and a justified leaf, and refuses an em spacing that is no number and an unknown alignment', () => {
      const parsed = parseTypstDocument(edited([['flow', 2, 'spaceAbovePt'], 7.35], [['flow', 2, 'align'], 'justify']))
      expect(parsed.status === 'ok' && parsed.document.flow[2]).toMatchObject({ spaceAbovePt: 7.35, align: 'justify' })
      expect(malformedPath(edited([['flow', 2, 'spaceAbove'], '1']))).toBe('typst.flow[2].spaceAbove')
      expect(malformedPath(edited([['flow', 2, 'spaceBelow'], null]))).toBe('typst.flow[2].spaceBelow')
      expect(malformedPath(edited([['flow', 2, 'align'], 'middle']))).toBe('typst.flow[2].align')
   })

   it('reads a table\'s column widths without a Press, and refuses one track too many, a bad track or a non-table', () => {
      const tableIndex = buildTypstFixture().flow.findIndex(node => node.id === 'table')
      const widths = [{ kind: 'auto' }, { kind: 'length', length: { unit: 'mm', value: 30 } }]
      const sized = edited([['flow', tableIndex, 'columnWidths'], widths])
      expect(sized.version).toBe(1)
      const parsed = parseTypstDocument(sized)
      expect(parsed.status === 'ok' && parsed.document.flow[tableIndex]).toMatchObject({ columnWidths: widths })
      if (parsed.status === 'ok') expect(throughJson(parsed.document)).toEqual(sized)
      const path = `typst.flow[${tableIndex}].columnWidths`
      expect(malformedPath(edited([['flow', tableIndex, 'columnWidths'], [...widths, { kind: 'auto' }]]))).toBe(path)
      expect(malformedPath(edited([['flow', tableIndex, 'columnWidths'], [{ kind: 'auto' }]]))).toBe(path)
      expect(malformedPath(edited([['flow', tableIndex, 'columnWidths'], [{ kind: 'auto' }, { kind: 'fr' }]]))).toBe(`${path}[1].value`)
      expect(malformedPath(edited([['flow', 2, 'columnWidths'], []]))).toBe('typst.flow[2].columnWidths')
   })

   it('refuses misplaced breaks and page numbers', () => {
      const innerBreak = { kind: 'break', id: 'inner-break', break: 'page' }
      expect(malformedPath(edited([['flow', 3, 'cells', 0, 'body', 1], innerBreak]))).toBe('typst.flow[3].cells[0].body[1]')
      const looseNumber = { kind: 'pageNumber', id: 'loose-number', style: 'plain' }
      expect(malformedPath(edited([['flow', 10], looseNumber]))).toBe('typst.flow[10]')
   })

   it('refuses unknown node kinds, empty ids and malformed geometry', () => {
      expect(malformedPath(edited([['flow', 0, 'kind'], 'banner']))).toBe('typst.flow[0].kind')
      expect(malformedPath(edited([['flow', 0, 'id'], '']))).toBe('typst.flow[0].id')
      expect(malformedPath(edited([['flow', 5, 'dx'], { unit: 'px', value: 1 }]))).toBe('typst.flow[5].dx.unit')
      expect(malformedPath(edited([['flow', 3, 'columns', 0], { kind: 'percent' }]))).toBe('typst.flow[3].columns[0].value')
      expect(malformedPath(edited([['flow', 4, 'count'], 0]))).toBe('typst.flow[4].count')
   })

   it('refuses malformed asset entries', () => {
      expect(malformedPath(edited([['assets', 'NOT-HEX'], { src: 'x' }]))).toBe('typst.assets.NOT-HEX')
      expect(malformedPath(edited([['assets', PNG_KEY], { src: '' }]))).toBe(`typst.assets.${PNG_KEY}.src`)
      expect(malformedPath(edited([['assets', PNG_KEY, 'bytes'], []]))).toBe(`typst.assets.${PNG_KEY}.bytes`)
   })

   it('repairs duplicate ids and dangling master switches, and reports missing assets', () => {
      const raw = edited(
         [['flow', 2, 'id'], 'heading'],
         [['flow', 6, 'master'], 'ghost-master'],
         [['flow', 3, 'cells', 0, 'body', 0, 'asset'], ORPHAN_KEY],
      )
      const result = parseTypstDocument(raw, { newId: sequentialIds('repair') })
      if (result.status !== 'ok') throw new Error(result.status)
      expect(result.notices).toEqual([
         { kind: 'duplicateIdReplaced', id: 'heading', replacement: 'repair-1' },
         { kind: 'breakMasterCleared', nodeId: 'break', master: 'ghost-master' },
         { kind: 'missingAsset', nodeId: 'cell-image', asset: ORPHAN_KEY },
      ])
      expect(result.document.flow[2].id).toBe('repair-1')
      expect(result.document.flow[6]).toEqual({ kind: 'break', id: 'break', break: 'page' })
   })
})

// ##################
// # PAGE TEMPLATES #
// ##################

describe('page templates and placed items in a payload', () => {
   it('round-trips scoped lists, the first-page content start, a frame, a lock and a grid alignment', () => {
      const raw = throughJson(buildTypstFixture())
      const master = (raw.masters as Record<string, unknown>[])[0]
      expect(master.firstContentTop).toEqual({ unit: 'mm', value: 51 })
      expect(master.following).toMatchObject({ items: [{ id: 'folio' }] })
      expect((master.items as Record<string, unknown>[])[0]).toMatchObject({ lock: 'position', frame: { fill: '#fff4f2' } })
      const parsed = parseTypstDocument(raw)
      expect(parsed.status === 'ok' && throughJson(parsed.document)).toEqual(raw)
   })

   it('refuses a page item without its alignment, an unknown scope and a bad first-page content start', () => {
      expect(malformedPath(edited([['masters', 0, 'items', 0, 'align'], REMOVE]))).toBe('typst.masters[0].items[0].align')
      expect(malformedPath(edited([['masters', 0, 'following', 'items', 0, 'align'], REMOVE]))).toBe('typst.masters[0].following.items[0].align')
      expect(malformedPath(edited([['masters', 0, 'firstPage'], {}]))).toBe('typst.masters[0].firstPage')
      expect(malformedPath(edited([['masters', 0, 'first'], { body: [] }]))).toBe('typst.masters[0].first.body')
      expect(malformedPath(edited([['masters', 0, 'firstContentTop'], { unit: 'mm', value: -1 }]))).toBe('typst.masters[0].firstContentTop.value')
   })

   it('refuses a malformed frame, a frame size of zero and a lock on a raw node', () => {
      const frame = ['masters', 0, 'items', 0, 'frame'] as const
      expect(malformedPath(edited([[...frame], {}]))).toBe('typst.masters[0].items[0].frame')
      expect(malformedPath(edited([[...frame, 'fill'], 'red']))).toBe('typst.masters[0].items[0].frame.fill')
      expect(malformedPath(edited([[...frame, 'stroke'], { widthPt: 0, color: '#000000' }]))).toBe('typst.masters[0].items[0].frame.stroke.widthPt')
      expect(malformedPath(edited([[...frame, 'radius'], { unit: 'mm', value: -2 }]))).toBe('typst.masters[0].items[0].frame.radius.value')
      expect(malformedPath(edited([[...frame, 'shadow'], true]))).toBe('typst.masters[0].items[0].frame.shadow')
      expect(malformedPath(edited([['flow', 5, 'width'], { unit: 'mm', value: 0 }]))).toBe('typst.flow[5].width.value')
      expect(malformedPath(edited([['flow', 8, 'lock'], 'locked']))).toBe('typst.flow[8].lock')
      expect(malformedPath(edited([['flow', 3, 'verticalAlign'], 'top']))).toBe('typst.flow[3].verticalAlign')
   })

   it('reads a slot setting on a text leaf, in a version 1 payload too', () => {
      const raw = throughJson(buildTypstFixture())
      expect(raw.version).toBe(1)
      const parsed = parseTypstDocument(raw)
      expect(parsed.status === 'ok' && parsed.document.flow[9]).toEqual({
         kind: 'block', id: 'slot', type: 'p', richText: [], slot: { label: 'Client', placeholder: 'Nom du client' },
      })
      const heading = edited([['flow', 1, 'slot'], { label: 'Section', placeholder: '', overflow: 'shrink' }])
      expect(parseTypstDocument(heading).status).toBe('ok')
   })

   it('refuses a slot setting off a text leaf, a malformed one, and a slot node of the old shape', () => {
      expect(malformedPath(edited([['flow', 7, 'slot'], { label: 'Table', placeholder: '' }]))).toBe('typst.flow[7].slot')
      expect(malformedPath(edited([['flow', 9, 'slot', 'lock'], true]))).toBe('typst.flow[9].slot.lock')
      expect(malformedPath(edited([['flow', 9, 'slot', 'label'], REMOVE]))).toBe('typst.flow[9].slot.label')
      expect(malformedPath(edited([['flow', 9, 'slot', 'overflow'], 'stretch']))).toBe('typst.flow[9].slot.overflow')
      expect(malformedPath(edited([['flow', 9, 'slot'], 'Client']))).toBe('typst.flow[9].slot')
      const oldSlot = { kind: 'slot', id: 'slot', label: 'Client', placeholder: 'Nom du client', richText: [] }
      expect(malformedPath(edited([['flow', 9], oldSlot]))).toBe('typst.flow[9].kind')
   })

   it('reads a quote with its source, and refuses a source on any other leaf or a malformed one', () => {
      const quote = { kind: 'block', id: 'slot', type: 'quote', richText: [{ text: 'Passage' }], richAttribution: [{ text: 'Author' }] }
      const parsed = parseTypstDocument(edited([['flow', 9], quote]))
      expect(parsed.status === 'ok' && parsed.document.flow[9]).toEqual(quote)
      expect(malformedPath(edited([['flow', 9, 'richAttribution'], [{ text: 'Author' }]]))).toBe('typst.flow[9].richAttribution')
      expect(malformedPath(edited([['flow', 9], { ...quote, richAttribution: 'Author' }]))).toBe('typst.flow[9].richAttribution')
   })

   it('reads a source placeholder on a quote slot, and refuses it on any other slot', () => {
      const slot = { label: 'Testimonial', placeholder: 'Quote', sourcePlaceholder: 'Customer' }
      const quote = { kind: 'block', id: 'slot', type: 'quote', richText: [], slot }
      const parsed = parseTypstDocument(edited([['flow', 9], quote]))
      expect(parsed.status === 'ok' && parsed.document.flow[9]).toEqual(quote)
      expect(malformedPath(edited([['flow', 9, 'slot', 'sourcePlaceholder'], 'Customer']))).toBe('typst.flow[9].slot.sourcePlaceholder')
      expect(malformedPath(edited([['flow', 9], { ...quote, slot: { ...slot, sourcePlaceholder: 3 } }]))).toBe('typst.flow[9].slot.sourcePlaceholder')
   })

   it('reads a page number anywhere in a page template, and never in the flow', () => {
      const inItem = edited([['masters', 0, 'items', 0, 'body', 1], { kind: 'pageNumber', id: 'stamp-number', style: 'plain' }])
      expect(parseTypstDocument(inItem).status).toBe('ok')
      expect(malformedPath(edited([['flow', 5, 'body', 1], { kind: 'pageNumber', id: 'flow-number', style: 'plain' }]))).toBe('typst.flow[5].body[1]')
   })

   it('drops what a placed item may not carry where it sits, and a page break opening the flow', () => {
      const raw = edited(
         [['flow'], [{ kind: 'break', id: 'opening', break: 'page' }, ...(throughJson(buildTypstFixture()).flow as unknown[])]],
         [['flow', 6, 'align'], 'top-right'],
         [['flow', 6, 'lock'], 'locked'],
      )
      const result = parseTypstDocument(raw)
      if (result.status !== 'ok') throw new Error(result.status)
      expect(result.notices).toEqual([
         { kind: 'leadingBreakDropped', nodeId: 'opening' },
         { kind: 'placedFieldDropped', nodeId: 'placed', field: 'align' },
         { kind: 'placedFieldDropped', nodeId: 'placed', field: 'lock' },
      ])
      expect(result.document).toEqual(buildTypstFixture())
   })

   it('keeps a flow item\'s layer', () => {
      const result = parseTypstDocument(edited([['flow', 5, 'layer'], 'background']))
      if (result.status !== 'ok') throw new Error(result.status)
      expect(result.notices).toEqual([])
      expect(result.document.flow[5]).toMatchObject({ kind: 'placed', layer: 'background' })
   })

   it('keeps a placed item\'s content alignment and refuses one out of its values', () => {
      const result = parseTypstDocument(edited([['flow', 5, 'contentAlign'], { horizontal: 'right', vertical: 'bottom' }]))
      if (result.status !== 'ok') throw new Error(result.status)
      expect(result.notices).toEqual([])
      expect(result.document.flow[5]).toMatchObject({ kind: 'placed', contentAlign: { horizontal: 'right', vertical: 'bottom' } })
      expect(malformedPath(edited([['flow', 5, 'contentAlign'], { horizontal: 'start', vertical: 'top' }]))).toBe('typst.flow[5].contentAlign.horizontal')
      expect(malformedPath(edited([['flow', 5, 'contentAlign'], { horizontal: 'left', vertical: 'middle' }]))).toBe('typst.flow[5].contentAlign.vertical')
      expect(malformedPath(edited([['flow', 5, 'contentAlign'], { horizontal: 'left' }]))).toBe('typst.flow[5].contentAlign.vertical')
      expect(malformedPath(edited([['flow', 5, 'contentAlign'], { horizontal: 'left', vertical: 'top', depth: 1 }]))).toBe('typst.flow[5].contentAlign.depth')
   })
})

// ##########
// # SHAPES #
// ##########

describe('shape items in a payload', () => {
   const mm = (value: number) => ({ unit: 'mm', value })
   const item = (id: string, shape: Record<string, unknown>, fields: Record<string, unknown> = {}): Record<string, unknown> => ({
      kind: 'placed', id, align: 'top-left', dx: mm(0), dy: mm(0), width: mm(40), height: mm(20), layer: 'background', shape, body: [], ...fields,
   })
   const items = ['masters', 0, 'items'] as const
   const first = [...items, 0] as const

   it('reads every kind, a stroke with its dash, cap and join, colors with alpha and an opacity, and writes them back', () => {
      const { height: _height, ...rule } = item('rule', { kind: 'line' }, { frame: { stroke: { widthPt: 0.75, color: '#7d8a9c' } }, rotation: 30 })
      const shapes = [
         item('band', { kind: 'rectangle' }, { frame: { fill: '#1b365d', radius: mm(4) } }),
         item('halo', { kind: 'ellipse' }, { frame: { fill: '#ffffff33' } }),
         rule,
         item('hexagon', { kind: 'polygon', sides: 6 }, { frame: { stroke: { widthPt: 1.5, color: '#1b365dcc', dash: 'dashed', cap: 'round', join: 'round' } } }),
         item('seal', { kind: 'star', points: 5, innerRatio: 0.45 }, { frame: { fill: '#e5b84c' }, opacity: 0.4 }),
      ]
      const raw = edited([[...items], shapes])
      const parsed = parseTypstDocument(raw)
      if (parsed.status !== 'ok') throw new Error(JSON.stringify(parsed))
      expect(parsed.document.masters[0].items).toEqual(shapes)
      expect(throughJson(parsed.document)).toEqual(raw)
   })

   it('reads a color with alpha on the frame of a content item too', () => {
      expect(parseTypstDocument(edited([[...first, 'frame', 'fill'], '#fff4f280'])).status).toBe('ok')
      expect(parseTypstDocument(edited([[...first, 'frame', 'stroke'], { widthPt: 2, color: '#b3261e80', dash: 'dotted' }])).status).toBe('ok')
   })

   it('refuses a shape item with a body, a clip, a content alignment, padding or no size, and a line with a height', () => {
      const band = item('band', { kind: 'rectangle' })
      const at = (fields: Record<string, unknown>) => edited([[...items], [JSON.parse(JSON.stringify({ ...band, ...fields }))]])
      expect(malformedPath(at({ body: [{ kind: 'block', id: 'inside', type: 'p', richText: [] }] }))).toBe('typst.masters[0].items[0].body')
      expect(malformedPath(at({ clip: true }))).toBe('typst.masters[0].items[0].clip')
      expect(malformedPath(at({ contentAlign: { horizontal: 'left', vertical: 'top' } }))).toBe('typst.masters[0].items[0].contentAlign')
      expect(malformedPath(at({ frame: { inset: mm(2) } }))).toBe('typst.masters[0].items[0].frame.inset')
      expect(malformedPath(at({ width: undefined }))).toBe('typst.masters[0].items[0].width')
      expect(malformedPath(at({ height: undefined }))).toBe('typst.masters[0].items[0].height')
      expect(malformedPath(at({ shape: { kind: 'line' } }))).toBe('typst.masters[0].items[0].height')
   })

   it('refuses an unknown kind, bad parameters, an opacity out of range or off a shape, and a bad stroke part or color', () => {
      const band = item('band', { kind: 'rectangle' })
      const at = (fields: Record<string, unknown>) => edited([[...items], [JSON.parse(JSON.stringify({ ...band, ...fields }))]])
      expect(malformedPath(at({ shape: { kind: 'heart' } }))).toBe('typst.masters[0].items[0].shape.kind')
      expect(malformedPath(at({ shape: { kind: 'rectangle', sides: 4 } }))).toBe('typst.masters[0].items[0].shape.sides')
      expect(malformedPath(at({ shape: { kind: 'polygon', sides: 2 } }))).toBe('typst.masters[0].items[0].shape.sides')
      expect(malformedPath(at({ shape: { kind: 'polygon', sides: 6.5 } }))).toBe('typst.masters[0].items[0].shape.sides')
      expect(malformedPath(at({ shape: { kind: 'star', points: 5 } }))).toBe('typst.masters[0].items[0].shape.innerRatio')
      expect(malformedPath(at({ shape: { kind: 'star', points: 5, innerRatio: 1 } }))).toBe('typst.masters[0].items[0].shape.innerRatio')
      expect(malformedPath(at({ opacity: 0 }))).toBe('typst.masters[0].items[0].opacity')
      expect(malformedPath(at({ opacity: 1 }))).toBe('typst.masters[0].items[0].opacity')
      expect(malformedPath(edited([[...first, 'opacity'], 0.5]))).toBe('typst.masters[0].items[0].opacity')
      expect(malformedPath(at({ frame: { stroke: { widthPt: 1, color: '#000000', dash: 'wavy' } } }))).toBe('typst.masters[0].items[0].frame.stroke.dash')
      expect(malformedPath(at({ frame: { stroke: { widthPt: 1, color: '#000000', cap: 'butt' } } }))).toBe('typst.masters[0].items[0].frame.stroke.cap')
      expect(malformedPath(at({ frame: { stroke: { widthPt: 1, color: '#000000', join: 'miter' } } }))).toBe('typst.masters[0].items[0].frame.stroke.join')
      expect(malformedPath(at({ frame: { fill: '#1b365d8' } }))).toBe('typst.masters[0].items[0].frame.fill')
   })

   it('reads a gradient of each type and a tiling of each preset on a shape, and writes them back', () => {
      const stops = [{ color: '#1b365d', at: 0 }, { color: '#25527f80', at: 0.55 }, { color: '#3f8fb5', at: 1 }]
      const shapes = [
         item('band', { kind: 'rectangle' }, { frame: { fill: { kind: 'gradient', type: 'linear', stops, angle: 90 } } }),
         item('seal', { kind: 'star', points: 5, innerRatio: 0.5 }, { frame: { fill: { kind: 'gradient', type: 'radial', stops } } }),
         item('halo', { kind: 'ellipse' }, { frame: { fill: { kind: 'gradient', type: 'conic', stops: [{ color: '#ffffff', at: 0.2 }, { color: '#ffffff', at: 0.2 }], angle: -45 } }, opacity: 0.5 }),
         ...['stripes', 'dots', 'grid', 'hatch', 'checks'].map(preset => item(`tiling-${preset}`, { kind: 'rectangle' }, { frame: { fill: { kind: 'tiling', preset, color: '#8fa9c7', spacing: mm(2.5) } } })),
      ]
      const raw = edited([[...items], shapes])
      const parsed = parseTypstDocument(raw)
      if (parsed.status !== 'ok') throw new Error(JSON.stringify(parsed))
      expect(parsed.document.masters[0].items).toEqual(shapes)
      expect(throughJson(parsed.document)).toEqual(raw)
   })

   it('refuses a gradient or a tiling off a shape, too few or unsorted stops, a radial angle and a spacing of zero', () => {
      const band = item('band', { kind: 'rectangle' })
      const at = (fill: unknown) => edited([[...items], [JSON.parse(JSON.stringify({ ...band, frame: { fill } }))]])
      const gradient = (fields: Record<string, unknown>) => ({ kind: 'gradient', type: 'linear', stops: [{ color: '#000000', at: 0 }, { color: '#ffffff', at: 1 }], ...fields })
      const tiling = (fields: Record<string, unknown>) => ({ kind: 'tiling', preset: 'stripes', color: '#8fa9c7', spacing: mm(2.5), ...fields })
      expect(malformedPath(edited([[...first, 'frame', 'fill'], gradient({})]))).toBe('typst.masters[0].items[0].frame.fill')
      expect(malformedPath(edited([[...first, 'frame', 'fill'], tiling({})]))).toBe('typst.masters[0].items[0].frame.fill')
      expect(malformedPath(at({ kind: 'pattern' }))).toBe('typst.masters[0].items[0].frame.fill.kind')
      expect(malformedPath(at(gradient({ type: 'diamond' })))).toBe('typst.masters[0].items[0].frame.fill.type')
      expect(malformedPath(at(gradient({ stops: [{ color: '#000000', at: 0 }] })))).toBe('typst.masters[0].items[0].frame.fill.stops')
      expect(malformedPath(at(gradient({ stops: [{ color: '#000000', at: 0.6 }, { color: '#ffffff', at: 0.4 }] })))).toBe('typst.masters[0].items[0].frame.fill.stops[1].at')
      expect(malformedPath(at(gradient({ stops: [{ color: '#000000', at: -0.1 }, { color: '#ffffff', at: 1 }] })))).toBe('typst.masters[0].items[0].frame.fill.stops[0].at')
      expect(malformedPath(at(gradient({ stops: [{ color: '#000000', at: 0 }, { color: '#ffffff', at: 1.5 }] })))).toBe('typst.masters[0].items[0].frame.fill.stops[1].at')
      expect(malformedPath(at(gradient({ stops: [{ color: 'black', at: 0 }, { color: '#ffffff', at: 1 }] })))).toBe('typst.masters[0].items[0].frame.fill.stops[0].color')
      expect(malformedPath(at(gradient({ type: 'radial', angle: 45 })))).toBe('typst.masters[0].items[0].frame.fill.angle')
      expect(malformedPath(at(gradient({ repeat: 2 })))).toBe('typst.masters[0].items[0].frame.fill.repeat')
      expect(malformedPath(at(tiling({ preset: 'waves' })))).toBe('typst.masters[0].items[0].frame.fill.preset')
      expect(malformedPath(at(tiling({ spacing: mm(0) })))).toBe('typst.masters[0].items[0].frame.fill.spacing.value')
      expect(malformedPath(at(tiling({ color: '#8fa9c' })))).toBe('typst.masters[0].items[0].frame.fill.color')
   })

   it('reads a closed and an open path with handles and a smooth node, a flat one of zero height, and writes them back', () => {
      const wave = { kind: 'path', closed: true, nodes: [
         { x: 0, y: 0.5, out: { x: 0.2, y: -0.3 } },
         { x: 0.5, y: 0.2, in: { x: 0.3, y: 0.2 }, out: { x: 0.7, y: 0.2 }, smooth: true },
         { x: 1, y: 1 },
         { x: 0, y: 1 },
      ] }
      const shapes = [
         item('wave', wave, { frame: { fill: '#c9dcec' } }),
         item('stroke', { kind: 'path', closed: false, nodes: [{ x: 0, y: 1 }, { x: 0.25, y: 0, out: { x: 1.25, y: 0 } }, { x: 1, y: 1 }] }),
         item('flat', { kind: 'path', closed: false, nodes: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }, { height: mm(0), frame: { stroke: { widthPt: 1, color: '#000000' } } }),
      ]
      const raw = edited([[...items], shapes])
      const parsed = parseTypstDocument(raw)
      if (parsed.status !== 'ok') throw new Error(JSON.stringify(parsed))
      expect(parsed.document.masters[0].items).toEqual(shapes)
      expect(throughJson(parsed.document)).toEqual(raw)
   })

   it('refuses a path with too few nodes, a point out of the frame or off the grid, a bad handle or flag, and a zero size off a path', () => {
      const path = (nodes: unknown[], fields: Record<string, unknown> = {}) => ({ kind: 'path', closed: true, nodes, ...fields })
      const corners = [{ x: 0, y: 0 }, { x: 1, y: 1 }]
      const at = (shape: unknown, fields: Record<string, unknown> = {}) => edited([[...items], [JSON.parse(JSON.stringify(item('decor', shape as Record<string, unknown>, fields)))]])
      expect(malformedPath(at(path([{ x: 0, y: 0 }])))).toBe('typst.masters[0].items[0].shape.nodes')
      expect(malformedPath(at(path(corners, { closed: 'yes' })))).toBe('typst.masters[0].items[0].shape.closed')
      expect(malformedPath(at({ kind: 'path', nodes: corners }))).toBe('typst.masters[0].items[0].shape.closed')
      expect(malformedPath(at(path([...corners, { x: 1.2, y: 0 }])))).toBe('typst.masters[0].items[0].shape.nodes[2].x')
      expect(malformedPath(at(path([...corners, { x: 0.5, y: 0.12345 }])))).toBe('typst.masters[0].items[0].shape.nodes[2].y')
      expect(malformedPath(at(path([...corners, { x: 0.5, y: 0.5, in: { x: 0.5 } }])))).toBe('typst.masters[0].items[0].shape.nodes[2].in.y')
      expect(malformedPath(at(path([...corners, { x: 0.5, y: 0.5, out: { x: 0.5, y: 0.00001 } }])))).toBe('typst.masters[0].items[0].shape.nodes[2].out.y')
      expect(malformedPath(at(path([...corners, { x: 0.5, y: 0.5, smooth: false }])))).toBe('typst.masters[0].items[0].shape.nodes[2].smooth')
      expect(malformedPath(at(path([...corners, { x: 0.5, y: 0.5, corner: true }])))).toBe('typst.masters[0].items[0].shape.nodes[2].corner')
      expect(malformedPath(at(path(corners), { height: mm(-1) }))).toBe('typst.masters[0].items[0].height.value')
      expect(malformedPath(at({ kind: 'rectangle' }, { height: mm(0) }))).toBe('typst.masters[0].items[0].height.value')
   })
})

describe('a block\'s own look in a payload', () => {
   const look = { color: 'accent', align: 'justify', blockWidth: 60, spaceAbovePt: 4, spaceBelowPt: 6, keepWithNext: true, keepTogether: true }
   const titled: TypstDocument = {
      ...buildTypstFixture(),
      flow: [
         { kind: 'title', id: 'own-title', richText: [{ text: 'Titre' }], ...look } as FlowNode,
         { kind: 'block', id: 'own-text', type: 'p', color: '#1f2a44', richText: [{ text: 'Mot', color: 'accent' }] },
      ],
   }

   it('is read back as written', () => {
      const parsed = parseTypstDocument(throughJson(titled))
      expect(parsed.status === 'ok' && parsed.document.flow).toEqual(titled.flow)
   })

   it('is refused where it is not a color, a layout value or a text leaf', () => {
      const withKey = (index: number, key: string, value: unknown): string | null => {
         const payload = throughJson(titled) as { flow: Record<string, unknown>[] }
         payload.flow[index][key] = value
         return malformedPath(payload)
      }
      expect(withKey(1, 'color', 'red')).toBe('typst.flow[1].color')
      expect(withKey(1, 'type', 'code')).toBe('typst.flow[1].color')
      expect(withKey(0, 'keepWithNext', false)).toBe('typst.flow[0].keepWithNext')
      expect(withKey(0, 'align', 'middle')).toBe('typst.flow[0].align')
      expect(withKey(0, 'blockWidth', 0)).toBe('typst.flow[0].blockWidth')
      expect(withKey(0, 'spaceAbovePt', '4')).toBe('typst.flow[0].spaceAbovePt')
   })
})
