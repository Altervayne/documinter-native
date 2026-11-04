/*
 * The Typst compile-preview seam: emit the document's project bundle (main source plus side files, with its
 * source map), hand the files and the node table to the native compiler command, and get back a descriptor per
 * page (its visual hash and size), each node's boxes on the pages, and the diagnostics as file byte ranges. The
 * frontend places each diagnostic in its node through the source map. The page images themselves are fetched by
 * hash from the `typstpage` URI scheme, so a page an edit did not touch is never transferred again. Native-only:
 * the browser PWA has no compiler, so the call resolves to a sentinel result the preview panel maps to a
 * localized "desktop only" note.
 */

// -- Library Imports --
import { invoke } from '@tauri-apps/api/core'

// -- Type Imports --
import type { WrittenSource } from './sourceWriter'
import type { NodeId, TypstDocument } from './model/types'
import type { QuarantinedNode } from './emitDocument'

// -- Platform Imports --
import { isTauri } from '../platform'
import { reportError } from '../errors'

// -- Emitter Imports --
import { emitTypstDocument, previewEmitOptions, type TypstEnvelope } from './emitDocument'
import { bundleFiles } from './sourceWriter'
import { locateInSourceMap, nodeTable, type SourceMap } from './sourceMap'
import { atomTable, rangeAtomTable, splitAtomBoxes, type AtomBox, type RangeBox } from './atomBoxes'
import {
   compileWithQuarantine, type QuarantineHistory, type QuarantinedBlockReport, type QuarantinePanelWording,
} from './quarantineCompile'
import { collectImageDataUrls, isMissingAssetMessage } from './assetTable'
import { regionsInContainers } from './regionGeometry'
import { nativeAssetTable, reregisterNativeAssets } from './nativeAssetTable'
import { textLeafTable } from './textLeafTable'
import { sendsLeafTable } from './typingSpike/spikeFlag'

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
 *  preview, page hashing for the live preview, the node boxes' glyph walk, and the text fields' walk when a leaf
 *  table was sent. */
export interface TypstCompileTimings {
   compileMs:   number
   renderMs:    number
   regionsMs?:  number
   geometryMs?: number
}

/** One glyph cluster of a text field: `[modelStart, modelEnd, x, advance]`, offsets in UTF-16 units of the field's
 *  text, x and advance in page points. Start and end are equal for a glyph standing for no text (an inserted
 *  hyphen). */
export type GeometryCluster = [number, number, number, number]

/** One line of a field on a page, in page points: the tallest ascender's top, the baseline, the height down to the
 *  deepest descender, and the clusters from left to right. */
export interface GeometryLine {
   top:      number
   baseline: number
   height:   number
   clusters: GeometryCluster[]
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

/** The preview command's result as it crosses the invoke boundary. */
interface NativePreviewResult extends TypstCompileResultFields<NativeDiagnostic> {
   pages:         TypstPageDescriptor[]
   textGeometry?: FieldGeometry[]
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
}

/** A failed preview result built on this side, carrying only its error lines. */
export function failedPreviewResult(errors: string[]): TypstPreviewResult {
   return { ok: false, pages: [], errors, warnings: [], clickMap: [] }
}

/** A native result with each diagnostic placed in its node through the bundle's source map. */
export function placeDiagnostics(result: NativePreviewResult, sourceMap: SourceMap): TypstPreviewResult {
   const { clickMap, atomBoxes, rangeBoxes } = splitAtomBoxes(result.clickMap)
   return {
      ...result,
      clickMap,
      atomBoxes,
      rangeBoxes,
      diagnostics: result.diagnostics?.map(diagnostic => ({
         ...diagnostic,
         ...locateInSourceMap(sourceMap, diagnostic.file, diagnostic.start, diagnostic.line),
      })),
   }
}

// Coalesces identical compiles onto one native invoke: the last requested bundle keyed to its in-flight (or
// resolved) promise. Two render panes recompiling the same edit, or an unchanged recompile, then share a single
// compile instead of doing the work twice. Only the latest bundle is kept; a new one replaces it.
let lastCompileKey:     string | null = null
let lastCompilePromise: Promise<TypstPreviewResult> | null = null
let lastInvokeStartedAtMs = 0

/** Emit the document's project bundle and compile it to page descriptors and node boxes through the native
 *  command. Off-desktop there is no compiler, so this returns the NOT_TAURI sentinel; a thrown invoke (a
 *  compiler crash, a missing command) is caught and surfaced as a failed result rather than rejecting. Nodes
 *  that fail on their own are quarantined and the rest compiles again (see compileWithQuarantine), with
 *  `history` supplying their stand-ins and `wording` their error panels' text. Identical compiles coalesce onto
 *  one invoke, so N render panes cost one compile per pass. Plain raster images are registered with the compiler
 *  first and named by path in the source. `onInvokeStart` receives the performance.now() time each serving
 *  invoke began (the shared one when the call coalesced), for the latency trace; `onEmit` receives the start and
 *  end time of each emission of the sources (one per quarantine pass), when given. */
export async function compileTypstPreview(
   document:      TypstDocument,
   envelope:      TypstEnvelope,
   onInvokeStart: ((startedAtMs: number) => void) | undefined,
   history:       QuarantineHistory,
   wording:       QuarantinePanelWording,
   onEmit?:       (startedAtMs: number, endedAtMs: number) => void,
): Promise<TypstPreviewResult> {
   if (!isTauri()) return failedPreviewResult([NOT_TAURI_SENTINEL])

   const dataUrls = collectImageDataUrls(document)
   const assetPathFor = await nativeAssetTable.prepare(dataUrls)
   let hasReregistered = false
   const compile = async (bundle: WrittenSource): Promise<TypstPreviewResult> => {
      const result = await compileBundleCoalesced(bundle, document, onInvokeStart)
      if (hasReregistered || !result.errors.some(isMissingAssetMessage)) return result
      // The compiler lost images it was sent earlier (it restarted). Send them again and retry once, before the
      // quarantine loop would hold the image blocks out as broken.
      hasReregistered = true
      await reregisterNativeAssets(dataUrls)
      forgetCoalescedCompile(bundle)
      return compileBundleCoalesced(bundle, document, onInvokeStart)
   }
   const emit = (quarantine: ReadonlyMap<NodeId, QuarantinedNode>): WrittenSource => {
      const startedAtMs = onEmit === undefined ? 0 : performance.now()
      const written = emitTypstDocument(document, envelope, previewEmitOptions(assetPathFor, quarantine))
      onEmit?.(startedAtMs, performance.now())
      return written
   }
   const result = await compileWithQuarantine(
      emit,
      compile,
      history,
      wording,
   )
   if (!result.ok) return result
   return { ...result, clickMap: regionsInContainers(result.clickMap, result.pages, document) }
}

// The node table is derived from the files, so the files alone identify a compile.
function coalescingKey(bundle: WrittenSource): string {
   return bundleFiles(bundle).map(file => `${file.path}\u0000${file.text}`).join('\u0000\u0000')
}

/** Drops the shared result for this compile, so the next identical call invokes the compiler again. */
function forgetCoalescedCompile(bundle: WrittenSource): void {
   if (lastCompileKey !== coalescingKey(bundle)) return
   lastCompileKey = null
   lastCompilePromise = null
}

/** One native compile of an emitted bundle, shared with any identical call still in flight. The document names
 *  the ranges of text whose pieces are boxed. */
function compileBundleCoalesced(bundle: WrittenSource, document: TypstDocument, onInvokeStart?: (startedAtMs: number) => void): Promise<TypstPreviewResult> {
   const key = coalescingKey(bundle)
   if (key === lastCompileKey && lastCompilePromise !== null) {
      onInvokeStart?.(lastInvokeStartedAtMs)
      return lastCompilePromise
   }

   lastInvokeStartedAtMs = performance.now()
   onInvokeStart?.(lastInvokeStartedAtMs)
   const promise = (async (): Promise<TypstPreviewResult> => {
      try {
         const result = await invoke<NativePreviewResult>('compile_typst_preview', {
            files: bundleFiles(bundle),
            nodes: [...nodeTable(bundle.sourceMap), ...atomTable(bundle.sourceMap), ...rangeAtomTable(bundle.sourceMap, document)],
            ...(sendsLeafTable() ? { leaves: textLeafTable(bundle.sourceMap) } : {}),
         })
         return placeDiagnostics(result, bundle.sourceMap)
      } catch (error) {
         // Drop the cache on failure so the next attempt re-invokes rather than returning the error forever.
         if (lastCompileKey === key) {
            lastCompileKey = null
            lastCompilePromise = null
         }
         // The call itself failed (a crash, a lost command), not the document: logged, and shown in the pane
         // like an error so the page says why it stopped updating. Lost images are sent again and retried
         // first, so they are not a failure yet.
         if (!isMissingAssetMessage(String(error))) reportError('typst.compile.preview', error)
         return failedPreviewResult([String(error)])
      }
   })()

   lastCompileKey = key
   lastCompilePromise = promise
   return promise
}
