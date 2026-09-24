import { describe, it, expect } from 'vitest'
import { assetKeyLookup, computeAssetKey, prepareAssetKeys } from './assetKeys'
import {
   buildRichDocumintSource, FRENCH_SECTION, FRENCH_TITLE, GIF_DATA_URL, PNG_DATA_URL, PNG_KEY, sequentialIds, SVG_DATA_URL,
} from './fixtures'
import { findNode, walkDocument } from './nodeIndex'
import { parseTypstDocument } from './parse'
import { collectPromotionImageSources, freshIds, keepSourceIds, promoteToTypst } from './promote'
import type { DocumintSource, PromotionOptions } from './promote'
import { promoteAsCopy, promotedCopyTitle, upgradeLegacyTypst } from './promotionModes'
import { serializeTypstDocument } from './serialize'
import type { Block } from '../../../types'
import type { BlockNode, GridNode, TypstDocument } from './types'

const MASTER_NAME = 'Default page'

async function optionsFor(source: DocumintSource, overrides: Partial<PromotionOptions> = {}): Promise<PromotionOptions> {
   const keys = await prepareAssetKeys(collectPromotionImageSources(source))
   return { idFor: keepSourceIds(), assetKeyFor: assetKeyLookup(keys), infinitePage: 'a4-portrait', defaultMasterName: MASTER_NAME, ...overrides }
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
         'field-module', 'title', 'field-author', 'field-date', 'field-bare',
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
      expect(document.flow[1]).toEqual({ kind: 'title', id: 'title', text: FRENCH_TITLE })
      expect(leaf(document, 'section-presentation')).toEqual({ kind: 'block', id: 'section-presentation', type: 'h2', richText: [{ text: FRENCH_SECTION }] })
      expect(findNode(document, 'section-untitled')).toBeNull()
      expect(meta).toEqual({ title: FRENCH_TITLE, fields: [] })
      expect(document.styles).toEqual({ base: 'documint', headingNumbering: 'documint-sections' })
      expect(document.version).toBe(1)
   })

   it('turns meta fields into colored paragraphs with a bold label', async () => {
      const source = buildRichDocumintSource()
      const { document } = promoteToTypst(source, await optionsFor(source))
      expect(leaf(document, 'field-module').richText).toEqual([{ text: 'Module:', bold: true, color: '#2dcea8' }, { text: ' Finances', color: '#2dcea8' }])
      expect(leaf(document, 'field-author').richText).toEqual([{ text: 'Auteur:', bold: true, color: '#b91c1c' }, { text: ' Ren\u00e9e', color: '#b91c1c' }])
      expect(leaf(document, 'field-date').richText?.[0].color).toBe('#6b7280')
      expect(leaf(document, 'field-bare').richText).toEqual([{ text: 'Valeur seule', color: '#6b7280' }])
      expect(findNode(document, 'field-empty')).toBeNull()
      const dark = promoteToTypst({ ...source, docTheme: 'dark' }, await optionsFor(source)).document
      expect(leaf(dark, 'field-date').richText?.[0].color).toBe('#8b949e')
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

   it('moves the header band and the logo into one three-cell header grid', async () => {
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
      expect(header.cells[2].body).toEqual([
         { kind: 'block', id: 'header-logo', type: 'image', asset: PNG_KEY, align: 'right', imageHeight: 48 },
         { kind: 'pageNumber', id: 'master-default-header-right-page-number', style: 'pageOf' },
      ])
   })

   it('keeps the footer page number and leaves the credit out', async () => {
      const source = buildRichDocumintSource()
      const { document } = promoteToTypst(source, await optionsFor(source))
      const footer = document.masters[0].footer?.[0] as GridNode
      expect(footer.cells[1].body).toEqual([{ kind: 'pageNumber', id: 'master-default-footer-center-page-number', style: 'plain' }])
      expect(footer.cells[2].body).toEqual([])
   })

   it('pages an infinite canvas as A4 portrait with no band, or as one growing page on request', async () => {
      const source = infiniteSource()
      const paged = promoteToTypst(source, await optionsFor(source))
      const [master] = paged.document.masters
      expect(master).toMatchObject({ paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 } })
      expect(master.footer).toBeUndefined()
      expect((master.header?.[0] as GridNode).cells[2].body.map(node => node.id)).toEqual(['header-logo'])
      expect(paged.document.flow.some(node => node.kind === 'break')).toBe(false)
      expect(paged.report.dropped).toContainEqual({ kind: 'infinitePage' })
      expect(paged.report.dropped).not.toContainEqual({ kind: 'credit' })
      const auto = promoteToTypst(source, await optionsFor(source, { infinitePage: 'auto' }))
      expect(auto.document.masters[0].paper).toBe('auto')
      expect(auto.report.dropped).not.toContainEqual({ kind: 'infinitePage' })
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
         { kind: 'containerLayout', nodeIds: ['container-narrow'] },
         { kind: 'watermark' },
         { kind: 'navigation' },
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
      expect(result.document.flow.find(node => node.kind === 'title')).toMatchObject({ text: FRENCH_TITLE })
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

describe('upgradeLegacyTypst', () => {
   it('keeps the stored ids and an infinite page, and names no copy', async () => {
      const source = infiniteSource()
      const keys = await prepareAssetKeys(collectPromotionImageSources(source))
      const result = upgradeLegacyTypst(source, { assetKeyFor: assetKeyLookup(keys), defaultMasterName: MASTER_NAME, generateId: sequentialIds('repair') })
      expect(result.meta.title).toBe(FRENCH_TITLE)
      expect(result.document.masters[0].paper).toBe('auto')
      expect(findNode(result.document, 'paragraph-rich')).not.toBeNull()
      expect(result.notices).toEqual([])
   })

   it('replaces ids the stored document duplicated', async () => {
      const source = buildRichDocumintSource()
      const twin: Block = { id: 'intro', type: 'p', richText: [{ text: 'Twin' }] }
      const duplicated = { ...source, sections: [...source.sections, { id: 'section-extra', title: 'Extra', collapsed: false, blocks: [twin] }] }
      const keys = await prepareAssetKeys(collectPromotionImageSources(duplicated))
      const result = upgradeLegacyTypst(duplicated, { assetKeyFor: assetKeyLookup(keys), defaultMasterName: MASTER_NAME, generateId: sequentialIds('repair') })
      expect(result.notices).toEqual([{ kind: 'duplicateIdReplaced', id: 'intro', replacement: 'repair-1' }])
      expect(result.document.flow.at(-1)).toMatchObject({ id: 'repair-1', richText: [{ text: 'Twin' }] })
   })
})
