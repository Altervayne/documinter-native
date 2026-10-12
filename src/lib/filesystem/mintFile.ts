/**
 * mintFile.ts, the on-disk `.mint` document envelope: serialize + parse + construct.
 *
 * A `.mint` file is the full-fidelity document JSON (the same body the standalone `.mint` download
 * carries) PLUS the native identity + timestamps: a top-level `id` (the stable document UUID that rides
 * INSIDE the file so it survives an Explorer move/rename) and the createdAt / updatedAt / lastOpenedAt /
 * schemaVersion fields the index mirrors. Self-contained: images are kept inline, never stripped, which
 * is the whole portability promise (drop one file on another machine and it just works).
 *
 * The body depends on the kind. A Documint file carries `sections` (plus optional presentation / format)
 * and never a `kind`, so it stays byte-identical to files written before Typst documents existed. A Typst
 * file carries its payload under `typst` in the same place, `kind: 'typst'`, and never `sections`,
 * `presentation` or `format`: an older build rejects a file without `sections` instead of opening it empty
 * and saving over it. A Typst file in any other shape (a pre-release `sections` body, a newer payload, a
 * malformed one) is refused with its reason, never opened and never rewritten.
 *
 * This is the SINGLE source of truth for turning a document into on-disk bytes and back. It is pure: no
 * plugin-fs, no async. Documint migration goes through assembleLoadedDocument (documentRecord.ts), so a
 * `.mint` and a legacy `.documinter.json` run the identical read pipeline; the Typst payload goes through
 * its own strict reader. The filesystem backend owns the actual file I/O and calls into here.
 */

import { assembleLoadedDocument, RECORD_SCHEMA_VERSION, type DocPresentation, type LoadedDocument } from '../documentRecord'
import { migrateMeta } from '../documentMigration'
import { DEFAULT_DOC_ACCENT } from '../documentTemplate'
import { isDefaultFormat } from '../format'
import { readStoredTypstContent, typstMintContent } from '../typst/model/serialize'
import type { DocMeta, DocState, DocumentChrome } from '../../types'

/** The document body as both the binder `.mint` and the standalone download write it. */
export type MintBody = DocumentChrome & {
   meta:      DocMeta
   docTheme:  'light' | 'dark'
   docAccent: string
}

/** The `.mint` envelope in memory: the body plus the native identity + lifecycle fields. lastOpenedAt is
 *  optional so a never-opened document stays byte-clean once serialized. */
export type MintFile = MintBody & {
   id:            string
   createdAt:     string             // ISO 8601, set once at first save
   updatedAt:     string             // ISO 8601, rewritten on every save
   lastOpenedAt?: string             // ISO 8601, absent until first open
   schemaVersion: number
}

/**
 * The result of parsing on-disk bytes. `loaded` is the editable document (migrated, for Documint). The
 * identity + timestamp fields come back null when absent, which is the normal case for a legacy
 * `.documinter.json` or a standalone download: the scanner then mints a fresh id and stamps timestamps.
 * schemaVersion is the file's own.
 */
export interface ParsedMint {
   id:            string | null
   loaded:        LoadedDocument
   createdAt:     string | null
   updatedAt:     string | null
   lastOpenedAt:  string | null
   schemaVersion: number | null
}

/** Why a file did not open. `not-a-document`: not Documinter JSON at all. The Typst reasons name a Typst
 *  file this build must not open: a pre-release shape, a payload from a newer build, a broken payload. */
export type MintRefusal = 'not-a-document' | 'typst-prerelease' | 'typst-newer' | 'typst-malformed'

export type MintRead =
   | { status: 'ok'; parsed: ParsedMint }
   | { status: 'refused'; reason: MintRefusal }

/** The identity + state fields a caller assembles a MintFile from. schemaVersion defaults to
 *  RECORD_SCHEMA_VERSION so the backend never hand-picks it. */
export type BuildMintFileParams = MintBody & {
   id:            string
   createdAt:     string
   updatedAt:     string
   lastOpenedAt?: string
   schemaVersion?: number
}

// #############
// # SERIALIZE #
// #############

/**
 * The body's keys in their fixed order. A Documint body writes `presentation` only when present and
 * `format` only when present AND diverging from the default (isDefaultFormat), and no `kind`, so an
 * untouched Documint document stays byte-identical to a pre-kind file. A Typst body writes its payload
 * (referenced assets only, sorted) where `sections` would sit, then `kind`.
 */
function bodyFields(body: MintBody): Record<string, unknown> {
   if (body.kind === 'typst') {
      return {
         meta:      body.meta,
         ...typstMintContent(body.typst),
         docTheme:  body.docTheme,
         docAccent: body.docAccent,
         kind:      'typst',
      }
   }
   return {
      meta:      body.meta,
      sections:  body.sections,
      docTheme:  body.docTheme,
      docAccent: body.docAccent,
      ...(body.presentation ? { presentation: body.presentation } : {}),
      ...(body.format && !isDefaultFormat(body.format) ? { format: body.format } : {}),
   }
}

/** Serialize a MintFile to pretty (2-space) JSON, the on-disk text. `lastOpenedAt` is written only when
 *  set. */
export function serializeMint(file: MintFile): string {
   const serialized = {
      id:        file.id,
      ...bodyFields(file),
      createdAt: file.createdAt,
      updatedAt: file.updatedAt,
      ...(file.lastOpenedAt !== undefined ? { lastOpenedAt: file.lastOpenedAt } : {}),
      schemaVersion: file.schemaVersion,
   }
   return JSON.stringify(serialized, null, 2)
}

/** The standalone `.mint` download: the body alone, no binder identity or timestamps, so a copy dropped
 *  into a binder gets its own id on ingest. */
export function serializeStandaloneMint(body: MintBody): string {
   return JSON.stringify(bodyFields(body), null, 2)
}

// #########
// # PARSE #
// #########

/** Read on-disk `.mint` text into a document plus its identity + timestamps, or the reason it is refused.
 *  Theme / accent defaults are 'light' and the default document accent. */
export function readMint(text: string): MintRead {
   let raw: Record<string, unknown>
   try {
      const value: unknown = JSON.parse(text)
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return { status: 'refused', reason: 'not-a-document' }
      raw = value as Record<string, unknown>
   } catch {
      // Text that is not JSON is not a document: a refusal, said by the caller.
      return { status: 'refused', reason: 'not-a-document' }
   }
   if (!raw.meta) return { status: 'refused', reason: 'not-a-document' }

   const docTheme  = raw.docTheme === 'dark' ? 'dark' : 'light'
   const docAccent = typeof raw.docAccent === 'string' ? raw.docAccent : DEFAULT_DOC_ACCENT
   const updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined

   let loaded: LoadedDocument
   if (raw.kind === 'typst') {
      const stored = readStoredTypstContent(raw)
      if (stored.form === 'legacy') return { status: 'refused', reason: 'typst-prerelease' }
      if (stored.form === 'invalid') return { status: 'refused', reason: 'typst-malformed' }
      if (stored.result.status === 'newer') return { status: 'refused', reason: 'typst-newer' }
      if (stored.result.status === 'malformed') return { status: 'refused', reason: 'typst-malformed' }
      loaded = {
         kind:      'typst',
         meta:      migrateMeta(raw.meta),
         typst:     stored.result.document,
         docTheme,
         docAccent,
         updatedAt: updatedAt ?? '',
      }
   } else {
      if (!Array.isArray(raw.sections)) return { status: 'refused', reason: 'not-a-document' }
      loaded = assembleLoadedDocument({
         meta:         raw.meta as DocMeta,
         sections:     raw.sections,
         docTheme,
         docAccent,
         presentation: raw.presentation as never,
         format:       raw.format as never,
         updatedAt,
      })
   }
   return {
      status: 'ok',
      parsed: {
         id:            typeof raw.id === 'string' ? raw.id : null,
         loaded,
         createdAt:     typeof raw.createdAt === 'string' ? raw.createdAt : null,
         updatedAt:     updatedAt ?? null,
         lastOpenedAt:  typeof raw.lastOpenedAt === 'string' ? raw.lastOpenedAt : null,
         schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : null,
      },
   }
}

/** readMint for the backend's scans and reads: a refused file is simply not a document it can hold, so
 *  it is skipped and never rewritten. */
export function parseMint(text: string): ParsedMint | null {
   const read = readMint(text)
   return read.status === 'ok' ? read.parsed : null
}

// #############
// # CONSTRUCT #
// #############

/** Assemble a MintFile from an id + document state + timestamps. A thin constructor so the backend never
 *  hand-builds the envelope: absent optional fields are kept off the object entirely rather than written
 *  as undefined, and schemaVersion defaults to the current RECORD_SCHEMA_VERSION. The default-format guard
 *  is deferred to serializeMint. */
export function buildMintFile(params: BuildMintFileParams): MintFile {
   const envelope = {
      id:        params.id,
      meta:      params.meta,
      docTheme:  params.docTheme,
      docAccent: params.docAccent,
      createdAt: params.createdAt,
      updatedAt: params.updatedAt,
      ...(params.lastOpenedAt !== undefined ? { lastOpenedAt: params.lastOpenedAt } : {}),
      schemaVersion: params.schemaVersion ?? RECORD_SCHEMA_VERSION,
   }
   if (params.kind === 'typst') return { ...envelope, kind: 'typst', typst: params.typst }
   return {
      ...envelope,
      kind:     'documint',
      sections: params.sections,
      ...(params.presentation ? { presentation: params.presentation } : {}),
      ...(params.format ? { format: params.format } : {}),
   }
}

/** The body a save writes: the state's content with the chrome that kind carries. */
export function mintBodyFromState(state: DocState, presentation: DocPresentation): MintBody {
   const theme = { meta: state.meta, docTheme: presentation.docTheme, docAccent: presentation.docAccent }
   if (state.kind === 'typst') return { ...theme, kind: 'typst', typst: state.typst }
   return { ...theme, kind: 'documint', sections: state.sections, presentation: presentation.presentation, format: presentation.format }
}
