/*
 * The Typst compile-preview seam: emit the document's project bundle (main source plus side files, with its
 * source map), hand the files and the node table to the native compiler command, and get back a descriptor per
 * page (its visual hash and size), each node's boxes on the pages, and the diagnostics as file byte ranges. The
 * frontend places each diagnostic in its node through the source map. The page images themselves are fetched by
 * hash from the `typstpage` URI scheme, so a page an edit did not touch is never transferred again; the one
 * exception is the priority page (priorityPage.ts), whose image comes after the result in the same response and
 * starts decoding as soon as it lands. A compile for a document tab runs in a preview session: a file sent before
 * goes as a splice of the text sent last (sourceSplice.ts), typed text patches the bundle emitted last instead of
 * emitting it whole and sends the patch's own edit as that splice (bundlePatch.ts), the node and leaf tables go as a
 * patch of the ones sent last (tablePatch.ts), the boxes of the pages and the fields already held are not sent again (previewPageStore.ts),
 * and the fields are walked only on the pages near the view and the caret's (fieldPages.ts), so a keystroke costs
 * what it changed. A raw node held out of the tab's last compile stays held out of the first pass of the next edit's
 * (quarantineCarry.ts), in the bundle started ahead of the render and in the patched one alike. Native-only:
 * the browser PWA has no compiler, so the call resolves to a sentinel result the preview panel maps to a
 * localized "desktop only" note.
 */

// -- Library Imports --
import { invoke } from '@tauri-apps/api/core'

// -- Type Imports --
import type { SourceFile, WrittenSource } from './sourceWriter'
import type { NodeId, TypstDocument } from './model/types'
import type { QuarantinedNode } from './emitDocument'
import type { PriorityPage } from './priorityPage'

// -- Platform Imports --
import { isTauri } from '../platform'
import { reportError } from '../errors'

// -- Emitter Imports --
import { emitTypstDocument, previewEmitOptions, type TypstEnvelope } from './emitDocument'
import { MAIN_FILE, bundleFiles } from './sourceWriter'
import { emitPreviewBundle, isSameBundle, isSameEnvelope, patchPreviewBundle, type EmittedBundle, type MainEdit } from './bundlePatch'
import { locateInSourceMap, nodeTable, type SourceMap } from './sourceMap'
import { atomTable, rangeAtomTable, type AtomBox, type RangeBox } from './atomBoxes'
import {
   compileWithQuarantine, type QuarantineHistory, type QuarantinedBlockReport, type QuarantinePanelWording,
} from './quarantineCompile'
import {
   carriedQuarantine, carriedRawNodes, changedRawIds, isSameQuarantine, nextQuarantineCarry, NO_CARRIED_NODES, type QuarantineCarry,
} from './quarantineCarry'
import { collectImageDataUrls, isMissingAssetMessage, type AssetPathResolver } from './assetTable'
import { nativeAssetTable, reregisterNativeAssets } from './nativeAssetTable'
import { textLeafTable } from './textLeafTable'
import { prefetchPageImage, shownRasterGeneration, type NativePageImage } from './pageImage'
import { checkedSplice, spliceCheck, type CheckedSplice } from './sourceSplice'
import {
   createPreviewPageStore, holdKeys, mergePreviewPages, pagesWithFields, placeInContainers, releaseHeldKeys,
   type HeldKeys, type MergedPages, type NativeFieldData, type NativePageData, type PreviewPageStore,
} from './previewPageStore'
import { byteEditOf, tablePatch, type ByteEdit, type PreviewTables } from './tablePatch'
import { fieldPagesWanted, noteFieldPagesWalked } from './fieldPages'
import { noteTraceResync } from './perfTrace'
import { findNode } from './model/nodeIndex'

/** The single `errors` entry returned off-desktop, so the panel can show its localized "desktop only"
 *  note instead of a raw compiler message. Left unlocalized on purpose; the panel maps it to a string. */
export const NOT_TAURI_SENTINEL = 'NOT_TAURI'

/** A turned node's own frame on its page, in pt: its center, its unrotated size, and its rotation in degrees about
 *  that center, clockwise on the page. */
export interface OrientedFrame {
   centerX:  number
   centerY:  number
   width:    number
   height:   number
   rotation: number
}

/** How far the content of a fixed-height frame runs past its bottom edge: `overflowPt` from that edge to the lowest
 *  descender, and `hiddenLines`, the lines whose top is at or past the edge (all of a line a clipping frame
 *  hides). */
export interface FrameOverflow {
   overflowPt:  number
   hiddenLines: number
}

/** One node's box on one page: the node id, the 0-based page index (aligned with `pages`), and the box in Typst
 *  points (the page size uses the same unit, so a page's pt->px scale maps these straight to screen). The height
 *  comes from the compiler's glyph walk, the horizontal extent from the block's container (regionGeometry.ts),
 *  whose width is `containerWidth`, the extent the compiler measured (what the node draws, a line of text's glyphs)
 *  kept as `drawnSpan`. A node split across pages has one region per page. A turned placed item carries its
 *  `frame`; a table drawing its own lines, the page x of its vertical ones in `columnLines` and the page y of its
 *  horizontal ones in `rowLines`; a placed item with a fixed height, its `overflow` while its content runs past the
 *  frame; a node printing upright text, the page y of its first line's baseline in `baseline`. A node of a
 *  repeat's template has one region per copy on a page, `copy` holding the copy's trail (copyRegions.ts); the repeat
 *  has one region per page without it and one per copy with it, whose `overflow` tells how far the copy's ink runs
 *  past its frame. */
export interface ClickRegion {
   id:     string
   page:   number
   x:      number
   y:      number
   width:  number
   height: number
   containerWidth?: number
   frame?:          OrientedFrame
   columnLines?:    number[]
   rowLines?:       number[]
   overflow?:       FrameOverflow
   drawnSpan?:      { x: number; width: number }
   baseline?:       number
   copy?:           number[]
}

/** How long the native side spent in `typst::compile` and after it, in milliseconds: SVG rendering for the math
 *  preview, page hashing for the live preview, the node boxes' glyph walk, the text fields' walk when a leaf table
 *  was sent, and the priority page's raster and encode when one was asked for. The preview command also stamps
 *  when its handler started and finished, in wall clock milliseconds since the Unix epoch. */
export interface TypstCompileTimings {
   compileMs:    number
   renderMs:     number
   regionsMs?:   number
   geometryMs?:  number
   imageMs?:     number
   enteredAtMs?: number
   exitedAtMs?:  number
}

/** One glyph cluster of a text field: `[modelStart, modelEnd, x, advance]`, offsets in UTF-16 units of the field's
 *  text, x and advance in page points. Start and end are equal for a glyph standing for no text (an inserted
 *  hyphen). Each space ending a line has a cluster as wide as a space, up to the measure, printed or not. */
export type GeometryCluster = [number, number, number, number]

/** One line of a field on a page, in page points: the tallest ascender's top, the baseline, the height down to the
 *  deepest descender, and the clusters from left to right. While the echo is on, the runs it was printed
 *  with: each one's x and width, font instance id, size in points and fill. `continues` marks a line starting inside
 *  a data value the line above began: one model unit, with a cluster on both lines. */
export interface GeometryLine {
   top:        number
   baseline:   number
   height:     number
   clusters:   GeometryCluster[]
   continues?: boolean
   runs?:      { x: number; width: number; font: number; size: number; fill: string | null }[]
}

/** Where one text field prints on one page: its node and field key (textLeafTable.ts), the copy's trail when it
 *  prints in a repeat, its lines from top to bottom. */
export interface FieldGeometry {
   page:  number
   node:  string
   field: string
   copy?: number[]
   lines: GeometryLine[]
}

/** One compiler diagnostic as the native side reports it: where it points (a file, a UTF-8 byte range, and the
 *  1-based line and column of its start), all null when it points nowhere, and the node the node table places it
 *  in. `hints` are the compiler's follow-up suggestions. */
export interface NativeDiagnostic {
   message:  string
   severity: 'error' | 'warning'
   hints?:   string[]
   file?:    string | null
   start?:   number | null
   end?:     number | null
   line?:    number | null
   column?:  number | null
   node?:    string | null
}

/** A diagnostic placed in the model: `blockId` is the node it points into, or null when it sits outside every
 *  node (the preamble, a page setup rule) or points nowhere. `blockLine` is its 1-based line counted from the
 *  start of that node's source, null without a node. */
export interface TypstDiagnostic extends NativeDiagnostic {
   blockId:    string | null
   blockLine?: number | null
}

/** One live preview page: the hash of what it looks like, which names its image (an unchanged page keeps its
 *  hash across compiles), and its size in Typst points. */
export interface TypstPageDescriptor {
   hash:     string
   widthPt:  number
   heightPt: number
}

/** The fields every compile result carries. `errors` / `warnings` are human-readable lines; `diagnostics`
 *  repeats them with their severity and place; `clickMap` holds each node's boxes. When `ok` is false `pages`
 *  may be empty and `errors` carries at least one line. `timings` and `diagnostics` are absent on a result built
 *  on this side (off-desktop, or a failed invoke). */
interface TypstCompileResultFields<Diagnostic> {
   ok:           boolean
   errors:       string[]
   warnings:     string[]
   diagnostics?: Diagnostic[]
   clickMap:     ClickRegion[]
   timings?:     TypstCompileTimings
}

/** The SVG compile command's result, one SVG document string per page in order. The math block preview
 *  reads it. */
export interface TypstCompileResult extends TypstCompileResultFields<NativeDiagnostic> {
   pages: string[]
}

/** The preview command's result as it crosses the invoke boundary: `clickMap` stays empty, the node boxes and text
 *  fields coming as a page delta instead, each page's key in `pageKeys`, the pages of the keys not held in
 *  `pageData` and the fields of the field keys not held in `fieldData`. `resync` names the files whose splice did not
 *  apply, and `tablesResync` says the table patch did not, in a result that compiled nothing. `pageImage` describes the
 *  priority page's image bytes that follow the JSON. */
export interface NativePreviewResult extends TypstCompileResultFields<NativeDiagnostic> {
   pages:         TypstPageDescriptor[]
   pageKeys?:     string[]
   pageData?:     NativePageData[]
   fieldData?:    NativeFieldData[]
   resync?:       string[]
   tablesResync?: boolean
   pageImage?:    NativePageImage
}

/** The bytes a compile sent to the native command and received back, summed over its invokes. */
export interface PreviewTransfer {
   requestBytes:  number
   responseBytes: number
}

/** The live preview's result: one descriptor per page in order, diagnostics placed in their nodes.
 *  `quarantined`, set on this side, lists the blocks held out of an otherwise good compile. */
export interface TypstPreviewResult extends TypstCompileResultFields<TypstDiagnostic> {
   pages:        TypstPageDescriptor[]
   quarantined?: QuarantinedBlockReport[]
   /** Where each bound value printed, apart from the node boxes of `clickMap`. */
   atomBoxes?:   AtomBox[]
   /** Where each range of text carrying rules printed. */
   rangeBoxes?:  RangeBox[]
   /** Where each text field printed, when the compile was sent a leaf table. */
   textGeometry?: FieldGeometry[]
   /** The key naming each page's boxes and fields (previewPageStore.ts). */
   pageKeys?:    string[]
   transfer?:    PreviewTransfer
   /** When the native invoke that answered it resolved, for the latency trace. */
   invokeResolvedAtMs?: number
}

/** A failed preview result built on this side, carrying only its error lines. */
export function failedPreviewResult(errors: string[]): TypstPreviewResult {
   return { ok: false, pages: [], errors, warnings: [], clickMap: [] }
}

const RESPONSE_TEXT = new TextDecoder()
const REQUEST_TEXT = new TextEncoder()

/** Reads the preview command's raw body: the JSON's byte length as a little-endian u32, the JSON result, then the
 *  priority page's image bytes to the end, if any (a PNG or a strip, as `pageImage` says). */
export function readPreviewResponse(body: ArrayBuffer): { result: NativePreviewResult; image: Uint8Array<ArrayBuffer> | null } {
   const jsonLength = new DataView(body).getUint32(0, true)
   const result = JSON.parse(RESPONSE_TEXT.decode(new Uint8Array(body, 4, jsonLength))) as NativePreviewResult
   const imageStart = 4 + jsonLength
   return { result, image: body.byteLength > imageStart ? new Uint8Array(body, imageStart) : null }
}

const NO_PAGES: MergedPages = { clickMap: [], atomBoxes: [], rangeBoxes: [] }

/** A priority page with the generation of the raster its page shows, which the native side diffs the new one against. */
function withRasterBase(priorityPage: PriorityPage): PriorityPage & { base?: number } {
   const base = shownRasterGeneration(priorityPage.page, priorityPage.milli)
   return base === null ? priorityPage : { ...priorityPage, base }
}

/** A native result with its pages' boxes and fields, and each diagnostic placed in its node through the bundle's
 *  source map. */
export function placeDiagnostics(result: NativePreviewResult, sourceMap: SourceMap, pages: MergedPages = NO_PAGES): TypstPreviewResult {
   return {
      ok:       result.ok,
      pages:    result.pages,
      errors:   result.errors,
      warnings: result.warnings,
      ...(result.timings === undefined ? {} : { timings: result.timings }),
      ...(result.pageKeys === undefined ? {} : { pageKeys: result.pageKeys }),
      ...pages,
      diagnostics: result.diagnostics?.map(diagnostic => ({
         ...diagnostic,
         ...locateInSourceMap(sourceMap, diagnostic.file, diagnostic.start, diagnostic.line),
      })),
   }
}

/** What a preview session keeps between compiles: the text and version of each file it last sent, the tables it
 *  last sent with their version, and the pages it holds. `documentKey` names its tab. */
interface PreviewSession {
   id:     string
   documentKey: string
   sent:   Map<string, { text: string; version: number }>
   tables: { version: number; tables: PreviewTables } | null
   pages:  PreviewPageStore
}

/** One file of a preview request: the full text, or a splice of the version sent last. */
type FileUpdate =
   | { path: string; version: number; text: string }
   | { path: string; version: number; splice: CheckedSplice }

// A session id names a document tab in this load of the app: the native side outlives a reload, and its sessions
// must never be taken for the ones of the new load.
const LOAD_ID = crypto.randomUUID()

// The session of the last tab compiled. Compiling another tab starts its session afresh, sending every file and
// holding no page.
let currentSession: PreviewSession | null = null
let lastVersion = 0

function sessionFor(documentKey: string | null): PreviewSession | null {
   if (documentKey === null) return null
   const id = `${LOAD_ID}/${documentKey}`
   if (currentSession?.id !== id) currentSession = { id, documentKey, sent: new Map(), tables: null, pages: createPreviewPageStore() }
   return currentSession
}

function nextVersion(): number {
   lastVersion += 1
   return lastVersion
}

/** The files of a request and what they say of the text: the byte edit of each file whose splice changed it, and
 *  whether any went in full. */
interface FileUpdates {
   updates:     FileUpdate[]
   edits:       Map<string, ByteEdit>
   hasFullText: boolean
}

/** The files of a request, each as a splice of the text the session sent last, or in full when the session never
 *  sent it, the native side asked for it in `fullPaths`, or there is no session. The main source takes `mainEdit`,
 *  the edit a patched bundle made, as its splice when the session sent the text it was made on. The session then
 *  counts them as sent: should the request never reach the native side, the next splice names a version it does not
 *  hold, and it asks for the full text. */
function fileUpdates(session: PreviewSession | null, files: readonly SourceFile[], fullPaths: ReadonlySet<string>, mainEdit?: MainEdit): FileUpdates {
   const edits = new Map<string, ByteEdit>()
   if (session === null) return { updates: files.map(file => ({ path: file.path, version: 0, text: file.text })), edits, hasFullText: true }
   let hasFullText = false
   const updates = files.map((file): FileUpdate => {
      const sent = session.sent.get(file.path)
      if (mainEdit !== undefined && file.path === MAIN_FILE && sent !== undefined && !fullPaths.has(file.path) && sent.text === mainEdit.baseText) {
         const version = nextVersion()
         session.sent.set(file.path, { text: file.text, version })
         const { splice } = mainEdit
         edits.set(file.path, mainEdit.byteEdit)
         return { path: file.path, version, splice: { ...splice, base: sent.version, length: file.text.length, check: spliceCheck(file.text, splice.start, splice.insert.length) } }
      }
      if (sent !== undefined && sent.text === file.text && !fullPaths.has(file.path)) {
         return { path: file.path, version: sent.version, splice: checkedSplice(sent.text, file.text, sent.version) }
      }
      const version = nextVersion()
      session.sent.set(file.path, { text: file.text, version })
      if (sent === undefined || fullPaths.has(file.path)) {
         hasFullText = true
         return { path: file.path, version, text: file.text }
      }
      const splice = checkedSplice(sent.text, file.text, sent.version)
      edits.set(file.path, byteEditOf(sent.text, splice))
      return { path: file.path, version, splice }
   })
   const paths = new Set(files.map(file => file.path))
   for (const path of session.sent.keys()) if (!paths.has(path)) session.sent.delete(path)
   return { updates, edits, hasFullText }
}

/** The tables of a request: a patch of the tables the session sent last when every file went as a splice and the
 *  patch is the smaller, else in full. The session then counts them as sent under a new version, like the files. */
function tablesUpdate(session: PreviewSession | null, tables: PreviewTables, files: FileUpdates, isFullForced: boolean): object {
   if (session === null) return { nodes: tables.nodes, leaves: tables.leaves }
   const version = nextVersion()
   const previous = session.tables
   session.tables = { version, tables }
   const patch = previous === null || files.hasFullText || isFullForced ? null : tablePatch(previous.version, previous.tables, tables, files.edits)
   return patch === null ? { tablesVersion: version, nodes: tables.nodes, leaves: tables.leaves } : { tablesVersion: version, tablePatch: patch }
}

/** When the native invoke serving a compile started, for the latency trace. `ahead` is set when that invoke was
 *  started ahead of the render (compileTypstPreviewAhead): when it was requested and how long its emission took,
 *  in milliseconds. */
export interface InvokeStamp {
   startedAtMs:    number
   ahead:          { requestedAtMs: number; emitMs: number } | null
   /** When the preview compile took over the invoke started ahead of the render; set only on the stamp handed to
    *  that preview compile. */
   coalescedAtMs?: number
}

/** One native compile shared by every identical call: the files that identify it, the pages whose fields it asked
 *  for (null for every page), its result, and its stamp. */
interface SharedCompile {
   files:      SourceFile[]
   fieldPages: ReadonlySet<number> | null
   promise:    Promise<TypstPreviewResult>
   stamp:      InvokeStamp
}

// Coalesces identical compiles onto one native invoke: the last requested bundle with its in-flight (or resolved)
// result. Two render panes recompiling the same edit, or an unchanged recompile, then share a single compile
// instead of doing the work twice. Only the latest bundle is kept; a new one replaces it. A compile started ahead
// of the render waits in its own slot until the preview compile of the same bundle takes it, so a compile started
// meanwhile cannot push it out.
let lastCompile:  SharedCompile | null = null
let aheadCompile: SharedCompile | null = null
let invokesInFlight = 0
// Preview compiles between their call and their result, invoking or not yet: one still preparing its images has no
// invoke in flight, and a compile started ahead meanwhile would race it to the compiler.
let previewsRunning = 0

// The asset resolver of the last preparation and the images it covered, which a compile started ahead of the
// render reuses while the document still holds the same images.
let lastPrepared: { dataUrls: readonly string[]; assetPathFor: AssetPathResolver } | null = null

// The bundle the last compile started ahead of the render emitted, and what it emitted it from. The preview compile of
// that same document object takes it as its first pass instead of emitting the whole document again.
let lastAheadEmit: {
   document: TypstDocument; envelope: TypstEnvelope; dataUrls: readonly string[]; quarantine: ReadonlyMap<NodeId, QuarantinedNode>; bundle: WrittenSource
} | null = null

// The raw nodes the last compile of a tab held out, which the next compile of an edit there holds out from its first pass.
let lastCarry: QuarantineCarry | null = null

// The preview bundle emitted or patched last, which the next one is patched from, and the edit each patched bundle
// made to the main source of the one before.
let lastPreviewBundle: EmittedBundle | null = null
const mainEdits = new WeakMap<WrittenSource, MainEdit>()

// Development builds hold every patched bundle to the whole emit of its document, and take the whole emit when they
// differ.
const CHECKS_PATCHES = import.meta.env.DEV

/** The preview bundle of a document with the stand-ins of `quarantine`, its images `dataUrls` named by
 *  `assetPathFor`: the bundle emitted last patched when the edit allows it (bundlePatch.ts), else emitted whole.
 *  Either way it becomes the bundle the next one is patched from. */
function previewBundle(
   document: TypstDocument, envelope: TypstEnvelope, assetPathFor: AssetPathResolver, dataUrls: readonly string[], quarantine: ReadonlyMap<NodeId, QuarantinedNode>,
): WrittenSource {
   const base = lastPreviewBundle
   if (base !== null && base.document === document && base.assetPathFor === assetPathFor && isSameEnvelope(base.envelope, envelope) && isSameQuarantine(base.quarantine, quarantine)) {
      return base.bundle
   }
   const patched = base === null ? null : patchPreviewBundle(base, document, envelope, assetPathFor, dataUrls, quarantine)
   let emitted: EmittedBundle
   if (patched !== null && (!CHECKS_PATCHES || isSameBundle(patched.emitted.bundle, emitTypstDocument(document, envelope, previewEmitOptions(assetPathFor, quarantine))))) {
      emitted = patched.emitted
      mainEdits.set(emitted.bundle, patched.edit)
   } else {
      if (patched !== null) reportError('typst.compile.preview', new Error('a patched preview bundle differs from the whole emit'))
      emitted = emitPreviewBundle(document, envelope, assetPathFor, dataUrls, quarantine)
   }
   lastPreviewBundle = emitted
   return emitted.bundle
}

// The first invoke of a compile and the retries it may need: once with full texts after a splice that did not apply,
// or with full tables after a table patch that did not, and once holding no key after a page or field key that was
// gone.
const MAX_INVOKES = 3

/** Emit the document's project bundle and compile it to page descriptors and node boxes through the native
 *  command. Off-desktop there is no compiler, so this returns the NOT_TAURI sentinel; a thrown invoke (a
 *  compiler crash, a missing command) is caught and surfaced as a failed result rather than rejecting. Nodes
 *  that fail on their own are quarantined and the rest compiles again (see compileWithQuarantine), with
 *  `history` supplying their stand-ins and `wording` their error panels' text; a compile answering an edit
 *  (`history.isEditing`) holds the raw nodes the tab's last compile held out from its first pass. Identical
 *  compiles coalesce onto one invoke, so N render panes cost one compile per pass. Plain raster images are registered with the compiler
 *  first and named by path in the source. `onInvokeStart` receives the stamp of each serving invoke (the shared
 *  one when the call coalesced), for the latency trace; `onEmit` receives the start and end time of each emission
 *  of the sources (one per quarantine pass), when given. A `priorityPage` comes back rendered with the result. A
 *  call that coalesces onto an invoke shares that invoke's priority page, whatever its own. `documentKey` names the
 *  preview session of a document tab; without one every file goes in full and no page is held. */
export async function compileTypstPreview(
   document:      TypstDocument,
   envelope:      TypstEnvelope,
   onInvokeStart: ((stamp: InvokeStamp) => void) | undefined,
   history:       QuarantineHistory,
   wording:       QuarantinePanelWording,
   onEmit?:       (startedAtMs: number, endedAtMs: number) => void,
   priorityPage:  PriorityPage | null = null,
   documentKey:   string | null = null,
): Promise<TypstPreviewResult> {
   if (!isTauri()) return failedPreviewResult([NOT_TAURI_SENTINEL])

   previewsRunning += 1
   try {
      return await runPreviewCompile(document, envelope, onInvokeStart, history, wording, onEmit, priorityPage, documentKey)
   } finally {
      previewsRunning -= 1
   }
}

/** The body of compileTypstPreview, counted in `previewsRunning` while it runs. */
async function runPreviewCompile(
   document:      TypstDocument,
   envelope:      TypstEnvelope,
   onInvokeStart: ((stamp: InvokeStamp) => void) | undefined,
   history:       QuarantineHistory,
   wording:       QuarantinePanelWording,
   onEmit:        ((startedAtMs: number, endedAtMs: number) => void) | undefined,
   priorityPage:  PriorityPage | null,
   documentKey:   string | null,
): Promise<TypstPreviewResult> {
   const session = sessionFor(documentKey)
   const ahead = aheadEmitOf(document, envelope)
   const dataUrls = ahead?.dataUrls ?? collectImageDataUrls(document)
   const assetPathFor = await nativeAssetTable.prepare(dataUrls)
   lastPrepared = { dataUrls, assetPathFor }
   let hasReregistered = false
   const compile = async (bundle: WrittenSource): Promise<TypstPreviewResult> => {
      const result = await compileBundleCoalesced(bundle, document, priorityPage, session, onInvokeStart)
      if (hasReregistered || !result.errors.some(isMissingAssetMessage)) return result
      // The compiler lost images it was sent earlier (it restarted). Send them again and retry once, before the
      // quarantine loop would hold the image blocks out as broken.
      hasReregistered = true
      await reregisterNativeAssets(dataUrls)
      forgetCoalescedCompile(bundle)
      return compileBundleCoalesced(bundle, document, priorityPage, session, onInvokeStart)
   }
   const isRawNode = (nodeId: NodeId): boolean => findNode(document, nodeId)?.node.kind === 'raw'
   const carried = history.isEditing ? carriedRawNodes(lastCarry, documentKey, document) : NO_CARRIED_NODES
   let finalQuarantine: ReadonlyMap<NodeId, QuarantinedNode> = new Map()
   const emit = (quarantine: ReadonlyMap<NodeId, QuarantinedNode>): WrittenSource => {
      finalQuarantine = new Map(quarantine)
      if (ahead !== null && isSameQuarantine(ahead.quarantine, quarantine)) return ahead.bundle
      const startedAtMs = onEmit === undefined ? 0 : performance.now()
      // A quarantine of raw nodes alone is the one the next edit's first pass carries, so its bundle is the one to
      // patch the next from; any other is emitted for this pass only.
      const written = [...quarantine.keys()].every(isRawNode)
         ? previewBundle(document, envelope, assetPathFor, dataUrls, quarantine)
         : emitTypstDocument(document, envelope, previewEmitOptions(assetPathFor, quarantine))
      onEmit?.(startedAtMs, performance.now())
      return written
   }
   const result = await compileWithQuarantine(emit, compile, history, wording, {
      isRawNode,
      carried,
      changedIds: () => changedRawIds(document, history.lastGoodNodes),
   })
   if (documentKey !== null) lastCarry = nextQuarantineCarry(documentKey, document, history, result, finalQuarantine)
   if (!result.ok) return result
   const pages = session?.pages ?? createPreviewPageStore()
   return { ...result, clickMap: placeInContainers(pages, result.clickMap, result.pages, document) }
}

/** Starts the native compile of the document's first pass at once, without waiting on anything, so the compiler
 *  works while the app renders the edit; the preview compile of the same document then coalesces onto it instead
 *  of invoking again. Nothing starts (false) off-desktop, while another preview invoke is in the compiler or a preview
 *  compile is still preparing one (the compile scheduler keeps only the newest edit for then), when the document holds images the last preparation did
 *  not cover, or when emitting throws (the preview compile reports it). A `priorityPage` comes back rendered with the
 *  result, as for the preview compile. */
export function compileTypstPreviewAhead(
   document: TypstDocument, envelope: TypstEnvelope, requestedAtMs: number, priorityPage: PriorityPage | null,
): boolean {
   if (!isTauri() || invokesInFlight > 0 || previewsRunning > 0 || lastPrepared === null) return false
   const prepared = lastPrepared
   const dataUrls = collectImageDataUrls(document)
   if (dataUrls.length !== prepared.dataUrls.length || dataUrls.some((dataUrl, index) => dataUrl !== prepared.dataUrls[index])) return false
   // An ahead compile answers an edit: it holds out what the preview compile of that edit will.
   const quarantine = carriedQuarantine(carriedRawNodes(lastCarry, currentSession?.documentKey ?? null, document))
   let bundle: WrittenSource
   const emitStartedAtMs = performance.now()
   try {
      bundle = previewBundle(document, envelope, prepared.assetPathFor, dataUrls, quarantine)
   } catch {
      // The preview compile emits the same document and reports the failure.
      return false
   }
   const emitMs = performance.now() - emitStartedAtMs
   lastAheadEmit = { document, envelope, dataUrls, quarantine, bundle }
   aheadCompile = startNativeCompile(bundle, document, priorityPage, currentSession, { requestedAtMs, emitMs })
   return true
}

/** The emission of the last compile started ahead of the render, when it was made from this very document object
 *  with the same envelope: emitting is pure, so its bundle is what emitting again with its quarantine would give. */
function aheadEmitOf(document: TypstDocument, envelope: TypstEnvelope): typeof lastAheadEmit {
   const ahead = lastAheadEmit
   if (ahead === null || ahead.document !== document) return null
   return isSameEnvelope(ahead.envelope, envelope) ? ahead : null
}

/** True when two bundles hold the same files. The node table is derived from the files, so the files alone
 *  identify a compile. */
function hasSameFiles(left: readonly SourceFile[], right: readonly SourceFile[]): boolean {
   return left.length === right.length && left.every((file, index) => file.path === right[index].path && file.text === right[index].text)
}

/** Drops the shared result for this compile, so the next identical call invokes the compiler again. */
function forgetCoalescedCompile(bundle: WrittenSource): void {
   const files = bundleFiles(bundle)
   if (lastCompile !== null && hasSameFiles(lastCompile.files, files)) lastCompile = null
   if (aheadCompile !== null && hasSameFiles(aheadCompile.files, files)) aheadCompile = null
}

/** The pages whose fields a compile in a session asks for, null for every page (a compile in no session). */
function fieldPagesOf(session: PreviewSession | null, priorityPage: PriorityPage | null): ReadonlySet<number> | null {
   return session === null ? null : new Set(fieldPagesWanted(session.documentKey, priorityPage?.page ?? null))
}

/** Whether a shared compile asked for the fields of every page in `wanted`. */
function coversFieldPages(shared: SharedCompile, wanted: ReadonlySet<number> | null): boolean {
   if (shared.fieldPages === null) return true
   if (wanted === null) return false
   return [...wanted].every(page => shared.fieldPages?.has(page))
}

/** One native compile of an emitted bundle, shared with any identical call still in flight, or with the identical
 *  compile started ahead of the render, when that compile asked for the fields of every page this one wants. The
 *  document names the ranges of text whose pieces are boxed. */
function compileBundleCoalesced(
   bundle: WrittenSource, document: TypstDocument, priorityPage: PriorityPage | null, session: PreviewSession | null,
   onInvokeStart?: (stamp: InvokeStamp) => void,
): Promise<TypstPreviewResult> {
   const files = bundleFiles(bundle)
   const wanted = fieldPagesOf(session, priorityPage)
   if (aheadCompile !== null && hasSameFiles(aheadCompile.files, files) && coversFieldPages(aheadCompile, wanted)) {
      lastCompile = aheadCompile
      aheadCompile = null
      onInvokeStart?.({ ...lastCompile.stamp, coalescedAtMs: performance.now() })
      return lastCompile.promise
   }
   if (lastCompile !== null && hasSameFiles(lastCompile.files, files) && coversFieldPages(lastCompile, wanted)) {
      onInvokeStart?.(lastCompile.stamp)
      return lastCompile.promise
   }
   const started = startNativeCompile(bundle, document, priorityPage, session, null)
   lastCompile = started
   onInvokeStart?.(started.stamp)
   return started.promise
}

/** Invokes the native compile of a bundle in a preview session. The node, atom and leaf tables are built before the
 *  invoke is stamped, so the stamp marks the moment the request leaves for the compiler. A request whose splices did
 *  not apply goes again with those files in full, one whose table patch did not goes again with the tables in full,
 *  and a response naming a key no longer held goes again holding none; each is logged under the latency trace. The
 *  priority page's image starts decoding as soon as the response lands, before the result goes anywhere else. */
function startNativeCompile(
   bundle: WrittenSource, document: TypstDocument, priorityPage: PriorityPage | null, session: PreviewSession | null, ahead: InvokeStamp['ahead'],
): SharedCompile {
   const files = bundleFiles(bundle)
   const tables: PreviewTables = {
      nodes:  [...nodeTable(bundle.sourceMap), ...atomTable(bundle.sourceMap), ...rangeAtomTable(bundle.sourceMap, document)],
      leaves: textLeafTable(bundle.sourceMap),
   }
   const fieldPages = fieldPagesOf(session, priorityPage)
   const requestParts = {
      ...(priorityPage === null ? {} : { priorityPage: withRasterBase(priorityPage) }),
      ...(fieldPages === null ? {} : { fieldPages: [...fieldPages] }),
   }
   const pages = session?.pages ?? createPreviewPageStore()
   const stamp: InvokeStamp = { startedAtMs: performance.now(), ahead }
   invokesInFlight += 1
   let shared: SharedCompile | null = null
   const promise = (async (): Promise<TypstPreviewResult> => {
      const transfer: PreviewTransfer = { requestBytes: 0, responseBytes: 0 }
      let fullPaths: ReadonlySet<string> = new Set()
      let holdsPages = session !== null
      let isFullTablesForced = false
      try {
         for (let invokes = 1; ; invokes += 1) {
            const held: HeldKeys = holdsPages ? holdKeys(pages) : { pages: [], fields: [] }
            const updates = fileUpdates(session, files, fullPaths, mainEdits.get(bundle))
            const request = {
               session: session?.id ?? '', files: updates.updates, ...tablesUpdate(session, tables, updates, isFullTablesForced), ...requestParts,
               held: held.pages, heldFields: held.fields,
            }
            const body = REQUEST_TEXT.encode(JSON.stringify(request))
            transfer.requestBytes += body.byteLength
            let response: ArrayBuffer
            try {
               response = await invoke<ArrayBuffer>('compile_typst_preview', body)
            } finally {
               releaseHeldKeys(pages, held)
            }
            const invokeResolvedAtMs = performance.now()
            transfer.responseBytes += response.byteLength
            const { result, image } = readPreviewResponse(response)
            const isLastInvoke = invokes >= MAX_INVOKES
            if (result.resync !== undefined && result.resync.length > 0 && !isLastInvoke) {
               noteTraceResync(`full text of ${result.resync.join(', ')}`)
               fullPaths = new Set(result.resync)
               continue
            }
            if (result.tablesResync === true && !isLastInvoke) {
               noteTraceResync('full tables')
               isFullTablesForced = true
               continue
            }
            const merged = result.ok ? mergePreviewPages(pages, result.pageKeys ?? [], result.pageData ?? [], result.fieldData ?? []) : NO_PAGES
            if (merged === null && !isLastInvoke) {
               noteTraceResync('every page')
               holdsPages = false
               continue
            }
            if (merged === null) return { ...failedPreviewResult(['the preview named a page it never sent']), transfer }
            if (session !== null && result.ok) {
               // Without a text field there is nothing to walk, so every page counts as walked.
               const keys = result.pageKeys ?? []
               noteFieldPagesWalked(session.documentKey, tables.leaves.length === 0 ? new Set(keys.keys()) : pagesWithFields(pages, keys))
            }
            const imagePage = priorityPage === null ? undefined : result.pages[priorityPage.page]
            if (image !== null && priorityPage !== null && imagePage !== undefined) prefetchPageImage(imagePage.hash, priorityPage.milli / 1000, image, priorityPage.page, result.pageImage ?? null)
            return { ...placeDiagnostics(result, bundle.sourceMap, merged), transfer, invokeResolvedAtMs }
         }
      } catch (error) {
         // Drop the shared compile on failure so the next attempt re-invokes rather than returning the error forever.
         if (lastCompile === shared) lastCompile = null
         if (aheadCompile === shared) aheadCompile = null
         // The call itself failed (a crash, a lost command), not the document: logged, and shown in the pane
         // like an error so the page says why it stopped updating. Lost images are sent again and retried
         // first, so they are not a failure yet.
         if (!isMissingAssetMessage(String(error))) reportError('typst.compile.preview', error)
         return failedPreviewResult([String(error)])
      } finally {
         invokesInFlight -= 1
      }
   })()
   shared = { files, fieldPages, promise, stamp }
   return shared
}
