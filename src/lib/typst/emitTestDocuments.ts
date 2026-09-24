/*
 * Small Typst documents for the emitter, compile and geometry tests: a flow under one page master, leaves by
 * type, image leaves naming their bytes through the asset table, and a Documint document promoted the way the
 * Typst preview promotes it. Asset keys here are stable stand-ins, not content hashes: the emitter only looks
 * them up.
 */

// -- Utils Imports --
import { DEFAULT_A4_MARGINS } from '../format'
import { walkDocument } from './model/nodeIndex'
import { keepSourceIds, promoteToTypst, type DocumintSource } from './model/promote'
import { TYPST_DOCUMENT_VERSION } from './model/types'

// -- Type Imports --
import type { DocMeta, Section } from '../../types'
import type { TypstEnvelope } from './emitDocument'
import type { AssetHash, BlockNode, FlowNode, LeafBlock, LeafType, PageMaster, TypstAsset, TypstDocument, TypstStyles } from './model/types'

export const TEST_ENVELOPE: TypstEnvelope = { title: 'Doc', docTheme: 'light', docAccent: '#2dcea8' }

const sourcesByKey = new Map<AssetHash, string>()

/** A stable 32-hex stand-in key for an image source (FNV-1a, four seeds). */
export function testAssetKey(source: string): AssetHash {
   let key = ''
   for (let seed = 0; seed < 4; seed += 1) {
      let hash = 0x811c9dc5 ^ seed
      for (let index = 0; index < source.length; index += 1) {
         hash ^= source.charCodeAt(index)
         hash = Math.imul(hash, 0x01000193) >>> 0
      }
      key += hash.toString(16).padStart(8, '0')
   }
   return key
}

export function leaf(id: string, type: LeafType, fields: Partial<LeafBlock> = {}): BlockNode {
   return { kind: 'block', id, type, ...fields }
}

/** An image leaf whose bytes a later flowDocument puts in the asset table. */
export function imageLeaf(id: string, source: string, fields: Partial<LeafBlock> = {}): BlockNode {
   const key = testAssetKey(source)
   sourcesByKey.set(key, source)
   return { kind: 'block', id, type: 'image', asset: key, ...fields }
}

export function testMaster(overrides: Partial<PageMaster> = {}): PageMaster {
   return { id: 'master', name: 'Page', paper: 'a4', margins: { ...DEFAULT_A4_MARGINS }, items: [], ...overrides }
}

export interface FlowDocumentOptions {
   styles?:  TypstStyles
   masters?: PageMaster[]
}

/** A document holding `flow`, every image leaf's bytes in its asset table. */
export function flowDocument(flow: FlowNode[], options: FlowDocumentOptions = {}): TypstDocument {
   const document: TypstDocument = {
      version: TYPST_DOCUMENT_VERSION,
      styles:  options.styles ?? { base: 'documint', headingNumbering: 'documint-sections' },
      masters: options.masters ?? [testMaster()],
      flow,
      assets:  {},
   }
   const assets: Record<AssetHash, TypstAsset> = {}
   walkDocument(document, ({ node }) => {
      if (node.kind !== 'block' || node.asset === undefined) return
      const source = sourcesByKey.get(node.asset)
      if (source !== undefined) assets[node.asset] = { src: source }
   })
   return { ...document, assets }
}

export function documintSource(meta: DocMeta, sections: Section[], extras: Partial<DocumintSource> = {}): DocumintSource {
   return { meta, sections, docTheme: 'light', docAccent: '#2dcea8', ...extras }
}

/** The Typst document the preview of a Documint document compiles (source ids, A4 for an infinite page). */
export function promotedDocument(source: DocumintSource): TypstDocument {
   return promoteToTypst(source, {
      idFor:             keepSourceIds(),
      assetKeyFor:       testAssetKey,
      infinitePage:      'a4-portrait',
      defaultMasterName: 'Page',
   }).document
}
