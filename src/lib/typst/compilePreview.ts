/*
 * The Typst compile-preview seam: serialize the document, then hand the source to the native compiler
 * command and get back one SVG per page plus a click-map (a rendered region per model block). Mirrors
 * exportTypst; the emitter builds the source and the Rust side does the render + the introspection walk.
 * Native-only: the browser PWA has no compiler, so the call resolves to a sentinel result the preview panel
 * maps to a localized "desktop only" note.
 */

// -- Library Imports --
import { invoke } from '@tauri-apps/api/core'

// -- Type Imports --
import type { Block, DocMeta, Section } from '../../types'

// -- Platform Imports --
import { isTauri } from '../platform'

// -- Emitter Imports --
import { documentToTypst, type TypstEmitOptions } from './emitter'

/** The single `errors` entry returned off-desktop, so the panel can show its localized "desktop only"
 *  note instead of a raw compiler message. Left unlocalized on purpose; the panel maps it to a string. */
export const NOT_TAURI_SENTINEL = 'NOT_TAURI'

/** One labeled block's on-page footprint from the compiler's introspection walk: the block id it was
 *  emitted with, its 0-based page index (aligned with `pages`), and its bounding box in Typst points (the
 *  page SVG's viewBox uses the same unit, so a page's pt->px scale maps these straight to screen). */
export interface ClickRegion {
   id:     string
   page:   number
   x:      number
   y:      number
   width:  number
   height: number
}

/** The native compiler's result, camelCase across the invoke boundary. `pages` holds one SVG document
 *  string per page in order; `errors` / `warnings` are human-readable diagnostic lines; `clickMap` ties a
 *  rendered region to its model block (empty unless the source was instrumented). When `ok` is false
 *  `pages` may be empty and `errors` carries at least one line. */
export interface TypstCompileResult {
   ok:       boolean
   pages:    string[]
   errors:   string[]
   warnings: string[]
   clickMap: ClickRegion[]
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
let lastCompilePromise: Promise<TypstCompileResult> | null = null

/** Serialize the document to instrumented Typst source and compile it to per-page SVG + a click-map
 *  through the native command. Off-desktop there is no compiler, so this returns the NOT_TAURI sentinel; a
 *  thrown invoke (a compiler crash, a missing command) is caught and surfaced as a failed result rather
 *  than rejecting. The source is instrumented (editor-only labels) so the click-map can be built.
 *  Identical calls (same source + labels) coalesce onto one invoke, so N render panes cost one compile. */
export async function compileTypstPreview(
   meta:     DocMeta,
   sections: Section[],
   options?: TypstEmitOptions,
): Promise<TypstCompileResult> {
   const source = documentToTypst(meta, sections, { ...options, instrument: true })

   if (!isTauri()) {
      return { ok: false, pages: [], errors: [NOT_TAURI_SENTINEL], warnings: [], clickMap: [] }
   }

   const labels = collectBlockLabels(sections)
   const key = `${labels.length}\u0000${source}`
   if (key === lastCompileKey && lastCompilePromise !== null) {
      return lastCompilePromise
   }

   const promise = (async (): Promise<TypstCompileResult> => {
      try {
         return await invoke<TypstCompileResult>('compile_typst_to_svg', { source, labels })
      } catch (error) {
         // Drop the cache on failure so the next attempt re-invokes rather than returning the error forever.
         if (lastCompileKey === key) {
            lastCompileKey = null
            lastCompilePromise = null
         }
         return { ok: false, pages: [], errors: [String(error)], warnings: [], clickMap: [] }
      }
   })()

   lastCompileKey = key
   lastCompilePromise = promise
   return promise
}
