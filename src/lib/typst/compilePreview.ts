/*
 * The Typst compile-preview seam: serialize the document, then hand the source to the native compiler
 * command and get back a descriptor per page (its visual hash and size) plus a click-map (a rendered region
 * per model block). The page images themselves are fetched by hash from the `typstpage` URI scheme, so a page
 * an edit did not touch is never transferred again. Mirrors exportTypst; the emitter builds the source and the
 * Rust side does the compile, the hashing and the introspection walk. Native-only: the browser PWA has no
 * compiler, so the call resolves to a sentinel result the preview panel maps to a localized "desktop only" note.
 */

// -- Library Imports --
import { invoke } from '@tauri-apps/api/core'

// -- Type Imports --
import type { Block, DocMeta, Section } from '../../types'

// -- Platform Imports --
import { isTauri } from '../platform'

// -- Emitter Imports --
import { documentToTypst, type TypstEmitOptions } from './emitter'
import {
   compileWithQuarantine, type QuarantineHistory, type QuarantinedBlockReport, type QuarantinePanelWording,
} from './quarantineCompile'
import { isMissingAssetMessage } from './assetTable'
import { nativeAssetTable, reregisterNativeAssets } from './nativeAssetTable'

/** The single `errors` entry returned off-desktop, so the panel can show its localized "desktop only"
 *  note instead of a raw compiler message. Left unlocalized on purpose; the panel maps it to a string. */
export const NOT_TAURI_SENTINEL = 'NOT_TAURI'

/** One labeled block's on-page footprint from the compiler's introspection walk: the block id it was
 *  emitted with, its 0-based page index (aligned with `pages`), and its bounding box in Typst points (the
 *  page size uses the same unit, so a page's pt->px scale maps these straight to screen). */
export interface ClickRegion {
   id:     string
   page:   number
   x:      number
   y:      number
   width:  number
   height: number
}

/** How long the native side spent in `typst::compile` and after it, in milliseconds: SVG rendering for the
 *  math preview, page hashing for the live preview. */
export interface TypstCompileTimings {
   compileMs: number
   renderMs:  number
}

/** One compiler diagnostic and the block it points into: `blockId` is the bare block id (no `blk-` prefix),
 *  or null when it sits outside every block (the preamble, a section heading) or could not be placed.
 *  `blockLine` is the 1-based line counted from the start of that block's content, null without a block.
 *  `hints` are the compiler's follow-up suggestions, absent from an older native build. */
export interface TypstDiagnostic {
   message:    string
   severity:   'error' | 'warning'
   blockId:    string | null
   blockLine?: number | null
   hints?:     string[]
}

/** One live preview page: the hash of what it looks like, which names its image (an unchanged page keeps its
 *  hash across compiles), and its size in Typst points. */
export interface TypstPageDescriptor {
   hash:     string
   widthPt:  number
   heightPt: number
}

/** The fields every native compile result carries, camelCase across the invoke boundary. `errors` /
 *  `warnings` are human-readable diagnostic lines; `diagnostics` repeats them with their severity and block;
 *  `clickMap` ties a rendered region to its model block (empty unless the source was instrumented). When `ok`
 *  is false `pages` may be empty and `errors` carries at least one line. `timings` and `diagnostics` are absent
 *  on a result built on this side (off-desktop, or a failed invoke). */
interface TypstCompileResultFields {
   ok:           boolean
   errors:       string[]
   warnings:     string[]
   diagnostics?: TypstDiagnostic[]
   clickMap:     ClickRegion[]
   timings?:     TypstCompileTimings
}

/** The SVG compile command's result, one SVG document string per page in order. The math block preview
 *  reads it. */
export interface TypstCompileResult extends TypstCompileResultFields {
   pages: string[]
}

/** The live preview's result: one descriptor per page in order. `quarantined`, set on this side, lists the
 *  blocks held out of an otherwise good compile. */
export interface TypstPreviewResult extends TypstCompileResultFields {
   pages:        TypstPageDescriptor[]
   quarantined?: QuarantinedBlockReport[]
}

/** A failed preview result built on this side, carrying only its error lines. */
export function failedPreviewResult(errors: string[]): TypstPreviewResult {
   return { ok: false, pages: [], errors, warnings: [], clickMap: [] }
}

/** The `blk-{id}` label for every block in the document, in reading order, recursing into container
 *  columns. Handed to the compiler so its frame-walk can key each labeled region back to a block id. */
function collectBlockLabels(sections: Section[]): string[] {
   const labels: string[] = []
   const visit = (blocks: Block[]): void => {
      for (const block of blocks) {
         labels.push(`blk-${block.id}`)
         if (block.left)  visit(block.left)
         if (block.right) visit(block.right)
      }
   }
   for (const section of sections) visit(section.blocks)
   return labels
}

// Coalesces identical compiles onto one native invoke: the last requested source keyed to its in-flight (or
// resolved) promise. Two render panes recompiling the same edit, or an unchanged recompile, then share a
// single compile instead of doing the work twice. Only the latest source is kept; a new source replaces it.
let lastCompileKey:     string | null = null
let lastCompilePromise: Promise<TypstPreviewResult> | null = null
let lastInvokeStartedAtMs = 0

/** Serialize the document to instrumented Typst source and compile it to page descriptors + a click-map
 *  through the native command. Off-desktop there is no compiler, so this returns the NOT_TAURI sentinel; a
 *  thrown invoke (a compiler crash, a missing command) is caught and surfaced as a failed result rather
 *  than rejecting. The source is instrumented (editor-only labels) so the click-map can be built. Blocks
 *  that fail on their own are quarantined and the rest compiles again (see compileWithQuarantine), with
 *  `history` supplying their stand-ins and `wording` their error panels' text. Identical compiles (same
 *  effective source + labels) coalesce onto one invoke, so N render panes cost one compile per pass. Plain
 *  raster images are registered with the compiler first and named by path in the source. `onInvokeStart`
 *  receives the performance.now() time each serving invoke began (the shared one when the call coalesced),
 *  for the latency trace. */
export async function compileTypstPreview(
   meta:          DocMeta,
   sections:      Section[],
   options:       TypstEmitOptions | undefined,
   onInvokeStart: ((startedAtMs: number) => void) | undefined,
   history:       QuarantineHistory,
   wording:       QuarantinePanelWording,
): Promise<TypstPreviewResult> {
   if (!isTauri()) return failedPreviewResult([NOT_TAURI_SENTINEL])

   const labels = collectBlockLabels(sections)
   const assetPathFor = await nativeAssetTable.prepare(sections)
   let hasReregistered = false
   const compile = async (source: string): Promise<TypstPreviewResult> => {
      const result = await compileSourceCoalesced(source, labels, onInvokeStart)
      if (hasReregistered || !result.errors.some(isMissingAssetMessage)) return result
      // The compiler lost images it was sent earlier (it restarted). Send them again and retry once, before the
      // quarantine loop would hold the image blocks out as broken.
      hasReregistered = true
      await reregisterNativeAssets(sections)
      forgetCoalescedCompile(source, labels)
      return compileSourceCoalesced(source, labels, onInvokeStart)
   }
   return compileWithQuarantine(
      quarantine => documentToTypst(meta, sections, { ...options, instrument: true, quarantine, assetMode: 'table', assetPathFor }),
      compile,
      history,
      wording,
   )
}

function coalescingKey(source: string, labels: string[]): string {
   return `${labels.length}\u0000${source}`
}

/** Drops the shared result for this compile, so the next identical call invokes the compiler again. */
function forgetCoalescedCompile(source: string, labels: string[]): void {
   if (lastCompileKey !== coalescingKey(source, labels)) return
   lastCompileKey = null
   lastCompilePromise = null
}

/** One native compile of an already emitted source, shared with any identical call still in flight. */
function compileSourceCoalesced(
   source:         string,
   labels:         string[],
   onInvokeStart?: (startedAtMs: number) => void,
): Promise<TypstPreviewResult> {
   const key = coalescingKey(source, labels)
   if (key === lastCompileKey && lastCompilePromise !== null) {
      onInvokeStart?.(lastInvokeStartedAtMs)
      return lastCompilePromise
   }

   lastInvokeStartedAtMs = performance.now()
   onInvokeStart?.(lastInvokeStartedAtMs)
   const promise = (async (): Promise<TypstPreviewResult> => {
      try {
         return await invoke<TypstPreviewResult>('compile_typst_preview', { source, labels })
      } catch (error) {
         // Drop the cache on failure so the next attempt re-invokes rather than returning the error forever.
         if (lastCompileKey === key) {
            lastCompileKey = null
            lastCompilePromise = null
         }
         return failedPreviewResult([String(error)])
      }
   })()

   lastCompileKey = key
   lastCompilePromise = promise
   return promise
}
