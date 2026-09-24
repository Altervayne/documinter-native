// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Type Imports --
import type { Block, DocMeta, Section } from '../types'
import type { DocFormat } from '../lib/format'
import type { T } from '../lib/i18n'

// -- Lib Imports --
import { compileTypstPreview, type TypstCompileResult } from '../lib/typst/compilePreview'
import { createCompileScheduler } from '../lib/typst/compileScheduler'
import { nextLastGoodBlocks, regionHeightsPt } from '../lib/typst/quarantineCompile'
import { quarantinePanelWording } from '../lib/typst/blockDiagnostics'
import { isPerfTraceEnabled, nowMs, recordCompileSample, type CompileTraceSample } from '../lib/typst/perfTrace'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// #############
// # CONSTANTS #
// #############

// A compile that settles sooner than this never surfaces as "compiling", so typing does not flicker the status.
const SLOW_COMPILE_THRESHOLD_MS = 120

// A block that fails within this long of the last edit is still being typed: it keeps its last good render as
// pending, and turns into an error only once the document has been idle this long.
const PENDING_WINDOW_MS = 600

// #########
// # TYPES #
// #########

interface CompileRequest {
   documentKey: string
   meta:      DocMeta
   sections:  Section[]
   format:    DocFormat | undefined
   docTheme:  'light' | 'dark'
   docAccent: string
   /** The active translations, which word a quarantined block's error panel. */
   t:         T
   /** When the document last changed, or null for a compile that is not answering an edit. */
   editedAtMs: number | null
}

/** What a document's earlier successful compiles leave behind for quarantining a failing block. */
interface DocumentHistory {
   lastGoodBlocks: ReadonlyMap<string, Block>
   heightsPt:      ReadonlyMap<string, number>
}

interface CompileOutcome {
   compiled:          TypstCompileResult
   invokeStartedAtMs: number | null
}

interface SettledResult {
   documentKey: string
   compiled:    TypstCompileResult
}

/** A settled compile waiting for its paint before it becomes a trace sample. */
type UnpaintedTrace = Omit<CompileTraceSample, 'paintedAtMs'>

export interface TypstCompileState {
   /** The newest settled compile, ok or failed, or null before the first one settles. */
   result:         TypstCompileResult | null
   /** The newest successful compile, kept through later failures so the pages never blank. */
   lastGoodResult: TypstCompileResult | null
   /** True from the moment a compile starts until the queue drains. */
   isCompiling:    boolean
   /** True once a compile has been running for SLOW_COMPILE_THRESHOLD_MS, until the queue drains. */
   isCompileSlow:  boolean
   /** Queues a compile of the current document now (a manual refresh). */
   recompile:      () => void
}

// ########
// # HOOK #
// ########

/**
 * Compiles the active document to per-page SVG + click-map through the native compiler whenever it changes,
 * with one compile in flight and only the newest edit queued behind it. Shared by the Typst preview pane and
 * the Typst canvas editor. Native-only: off-desktop `compileTypstPreview` resolves to the desktop-only
 * sentinel result rather than throwing.
 *
 * Results are kept per `documentKey` (the tab), so switching tabs shows that document's own last good pages at
 * once, never the previous tab's, and a compile that settles after a switch lands on the document it compiled.
 */
export function useTypstCompile(
   documentKey: string,
   meta:        DocMeta,
   sections:    Section[],
   format:      DocFormat | undefined,
   docTheme:    'light' | 'dark',
   docAccent:   string,
): TypstCompileState {
   const { t } = useLang()
   const [settledResult, setSettledResult]             = useState<SettledResult | null>(null)
   const [lastGoodByDocument, setLastGoodByDocument]   = useState<ReadonlyMap<string, TypstCompileResult>>(new Map())
   const [isCompiling, setCompiling]                   = useState(false)
   const [isCompileSlow, setCompileSlow]     = useState(false)

   const requestCompileRef = useRef<((request: CompileRequest) => void) | null>(null)
   const unpaintedTraceRef = useRef<UnpaintedTrace | null>(null)

   // The scheduler lives for the mount. The time of the first edit not yet picked up by a compile is kept
   // here too, so the trace measures from the oldest keystroke a compile serves, not the newest.
   useEffect(() => {
      let firstUnservedEditAtMs: number | null = null
      let runEditSeenAtMs = 0
      let slowTimer: ReturnType<typeof setTimeout> | null = null
      let settleTimer: ReturnType<typeof setTimeout> | null = null
      // The same result object comes back when an unchanged document recompiles; it paints nothing new.
      let lastAppliedResult: TypstCompileResult | null = null
      let latestRequest: CompileRequest | null = null
      const historyByDocument = new Map<string, DocumentHistory>()

      function clearSlowTimer(): void {
         if (slowTimer === null) return
         clearTimeout(slowTimer)
         slowTimer = null
      }

      function clearSettleTimer(): void {
         if (settleTimer === null) return
         clearTimeout(settleTimer)
         settleTimer = null
      }

      function recordHistory(request: CompileRequest, compiled: TypstCompileResult): void {
         if (!compiled.ok) return
         const previous = historyByDocument.get(request.documentKey)
         const quarantinedIds = new Set((compiled.quarantined ?? []).map(report => report.blockId))
         historyByDocument.set(request.documentKey, {
            lastGoodBlocks: nextLastGoodBlocks(previous?.lastGoodBlocks ?? new Map(), request.sections, quarantinedIds),
            heightsPt:      regionHeightsPt(compiled.clickMap),
         })
      }

      // A pending block settles into an error only through a compile that runs after the edit window closes,
      // so one is queued for then unless a newer edit has taken over.
      function scheduleSettle(request: CompileRequest, compiled: TypstCompileResult): void {
         const hasPending = (compiled.quarantined ?? []).some(report => report.state === 'pending')
         if (!hasPending || request.editedAtMs === null) return
         const delayMs = Math.max(0, request.editedAtMs + PENDING_WINDOW_MS - nowMs())
         clearSettleTimer()
         settleTimer = setTimeout(() => {
            settleTimer = null
            if (latestRequest === request) scheduler.request({ ...request, editedAtMs: null })
         }, delayMs)
      }

      function apply(documentKey: string, compiled: TypstCompileResult, invokeStartedAtMs: number | null): void {
         const appliedAtMs = nowMs()
         setSettledResult({ documentKey, compiled })
         if (compiled.ok) setLastGoodByDocument(previous => new Map(previous).set(documentKey, compiled))
         if (compiled !== lastAppliedResult && isPerfTraceEnabled()) {
            unpaintedTraceRef.current = {
               editSeenAtMs:  runEditSeenAtMs,
               invokeStartedAtMs,
               rustCompileMs: compiled.timings?.compileMs ?? null,
               rustRenderMs:  compiled.timings?.renderMs ?? null,
               appliedAtMs,
            }
         }
         lastAppliedResult = compiled
      }

      const scheduler = createCompileScheduler<CompileRequest, CompileOutcome>({
         run: async request => {
            let invokeStartedAtMs: number | null = null
            const history   = historyByDocument.get(request.documentKey)
            const isEditing = request.editedAtMs !== null && nowMs() - request.editedAtMs < PENDING_WINDOW_MS
            const compiled = await compileTypstPreview(
               request.meta,
               request.sections,
               { format: request.format, docTheme: request.docTheme, docAccent: request.docAccent },
               startedAtMs => { invokeStartedAtMs ??= startedAtMs },
               {
                  lastGoodBlocks: history?.lastGoodBlocks ?? new Map(),
                  heightsPt:      history?.heightsPt ?? new Map(),
                  isEditing,
               },
               quarantinePanelWording(request.sections, request.t),
            )
            return { compiled, invokeStartedAtMs }
         },
         onStart: () => {
            runEditSeenAtMs = firstUnservedEditAtMs ?? nowMs()
            firstUnservedEditAtMs = null
            setCompiling(true)
            clearSlowTimer()
            slowTimer = setTimeout(() => setCompileSlow(true), SLOW_COMPILE_THRESHOLD_MS)
         },
         onSettle: (outcome, request) => {
            clearSlowTimer()
            recordHistory(request, outcome.compiled)
            apply(request.documentKey, outcome.compiled, outcome.invokeStartedAtMs)
            scheduleSettle(request, outcome.compiled)
         },
         onFailure: (error, request) => {
            clearSlowTimer()
            apply(request.documentKey, { ok: false, pages: [], errors: [String(error)], warnings: [], clickMap: [] }, null)
         },
         onIdle: () => {
            setCompiling(false)
            setCompileSlow(false)
         },
      })

      requestCompileRef.current = request => {
         firstUnservedEditAtMs ??= nowMs()
         // Opening or switching to a document is not an edit, so its broken blocks show as errors at once. Nor
         // is a request that leaves the document as it was (a language switch rewording the error panels).
         const isEdit = latestRequest !== null && latestRequest.documentKey === request.documentKey && !hasSameDocument(latestRequest, request)
         const served = isEdit ? request : { ...request, editedAtMs: null }
         latestRequest = served
         clearSettleTimer()
         scheduler.request(served)
      }

      return () => {
         clearSlowTimer()
         clearSettleTimer()
         scheduler.dispose()
         requestCompileRef.current = null
      }
   }, [])

   useEffect(() => {
      requestCompileRef.current?.({ documentKey, meta, sections, format, docTheme, docAccent, t, editedAtMs: nowMs() })
   }, [documentKey, meta, sections, format, docTheme, docAccent, t])

   const result         = settledResult?.documentKey === documentKey ? settledResult.compiled : null
   const lastGoodResult = lastGoodByDocument.get(documentKey) ?? null

   // The trace's paint mark: two animation frames after the commit that shows the result, by which point the
   // frame carrying it has been presented.
   useEffect(() => {
      const trace = unpaintedTraceRef.current
      if (trace === null) return
      unpaintedTraceRef.current = null
      let secondFrame = 0
      const firstFrame = requestAnimationFrame(() => {
         secondFrame = requestAnimationFrame(() => recordCompileSample({ ...trace, paintedAtMs: nowMs() }))
      })
      return () => {
         cancelAnimationFrame(firstFrame)
         cancelAnimationFrame(secondFrame)
      }
   }, [settledResult])

   function recompile(): void {
      requestCompileRef.current?.({ documentKey, meta, sections, format, docTheme, docAccent, t, editedAtMs: null })
   }

   return { result, lastGoodResult, isCompiling, isCompileSlow, recompile }
}

// ###########
// # HELPERS #
// ###########

/** True when two requests compile the same document content, whatever else differs. */
function hasSameDocument(previous: CompileRequest, next: CompileRequest): boolean {
   return previous.meta === next.meta && previous.sections === next.sections && previous.format === next.format &&
      previous.docTheme === next.docTheme && previous.docAccent === next.docAccent
}
