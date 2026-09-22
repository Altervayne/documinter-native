/*
 * The Typst math live-preview seam: wraps a bare Typst math expression in a minimal, auto-sized,
 * margin-free page and compiles it to a single SVG through the native command, so the math block editor
 * can preview a Typst equation the same way TypstPreviewPanel previews a whole document. Native-only:
 * off-desktop the call resolves to the NOT_TAURI sentinel the editor maps to a desktop-only note.
 */

// -- Library Imports --
import { invoke } from '@tauri-apps/api/core'

// -- Platform Imports --
import { isTauri } from '../platform'

// -- Seam Imports --
import { NOT_TAURI_SENTINEL, type TypstCompileResult } from './compilePreview'

/** Compile a bare Typst math expression to a single-page SVG. The expression drops into a display
 *  equation on an auto-sized, margin-free page, so the result is just the rendered formula. Off-desktop
 *  there is no compiler, so this returns the NOT_TAURI sentinel; a thrown invoke (a compiler crash, a
 *  missing command) is caught and surfaced as a failed result rather than rejecting. */
export async function compileTypstMath(typstMath: string): Promise<TypstCompileResult> {
   if (!isTauri()) {
      return { ok: false, pages: [], errors: [NOT_TAURI_SENTINEL], warnings: [], clickMap: [] }
   }

   const source = `#set page(width: auto, height: auto, margin: 0pt)\n$ ${typstMath} $`

   // No labels: the math preview needs no click-map, just the rendered SVG.
   try {
      return await invoke<TypstCompileResult>('compile_typst_to_svg', { source, labels: [] })
   } catch (error) {
      return { ok: false, pages: [], errors: [String(error)], warnings: [], clickMap: [] }
   }
}
