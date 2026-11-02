import { describe, expect, it } from 'vitest'

import { emitTypstDocument, previewEmitOptions, projectEmitOptions, typstDocumentSource } from './emitDocument'
import { TEST_ENVELOPE } from './emitTestDocuments'
import { buildTypstFolder, typstFolderContents } from './exportFolder'
import { buildPressFixture, buildTypstFixture } from './model/fixtures'
import { buildInvoiceDocument } from './pressGate/invoiceDocument'
import type { GuideCategory, PageGuide, TypstDocument } from './model/types'

// Guides are editor-only: a document with guides on its page templates, in categories hidden, locked or not, in
// percent, with their own colors, emits exactly what it emits without them, for the preview, the PDF, the Single .typ
// and the Folder export.

const GUIDES: PageGuide[] = [
   { id: 'totals', axis: 'vertical', at: { unit: 'mm', value: 115 }, category: 'columns' },
   { id: 'terms', axis: 'horizontal', at: { unit: 'pt', value: 459.2 }, color: '#0e7490' },
   { id: 'past-the-paper', axis: 'vertical', at: { unit: 'mm', value: 400 }, category: 'letter', color: '#000000' },
   { id: 'middle', axis: 'horizontal', at: { unit: 'percent', value: 50 } },
]

const CATEGORIES: GuideCategory[] = [
   { id: 'columns', name: 'Columns', color: '#be185d', hidden: true },
   { id: 'letter', name: 'Letter head', color: '#c2410c', locked: true },
]

function withGuides(document: TypstDocument): TypstDocument {
   return {
      ...document,
      masters:             document.masters.map(master => ({ ...master, guides: GUIDES })),
      guideCategories:     CATEGORIES,
      uncategorizedGuides: { color: '#4d7c0f', locked: true },
   }
}

const DOCUMENTS: [string, () => TypstDocument][] = [
   ['the model fixture', buildTypstFixture],
   ['the Press fixture', buildPressFixture],
   ['the invoice', () => buildInvoiceDocument('fr')],
]

const assetPath = (): string | null => null

describe('a document with guides emits what it emits without them', () => {
   it.each(DOCUMENTS)('%s: preview, PDF and Single .typ', (_name, build) => {
      const plain = build()
      const guided = withGuides(build())
      expect(guided.masters[0].guides).toHaveLength(4)
      expect(emitTypstDocument(guided, TEST_ENVELOPE, previewEmitOptions(assetPath))).toEqual(emitTypstDocument(plain, TEST_ENVELOPE, previewEmitOptions(assetPath)))
      expect(emitTypstDocument(guided, TEST_ENVELOPE, projectEmitOptions(assetPath))).toEqual(emitTypstDocument(plain, TEST_ENVELOPE, projectEmitOptions(assetPath)))
      expect(typstDocumentSource(guided, TEST_ENVELOPE)).toBe(typstDocumentSource(plain, TEST_ENVELOPE))
      expect(typstDocumentSource(guided, TEST_ENVELOPE, undefined, false)).toBe(typstDocumentSource(plain, TEST_ENVELOPE, undefined, false))
   })

   it.each(DOCUMENTS)('%s: the Folder export', async (_name, build) => {
      const plain = await buildTypstFolder(build(), TEST_ENVELOPE)
      const guided = await buildTypstFolder(withGuides(build()), TEST_ENVELOPE)
      expect(guided).toEqual(plain)
      expect(typstFolderContents('doc', guided)).toEqual(typstFolderContents('doc', plain))
   })
})
