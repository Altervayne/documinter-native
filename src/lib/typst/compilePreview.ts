/*
 * The Typst compile-preview seam: serialize the document, then hand the source to the native compiler
 * command and get back one SVG per page. Mirrors exportTypst; the emitter builds the source and the Rust
 * side does the render. Native-only: the browser PWA has no compiler, so the call resolves to a sentinel
 * result the preview panel maps to a localized "desktop only" note.
 */

// -- Library Imports --
import { invoke } from '@tauri-apps/api/core'

// -- Type Imports --
import type { DocMeta, Section } from '../../types'

// -- Platform Imports --
import { isTauri } from '../platform'

// -- Emitter Imports --
import { documentToTypst, type TypstEmitOptions } from './emitter'

/** The single `errors` entry returned off-desktop, so the panel can show its localized "desktop only"
 *  note instead of a raw compiler message. Left unlocalized on purpose; the panel maps it to a string. */
export const NOT_TAURI_SENTINEL = 'NOT_TAURI'

/** The native compiler's result, camelCase across the invoke boundary. `pages` holds one SVG document
 *  string per page in order; `errors` / `warnings` are human-readable diagnostic lines. When `ok` is
 *  false `pages` may be empty and `errors` carries at least one line. */
export interface TypstCompileResult {
   ok:       boolean
   pages:    string[]
   errors:   string[]
   warnings: string[]
}

/** Serialize the document to Typst source and compile it to per-page SVG through the native command.
 *  Off-desktop there is no compiler, so this returns the NOT_TAURI sentinel; a thrown invoke (a compiler
 *  crash, a missing command) is caught and surfaced as a failed result rather than rejecting. */
export async function compileTypstPreview(
   meta:     DocMeta,
   sections: Section[],
   options?: TypstEmitOptions,
): Promise<TypstCompileResult> {
   const source = documentToTypst(meta, sections, options)

   if (!isTauri()) {
      return { ok: false, pages: [], errors: [NOT_TAURI_SENTINEL], warnings: [] }
   }

   try {
      const result = await invoke<TypstCompileResult>('compile_typst_to_svg', { source })
      return result
   } catch (error) {
      return { ok: false, pages: [], errors: [String(error)], warnings: [] }
   }
}
