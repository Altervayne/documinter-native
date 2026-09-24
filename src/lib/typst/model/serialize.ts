/*
 * Writing a Typst payload, and the shape a Typst document takes inside a `.mint` file.
 *
 * A current Typst file carries its payload under `typst` in the place where a Documint file carries
 * `sections`, and it NEVER carries a `sections` key, nor `format` or `presentation` (the page masters own
 * what those described). The missing `sections` is deliberate: an older reader rejects a file without it
 * instead of opening the document empty and autosaving an empty `sections` over the payload. A file with
 * `sections` and kind 'typst' is a pre-release Typst shape, refused like a file with both keys: nothing
 * Typst shipped in that shape, so there is nothing to carry forward.
 *
 * Only assets some node references are written, sorted by key, so one document always saves to the same
 * bytes and a deleted image's bytes leave the file on the next save.
 */

// -- Utils Imports --
import { walkDocument } from './nodeIndex'
import { parseTypstDocument } from './parse'

// -- Type Imports --
import type { TypstParseOptions, TypstParseResult } from './parse'
import type { AssetHash, TypstAsset, TypstDocument } from './types'

/** How the content of a stored file with kind 'typst' reads. */
export type StoredTypstContent =
   | { form: 'current'; result: TypstParseResult }
   /** The pre-release shape: Documint sections under kind 'typst'. Refused, never opened. */
   | { form: 'legacy'; sections: unknown[] }
   | { form: 'invalid'; reason: string }

export function referencedAssetKeys(document: TypstDocument): Set<AssetHash> {
   const keys = new Set<AssetHash>()
   walkDocument(document, location => {
      if (location.node.kind === 'block' && location.node.asset !== undefined) keys.add(location.node.asset)
   })
   return keys
}

/** The payload as it is written: fixed top-level key order, referenced assets only, sorted by key. The
 *  result is plain data, ready for JSON.stringify. */
export function serializeTypstDocument(document: TypstDocument): TypstDocument {
   const referenced = referencedAssetKeys(document)
   const assets: Record<AssetHash, TypstAsset> = {}
   for (const key of Object.keys(document.assets).sort()) {
      if (referenced.has(key)) assets[key] = document.assets[key]
   }
   const payload: TypstDocument = {
      version: document.version,
      styles:  document.styles,
      masters: document.masters,
      flow:    document.flow,
      assets,
   }
   if (document.preamble !== undefined) payload.preamble = document.preamble
   return payload
}

/** The content fields a Typst document contributes to its `.mint` record, spread where a Documint record
 *  spreads `sections`. */
export function typstMintContent(document: TypstDocument): { typst: TypstDocument } {
   return { typst: serializeTypstDocument(document) }
}

/** Classifies the content of a stored record whose kind is 'typst'. */
export function readStoredTypstContent(record: Readonly<Record<string, unknown>>, options?: TypstParseOptions): StoredTypstContent {
   const hasPayload = 'typst' in record
   const hasSections = 'sections' in record
   if (hasPayload && hasSections) return { form: 'invalid', reason: 'both a Typst payload and sections' }
   if (hasPayload) return { form: 'current', result: parseTypstDocument(record.typst, options) }
   if (Array.isArray(record.sections)) return { form: 'legacy', sections: record.sections }
   return { form: 'invalid', reason: 'no content' }
}
