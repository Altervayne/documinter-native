import { describe, it, expect } from 'vitest'

import richMint from './fixtures/documint-rich.mint?raw'
import minimalMint from './fixtures/documint-minimal.mint?raw'
import standaloneMint from './fixtures/documint-standalone.mint?raw'
import documintTin from './fixtures/documint-only.tin.json?raw'

import { buildMintFile, mintBodyFromState, parseMint, readMint, serializeMint, serializeStandaloneMint } from './mintFile'
import { serializeTin, parseTin, tinSchemaVersionFor, TIN_SCHEMA_VERSION, TIN_SCHEMA_VERSION_TYPST, type TinFile } from '../tinFile'
import { toTinDocument } from '../tinMapping'
import { buildFixtureDocument } from '../../test/fixtures'
import { buildTypstFixture, PNG_DATA_URL, PNG_KEY } from '../typst/model/fixtures'
import { removeNodes } from '../typst/model/operations'
import type { BinderDocumentRecord, DocMeta } from '../../types'
import type { TypstDocument } from '../typst/model/types'

// ###########
// # HELPERS #
// ###########

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgAB4iG8MwAAAABJRU5ErkJggg=='

const GOLDEN: Record<string, string> = {
   'documint-rich.mint':       richMint,
   'documint-minimal.mint':    minimalMint,
   'documint-standalone.mint': standaloneMint,
   'documint-only.tin.json':   documintTin,
}

function golden(name: string): string {
   return GOLDEN[name]
}

// The golden fixtures were written by the serializers before Typst documents had their own content; these
// inputs rebuild the same documents, so a byte difference is a change to a shipped Documint file.
function richDocumintInputs() {
   const fixture = buildFixtureDocument()
   const meta: DocMeta = { title: 'Guide de terrain été', fields: [{ id: 'f1', label: 'Auteur', value: 'Renée', position: 'below', color: 'accent' }] }
   const presentation = { watermark: { src: PIXEL, opacity: 0.2, fit: 'cover' as const, tile: false, position: 'center' as const, rotation: 0, tileSize: 200, spacingX: 0, spacingY: 0, aspectRatio: 1, offsetX: 0, offsetY: 0 } }
   const format = {
      kind: 'a4-portrait' as const,
      margins: { top: 15, right: 18, bottom: 22, left: 25 },
      pages: [{ id: 'p1', after: { sectionId: fixture.sections[0].id, blockId: fixture.sections[0].blocks[0].id } }],
   }
   return { meta, sections: fixture.sections, presentation, format }
}

const TYPST_META: DocMeta = { title: 'Rapport', fields: [] }

// ##########################
// # DOCUMINT BYTE IDENTITY #
// ##########################

describe('Documint .mint bytes are unchanged', () => {
   it('writes a rich binder file byte for byte as before', () => {
      const { meta, sections, presentation, format } = richDocumintInputs()
      const text = serializeMint(buildMintFile({
         id: 'doc-rich', kind: 'documint', meta, sections, docTheme: 'dark', docAccent: '#abcdef', presentation, format,
         createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z', lastOpenedAt: '2026-01-03T00:00:00.000Z',
      }))
      expect(text).toBe(golden('documint-rich.mint'))
   })

   it('writes a minimal binder file byte for byte as before, default format left out', () => {
      const text = serializeMint(buildMintFile({
         id: 'doc-min', kind: 'documint', meta: { title: 'Plain', fields: [] },
         sections: [{ id: 's1', title: 'Alpha', collapsed: false, blocks: [{ id: 'b1', type: 'p', richText: [{ text: 'hello' }] }] }],
         docTheme: 'light', docAccent: '#2dcea8', format: { kind: 'infinite' },
         createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      }))
      expect(text).toBe(golden('documint-minimal.mint'))
   })

   it('writes the standalone download byte for byte as before', () => {
      const { meta, sections, presentation, format } = richDocumintInputs()
      const text = serializeStandaloneMint({ kind: 'documint', meta, sections, docTheme: 'dark', docAccent: '#abcdef', presentation, format })
      expect(text).toBe(golden('documint-standalone.mint'))
   })

   it('re-saves a parsed file to the same bytes', () => {
      const original = golden('documint-minimal.mint')
      const parsed = parseMint(original)
      if (!parsed || parsed.loaded.kind !== 'documint') throw new Error('expected a Documint document')
      const resaved = serializeMint(buildMintFile({
         ...parsed.loaded,
         id: parsed.id ?? '', createdAt: parsed.createdAt ?? '', updatedAt: parsed.updatedAt ?? '', lastOpenedAt: parsed.lastOpenedAt ?? undefined,
      }))
      expect(resaved).toBe(original)
   })

   it('writes a Documint-only Tin byte for byte as before, still version 1', () => {
      const tin: TinFile = {
         documinterTin: true, schemaVersion: 1, exportedAt: '2026-02-02T00:00:00.000Z', templates: [],
         folders: [{ id: 'Drafts', name: 'Drafts', parentId: '0', sortOrder: 0, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }],
         documents: [{
            id: 'doc-min', kind: 'documint', meta: { title: 'Plain', fields: [] }, folderId: 'Drafts', sortOrder: 0,
            createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', docTheme: 'light', docAccent: '#2dcea8',
            sections: [{ id: 's1', title: 'Alpha', collapsed: false, blocks: [{ id: 'b1', type: 'p', richText: [{ text: 'hello' }] }] }],
         }],
      }
      expect(tinSchemaVersionFor(tin.documents)).toBe(TIN_SCHEMA_VERSION)
      expect(serializeTin(tin)).toBe(golden('documint-only.tin.json'))
   })
})

// ######################
// # TYPST .mint SHAPE  #
// ######################

describe('Typst .mint', () => {
   function typstFile(typst: TypstDocument = buildTypstFixture()) {
      return buildMintFile({
         id: 'doc-typst', kind: 'typst', meta: TYPST_META, typst, docTheme: 'dark', docAccent: '#123456',
         createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z',
      })
   }

   it('writes the payload where sections sit, then the kind, and never sections, format or presentation', () => {
      const raw = JSON.parse(serializeMint(typstFile())) as Record<string, unknown>
      expect(Object.keys(raw)).toEqual(['id', 'meta', 'typst', 'docTheme', 'docAccent', 'kind', 'createdAt', 'updatedAt', 'schemaVersion'])
      expect(raw.kind).toBe('typst')
   })

   it('round-trips through serialize -> parse, assets and all', () => {
      const typst = buildTypstFixture()
      const parsed = parseMint(serializeMint(typstFile(typst)))
      if (!parsed || parsed.loaded.kind !== 'typst') throw new Error('expected a Typst document')
      expect(parsed.loaded.typst).toEqual(typst)
      expect(parsed.loaded.meta).toEqual(TYPST_META)
      expect(parsed.loaded.docTheme).toBe('dark')
      expect(parsed.id).toBe('doc-typst')
   })

   it('saves the same document to the same bytes twice', () => {
      expect(serializeMint(typstFile())).toBe(serializeMint(typstFile()))
   })

   it('drops the bytes of an image no node names any more', () => {
      const withoutImage = removeNodes(buildTypstFixture(), ['cell-image']).document
      expect(Object.keys(withoutImage.assets)).toEqual([PNG_KEY])
      const text = serializeMint(typstFile(withoutImage))
      expect(text).not.toContain(PNG_KEY)
      expect(text).not.toContain(PNG_DATA_URL)
   })

   it('builds the body from a save state without any Documint chrome', () => {
      const body = mintBodyFromState({ kind: 'typst', meta: TYPST_META, typst: buildTypstFixture() }, { docTheme: 'light', docAccent: '#2dcea8', format: { kind: 'a4-portrait' } })
      expect('format' in body).toBe(false)
      expect('presentation' in body).toBe(false)
   })
})

// ###################################
// # FILES THIS BUILD DOES NOT OPEN #
// ###################################

describe('a Typst file that is not a v1 payload does not open', () => {
   const envelope = { id: 'x', meta: TYPST_META, docTheme: 'light', docAccent: '#2dcea8', kind: 'typst', createdAt: '', updatedAt: '', schemaVersion: 4 }

   it('refuses a pre-release file (sections under kind typst), and the binder scan skips it', () => {
      const text = JSON.stringify({ ...envelope, sections: [{ id: 's', title: 'S', collapsed: false, blocks: [] }] })
      expect(readMint(text)).toEqual({ status: 'refused', reason: 'typst-prerelease' })
      expect(parseMint(text)).toBeNull()
   })

   it('refuses a payload from a newer build', () => {
      const text = JSON.stringify({ ...envelope, typst: { ...buildTypstFixture(), version: 2 } })
      expect(readMint(text)).toEqual({ status: 'refused', reason: 'typst-newer' })
   })

   it('refuses a broken payload, and a file holding both a payload and sections', () => {
      expect(readMint(JSON.stringify({ ...envelope, typst: { version: 1 } }))).toEqual({ status: 'refused', reason: 'typst-malformed' })
      expect(readMint(JSON.stringify({ ...envelope, typst: buildTypstFixture(), sections: [] }))).toEqual({ status: 'refused', reason: 'typst-malformed' })
   })

   it('reads anything else as not a document', () => {
      expect(readMint('{ nope')).toEqual({ status: 'refused', reason: 'not-a-document' })
      expect(readMint(JSON.stringify({ meta: TYPST_META }))).toEqual({ status: 'refused', reason: 'not-a-document' })
   })
})

// #######
// # TIN #
// #######

describe('Tin with a Typst document', () => {
   const record = {
      id: 'doc-typst', folderId: '0', sortOrder: 2, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z',
   } as BinderDocumentRecord

   it('is written as version 2 and round-trips the payload', () => {
      const typst = buildTypstFixture()
      const document = toTinDocument(record, { kind: 'typst', meta: TYPST_META, typst, docTheme: 'light', docAccent: '#2dcea8', updatedAt: '' })
      expect('sections' in document).toBe(false)
      const tin: TinFile = {
         documinterTin: true, schemaVersion: tinSchemaVersionFor([document]), exportedAt: '2026-02-02T00:00:00.000Z',
         templates: [], folders: [], documents: [document],
      }
      expect(tin.schemaVersion).toBe(TIN_SCHEMA_VERSION_TYPST)
      const parsed = parseTin(serializeTin(tin))
      const imported = parsed?.documents[0]
      if (imported?.kind !== 'typst') throw new Error('expected a Typst document')
      expect(imported.typst).toEqual(typst)
      expect(imported.sortOrder).toBe(2)
   })

   it('leaves out a pre-release Typst document instead of importing it', () => {
      const text = JSON.stringify({
         documinterTin: true, schemaVersion: 1, exportedAt: '', templates: [], folders: [],
         documents: [
            { id: 'old', kind: 'typst', meta: TYPST_META, folderId: '0', sortOrder: 0, createdAt: '', updatedAt: '', docTheme: 'light', docAccent: '#2dcea8', sections: [] },
            { id: 'plain', meta: TYPST_META, folderId: '0', sortOrder: 1, createdAt: '', updatedAt: '', docTheme: 'light', docAccent: '#2dcea8', sections: [] },
         ],
      })
      expect(parseTin(text)?.documents.map(document => document.id)).toEqual(['plain'])
   })

   it('refuses a Tin from a newer build', () => {
      expect(parseTin(JSON.stringify({ documinterTin: true, schemaVersion: 3, exportedAt: '', templates: [], folders: [], documents: [] }))).toBeNull()
   })
})
