/*
 * What the line above the fields says of the schema a document follows: that it has a newer version, or the version last
 * taken with a skipped version or the document's own differences. Behind is decided by revision, never by number.
 */

// -- Utils Imports --
import { schemaDifferences } from './schemaDifferences'

// -- Type Imports --
import type { SchemaRecord } from '../../schemaRecord'
import type { SchemaDifference } from './schemaDifferences'
import type { TypstDocument } from '../model/types'

export type SchemaLineState =
   | { kind: 'newer' }
   | { kind: 'skipped'; version: number }
   | { kind: 'current'; differences: SchemaDifference[] }

/** Null when the document follows nothing, or another schema than `record`. `tabSkip` is the revision skipped in a tab
 *  whose document has no id in the schema's own list yet. */
export function schemaLineState(document: TypstDocument, record: SchemaRecord, documentId: string | null, tabSkip?: string): SchemaLineState | null {
   const link = document.press?.schema
   if (link === undefined || link.id !== record.id) return null
   if (record.revision === null || record.revision === link.revision) return { kind: 'current', differences: schemaDifferences(document) }
   const isSkipped = tabSkip === record.revision || (documentId !== null && record.skipped[documentId] === record.revision)
   return isSkipped ? { kind: 'skipped', version: record.version } : { kind: 'newer' }
}
