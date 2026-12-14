import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { renderLatexToMathML, ensureTemmlStyles, isTemmlReady, onTemmlReady } from '../../../lib/math'
import { DEFAULT_MATH_SCALE, MATH_SCALE_STEPS, stepMathScale } from '../../../lib/mathScale'
import { buildSnippetInsertion } from '../../../lib/mathSymbols'
import { compileTypstMath, TYPST_MATH_BASE_PT } from '../../../lib/typst/compileMathPreview'
import { NOT_TAURI_SENTINEL, type TypstCompileResult } from '../../../lib/typst/compilePreview'
import { parsePageWidthPt } from '../../../lib/typst/svgMetrics'
import { MathSymbolPaletteContent } from '../../../molecules/MathSymbolPalette'
import { MathBuilderModal } from '../../../molecules/MathBuilderModal'
import { BlockEditorWindow } from '../../../molecules/BlockEditorWindow'
import { SegmentedIconToggle } from '../../../atoms/SegmentedIconToggle'
import type { MathBuilderKind, MatrixBracket } from '../../../lib/mathStructures'
import { useLang } from '../../../contexts/LangContext'
import type { Block } from '../../../types'

// Recompile the Typst equation preview a beat after typing settles, so a burst of keystrokes renders
// once. Matches TypstPreviewPanel's debounce.
const TYPST_PREVIEW_DEBOUNCE_MS = 300

/** Wrapper font-size for the rendered MathML (it scales with `em`). Normal size stays unset so the
 *  default markup is untouched, keeping in-app parity with the byte-identical HTML export. */
function mathScaleStyle(scale: number): { fontSize: string } | undefined {
   return scale === DEFAULT_MATH_SCALE ? undefined : { fontSize: `${scale}em` }
}

/** Sizes a compiled Typst equation in `em` from its width in points, so its glyphs match the surrounding
 *  font size (and the display scale on the wrapper) the way the LaTeX MathML does. */
function typstEquationWidth(svg: string): { width: string } | undefined {
   const widthPt = parsePageWidthPt(svg)
   return widthPt === null ? undefined : { width: `${widthPt / TYPST_MATH_BASE_PT}em` }
}

interface MathBlockProps {
   block: Block
   patch: (partial: Partial<Block>) => void
   readOnly?: boolean
}

/*
 * The bilingual math equation block. A block is authored in LaTeX (rendered to native MathML via Temml)
 * or in Typst math syntax (rendered by the embedded Typst compiler), toggled per block. Both sources are
 * kept side by side (`latex` and `typstMath`), so switching language never loses the other, and a LaTeX
 * equation is never auto-converted to Typst. One draft backs the single visible editor: it maps to the
 * active language's source and commits to that field on blur. Invalid input never breaks the document;
 * the error surfaces in the preview while the source stays editable. The Typst preview is native-only.
 */
export function MathBlock({ block, patch, readOnly }: MathBlockProps) {
   const { t } = useLang()

   const activeLang     = block.mathLang ?? 'latex'
   const activeSource   = activeLang === 'typst' ? (block.typstMath ?? '') : (block.latex ?? '')

   // One local draft for the visible editor, so the preview updates live without spamming a mutation;
   // committed on blur to the active language's field. Since only one language's editor shows at a time,
   // a single draft covers both.
   const [draft, setDraft] = useState(activeSource)
   const editing = useRef(false)

   // Symbol palette: an assisted-input tool over the LaTeX source, in a persistent draggable
   // BlockEditorWindow (a per-block tool, not a modal). The textarea ref lets an inserted snippet read
   // the live caret and hand focus back; focusOnOpen={false} keeps the textarea focused while inserting.
   const textareaRef = useRef<HTMLTextAreaElement>(null)
   const rootRef = useRef<HTMLDivElement>(null)
   const [paletteOpen,   setPaletteOpen]   = useState(false)
   // The math block's viewport rect at open time; the window sits offset from it, then clamps.
   const [paletteAnchor, setPaletteAnchor] = useState<DOMRect | null>(null)

   // A snippet insert mutates `draft` synchronously; this pending caret offset restores focus +
   // selection AFTER React commits the new value (via a layout effect keyed to it).
   const [pendingCaret, setPendingCaret] = useState<number | null>(null)

   // Structured-construct builder (matrix / cases / aligned). `builderKind` holds the open request;
   // `builderCaret` snapshots the selection at OPEN time, since the modal steals focus.
   const [builderKind,  setBuilderKind]  = useState<{ kind: MathBuilderKind; bracket?: MatrixBracket } | null>(null)
   const [builderCaret, setBuilderCaret] = useState<{ start: number; end: number } | null>(null)

   // Temml loads as a raw asset (see lib/math.ts), so on first paint it may not be ready. Track
   // readiness and re-render on load; until then show a placeholder rather than a transient load error.
   const [temmlReady, setTemmlReady] = useState(isTemmlReady())
   useEffect(() => onTemmlReady(() => setTemmlReady(true)), [])

   // Inject Temml's rendering-correction CSS once, so the in-app MathML matches export.
   useEffect(() => { ensureTemmlStyles() }, [])

   // External changes (undo, tab switch, load) and a language toggle sync the active source into the
   // draft only when not actively editing.
   useEffect(() => {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- gated on the editing ref, which a render-time sync would read mid-edit
      if (!editing.current) setDraft(activeSource)
   }, [activeSource])

   // ---- Typst equation preview ----
   // Compiled through the native command on a debounce. A stale compile is dropped by token, and one
   // that resolves after unmount by the mount flag. Off-desktop the seam returns the NOT_TAURI sentinel.
   const [typstResult, setTypstResult]       = useState<TypstCompileResult | null>(null)
   const [typstCompiling, setTypstCompiling] = useState(false)
   const typstTokenRef   = useRef(0)
   const typstMountedRef = useRef(true)
   useEffect(() => {
      typstMountedRef.current = true
      return () => { typstMountedRef.current = false }
   }, [])

   useEffect(() => {
      if (readOnly || activeLang !== 'typst') return
      const timer = setTimeout(() => {
         void (async () => {
            if (draft.trim() === '') {
               if (typstMountedRef.current) setTypstResult(null)
               return
            }
            const token = ++typstTokenRef.current
            setTypstCompiling(true)
            const compiled = await compileTypstMath(draft)
            if (!typstMountedRef.current || token !== typstTokenRef.current) return
            setTypstResult(compiled)
            setTypstCompiling(false)
         })()
      }, TYPST_PREVIEW_DEBOUNCE_MS)
      return () => clearTimeout(timer)
   }, [draft, activeLang, readOnly])

   // After a palette insert commits the new `draft`, put focus back with the caret at the computed
   // offset. Runs before paint so there is no visible jump.
   useLayoutEffect(() => {
      if (pendingCaret === null) return
      const textarea = textareaRef.current
      if (textarea) {
         textarea.focus()
         textarea.setSelectionRange(pendingCaret, pendingCaret)
      }
      // eslint-disable-next-line react-hooks/set-state-in-effect -- consumes the one-shot caret request so the same offset can be requested again
      setPendingCaret(null)
   }, [pendingCaret])

   // Commit the draft to the active language's field. A no-op when unchanged.
   function commitDraft(): void {
      editing.current = false
      if (draft === activeSource) return
      patch(activeLang === 'typst' ? { typstMath: draft } : { latex: draft })
   }

   // Core splice, shared by the palette insert (live selection) and the builder insert (a captured
   // caret). Resolves the snippet against the selection, splices it in, schedules the caret restore.
   // Marks `editing` but commits on blur. LaTeX-only, matching where the palette shows.
   function spliceInsertAt(insert: string, selectionStart: number, selectionEnd: number): void {
      const selectedText = draft.slice(selectionStart, selectionEnd)
      const { text, caretOffset } = buildSnippetInsertion(insert, selectedText)
      editing.current = true
      setDraft(draft.slice(0, selectionStart) + text + draft.slice(selectionEnd))
      setPendingCaret(selectionStart + caretOffset)
   }

   function insertSnippet(insert: string): void {
      const textarea = textareaRef.current
      if (!textarea) return
      spliceInsertAt(insert, textarea.selectionStart, textarea.selectionEnd)
   }

   // Open request from the palette: snapshot the selection before the modal steals focus, then open
   // the builder and close the palette.
   function openBuilder(kind: MathBuilderKind, bracket?: MatrixBracket): void {
      const textarea = textareaRef.current
      const start = textarea ? textarea.selectionStart : draft.length
      const end   = textarea ? textarea.selectionEnd   : draft.length
      setBuilderCaret({ start, end })
      setBuilderKind({ kind, bracket })
      setPaletteOpen(false)
   }

   // Builder Insert: splice the emitted LaTeX at the captured selection, then close the modal. The
   // pending-caret layout effect hands focus back.
   function insertFromBuilder(latex: string): void {
      const caret = builderCaret ?? { start: draft.length, end: draft.length }
      spliceInsertAt(latex, caret.start, caret.end)
      setBuilderKind(null)
      setBuilderCaret(null)
   }

   function togglePalette(): void {
      if (paletteOpen) { setPaletteOpen(false); return }
      // Anchor off the whole math block, so the window sits beside the source rather than the tiny button.
      setPaletteAnchor(rootRef.current?.getBoundingClientRect() ?? new DOMRect())
      setPaletteOpen(true)
   }

   // Display scale (absent = normal). Applied to the `.doc-math` wrapper, matching the HTML export.
   const scale      = block.mathScale ?? DEFAULT_MATH_SCALE
   const scaleStyle = mathScaleStyle(scale)

   // ================
   //  Read-only view
   // ================
   if (readOnly) {
      // A Typst equation has no in-canvas compiler here, so its source stands in as an honest fallback,
      // matching the offline HTML export; the live rendered preview lives in the editor.
      if (activeLang === 'typst') {
         const typstSource = (block.typstMath ?? '').trim()
         if (typstSource === '') return null
         return (
            <div className="doc-math">
               <code className="doc-math-error">{typstSource}</code>
            </div>
         )
      }
      const latex = (block.latex ?? '').trim()
      if (latex === '') return null   // an empty formula shows nothing in the read view
      if (!temmlReady) {
         return <div className="doc-math"><span className="math-loading">{t.blockMathLoading}</span></div>
      }
      const rendered = renderLatexToMathML(latex, true)
      return (
         <div className="doc-math" style={scaleStyle}>
            {rendered.ok
               ? <span dangerouslySetInnerHTML={{ __html: rendered.mathml }} />
               : <code className="doc-math-error">{latex}</code>}
         </div>
      )
   }

   // ============
   //  Editor view
   // ============
   const trimmed = draft.trim()
   // The LaTeX MathML preview only applies in LaTeX mode; in Typst mode the draft is Typst code.
   const rendered = activeLang !== 'latex' || trimmed === '' || !temmlReady ? null : renderLatexToMathML(trimmed, true)

   // Discrete size stepper (A- / A+): walk the allowed size steps, clamped, committing immediately.
   const atMinScale = scale <= MATH_SCALE_STEPS[0]
   const atMaxScale = scale >= MATH_SCALE_STEPS[MATH_SCALE_STEPS.length - 1]
   function changeScale(direction: 1 | -1): void {
      const next = stepMathScale(scale, direction)
      if (next === scale) return
      // Store the default as absent so unscaled blocks stay clean in serialization + JSON backup.
      patch({ mathScale: next === DEFAULT_MATH_SCALE ? undefined : next })
   }

   // Typst preview state, resolved once for the render below.
   const typstDesktopOnly = typstResult !== null && typstResult.errors.length === 1 && typstResult.errors[0] === NOT_TAURI_SENTINEL
   const typstHasPages    = typstResult !== null && typstResult.ok && typstResult.pages.length > 0
   const typstFailed      = typstResult !== null && !typstResult.ok && !typstDesktopOnly

   return (
      <div className="math-block" ref={rootRef}>
         <div className="math-toolbar">
            <SegmentedIconToggle
               options={[
                  { value: 'latex', label: t.blockMathLangLatex },
                  { value: 'typst', label: t.blockMathLangTypst },
               ]}
               value={activeLang}
               onChange={lang => { if (lang !== activeLang) patch({ mathLang: lang }) }}
               ariaLabel={t.blockMathLangLabel}
            />
            {activeLang === 'latex' && (
               <button
                  type="button"
                  className={paletteOpen ? 'math-palette-btn is-active' : 'math-palette-btn'}
                  onClick={togglePalette}
                  aria-label={t.blockMathInsertSymbol}
                  aria-expanded={paletteOpen}
                  title={t.blockMathInsertSymbol}
               >ƒ(x)</button>
            )}
            <span className="math-toolbar-spacer" />
            <span className="math-size-label">{t.blockMathSize}</span>
            <div className="math-size-stepper">
               <button
                  type="button"
                  className="math-size-btn"
                  onClick={() => changeScale(-1)}
                  disabled={atMinScale}
                  aria-label={t.blockMathSizeDecrease}
                  title={t.blockMathSizeDecrease}
               >A−</button>
               <span className="math-size-value">{Math.round(scale * 100)}%</span>
               <button
                  type="button"
                  className="math-size-btn"
                  onClick={() => changeScale(1)}
                  disabled={atMaxScale}
                  aria-label={t.blockMathSizeIncrease}
                  title={t.blockMathSizeIncrease}
               >A+</button>
            </div>
         </div>

         {activeLang === 'latex' ? (
            <>
               <textarea
                  ref={textareaRef}
                  className="math-source"
                  value={draft}
                  spellCheck={false}
                  placeholder={t.blockMathPlaceholder}
                  onFocus={() => { editing.current = true }}
                  onChange={event => setDraft(event.target.value)}
                  onBlur={commitDraft}
               />
               <div className="math-preview">
                  {trimmed !== '' && !temmlReady && <span className="math-loading">{t.blockMathLoading}</span>}
                  {trimmed === '' && <span className="math-empty">{t.blockMathEmpty}</span>}
                  {rendered?.ok && (
                     <div className="doc-math" style={scaleStyle}>
                        <span dangerouslySetInnerHTML={{ __html: rendered.mathml }} />
                     </div>
                  )}
                  {rendered && !rendered.ok && <span className="math-error">{rendered.error}</span>}
               </div>
            </>
         ) : (
            <>
               <textarea
                  className="math-source"
                  value={draft}
                  spellCheck={false}
                  placeholder={t.blockMathTypstPlaceholder}
                  onFocus={() => { editing.current = true }}
                  onChange={event => setDraft(event.target.value)}
                  onBlur={commitDraft}
               />
               <div className="math-preview">
                  {trimmed === '' && <span className="math-empty">{t.blockMathEmpty}</span>}
                  {trimmed !== '' && typstDesktopOnly && (
                     <span className="math-loading">{t.blockMathTypstDesktopOnly}</span>
                  )}
                  {trimmed !== '' && !typstDesktopOnly && typstHasPages && (
                     <div className="doc-math" style={scaleStyle}>
                        {/* The SVG is produced by the bundled Typst compiler over the user's own equation. */}
                        <div
                           className="math-typst-preview"
                           style={typstEquationWidth(typstResult!.pages[0])}
                           dangerouslySetInnerHTML={{ __html: typstResult!.pages[0] }}
                        />
                     </div>
                  )}
                  {trimmed !== '' && !typstDesktopOnly && !typstHasPages && typstFailed && (
                     <span className="math-error">{typstResult!.errors.join('\n')}</span>
                  )}
                  {trimmed !== '' && !typstDesktopOnly && !typstHasPages && !typstFailed && typstCompiling && (
                     <span className="math-loading">{t.blockMathLoading}</span>
                  )}
               </div>
            </>
         )}
         {paletteOpen && paletteAnchor && (
            <BlockEditorWindow
               title={t.blockMathInsertSymbol}
               anchorRect={paletteAnchor}
               focusOnOpen={false}
               onClose={() => setPaletteOpen(false)}
            >
               <MathSymbolPaletteContent
                  onInsert={insertSnippet}
                  onOpenBuilder={openBuilder}
                  showGenerators={true}
                  autoFocusFilter={false}
               />
            </BlockEditorWindow>
         )}
         {builderKind && (
            <MathBuilderModal
               kind={builderKind.kind}
               bracket={builderKind.bracket}
               onInsert={insertFromBuilder}
               onClose={() => { setBuilderKind(null); setBuilderCaret(null) }}
            />
         )}
      </div>
   )
}
