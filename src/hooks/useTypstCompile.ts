// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Type Imports --
import type { DocMeta, Section } from '../types'
import type { DocFormat } from '../lib/format'

// -- Lib Imports --
import { compileTypstPreview, type TypstCompileResult } from '../lib/typst/compilePreview'

// #############
// # CONSTANTS #
// #############

// Auto-recompile a beat after the document settles, so a burst of edits renders once, not per keystroke.
const COMPILE_DEBOUNCE_MS = 300

// ########
// # HOOK #
// ########

export interface TypstCompileState {
   /** The latest compile result, or null before the first compile resolves. */
   result:      TypstCompileResult | null
   /** True while a compile is in flight, for a spinner. */
   isCompiling: boolean
   /** Force an immediate recompile, skipping the debounce (a manual refresh button). */
   recompile:   () => void
}

/**
 * Compiles the active document to per-page SVG + click-map through the native compiler, on a debounce as
 * the document settles and on an explicit refresh. Shared by the Typst preview pane and the Typst canvas
 * editor so the compile scaffold (stale-drop token, mount guard, debounce) lives in one place. Native-only:
 * off-desktop `compileTypstPreview` resolves to the desktop-only sentinel result rather than throwing.
 */
export function useTypstCompile(
   meta:      DocMeta,
   sections:  Section[],
   format:    DocFormat | undefined,
   docTheme:  'light' | 'dark',
   docAccent: string,
): TypstCompileState {
   const [result, setResult]         = useState<TypstCompileResult | null>(null)
   const [isCompiling, setCompiling] = useState(false)

   // A compile can outlive the render that started it. The token drops a stale result once a newer compile
   // has begun, and the mount flag drops one that resolves after the consumer unmounts.
   const requestTokenRef = useRef(0)
   const mountedRef      = useRef(true)
   useEffect(() => {
      mountedRef.current = true
      return () => { mountedRef.current = false }
   }, [])

   // The latest compile closure, refreshed as the document changes, so the debounce timer and the refresh
   // button both act on current inputs without re-arming the timer on every render.
   const compileRef = useRef<() => Promise<void>>(null!)
   useEffect(() => {
      compileRef.current = async () => {
         const token = ++requestTokenRef.current
         setCompiling(true)
         const compiled = await compileTypstPreview(meta, sections, { format, docTheme, docAccent })
         if (!mountedRef.current || token !== requestTokenRef.current) return
         setResult(compiled)
         setCompiling(false)
      }
   }, [meta, sections, format, docTheme, docAccent])

   // Debounced auto-recompile as the document settles; the refresh button skips the wait.
   useEffect(() => {
      const timer = setTimeout(() => { void compileRef.current() }, COMPILE_DEBOUNCE_MS)
      return () => clearTimeout(timer)
   }, [meta, sections, format, docTheme, docAccent])

   function recompile(): void {
      void compileRef.current()
   }

   return { result, isCompiling, recompile }
}
