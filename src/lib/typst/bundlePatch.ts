/*
 * The preview bundle of a document patched from the bundle emitted last, instead of emitted whole. Typed text changes
 * the text of one node of the main flow and nothing else, and the main flow appends each node as a fragment written
 * on its own (emitCache.ts), so the whole emit of the edited document is the last bundle with that node's fragment
 * written again in place of the old one. The patch writes that one fragment through the emitter, so every escape
 * around the typed text is the emitter's own, cuts the main source between the old and new fragment's common prefix
 * and suffix, and moves the source map past the fragment by the edit. The edit comes back with the bundle, so the
 * preview session sends it as the splice without comparing the two sources.
 *
 * A bundle keeps the quarantine stand-ins it was emitted with, and a patch keeps them: a raw node held out writes its
 * stand-in in its own side file, which the patch carries over as it is.
 *
 * Anything else is emitted whole: no bundle emitted last, another envelope, other stand-ins, other images or an asset
 * resolver answering otherwise for them, a document differing
 * outside its main flow or in more than one top-level node, a change that is not text (marks, chips, ranges, a turn
 * into, a node added or moved), a node written afresh on every emit, a document with a graph (it reads the text of
 * every table), and a fragment with side files, other line breaks, or a map of another shape.
 */

// -- Type Imports --
import type { FlowEmission, QuarantinedNode, TypstEnvelope } from './emitDocument'
import type { FlowNode, NodeId, TypstDocument } from './model/types'
import type { LeafMap, NodeSpan, OwnerSpan, SourceMap } from './sourceMap'
import type { WrittenSource } from './sourceWriter'
import type { TextSplice } from './sourceSplice'
import type { ByteEdit } from './tablePatch'

// -- Utils Imports --
import { emitTypstDocumentWithFlow, previewEmitOptions } from './emitDocument'
import { cachedFlowFragment } from './emitCache'
import { flowItemSideIn } from './model/placedAnchors'
import { isSameQuarantine } from './quarantineCarry'
import { MAIN_FILE } from './sourceWriter'
import { spliceBetween } from './sourceSplice'
import { utf8Length } from './tablePatch'
import { leafFieldKey } from './textLeafTable'

// #########
// # TYPES #
// #########

/** A preview bundle with what it was emitted from: the document, the envelope, the asset resolver and the image data
 *  URLs it was prepared for, the quarantine stand-ins, and what its main flow was written with. `topUnits` holds the UTF-16 offset of each top-level span of the main file by its index in
 *  the source map, built the first time a patch needs it. */
export interface EmittedBundle {
   document:     TypstDocument
   envelope:     TypstEnvelope
   assetPathFor: (dataUrl: string) => string | null
   dataUrls:     readonly string[]
   quarantine:   ReadonlyMap<NodeId, QuarantinedNode>
   bundle:       WrittenSource
   flow:         FlowEmission | null
   topUnits:     Map<number, number> | null
}

/** The edit a patch made to the main source: `splice` in UTF-16 units and `byteEdit` in UTF-8 bytes of `baseText`. */
export interface MainEdit {
   baseText: string
   splice:   TextSplice
   byteEdit: ByteEdit
}

export interface PatchedBundle {
   emitted: EmittedBundle
   edit:    MainEdit
}

/** One node's fragment as its own little bundle: its text and map, offsets from the fragment's start. */
interface FragmentWrite {
   text:     string
   map:      SourceMap
   newlines: number
}

// #############
// # CONSTANTS #
// #############

const NO_QUARANTINE: ReadonlyMap<NodeId, QuarantinedNode> = new Map()

// ###########
// # HELPERS #
// ###########

function isHighSurrogate(unit: number): boolean {
   return unit >= 0xd800 && unit <= 0xdbff
}

/** The UTF-16 offset of a UTF-8 byte offset of a text, counting from (`byte`, `unit`), a pair standing for the same
 *  place in it. */
function unitsAt(text: string, targetByte: number, byte: number = 0, unit: number = 0): number {
   let bytes = byte
   let units = unit
   while (bytes < targetByte && units < text.length) {
      const code = text.charCodeAt(units)
      if (code < 0x80) bytes += 1
      else if (code < 0x800) bytes += 2
      else if (isHighSurrogate(code) && units + 1 < text.length) {
         bytes += 4
         units += 1
      } else bytes += 3
      units += 1
   }
   return units
}

/** The UTF-16 offset of every top-level span of the main file, by its index in the map. Top-level spans of one file
 *  come in source order, so one walk of the text finds them all. */
function topLevelUnits(main: string, nodes: readonly NodeSpan[]): Map<number, number> {
   const units = new Map<number, number>()
   let byte = 0
   let unit = 0
   nodes.forEach((span, index) => {
      if (span.file !== MAIN_FILE || span.parent !== -1) return
      const next = unitsAt(main, span.start, byte, unit)
      byte += utf8Length(main, unit, next)
      unit = next
      units.set(index, unit)
   })
   return units
}

function countNewlines(text: string): number {
   let count = 0
   for (let index = text.indexOf('\n'); index !== -1; index = text.indexOf('\n', index + 1)) count += 1
   return count
}

/** The one top-level node of the main flow that differs between two documents, by its index: null when they differ
 *  anywhere else, in more than one node, or a node took another's place. */
function changedFlowIndex(before: TypstDocument, after: TypstDocument): number | null {
   const beforeFields = before as unknown as Record<string, unknown>
   const afterFields = after as unknown as Record<string, unknown>
   const keys = new Set([...Object.keys(beforeFields), ...Object.keys(afterFields)])
   for (const key of keys) if (key !== 'flow' && beforeFields[key] !== afterFields[key]) return null
   if (before.flow.length !== after.flow.length) return null
   let changed: number | null = null
   for (let index = 0; index < before.flow.length; index += 1) {
      if (before.flow[index] === after.flow[index]) continue
      if (changed !== null || before.flow[index].id !== after.flow[index].id) return null
      changed = index
   }
   return changed
}

type Difference = 'same' | 'text' | 'other'

function isPlainObject(value: unknown): value is Record<string, unknown> {
   return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** How two versions of a model value differ: not at all, only in strings held under `text` (the text of runs), or
 *  otherwise. Unchanged parts keep their objects, so the walk goes down only where the edit went. */
function differenceOf(before: unknown, after: unknown, key: string | null): Difference {
   if (before === after) return 'same'
   if (typeof before === 'string' && typeof after === 'string') return key === 'text' ? 'text' : 'other'
   let found: Difference = 'same'
   if (Array.isArray(before) && Array.isArray(after)) {
      if (before.length !== after.length) return 'other'
      for (let index = 0; index < before.length; index += 1) {
         const inner = differenceOf(before[index], after[index], null)
         if (inner === 'other') return 'other'
         if (inner === 'text') found = 'text'
      }
      return found
   }
   if (!isPlainObject(before) || !isPlainObject(after)) return 'other'
   const keys = Object.keys(before)
   if (keys.length !== Object.keys(after).length) return 'other'
   for (const name of keys) {
      if (!(name in after)) return 'other'
      const inner = differenceOf(before[name], after[name], name)
      if (inner === 'other') return 'other'
      if (inner === 'text') found = 'text'
   }
   return found
}

/** A node's fragment written under the flow's key, or null for a node written afresh, one writing side files, or
 *  one writing no node span or no leaf. */
function fragmentWrite(node: FlowNode, flow: FlowEmission, side: ReturnType<typeof flowItemSideIn>): FragmentWrite | null {
   const fragment = cachedFlowFragment(node, flow.context, flow.parts, side)
   if (fragment === null || fragment.isEmpty) return null
   const written = fragment.finish()
   if (written.sideFiles.length > 0 || written.sourceMap.nodes.length === 0 || written.sourceMap.leaves.length === 0) return null
   return { text: written.main, map: written.sourceMap, newlines: countNewlines(written.main) }
}

// ==== Map pieces ====

function spanAt(span: NodeSpan, byteBase: number, lineBase: number, indexBase: number): NodeSpan {
   return {
      ...span,
      start:            span.start + byteBase,
      end:              span.end + byteBase,
      contentStartLine: span.contentStartLine + lineBase,
      parent:           span.parent === -1 ? -1 : span.parent + indexBase,
   }
}

function leafAt(leaf: LeafMap, byteBase: number): LeafMap {
   return { ...leaf, segments: leaf.segments.map(segment => ({ ...segment, sourceStart: segment.sourceStart + byteBase, sourceEnd: segment.sourceEnd + byteBase })) }
}

function ownerAt(owned: OwnerSpan, byteBase: number): OwnerSpan {
   return { ...owned, start: owned.start + byteBase, end: owned.end + byteBase }
}

function isSameSpan(left: NodeSpan, right: NodeSpan): boolean {
   return left.nodeId === right.nodeId && left.kind === right.kind && left.file === right.file && left.start === right.start && left.end === right.end
      && left.contentStartLine === right.contentStartLine && left.parent === right.parent && left.anchor === right.anchor
      && left.measuresOverflow === right.measuresOverflow && left.repeat === right.repeat
}

function isSameLeaf(left: LeafMap, right: LeafMap): boolean {
   return left.nodeId === right.nodeId && left.file === right.file && left.modelText === right.modelText
      && leafFieldKey(left.field) === leafFieldKey(right.field) && left.segments.length === right.segments.length
      && left.segments.every((segment, index) => {
         const other = right.segments[index]
         return segment.sourceStart === other.sourceStart && segment.sourceEnd === other.sourceEnd
            && segment.modelStart === other.modelStart && segment.modelEnd === other.modelEnd && segment.kind === other.kind
      })
}

function isSameOwner(left: OwnerSpan, right: OwnerSpan): boolean {
   return left.owner === right.owner && left.file === right.file && left.start === right.start && left.end === right.end
}

/** Where a fragment's rows sit in the rows of a bundle: the index of the first, found by `isFirst`, when every row of
 *  the fragment, moved to the bundle, is the bundle's row there; null otherwise. */
function placedRun<Row>(rows: readonly Row[], fragmentRows: readonly Row[], isFirst: (row: Row, index: number) => boolean, moved: (row: Row) => Row, isSame: (left: Row, right: Row) => boolean): number | null {
   const first = rows.findIndex(isFirst)
   if (first === -1 || first + fragmentRows.length > rows.length) return null
   return fragmentRows.every((row, index) => isSame(moved(row), rows[first + index])) ? first : null
}

/** The rows of a bundle with a fragment's rows at `first` replaced by another fragment's, the rows of the main file
 *  after them moved by `shift`. */
function replacedRun<Row extends { file: string }>(rows: readonly Row[], first: number, count: number, replacement: readonly Row[], shift: (row: Row) => Row): Row[] {
   const after = rows.slice(first + count).map(row => (row.file === MAIN_FILE ? shift(row) : row))
   return [...rows.slice(0, first), ...replacement, ...after]
}

// ##############
// # PUBLIC API #
// ##############

/** The preview bundle of a document, emitted whole with the stand-ins of `quarantine`, with what a later patch
 *  needs. `dataUrls` are the document's images, the ones `assetPathFor` was prepared for. */
export function emitPreviewBundle(
   document: TypstDocument, envelope: TypstEnvelope, assetPathFor: (dataUrl: string) => string | null, dataUrls: readonly string[],
   quarantine: ReadonlyMap<NodeId, QuarantinedNode> = NO_QUARANTINE,
): EmittedBundle {
   const held = new Map(quarantine)
   const { written, flow } = emitTypstDocumentWithFlow(document, envelope, previewEmitOptions(assetPathFor, held))
   return { document, envelope, assetPathFor, dataUrls, quarantine: held, bundle: written, flow, topUnits: null }
}

/** True when a resolver prepared for `dataUrls` names every image as the base's resolver does. Resolvers are made
 *  afresh by each preparation, so they are compared by their answers. */
function resolvesAlike(base: EmittedBundle, assetPathFor: (dataUrl: string) => string | null, dataUrls: readonly string[]): boolean {
   if (base.assetPathFor === assetPathFor && base.dataUrls === dataUrls) return true
   if (base.dataUrls.length !== dataUrls.length) return false
   return dataUrls.every((dataUrl, index) => dataUrl === base.dataUrls[index] && assetPathFor(dataUrl) === base.assetPathFor(dataUrl))
}

/** True when two envelopes emit alike. */
export function isSameEnvelope(before: TypstEnvelope, after: TypstEnvelope): boolean {
   return before.title === after.title && before.docTheme === after.docTheme && before.docAccent === after.docAccent
      && before.missingImage === after.missingImage && before.pageWords?.page === after.pageWords?.page && before.pageWords?.of === after.pageWords?.of
}

/** The preview bundle of `document` with the stand-ins of `quarantine` as `base` patched, with the edit of its main
 *  source; null when the document must be emitted whole (see the head of this file). */
export function patchPreviewBundle(
   base: EmittedBundle, document: TypstDocument, envelope: TypstEnvelope, assetPathFor: (dataUrl: string) => string | null, dataUrls: readonly string[],
   quarantine: ReadonlyMap<NodeId, QuarantinedNode> = NO_QUARANTINE,
): PatchedBundle | null {
   const flow = base.flow
   if (flow === null || flow.hasGraph || !isSameEnvelope(base.envelope, envelope) || !resolvesAlike(base, assetPathFor, dataUrls)) return null
   if (!isSameQuarantine(base.quarantine, quarantine)) return null
   const index = changedFlowIndex(base.document, document)
   if (index === null) return null
   const before = base.document.flow[index]
   const after = document.flow[index]
   if (differenceOf(before, after, null) !== 'text') return null
   const side = after.kind === 'placed' ? flowItemSideIn(document.flow, index) : 'left'
   const old = fragmentWrite(before, flow, side)
   const next = fragmentWrite(after, flow, side)
   if (old === null || next === null || old.newlines !== next.newlines) return null
   if (old.map.nodes.length !== next.map.nodes.length || old.map.leaves.length !== next.map.leaves.length || old.map.owners.length !== next.map.owners.length) return null

   // Where the old fragment sits in the base bundle, checked row by row and byte by byte.
   const map = base.bundle.sourceMap
   const firstSpan = old.map.nodes[0]
   const spanIndex = map.nodes.findIndex(span => span.file === MAIN_FILE && span.parent === -1 && span.nodeId === firstSpan.nodeId)
   if (spanIndex === -1) return null
   const byteBase = map.nodes[spanIndex].start - firstSpan.start
   const lineBase = map.nodes[spanIndex].contentStartLine - firstSpan.contentStartLine
   const atBase = (span: NodeSpan): NodeSpan => spanAt(span, byteBase, lineBase, spanIndex)
   if (placedRun(map.nodes, old.map.nodes, (_span, position) => position === spanIndex, atBase, isSameSpan) !== spanIndex) return null
   const firstLeaf = old.map.leaves[0]
   const leafIndex = placedRun(map.leaves, old.map.leaves,
      leaf => leaf.file === MAIN_FILE && leaf.nodeId === firstLeaf.nodeId && leafFieldKey(leaf.field) === leafFieldKey(firstLeaf.field),
      leaf => leafAt(leaf, byteBase), isSameLeaf)
   if (leafIndex === null) return null
   const oldEnd = byteBase + utf8Length(old.text, 0, old.text.length)
   // A fragment owning no bytes takes its owners' place before the first owner of the main file after it.
   let ownerIndex = map.owners.findIndex(owned => owned.file === MAIN_FILE && owned.start >= oldEnd)
   if (ownerIndex === -1) ownerIndex = map.owners.length
   if (old.map.owners.length > 0) {
      const firstOwner = ownerAt(old.map.owners[0], byteBase)
      const placed = placedRun(map.owners, old.map.owners, owned => isSameOwner(owned, firstOwner), owned => ownerAt(owned, byteBase), isSameOwner)
      if (placed === null) return null
      ownerIndex = placed
   }
   const topUnits = base.topUnits ?? topLevelUnits(base.bundle.main, map.nodes)
   base.topUnits = topUnits
   const spanUnit = topUnits.get(spanIndex)
   if (spanUnit === undefined) return null
   const unitBase = spanUnit - unitsAt(old.text, firstSpan.start)
   if (!base.bundle.main.startsWith(old.text, unitBase)) return null

   // The edit, as the common prefix and suffix of the two fragments leave it.
   const cut = spliceBetween(old.text, next.text)
   const byteStart = byteBase + utf8Length(old.text, 0, cut.start)
   const byteEdit: ByteEdit = { start: byteStart, end: byteStart + utf8Length(old.text, cut.start, cut.end), inserted: utf8Length(cut.insert, 0, cut.insert.length) }
   const splice: TextSplice = { start: unitBase + cut.start, end: unitBase + cut.end, insert: cut.insert }
   const byteShift = byteEdit.inserted - (byteEdit.end - byteEdit.start)
   const unitShift = splice.insert.length - (splice.end - splice.start)
   const main = base.bundle.main.slice(0, splice.start) + splice.insert + base.bundle.main.slice(splice.end)

   const sourceMap: SourceMap = {
      nodes:  replacedRun(map.nodes, spanIndex, old.map.nodes.length, next.map.nodes.map(atBase), span => ({ ...span, start: span.start + byteShift, end: span.end + byteShift })),
      leaves: replacedRun(map.leaves, leafIndex, old.map.leaves.length, next.map.leaves.map(leaf => leafAt(leaf, byteBase)), leaf => leafAt(leaf, byteShift)),
      owners: replacedRun(map.owners, ownerIndex, old.map.owners.length, next.map.owners.map(owned => ownerAt(owned, byteBase)), owned => ownerAt(owned, byteShift)),
   }
   const movedUnits = new Map<number, number>()
   for (const [heldIndex, unit] of topUnits) movedUnits.set(heldIndex, heldIndex > spanIndex ? unit + unitShift : unit)
   movedUnits.set(spanIndex, unitBase + unitsAt(next.text, next.map.nodes[0].start))
   return {
      emitted: {
         document, envelope, assetPathFor, dataUrls, quarantine: base.quarantine, bundle: { main, sideFiles: base.bundle.sideFiles, sourceMap }, flow, topUnits: movedUnits,
      },
      edit:    { baseText: base.bundle.main, splice, byteEdit },
   }
}

/** True when two bundles hold the same files and the same source map, the check a patched bundle is held to. */
export function isSameBundle(left: WrittenSource, right: WrittenSource): boolean {
   if (left.main !== right.main || left.sideFiles.length !== right.sideFiles.length) return false
   if (left.sideFiles.some((file, index) => file.path !== right.sideFiles[index].path || file.text !== right.sideFiles[index].text)) return false
   return JSON.stringify(left.sourceMap) === JSON.stringify(right.sourceMap)
}
