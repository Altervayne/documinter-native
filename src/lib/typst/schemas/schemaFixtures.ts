/*
 * The invoice fixture following a schema, and small documents and versions for the compare, the merge and the update.
 */

// -- Utils Imports --
import { walkFields } from '../model/dataPath'
import { buildPressFixture } from '../model/fixtures'
import { fieldUsages } from '../model/pressFieldOperations'

// -- Type Imports --
import type { DataField, DataPath, SchemaLink, TypstDocument } from '../model/types'
import type { SchemaVersion } from './schemaVersion'

/** Every field with an id made from its path ('id:client.name'), as if it had been taken from a schema. */
export function withPathIds(fields: readonly DataField[], parentPath = ''): DataField[] {
   return fields.map(field => {
      const path = `${parentPath}${field.key}`
      const { fields: children, ...rest } = field
      const identified: DataField = { ...rest, schemaFieldId: `id:${path}` }
      return children === undefined ? identified : { ...identified, fields: withPathIds(children, `${path}.`) }
   })
}

export function linkTo(base: DataField[], version = 1): SchemaLink {
   return { id: 'invoice', name: 'Invoice', version, revision: `revision-${version}`, base }
}

/** The invoice fixture with every field taken from version 1 of a schema. */
export function buildFollowingFixture(): TypstDocument {
   const document = buildPressFixture()
   const fields = withPathIds(document.press!.fields)
   return { ...document, press: { ...document.press!, fields, schema: linkTo(fields) } }
}

/** The path of each field in field order, with its schema id. */
export function idsByPath(fields: readonly DataField[]): Record<DataPath, string | undefined> {
   const ids: Record<DataPath, string | undefined> = {}
   walkFields(fields, (field, path) => { ids[path] = field.schemaFieldId })
   return ids
}

export function pathsOf(fields: readonly DataField[]): DataPath[] {
   return Object.keys(idsByPath(fields))
}

export function usageKinds(document: TypstDocument, path: DataPath): string[] {
   return fieldUsages(document, path).map(usage => usage.kind)
}

export function versionOf(fields: DataField[], version = 2): SchemaVersion {
   return { id: 'invoice', name: 'Invoice', version, revision: `revision-${version}`, fields }
}

/** A document following version 1 of a schema whose fields it holds as they are, with these samples. */
export function following(base: DataField[], ...samples: object[]): TypstDocument {
   return {
      styles: { base: 'plain' }, masters: [], flow: [], assets: {},
      press: { fields: base, samples: samples.map((sample, index) => ({ id: `sample-${index}`, name: 'Sample', json: JSON.stringify(sample) })), schema: linkTo(base) },
   }
}

/** A text field with an id equal to its first key, so a later rename keeps it readable in a test. */
export function text(id: string, key = id, more: Partial<DataField> = {}): DataField {
   return { key, type: 'string', schemaFieldId: id, ...more }
}

export function object(id: string, ...fields: DataField[]): DataField {
   return { key: id, type: 'object', schemaFieldId: id, fields }
}

export function list(id: string, ...fields: DataField[]): DataField {
   return { key: id, type: 'array', itemType: 'object', schemaFieldId: id, fields }
}
