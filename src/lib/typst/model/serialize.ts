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
import { mapEveryNode } from './treeUpdate'

// -- Type Imports --
import type { TypstParseOptions, TypstParseResult } from './parse'
import type { AssetHash, DataField, DataSample, FlowNode, PressLayer, TypstAsset, TypstDocument } from './types'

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

function serializeField(field: DataField): DataField {
   const written: DataField = { key: field.key, type: field.type }
   if (field.label !== undefined)    written.label = field.label
   if (field.format !== undefined)   written.format = field.format
   if (field.required !== undefined) written.required = field.required
   if (field.digits !== undefined)   written.digits = field.digits
   if (field.currency !== undefined) written.currency = field.currency
   if (field.note !== undefined)     written.note = field.note
   if (field.fields !== undefined)   written.fields = field.fields.map(serializeField)
   return written
}

/** Fixed key order everywhere; a sample's JSON is written as the text it is, so its bytes survive. */
function serializePress(press: PressLayer): PressLayer {
   const written: PressLayer = {
      fields:  press.fields.map(serializeField),
      samples: press.samples.map((sample): DataSample => ({ id: sample.id, name: sample.name, json: sample.json })),
   }
   if (press.activeSample !== undefined) written.activeSample = press.activeSample
   return written
}

/** A title as it is stored: its text as a plain `text` string when no run carries a mark or a chip (the
 *  version 1 form, byte for byte), else its runs. Without a Press no chip can print, so the title is always
 *  written as a string then, chips left out, and the payload stays version 1. */
function storedTitle(node: FlowNode, hasPress: boolean): FlowNode {
   if (node.kind !== 'title') return node
   const { richText, ...rest } = node
   const isPlain = richText.every(run => Object.keys(run).length === 1)
   if (hasPress && !isPlain) return node
   const text = richText.filter(run => run.field === undefined).map(run => run.text).join('')
   // The stored shape of a plain title is not the in-memory one; the payload is only ever turned into JSON.
   return { ...rest, text } as unknown as FlowNode
}

/** The written payload: the document's content under its derived version. */
export type StoredTypstPayload = TypstDocument & { version: 1 | 2 }

/** The payload as it is written: fixed top-level key order, referenced assets only, sorted by key. The
 *  version is 2 when the document has a Press and 1 otherwise, so a document without one writes exactly
 *  what a version 1 build wrote. The result is plain data, ready for JSON.stringify. */
export function serializeTypstDocument(document: TypstDocument): StoredTypstPayload {
   const referenced = referencedAssetKeys(document)
   const assets: Record<AssetHash, TypstAsset> = {}
   for (const key of Object.keys(document.assets).sort()) {
      if (referenced.has(key)) assets[key] = document.assets[key]
   }
   const hasPress = document.press !== undefined
   const stored = mapEveryNode(document, node => storedTitle(node, hasPress))
   const payload: StoredTypstPayload = {
      version: hasPress ? 2 : 1,
      styles:  document.styles,
      masters: stored.masters,
      flow:    stored.flow,
      assets,
   }
   if (document.preamble !== undefined) payload.preamble = document.preamble
   if (document.press !== undefined) payload.press = serializePress(document.press)
   return payload
}

/** The content fields a Typst document contributes to its `.mint` record, spread where a Documint record
 *  spreads `sections`. */
export function typstMintContent(document: TypstDocument): { typst: StoredTypstPayload } {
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
