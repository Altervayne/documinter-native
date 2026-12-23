/*
 * The clipboard payload of Typst nodes: what a copy writes and what a paste reads back. One versioned envelope
 * around nodes in their stored form (the form a `.mint` file holds), so the strict reader that guards a file guards
 * the clipboard too. The envelope has its own version; `payloadVersion` is the node shape version, as in a file.
 */

// -- Type Imports --
import type { AssetHash, CustomStyle, DataField, FlowNode, NodeId, RegionKind, TypstAsset } from './types'

/** The `format` key of the envelope. */
export const TYPST_NODES_FORMAT = 'documinter.typst-nodes'

/** The envelope version this build writes and reads. */
export const TYPST_NODES_VERSION = 1

/** The most text a payload may hold before it is parsed: the clipboard is a channel any program can write to. */
export const TYPST_NODES_MAX_CHARS = 64 * 1024 * 1024

/** Where the copied nodes came from. `kind` leaves room for a Documint source later; `pageItem` is true when the roots
 *  are page items themselves (directly in a page template's items). */
export interface TypstNodesSource {
   kind:     'typst'
   region:   RegionKind
   pageItem: boolean
}

/** What a paste works from, in memory form. `nodes` are the roots in list order: a node's anchored placed items, then
 *  the node. Their ids are the source's and are never trusted: a paste gives every node a fresh one. */
export interface TypstNodesPayload {
   source:  TypstNodesSource
   nodes:   FlowNode[]
   /** Only the assets the nodes' image leaves name. */
   assets:  Record<AssetHash, TypstAsset>
   /** The source declarations of every data path the nodes read, ancestors kept, nothing else. */
   fields:  DataField[]
   /** The names of the page templates any copied page break switches to, by the id the break holds. */
   masters: Record<NodeId, string>
   /** The custom styles the copied paragraphs print in, by the id they hold. */
   styles:  CustomStyle[]
}

export type TypstNodesParseResult =
   | { status: 'ok'; payload: TypstNodesPayload }
   | { status: 'newer'; version: number }
   | { status: 'malformed'; path: string; reason: string }
