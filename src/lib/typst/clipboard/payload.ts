/*
 * Copy: the payload a Typst node becomes on the clipboard, and its text form for reading and for other programs.
 * The payload holds the node with the placed items anchored to it (what Duplicate and Delete take), only the assets
 * its image leaves use, the declarations its data paths need and the names of the templates a copied page break
 * switches to, and the custom styles its paragraphs print in. Paste reads it back through the same strict reader as a file (parseTypstNodes), then checks the
 * bytes of every image against the hash that names them: the clipboard is a channel any program can write to.
 */

// -- Utils Imports --
import { clipboardTextOf } from '../press/chipText'
import { computeAssetKey } from '../model/assetKeys'
import { customStyleIdsIn } from '../model/customStyles'
import { findMaster, findNode, walkNodes } from '../model/nodeIndex'
import { parseTypstNodes } from '../model/parse'
import { anchoredRunOf } from '../model/placedAnchors'
import { storedNodeList } from '../model/serialize'
import { mapEveryNode } from '../model/treeUpdate'
import { TYPST_DOCUMENT_VERSION } from '../model/types'
import { TYPST_NODES_FORMAT, TYPST_NODES_MAX_CHARS, TYPST_NODES_VERSION } from '../model/nodesPayload'
import { declarationsFor } from './fields'

// -- Type Imports --
import type { InlineContent, ListItem } from '../../../types'
import type { TypstNodesParseResult, TypstNodesPayload } from '../model/nodesPayload'
import type { AssetHash, BlockNode, FlowNode, NodeId, TypstAsset, TypstDocument } from '../model/types'

// #########
// # TYPES #
// #########

/** A payload whose image bytes have been hashed again: the only kind a paste accepts. */
export type VerifiedNodesPayload = TypstNodesPayload & { readonly assetsVerified: true }

export type NodesTextResult = TypstNodesParseResult | { status: 'tooLarge' }

// ########
// # COPY #
// ########

/** The payload of a node: it and the placed items anchored to it, in list order, or null for an unknown id. */
export function buildNodesPayload(document: TypstDocument, nodeId: NodeId): TypstNodesPayload | null {
   const location = findNode(document, nodeId)
   if (location === null) return null
   const nodes: FlowNode[] = []
   for (const id of anchoredRunOf(document, nodeId)) {
      const item = findNode(document, id)?.node
      if (item !== undefined) nodes.push(item)
   }
   nodes.push(location.node)

   const assets: Record<AssetHash, TypstAsset> = {}
   const masters: Record<NodeId, string> = {}
   walkNodes(nodes, { kind: 'flow' }, [], 'flow', ({ node }) => {
      if (node.kind === 'block' && node.asset !== undefined && Object.hasOwn(document.assets, node.asset)) {
         assets[node.asset] = { ...document.assets[node.asset] }
      }
      if (node.kind === 'break' && node.master !== undefined) {
         const master = findMaster(document, node.master)
         if (master !== null) masters[master.id] = master.name
      }
   })
   const styleIds = customStyleIdsIn(nodes)
   return {
      source:  { kind: 'typst', region: location.region, pageItem: location.parent.kind === 'masterRegion' && location.parent.region === 'items' },
      nodes,
      assets,
      fields:  declarationsFor(nodes, document.press),
      masters,
      styles:  (document.styles.custom ?? []).filter(style => styleIds.has(style.id)),
   }
}

/** The envelope as plain data, the nodes in the form a file stores them, ready for JSON. */
export function nodesEnvelope(payload: TypstNodesPayload): Record<string, unknown> {
   return {
      format:         TYPST_NODES_FORMAT,
      version:        TYPST_NODES_VERSION,
      payloadVersion: TYPST_DOCUMENT_VERSION,
      source:         payload.source,
      nodes:          storedNodeList(payload.nodes),
      assets:         payload.assets,
      fields:         payload.fields,
      masters:        payload.masters,
      ...(payload.styles.length === 0 ? {} : { styles: payload.styles }),
   }
}

export function serializeNodesPayload(payload: TypstNodesPayload): string {
   return JSON.stringify(nodesEnvelope(payload))
}

// #########
// # PASTE #
// #########

/** Reads clipboard text as a payload. Text over the cap, text that is not JSON and anything the strict reader refuses
 *  is not a payload; none of it is pasted in part. */
export function parseNodesText(text: string): NodesTextResult {
   if (text.length > TYPST_NODES_MAX_CHARS) return { status: 'tooLarge' }
   let raw: unknown
   try {
      raw = JSON.parse(text)
   } catch {
      return { status: 'malformed', path: 'clipboard', reason: 'not JSON' }
   }
   return parseTypstNodes(raw)
}

/** The payload with every image keyed by the hash of its own bytes, the nodes pointed at the keys, and only the images
 *  its nodes use. A payload that names bytes under another hash would poison every later image with that hash. */
export async function verifyPayloadAssets(payload: TypstNodesPayload): Promise<VerifiedNodesPayload> {
   const keyOf = new Map<AssetHash, AssetHash>()
   const assets: Record<AssetHash, TypstAsset> = {}
   const named = new Set<AssetHash>()
   walkNodes(payload.nodes, { kind: 'flow' }, [], 'flow', ({ node }) => {
      if (node.kind === 'block' && node.asset !== undefined) named.add(node.asset)
   })
   for (const [claimed, asset] of Object.entries(payload.assets)) {
      if (!named.has(claimed)) continue
      const key = await computeAssetKey(asset.src)
      keyOf.set(claimed, key)
      if (!Object.hasOwn(assets, key)) assets[key] = { ...asset }
   }
   const holder: TypstDocument = { styles: { base: 'plain' }, masters: [], flow: payload.nodes, assets: {} }
   const nodes = mapEveryNode(holder, node => {
      if (node.kind !== 'block' || node.asset === undefined) return node
      const key = keyOf.get(node.asset)
      return key === undefined || key === node.asset ? node : { ...node, asset: key } satisfies BlockNode
   }).flow
   return { ...payload, nodes, assets, assetsVerified: true }
}

// ##############
// # PLAIN TEXT #
// ##############

function inlineLine(content: InlineContent | undefined): string {
   return content === undefined ? '' : clipboardTextOf(content)
}

function itemLines(items: readonly ListItem[], depth: number, marker: (item: ListItem) => string, lines: string[]): void {
   for (const item of items) {
      lines.push(`${'  '.repeat(depth)}${marker(item)}${inlineLine(item.richText)}`)
      itemLines(item.children, depth + 1, marker, lines)
   }
}

function leafLines(node: BlockNode, lines: string[]): void {
   switch (node.type) {
      case 'list':
         itemLines(node.items ?? [], 0, () => '- ', lines)
         return
      case 'checklist':
         itemLines(node.items ?? [], 0, item => (item.checked === true ? '[x] ' : '[ ] '), lines)
         return
      case 'table':
         lines.push((node.richHeaders ?? []).map(inlineLine).join('\t'))
         for (const row of node.richRows ?? []) lines.push(row.map(inlineLine).join('\t'))
         return
      case 'code':
         lines.push(node.code ?? '')
         return
      case 'math':
         lines.push((node.mathLang === 'typst' ? node.typstMath : node.latex) ?? '')
         return
      case 'p': case 'h2': case 'h3': case 'h4': case 'callout':
         lines.push(inlineLine(node.richText))
         return
      case 'quote':
         lines.push(inlineLine(node.richText))
         if (node.richAttribution !== undefined) lines.push(`-- ${inlineLine(node.richAttribution)}`)
         return
      default:
         return
   }
}

function nodeLines(node: FlowNode, lines: string[]): void {
   switch (node.kind) {
      case 'block':
         leafLines(node, lines)
         return
      case 'title':
         lines.push(inlineLine(node.richText))
         return
      case 'raw':
         lines.push(node.source)
         return
      case 'grid':
         for (const cell of node.cells) for (const child of cell.body) nodeLines(child, lines)
         return
      case 'columns': case 'repeat': case 'placed':
         for (const child of node.body) nodeLines(child, lines)
         return
      default:
         return
   }
}

/** The readable text of nodes, a block to a line: chips as "{path}" (so a Documinter text field turns them back into
 *  chips where the path can print), a quote's source on a line of its own after `-- `, table rows tab-separated, raw
 *  nodes as their source, images and graphs as nothing. */
export function nodesPlainText(nodes: readonly FlowNode[]): string {
   const lines: string[] = []
   for (const node of nodes) nodeLines(node, lines)
   return lines.filter(line => line.trim() !== '').join('\n')
}
