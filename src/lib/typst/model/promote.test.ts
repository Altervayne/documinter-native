import { describe, it, expect } from 'vitest'
import { assetKeyLookup, computeAssetKey, prepareAssetKeys } from './assetKeys'
import {
   buildRichDocumintSource, FRENCH_SECTION, FRENCH_TITLE, GIF_DATA_URL, PNG_DATA_URL, PNG_KEY, sequentialIds, solidPngDataUrl, SVG_DATA_URL,
} from './fixtures'
import { findNode, walkDocument } from './nodeIndex'
import { parseTypstDocument } from './parse'
import { collectPromotionImageSources, freshIds, keepSourceIds, promoteToTypst } from './promote'
import type { DocumintSource, PromotionOptions } from './promote'
import { promoteAsCopy, promotedCopyTitle, promoteForPreview } from './promotionModes'
import { serializeTypstDocument } from './serialize'
import type { Header } from '../../presentation'
import type { Block, MetaField } from '../../../types'
import type { BlockNode, GridNode, TitleNode, TypstDocument } from './types'

const MASTER_NAME = 'Default page'

async function optionsFor(source: DocumintSource, overrides: Partial<PromotionOptions> = {}): Promise<PromotionOptions> {
   const keys = await prepareAssetKeys(collectPromotionImageSources(source))
   return { idFor: keepSourceIds(), assetKeyFor: assetKeyLookup(keys), defaultMasterName: MASTER_NAME, ...overrides }
}

function allIds(document: TypstDocument): string[] {
   const ids = document.masters.map(master => master.id)
   walkDocument(document, location => ids.push(location.node.id), location => ids.push(location.cell.id))
   return ids
}

function leaf(document: TypstDocument, id: string): BlockNode {
   const node = findNode(document, id)?.node
   if (node?.kind !== 'block') throw new Error(`no leaf ${id}`)
   return node
}

function grid(document: TypstDocument, id: string): GridNode {
   const node = findNode(document, id)?.node
   if (node?.kind !== 'grid') throw new Error(`no grid ${id}`)
   return node
}

function title(document: TypstDocument): TitleNode {
   let found: TitleNode | undefined
   walkDocument(document, ({ node }) => { if (node.kind === 'title') found = node })
   if (found === undefined) throw new Error('no title')
   return found
}

// Separators the promoted meta row prints: after a label, and between two fields.
const NBSP = '\u00a0'
const LABEL = `:${NBSP}`
const GAP = '\u00a0\u00a0\u2003'

/** A short field's text as promotion prints it, its spaces unbreakable. */
function glued(text: string): string {
   return text.replaceAll(' ', NBSP)
}

function infiniteSource(): DocumintSource {
   const source = buildRichDocumintSource()
   return { ...source, format: { ...source.format!, kind: 'infinite' } }
}

// ########
// # FLOW #
// ########

describe('promoteToTypst: the flow', () => {
   it('orders fields, title, leading break, headings, blocks and breaks as the page does', async () => {
      const source = buildRichDocumintSource()
      const { document } = promoteToTypst(source, await optionsFor(source))
      expect(document.flow.map(node => node.id)).toEqual([
         'title-area', 'title-rule',
         'break-page-leading',
         'intro',
         'section-presentation',
         'paragraph-rich', 'heading-three', 'heading-four',
         'callout-info', 'callout-valid', 'callout-warning', 'callout-danger', 'callout-custom',
         'code-block', 'math-latex', 'math-typst', 'graph-block', 'diagram-block',
         'list-block', 'checklist-block', 'table-block', 'rule',
         'break-page-after-rule-1', 'break-page-after-rule-2',
         'image-png', 'image-gif', 'image-markup', 'image-empty', 'image-svg',
         'section-columns', 'container-narrow', 'break-page-after-container', 'container-plain', 'closing',
      ])
   })

   it('makes the title its own node and titled sections level-1 heading leaves', async () => {
      const source = buildRichDocumintSource()
      const { document, meta } = promoteToTypst(source, await optionsFor(source))
      expect(title(document)).toEqual({ kind: 'title', id: 'title', richText: [{ text: FRENCH_TITLE }] })
      expect(leaf(document, 'section-presentation')).toEqual({ kind: 'block', id: 'section-presentation', type: 'h2', richText: [{ text: FRENCH_SECTION }] })
      expect(findNode(document, 'section-untitled')).toBeNull()
      expect(meta).toEqual({ title: FRENCH_TITLE, fields: [] })
      expect(document.styles).toEqual({ base: 'documint', headingNumbering: 'documint-sections' })
      expect(document.press).toBeUndefined()
   })

   it('prints the page header first: the fields above, the title beside its logo, the fields below, then a rule', async () => {
      const source = buildRichDocumintSource()
      const { document } = promoteToTypst(source, await optionsFor(source))
      const area = grid(document, 'title-area')
      expect(area.columns).toEqual([{ kind: 'fr', value: 1 }])
      expect(area.rowGap).toEqual({ unit: 'em', value: 0.6 })
      expect(area.cells.map(cell => [cell.id, cell.body.map(node => node.id)])).toEqual([
         ['title-area-fields-above', ['fields-above']],
         ['title-area-title', ['title-row']],
         ['title-area-fields-below', ['fields-below']],
      ])
      expect(leaf(document, 'title-rule')).toEqual({ kind: 'block', id: 'title-rule', type: 'hr', spaceAbovePt: 16.5, spaceBelowPt: 33 })
   })

   it('lays out each side of meta fields as one row: label, colon and value in the export colors, never bold', async () => {
      const source = buildRichDocumintSource()
      const { document } = promoteToTypst(source, await optionsFor(source))
      expect(leaf(document, 'fields-above').richText).toEqual([{ text: `Module${LABEL}Finances`, color: '#2dcea8' }])
      expect(leaf(document, 'fields-below').richText).toEqual([
         { text: `Auteur${LABEL}Ren\u00e9e`, color: '#b91c1c' }, { text: GAP },
         { text: `Date${LABEL}2026-09-24`, color: '#6b7280' }, { text: GAP },
         { text: `Valeur${NBSP}seule`, color: '#6b7280' },
      ])
      const dark = promoteToTypst({ ...source, docTheme: 'dark' }, await optionsFor(source)).document
      expect(leaf(dark, 'fields-below').richText?.[2].color).toBe('#8b949e')
   })

   it('turns each side of a block spacing from em of the body text into points, once', async () => {
      const source = structuredClone(buildRichDocumintSource())
      const block = source.sections[1].blocks.find(candidate => candidate.id === 'paragraph-rich')!
      block.spaceAbove = 1.5
      block.spaceBelow = 0.7
      const { document } = promoteToTypst(source, await optionsFor(source))
      expect(leaf(document, block.id)).toMatchObject({ spaceAbovePt: 16.5, spaceBelowPt: 7.7 })
      expect('spaceAbove' in leaf(document, block.id)).toBe(false)
   })

   it('carries every non-container block verbatim, the image src swapped for an asset key', async () => {
      const source = buildRichDocumintSource()
      const { document } = promoteToTypst(source, await optionsFor(source))
      for (const block of source.sections[1].blocks) {
         const { src: _src, ...fields } = block as Block
         const promoted = leaf(document, block.id)
         const { asset, kind, ...rest } = promoted
         expect(kind).toBe('block')
         expect(rest).toEqual(fields)
         expect('src' in promoted).toBe(false)
         if (block.src) expect(asset).toMatch(/^[0-9a-f]{32}$/)
         else expect(asset).toBeUndefined()
      }
   })

   it('carries a quote verbatim, its passage, source and handle, and the result opens', async () => {
      const source = buildRichDocumintSource()
      const quote: Block = {
         id: 'promoted-quote', type: 'quote', handle: 'motto',
         richText: [{ text: 'Less is ' }, { text: 'more', italic: true }, { text: '.\nAgain.' }],
         richAttribution: [{ text: 'Mies, ' }, { text: 'Works', italic: true }],
      }
      const withQuote: DocumintSource = {
         ...source,
         sections: source.sections.map((section, index) => (index === 1 ? { ...section, blocks: [...section.blocks, quote] } : section)),
      }
      const { document } = promoteToTypst(withQuote, await optionsFor(withQuote))
      const { kind, ...rest } = leaf(document, 'promoted-quote')
      expect(kind).toBe('block')
      expect(rest).toEqual(quote)
      expect(parseTypstDocument(serializeTypstDocument(document)).status).toBe('ok')
   })

   it('keys images by the compiler hash, shares one key per image and stores the bytes once', async () => {
      const source = buildRichDocumintSource()
      const { document } = promoteToTypst(source, await optionsFor(source))
      const gifKey = await computeAssetKey(GIF_DATA_URL)
      const svgKey = await computeAssetKey(SVG_DATA_URL)
      expect(leaf(document, 'image-png').asset).toBe(PNG_KEY)
      expect(leaf(document, 'image-markup').asset).toBe(PNG_KEY)
      expect(leaf(document, 'image-markup').imageMarkup?.elements).toHaveLength(1)
      expect(leaf(document, 'nested-image').asset).toBe(PNG_KEY)
      expect(leaf(document, 'image-gif').asset).toBe(gifKey)
      expect(leaf(document, 'image-svg').asset).toBe(svgKey)
      expect(Object.keys(document.assets).sort()).toEqual([PNG_KEY, gifKey, svgKey].sort())
      expect(document.assets[PNG_KEY].src).toBe(PNG_DATA_URL)
      expect(document.assets[gifKey]).toEqual({ src: GIF_DATA_URL, widthPx: 1, heightPx: 1 })
   })

   it('turns containers into two-column grids', async () => {
      const source = buildRichDocumintSource()
      const { document } = promoteToTypst(source, await optionsFor(source))
      const narrow = grid(document, 'container-narrow')
      expect(narrow.columns).toEqual([{ kind: 'percent', value: 30 }, { kind: 'percent', value: 70 }])
      expect(narrow.columnGap).toEqual({ unit: 'em', value: 1 })
      expect(narrow.cells.map(cell => cell.id)).toEqual(['container-narrow-left', 'container-narrow-right'])
      expect(narrow.cells[0].body.map(node => node.id)).toEqual(['nested-image', 'nested-left-text'])
      expect(narrow.cells[1].body.map(node => node.id)).toEqual(['nested-list'])
      const plain = grid(document, 'container-plain')
      expect(plain.columns).toEqual([{ kind: 'percent', value: 50 }, { kind: 'percent', value: 50 }])
      expect(plain.cells[1].body).toEqual([])
   })
})

// ##############
// # TITLE AREA #
// ##############

describe('promoteToTypst: the title area', () => {
   // 20 mm margins leave a text area 642 px wide, half of it 321 px.
   const format = { kind: 'a4-portrait' as const, margins: { top: 20, right: 20, bottom: 20, left: 20 } }

   function titled(header?: Header, fields: MetaField[] = []): DocumintSource {
      return {
         meta: { title: 'Rapport', fields }, sections: [], docTheme: 'light', docAccent: '#0f766e', format,
         ...(header === undefined ? {} : { presentation: { header } }),
      }
   }

   function logo(src: string, overrides: Partial<Header> = {}): Header {
      return { src, placement: 'above', align: 'left', maxHeight: 64, logoSide: 'left', ...overrides }
   }

   async function promoted(source: DocumintSource): Promise<TypstDocument> {
      return promoteToTypst(source, await optionsFor(source)).document
   }

   function field(id: string, position: MetaField['position'], overrides: Partial<MetaField> = {}): MetaField {
      return { id, label: `Label ${id}`, value: `Value ${id}`, position, ...overrides }
   }

   it.each(['left', 'center', 'right'] as const)('puts a logo above the title on its own row, aligned %s', async align => {
      const document = await promoted(titled(logo(await solidPngDataUrl(300, 90), { align })))
      expect(document.flow.map(node => node.id)).toEqual(['title-area', 'title-rule'])
      expect(grid(document, 'title-area').cells.map(cell => cell.body.map(node => node.id))).toEqual([['header-logo'], ['title']])
      expect(leaf(document, 'header-logo')).toMatchObject({ type: 'image', align, imageHeight: 64 })
      expect(document.masters[0].header).toBeUndefined()
   })

   it('sizes the logo as the export does: its natural height under the cap, narrowed to the text area', async () => {
      const short = await promoted(titled(logo(await solidPngDataUrl(300, 40))))
      expect(leaf(short, 'header-logo').imageHeight).toBe(40)
      const wide = await promoted(titled(logo(await solidPngDataUrl(1600, 100), { maxHeight: 240 })))
      expect(leaf(wide, 'header-logo').imageHeight).toBe(40)
      const beside = await promoted(titled(logo(await solidPngDataUrl(1600, 100), { maxHeight: 240, placement: 'beside' })))
      expect(leaf(beside, 'header-logo').imageHeight).toBe(20)
      const unreadable = await promoted(titled(logo(SVG_DATA_URL)))
      expect(leaf(unreadable, 'header-logo').imageHeight).toBe(64)
   })

   it('ends a beside row with a logo on the right, the title taking the row', async () => {
      const document = await promoted(titled(logo(await solidPngDataUrl(300, 90), { placement: 'beside', logoSide: 'right', align: 'center' })))
      expect(document.flow.map(node => node.id)).toEqual(['title-row', 'title-rule'])
      const row = grid(document, 'title-row')
      expect(row).toMatchObject({ columns: [{ kind: 'fr', value: 1 }, { kind: 'auto' }], columnGap: { unit: 'em', value: 0.75 }, verticalAlign: 'horizon' })
      expect(row.cells.map(cell => cell.body.map(node => node.id))).toEqual([['title'], ['header-logo']])
      expect(leaf(document, 'header-logo').align).toBe('right')
   })

   it('opens a beside row with a logo on the left, the pair aligned by the header', async () => {
      const png = await solidPngDataUrl(300, 90)
      const left = await promoted(titled(logo(png, { placement: 'beside' })))
      expect(left.flow.map(node => node.id)).toEqual(['title-row', 'title-rule'])
      const row = grid(left, 'title-row')
      expect(row.columns).toEqual([{ kind: 'auto' }, { kind: 'auto' }])
      expect(row.cells.map(cell => cell.body.map(node => node.id))).toEqual([['header-logo'], ['title']])
      for (const align of ['center', 'right'] as const) {
         const aligned = await promoted(titled(logo(png, { placement: 'beside', align })))
         const area = grid(aligned, 'title-area')
         expect(area.cells).toEqual([{ id: 'title-area-title', body: [grid(aligned, 'title-row')], align }])
      }
   })

   it('keeps a beside logo on its own row when there is no title to sit beside', async () => {
      const source = { ...titled(logo(await solidPngDataUrl(300, 90), { placement: 'beside', logoSide: 'right' })), meta: { title: ' ', fields: [] } }
      const document = await promoted(source)
      expect(document.flow.map(node => node.id)).toEqual(['header-logo', 'title-rule'])
      expect(leaf(document, 'header-logo').align).toBe('right')
   })

   it('prints the fields as the export does: a label alone, a value alone, blank fields left out', async () => {
      const fields = [
         field('one', 'above'), field('label-only', 'above', { value: ' ' }), field('hidden-label', 'above', { showLabel: false }),
         field('blank', 'above', { label: ' ', value: '' }), field('custom', 'below', { color: '#123456' }),
      ]
      const document = await promoted(titled(undefined, fields))
      expect(document.flow.map(node => node.id)).toEqual(['title-area', 'title-rule'])
      expect(leaf(document, 'fields-above').richText).toEqual([
         { text: glued(`Label one${LABEL}Value one`), color: '#6b7280' }, { text: GAP },
         { text: glued('Label label-only'), color: '#6b7280' }, { text: GAP },
         { text: glued('Value hidden-label'), color: '#6b7280' },
      ])
      expect(leaf(document, 'fields-below').richText).toEqual([{ text: glued(`Label custom${LABEL}Value custom`), color: '#123456' }])
   })

   it('glues a field that fits the line and lets a longer one break at its own spaces', async () => {
      // 43 characters of at most one em each fit the 20 mm margin text area; 44 may not.
      const fits = field('fits', 'below', { label: 'Label', value: 'x'.repeat(30) + ' ' + 'y'.repeat(5) })
      const long = field('long', 'below', { label: 'Label', value: 'x'.repeat(30) + ' ' + 'y'.repeat(6) })
      const document = await promoted(titled(undefined, [fits, long]))
      expect(leaf(document, 'fields-below').richText?.map(run => run.text)).toEqual([
         `Label${LABEL}${'x'.repeat(30)}${NBSP}yyyyy`, GAP, `Label${LABEL}${'x'.repeat(30)} yyyyyy`,
      ])
   })

   it('reports the meta field look only when a field prints', async () => {
      const bare = promoteToTypst(titled(), await optionsFor(titled())).report.dropped
      expect(bare).not.toContainEqual({ kind: 'metaFieldLook' })
      const source = titled(undefined, [field('one', 'below')])
      expect(promoteToTypst(source, await optionsFor(source)).report.dropped).toContainEqual({ kind: 'metaFieldLook' })
   })

   it('prints a lone title then the rule, and nothing at all for an empty title area', async () => {
      const document = await promoted(titled())
      expect(document.flow.map(node => node.id)).toEqual(['title', 'title-rule'])
      expect((await promoted({ ...titled(), meta: { title: '', fields: [] } })).flow).toEqual([])
   })
})

// ##########
// # MASTER #
// ##########

describe('promoteToTypst: the default master', () => {
   it('takes the paper and margins of the format', async () => {
      const source = buildRichDocumintSource()
      const { document } = promoteToTypst(source, await optionsFor(source))
      expect(document.masters).toHaveLength(1)
      const [master] = document.masters
      expect(master).toMatchObject({ id: 'master-default', name: MASTER_NAME, paper: 'a4', margins: { top: 15, right: 18, bottom: 22, left: 25 }, items: [] })
      expect(master.landscape).toBeUndefined()
      const landscape = promoteToTypst({ ...source, format: { ...source.format!, kind: 'a4-landscape' } }, await optionsFor(source))
      expect(landscape.document.masters[0].landscape).toBe(true)
   })

   it('moves the header band into one three-cell header grid and keeps the title logo out of it', async () => {
      const source = buildRichDocumintSource()
      const { document } = promoteToTypst(source, await optionsFor(source))
      const gifKey = await computeAssetKey(GIF_DATA_URL)
      const header = document.masters[0].header?.[0] as GridNode
      expect(header.id).toBe('master-default-header')
      expect(header.columns).toEqual([{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }])
      expect(header.cells.map(cell => cell.align)).toEqual(['left', 'center', 'right'])
      expect(header.cells[0].body).toEqual([
         { kind: 'block', id: 'master-default-header-left-image', type: 'image', asset: gifKey, align: 'left', imageHeight: 26 },
         { kind: 'block', id: 'master-default-header-left-text', type: 'p', richText: [{ text: 'Soci\u00e9t\u00e9' }], align: 'left' },
      ])
      expect(header.cells[1].body).toEqual([])
      expect(header.cells[2].body).toEqual([{ kind: 'pageNumber', id: 'master-default-header-right-page-number', style: 'pageOf' }])
   })

   it('keeps the footer page number and leaves the credit out', async () => {
      const source = buildRichDocumintSource()
      const { document } = promoteToTypst(source, await optionsFor(source))
      const footer = document.masters[0].footer?.[0] as GridNode
      expect(footer.cells[1].body).toEqual([{ kind: 'pageNumber', id: 'master-default-footer-center-page-number', style: 'plain' }])
      expect(footer.cells[2].body).toEqual([])
   })

   it('pages an infinite canvas as A4 portrait with no band', async () => {
      const source = infiniteSource()
      const paged = promoteToTypst(source, await optionsFor(source))
      const [master] = paged.document.masters
      expect(master).toMatchObject({ paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 } })
      expect(master.footer).toBeUndefined()
      expect(master.header).toBeUndefined()
      expect(findNode(paged.document, 'header-logo')?.ancestors).toContain('title-row')
      expect(paged.document.flow.some(node => node.kind === 'break')).toBe(false)
      expect(paged.report.dropped).toContainEqual({ kind: 'infinitePage' })
      expect(paged.report.dropped).not.toContainEqual({ kind: 'credit' })
   })

   it('gives a bare document one master and an empty flow', async () => {
      const source: DocumintSource = { meta: { title: '  ', fields: [] }, sections: [], docTheme: 'light', docAccent: '#000000' }
      const result = promoteToTypst(source, await optionsFor(source))
      expect(result.document.flow).toEqual([])
      expect(result.document.masters[0]).toEqual({ id: 'master-default', name: MASTER_NAME, paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [] })
      expect(result.report).toEqual({ dropped: [{ kind: 'infinitePage' }], pageBreakCount: 0, sectionNumbersShift: false })
   })
})

// ##########
// # REPORT #
// ##########

describe('promoteToTypst: the report', () => {
   it('lists what did not carry over and counts the page breaks', async () => {
      const source = buildRichDocumintSource()
      const { report } = promoteToTypst(source, await optionsFor(source))
      expect(report.dropped).toEqual([
         { kind: 'credit' },
         { kind: 'metaFieldLook' },
         { kind: 'containerLayout', nodeIds: ['container-narrow'] },
         { kind: 'watermark' },
         { kind: 'navigation' },
         { kind: 'tableLook' },
      ])
      expect(report.pageBreakCount).toBe(4)
      expect(report.sectionNumbersShift).toBe(true)
   })

   it('reports no numbering shift when untitled sections come last', async () => {
      const source = buildRichDocumintSource()
      const reordered = { ...source, sections: [source.sections[1], source.sections[2], source.sections[0]] }
      expect(promoteToTypst(reordered, await optionsFor(reordered)).report.sectionNumbersShift).toBe(false)
   })
})

// ###############
// # DETERMINISM #
// ###############

describe('promoteToTypst: determinism and purity', () => {
   it('gives identical output for the same input and id generator', async () => {
      const source = buildRichDocumintSource()
      const options = await optionsFor(source)
      expect(promoteToTypst(source, options)).toEqual(promoteToTypst(source, options))
      const first = promoteToTypst(source, { ...options, idFor: freshIds(sequentialIds('n')) })
      const second = promoteToTypst(source, { ...options, idFor: freshIds(sequentialIds('n')) })
      expect(JSON.stringify(first)).toBe(JSON.stringify(second))
   })

   it('leaves the source untouched', async () => {
      const source = buildRichDocumintSource()
      const snapshot = structuredClone(source)
      promoteToTypst(source, await optionsFor(source))
      expect(source).toEqual(snapshot)
   })

   it('produces a document the parser accepts with no repair', async () => {
      const source = buildRichDocumintSource()
      const { document } = promoteToTypst(source, await optionsFor(source))
      const ids = allIds(document)
      expect(new Set(ids).size).toBe(ids.length)
      const parsed = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(document))))
      expect(parsed).toEqual({ status: 'ok', document, notices: [] })
   })
})

// #########
// # MODES #
// #########

describe('promoteAsCopy', () => {
   it('makes an independent copy: fresh ids, suffixed name, the page title unchanged', async () => {
      const source = buildRichDocumintSource()
      const keys = await prepareAssetKeys(collectPromotionImageSources(source))
      const result = promoteAsCopy(source, { assetKeyFor: assetKeyLookup(keys), defaultMasterName: MASTER_NAME, generateId: sequentialIds('copy') })
      expect(result.meta.title).toBe(promotedCopyTitle(FRENCH_TITLE))
      expect(result.meta.title.endsWith(' (Typst)')).toBe(true)
      expect(title(result.document)).toMatchObject({ richText: [{ text: FRENCH_TITLE }] })
      const ids = allIds(result.document)
      expect(ids.every(id => id.startsWith('copy-'))).toBe(true)
      expect(new Set(ids).size).toBe(ids.length)
      expect(result.report.pageBreakCount).toBe(4)
   })

   it('pages an infinite source as A4 portrait', async () => {
      const source = infiniteSource()
      const keys = await prepareAssetKeys(collectPromotionImageSources(source))
      const result = promoteAsCopy(source, { assetKeyFor: assetKeyLookup(keys), defaultMasterName: MASTER_NAME, generateId: sequentialIds('copy') })
      expect(result.document.masters[0].paper).toBe('a4')
   })
})

describe('promoteForPreview', () => {
   it('keeps the source ids and pages an infinite source as A4, like the copy', async () => {
      const source = infiniteSource()
      const keys = await prepareAssetKeys(collectPromotionImageSources(source))
      const result = promoteForPreview(source, { assetKeyFor: assetKeyLookup(keys), defaultMasterName: MASTER_NAME })
      expect(result.meta.title).toBe(FRENCH_TITLE)
      expect(result.document.masters[0].paper).toBe('a4')
      expect(findNode(result.document, 'paragraph-rich')).not.toBeNull()
   })

   it('gives the same ids on every run, so repeated previews agree', async () => {
      const source = buildRichDocumintSource()
      const keys = await prepareAssetKeys(collectPromotionImageSources(source))
      const options = { assetKeyFor: assetKeyLookup(keys), defaultMasterName: MASTER_NAME }
      expect(allIds(promoteForPreview(source, options).document)).toEqual(allIds(promoteForPreview(source, options).document))
   })
})

describe('promoteToTypst: the accent', () => {
   async function accentOf(docAccent: string): Promise<string | undefined> {
      const source: DocumintSource = { meta: { title: 'Rapport', fields: [] }, sections: [], docTheme: 'light', docAccent }
      return promoteToTypst(source, await optionsFor(source)).document.styles.accent
   }

   it('takes the document\'s own along, and leaves the default unset', async () => {
      expect(await accentOf('#b3261e')).toBe('#b3261e')
      expect(await accentOf('#2dcea8')).toBeUndefined()
      expect(await accentOf('#2DCEA8')).toBeUndefined()
      expect(await accentOf('')).toBeUndefined()
   })
})
