/*
 * The `.tin` format: a gzip-compressed UTF-8 JSON manifest capturing a full binder (or one folder
 * subtree) as one portable file: user templates, schemas, every folder (flat, tree rebuilt from parentId), and
 * every self-contained document (images are already inline base64, so no side asset bundle). This is
 * the PURE format layer (manifest shape, marker + version envelope, gzip helpers); the collect / import
 * glue lives in binderBackup.ts.
 */

// -- Lib Imports --
import { slugify } from './text'
import { saveBinaryFile } from './platform/fileTransfer'
import { readStoredSchema } from './filesystem/schemaFile'
import { followedSchema } from './tinSchemas'

// -- Model Imports --
import { parseTypstDocument } from './typst/model/parse'
import { readTypstTemplateBody } from './typst/templateLibrary/typstTemplate'

// -- Type Imports --
import type { DocMeta, DocumentChrome } from '../types'
import type { ImportedTemplate } from './libraryTemplate'
import type { SchemaRecord } from './schemaRecord'

// #########
// # TYPES #
// #########

/** The on-disk format version of a Tin holding Documint documents only. */
export const TIN_SCHEMA_VERSION = 1

/** The version of a Tin holding at least one Typst document or Typst template. A build that knows only version 1
 *  refuses such a Tin instead of importing what it cannot read; a Documint-only Tin keeps version 1, unchanged. */
export const TIN_SCHEMA_VERSION_TYPST = 2

/** The version of a Tin holding a schema, or a document or template that follows one: a build that knows only version 2
 *  would leave such a document out without a word. Any other Tin keeps the version it had.
 *  A file whose schemaVersion is higher than this is refused rather than mis-parsed. */
export const TIN_SCHEMA_VERSION_SCHEMAS = 3

/** A user template inside a Tin: its display name plus the Documint chrome, or `kind: 'typst'` and the Typst
 *  template body. No id / timestamps, those are per-install and re-minted on import (like the single-template
 *  `.template` file). */
export type TinTemplate = ImportedTemplate & { skippedRevision?: string }

/** A folder inside a Tin: the BinderFolderRecord fields, flat. The tree is rebuilt from parentId
 *  on import ('0' = the root sentinel, which is never itself a record). */
export interface TinFolder {
   id:        string
   name:      string
   parentId:  string
   sortOrder: number
   createdAt: string
   updatedAt: string
}

/** A document inside a Tin: its binder placement (folderId / sortOrder / timestamps) plus the full
 *  self-contained body, by kind. Every image is already inside the body (inline base64 in Documint
 *  `sections` / `presentation`, the asset table of a Typst payload), so a document needs no separate asset
 *  payload. `skippedRevision` is the version of its schema it is not to be told about again, on a template too. */
export type TinDocument = DocumentChrome & {
   id:        string
   meta:      DocMeta
   folderId:  string
   sortOrder: number
   createdAt: string
   updatedAt: string
   docTheme:  'light' | 'dark'
   docAccent: string
   skippedRevision?: string
}

/** The whole manifest, before gzip. `templates` is empty for a folder-subtree export (a subtree
 *  Tin carries structure + documents, never the app-wide templates). `schemas` is absent when there are none: a
 *  subtree Tin holds those its documents follow. */
export interface TinFile {
   documinterTin: true
   schemaVersion: number
   exportedAt:    string
   templates:     TinTemplate[]
   folders:       TinFolder[]
   documents:     TinDocument[]
   schemas?:      SchemaRecord[]
}

// #####################
// # SERIALIZE / PARSE #
// #####################

/** Serialize a manifest to compact JSON. No pretty-print: gzip handles the size, and a Tin is
 *  never hand-read. */
export function serializeTin(tin: TinFile): string {
   return JSON.stringify(tin)
}

/** The schemaVersion a Tin holding these documents, templates and schemas is written with. */
export function tinSchemaVersionFor(documents: readonly TinDocument[], templates: readonly TinTemplate[] = [], schemas: readonly SchemaRecord[] = []): number {
   if (schemas.length > 0 || [...documents, ...templates].some(item => followedSchema(item) !== null)) return TIN_SCHEMA_VERSION_SCHEMAS
   const holdsTypst = documents.some(document => document.kind === 'typst') || templates.some(template => 'kind' in template)
   return holdsTypst ? TIN_SCHEMA_VERSION_TYPST : TIN_SCHEMA_VERSION
}

/** One manifest document, read: a Documint body kept for the import's own healing, a Typst payload read
 *  strictly. Null for a document this build cannot open (a pre-release, newer or broken Typst payload, a
 *  Documint body with no sections), which the import leaves out. */
function readTinDocument(raw: Record<string, unknown>): TinDocument | null {
   if (raw.kind !== 'typst') {
      if (!Array.isArray(raw.sections)) return null
      // Fill an absent kind (a Tin written before the field) with the block-document default.
      return { ...(raw as TinDocument), kind: 'documint' } as TinDocument
   }
   if ('sections' in raw) return null
   const parsed = parseTypstDocument(raw.typst)
   if (parsed.status !== 'ok') return null
   const { skippedRevision: _skipped, ...rest } = raw
   return { ...(rest as TinDocument), kind: 'typst', typst: parsed.document, ...readSkippedRevision(raw) } as TinDocument
}

function readSkippedRevision(raw: Record<string, unknown>): { skippedRevision?: string } {
   return typeof raw.skippedRevision === 'string' && raw.skippedRevision !== '' ? { skippedRevision: raw.skippedRevision } : {}
}

/** One manifest template: a Documint one as it is (the import re-captures it), a Typst one read strictly. Null
 *  for a Typst template this build cannot open, which the import leaves out. */
function readTinTemplate(raw: Record<string, unknown>): TinTemplate | null {
   if (raw.kind === undefined) return raw as unknown as TinTemplate
   const body = readTypstTemplateBody(raw)
   if (body === null) return null
   return { name: typeof raw.name === 'string' ? raw.name : '', kind: 'typst', ...body, ...readSkippedRevision(raw) }
}

/** The manifest's schemas, one per id. One this build cannot read is left out, like such a document. */
function readTinSchemas(raw: readonly unknown[]): SchemaRecord[] {
   const byId = new Map<string, SchemaRecord>()
   for (const entry of raw) {
      const read = readStoredSchema(entry)
      if (read.status === 'ok' && !byId.has(read.schema.id)) byId.set(read.schema.id, read.schema)
   }
   return [...byId.values()]
}

/**
 * Parse a manifest string, or null if it is not a valid Tin (never throws). Rejects non-JSON, a missing
 * `documinterTin` marker, a schemaVersion above what this build knows, and a non-array templates /
 * folders / documents / schemas. A document or a Typst template this build cannot open is left out; per-record healing of
 * the rest happens later on import.
 */
export function parseTin(text: string): TinFile | null {
   try {
      const raw = JSON.parse(text) as Partial<TinFile>
      if (raw.documinterTin !== true) return null
      if (typeof raw.schemaVersion !== 'number' || !Number.isFinite(raw.schemaVersion)) return null
      if (raw.schemaVersion > TIN_SCHEMA_VERSION_SCHEMAS) return null
      if (!Array.isArray(raw.templates) || !Array.isArray(raw.folders) || !Array.isArray(raw.documents)) return null
      if (raw.schemas !== undefined && !Array.isArray(raw.schemas)) return null
      const documents = (raw.documents as unknown[])
         .filter((document): document is Record<string, unknown> => document !== null && typeof document === 'object')
         .map(readTinDocument)
         .filter((document): document is TinDocument => document !== null)
      const templates = (raw.templates as unknown[])
         .filter((template): template is Record<string, unknown> => template !== null && typeof template === 'object')
         .map(readTinTemplate)
         .filter((template): template is TinTemplate => template !== null)
      const manifest = { ...(raw as TinFile), templates, documents }
      return raw.schemas === undefined ? manifest : { ...manifest, schemas: readTinSchemas(raw.schemas) }
   } catch {
      // Text that is not a Tin reads as none; the caller says so.
      return null
   }
}

// ###############
// # COMPRESSION #
// ###############
// Native gzip via the Web Streams CompressionStream / DecompressionStream globals (present in the Node
// test runner and every browser the PWA targets). A corrupt gzip stream rejects the returned promise,
// so the caller catches it rather than a partial result leaking through.

/** Gzip a UTF-8 string to its compressed bytes. */
export async function gzipString(text: string): Promise<Uint8Array> {
   const source     = new Blob([text]).stream()
   const compressed = source.pipeThrough(new CompressionStream('gzip'))
   const collected  = await new Response(compressed).arrayBuffer()
   return new Uint8Array(collected)
}

/** Gunzip compressed bytes back to a UTF-8 string. Rejects on a genuinely corrupt gzip stream
 *  (the caller catches and reports it), never on valid input. */
export async function gunzipToString(data: ArrayBuffer | Uint8Array): Promise<string> {
   // Copy into a fresh ArrayBuffer-backed view: an incoming Uint8Array may sit on a SharedArrayBuffer,
   // which BlobPart rejects, and the copy is negligible next to the decompression itself.
   const view     = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array(data)
   const source   = new Blob([view]).stream()
   const inflated = source.pipeThrough(new DecompressionStream('gzip'))
   const collected = await new Response(inflated).arrayBuffer()
   return new TextDecoder().decode(collected)
}

// ############
// # DOWNLOAD #
// ############

/** The download filename for a Tin: a slug + the export date, `.tin`. Whole-binder exports pass
 *  'documinter-binder', a folder subtree passes the folder name. The date comes from the manifest's
 *  own exportedAt so the file is stamped with the moment it was collected. */
export function tinDownloadName(baseName: string, exportedAt: string): string {
   const date = exportedAt.slice(0, 10)   // the YYYY-MM-DD head of the ISO 8601 timestamp
   return `${slugify(baseName)}-${date}.tin`
}

/** Serialize + gzip a manifest and save it. Scratch tabs never saved to the binder are not stored
 *  records, so they are never in a Tin: save open documents first to include them. */
export async function downloadTin(tin: TinFile, fileName: string): Promise<void> {
   const bytes = await gzipString(serializeTin(tin))
   await saveBinaryFile({
      suggestedName: fileName,
      bytes,
      filters:       [{ name: 'Documinter Tin', extensions: ['tin'] }],
   })
}
