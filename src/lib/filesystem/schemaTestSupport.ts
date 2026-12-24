/*
 * Schemas and documents for the tests of the schema store, the index and the Tin.
 */

// -- Utils Imports --
import { newSchemaRecord } from '../schemaRecord'
import { PNG_DATA_URL, PNG_KEY, buildPressFixture } from '../typst/model/fixtures'
import { linkTo, withPathIds } from '../typst/schemas/schemaFixtures'
import { buildMintFile, serializeMint } from './mintFile'

// -- Type Imports --
import type { SchemaRecord } from '../schemaRecord'
import type { TypstDocument } from '../typst/model/types'

export const TIMESTAMP = '2026-01-01T00:00:00.000Z'

/** A saved schema with samples, a sample image, placed and folded cards; its fields are the invoice fixture's. */
export function invoiceSchema(changes: Partial<SchemaRecord> = {}): SchemaRecord {
   const press = buildPressFixture().press!
   const fields = withPathIds(press.fields)
   return {
      ...newSchemaRecord('invoice', 'Invoice', TIMESTAMP),
      version: 2, revision: 'revision-2', savedOn: TIMESTAMP,
      published:    fields,
      draft:        fields,
      samples:      [...press.samples, { id: 'logo', name: 'With a logo', json: '{ "logo": "samples/logo.png" }' }],
      activeSample: 'short',
      images:       [{ path: 'samples/logo.png', asset: PNG_KEY }],
      assets:       { [PNG_KEY]: { src: PNG_DATA_URL, widthPx: 1, heightPx: 1 } },
      cards:        { root: { x: 0, y: 12.5 }, 'id:client': { x: 320, y: -40 } },
      placed:       ['id:client'],
      folded:       ['id:items'],
      view:         'written',
      ...changes,
   }
}

/** The invoice document following `schema` as it was at `version`. */
export function followingDocument(schema: SchemaRecord, version: number, revision = `revision-${version}`): TypstDocument {
   const document = buildPressFixture()
   return {
      ...document,
      press: { ...document.press!, fields: withPathIds(document.press!.fields), schema: { ...linkTo(schema.published, version), id: schema.id, revision } },
   }
}

export function documentFile(id: string, title: string, typst: TypstDocument): string {
   return serializeMint(buildMintFile({
      id, kind: 'typst', meta: { title, fields: [] }, typst, docTheme: 'light', docAccent: '#2dcea8', createdAt: TIMESTAMP, updatedAt: TIMESTAMP,
   }))
}
