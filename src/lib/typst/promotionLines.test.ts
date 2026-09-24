import { describe, it, expect } from 'vitest'

import { promotionLines } from './promotionLines'
import { promotionReport } from './model/promotionModes'
import { assetKeyLookup, prepareAssetKeys } from './model/assetKeys'
import { buildRichDocumintSource } from './model/fixtures'
import { collectPromotionImageSources, keepSourceIds, promoteToTypst, type DocumintSource } from './model/promote'

const FIXED_CARRIES = ['flow', 'template', 'callouts', 'atomic']

function plainSource(overrides: Partial<DocumintSource> = {}): DocumintSource {
   return {
      meta:      { title: 'Onboarding guide', fields: [] },
      sections:  [{ id: 'first', title: 'Before your first day', collapsed: false, blocks: [{ id: 'intro', type: 'p', richText: [{ text: 'Welcome.' }] }] }],
      docTheme:  'light',
      docAccent: '#0f766e',
      ...overrides,
   }
}

describe('promotionLines', () => {
   it('shows only the fixed lines on an A4 document with nothing extra, plus the footer credit', () => {
      const lines = promotionLines(promotionReport(plainSource({ format: { kind: 'a4-portrait' } })))
      expect(lines.carries).toEqual(FIXED_CARRIES)
      expect(lines.drops).toEqual(['sectionBreaks', 'credit'])
   })

   it('adds the infinite sheet line and no credit for an infinite source', () => {
      const lines = promotionLines(promotionReport(plainSource()))
      expect(lines.carries).toEqual(FIXED_CARRIES)
      expect(lines.drops).toEqual(['sectionBreaks', 'infinitePage'])
   })

   it('adds the page break and watermark lines when the document has them, in the dialog order', () => {
      const lines = promotionLines(promotionReport(buildRichDocumintSource()))
      expect(lines.carries).toEqual([...FIXED_CARRIES, 'pageBreaks'])
      // The rich source also drops its navigation and a container's layout, which have no line of their own.
      expect(lines.drops).toEqual(['sectionBreaks', 'watermark', 'credit'])
   })

   it('reads the same report as the promotion that hashes its images', async () => {
      const source = buildRichDocumintSource()
      const keys = await prepareAssetKeys(collectPromotionImageSources(source))
      const full = promoteToTypst(source, { idFor: keepSourceIds(), assetKeyFor: assetKeyLookup(keys), infinitePage: 'a4-portrait', defaultMasterName: 'Page' })
      expect(promotionReport(source)).toEqual(full.report)
   })
})
