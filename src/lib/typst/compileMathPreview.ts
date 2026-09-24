/*
 * The Typst math live-preview seam: wraps a bare Typst math expression in a minimal, auto-sized,
 * margin-free, transparent page and compiles it to a single SVG through the native command, so the math
 * block editor can preview a Typst equation the same way TypstPreviewPanel previews a whole document.
 * Native-only: off-desktop the call resolves to the NOT_TAURI sentinel the editor maps to a desktop-only note.
 */

// -- Library Imports --
import { invoke } from '@tauri-apps/api/core'

// -- Platform Imports --
import { isTauri } from '../platform'

// -- Seam Imports --
import { NOT_TAURI_SENTINEL, type TypstCompileResult } from './compilePreview'

// #############
// # CONSTANTS #
// #############

/** The text size the preview equation is set at. The editor sizes the SVG in `em` against it, so the
 *  equation follows the document's font size and the block's display scale like the LaTeX MathML does. */
export const TYPST_MATH_BASE_PT = 11

// An ink no one picks on purpose. The compiled SVG writes it as a literal hex, which is then swapped for
// `currentColor` so default-colored glyphs take the document's text color in either theme, while colors the
// author set explicitly survive untouched.
const SENTINEL_INK_HEX = '#010203'

// ###########
// # HELPERS #
// ###########

/** Swaps the sentinel ink for `currentColor` on every compiled page. */
function inheritTextColor(result: TypstCompileResult): TypstCompileResult {
   if (!result.ok) return result
   return { ...result, pages: result.pages.map(svg => svg.replaceAll(SENTINEL_INK_HEX, 'currentColor')) }
}

/** Compile a bare Typst math expression to a single-page SVG. The expression drops into a display
 *  equation on an auto-sized, margin-free, transparent page, so the result is just the rendered formula.
 *  Off-desktop there is no compiler, so this returns the NOT_TAURI sentinel; a thrown invoke (a compiler
 *  crash, a missing command) is caught and surfaced as a failed result rather than rejecting. */
export async function compileTypstMath(typstMath: string): Promise<TypstCompileResult> {
   if (!isTauri()) {
      return { ok: false, pages: [], errors: [NOT_TAURI_SENTINEL], warnings: [], clickMap: [] }
   }

   const source = [
      '#set page(width: auto, height: auto, margin: 0pt, fill: none)',
      `#set text(size: ${TYPST_MATH_BASE_PT}pt, fill: rgb("${SENTINEL_INK_HEX}"))`,
      `$ ${typstMath} $`,
   ].join('\n')

   // No labels: the math preview needs no click-map, just the rendered SVG.
   try {
      return inheritTextColor(await invoke<TypstCompileResult>('compile_typst_to_svg', { source, labels: [] }))
   } catch (error) {
      return { ok: false, pages: [], errors: [String(error)], warnings: [], clickMap: [] }
   }
}
