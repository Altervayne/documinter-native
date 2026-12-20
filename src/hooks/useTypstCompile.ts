// -- React Imports --
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'

// -- Type Imports --
import type { Lang, T } from '../lib/i18n'
import type { DocumintSource } from '../lib/typst/model/promote'
import type { FlowNode, NodeId, TypstDocument } from '../lib/typst/model/types'
import type { TypstEnvelope } from '../lib/typst/emitDocument'

// -- Lib Imports --
import {
   compileTypstPreview, compileTypstPreviewAhead, failedPreviewResult, type InvokeStamp, type TypstPreviewResult,
} from '../lib/typst/compilePreview'
import { createCompileScheduler } from '../lib/typst/compileScheduler'
import { onFieldPagesMissing } from '../lib/typst/fieldPages'
import { reportError } from '../lib/errors'
import { nextHeightsPt, nextLastGoodNodes } from '../lib/typst/quarantineCompile'
import { quarantinePanelWording } from '../lib/typst/blockDiagnostics'
import { promoteDocumintForTypst } from '../lib/typst/documintPromotion'
import { TYPST_DOCUMENT_LOOK } from '../lib/typst/emitDocument'
import { typstPageWords } from '../lib/typst/pageWords'
import {
   afterNextPaint, beginCompileTrace, clearResourceTimingsWhenFull, finishTraceWithoutImage, fromWallClockMs, isPerfTraceEnabled,
   noteTraceSpan, nowMs, observeLongFrames, takeEditOrigin, type PendingCompileTrace,
} from '../lib/typst/perfTrace'
import { priorityPage, type PriorityPage } from '../lib/typst/priorityPage'
import { prefetchedDecodeOf } from '../lib/typst/pageImage'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// #############
// # CONSTANTS #
// #############

// The longest a result waits for the image of the caret's page to decode before it is applied without it.
const DECODE_WAIT_MS = 100

// A compile that settles sooner than this never surfaces as "compiling", so typing does not flicker the status.
const SLOW_COMPILE_THRESHOLD_MS = 120

// A block that fails within this long of the last edit is still being typed: it keeps its last good render as
// pending, and turns into an error only once the document has been idle this long.
const PENDING_WINDOW_MS = 600

// The longest the next queued compile waits for the render of the one that settled before it starts anyway.
const NEXT_START_FALLBACK_MS = 250

// #########
// # TYPES #
// #########

/** What a pane compiles: a Typst document as it is, or a Documint document through its promotion (the
 *  Typst preview of a Documint document). */
export type TypstCompileSource =
   | { kind: 'typst'; document: TypstDocument; title: string }
   | { kind: 'documint'; source: DocumintSource }

interface CompileRequest {
   documentKey: string
   source:      TypstCompileSource
   /** The active translations, which word a quarantined node's error panel and the page. */
   t:           T
   /** The interface language, whose page-number words a document without its own language prints. */
   lang:        Lang
   /** When the document last changed, or null for a compile that is not answering an edit. */
   editedAtMs:  number | null
}

/** What a document's earlier successful compiles leave behind for quarantining a failing node. */
interface DocumentHistory {
   lastGoodNodes: ReadonlyMap<NodeId, FlowNode>
   heightsPt:     ReadonlyMap<NodeId, number>
}

interface CompileOutcome {
   compiled:          TypstPreviewResult
   /** The native invoke that served the compile's first pass, or null when none did. */
   invokeStamp:       InvokeStamp | null
   /** Time spent emitting the sources, summed over the quarantine passes; null unless the trace is on. */
   emitMs:            number | null
   /** The Typst document the compile served, promoted for a Documint source. */
   document:          TypstDocument
   /** The page whose image came with the result, or null. */
   priorityPage:      PriorityPage | null
}

interface SettledResult {
   documentKey: string
   compiled:    TypstPreviewResult
   /** The Typst document the compile served; null for a Documint source that never got promoted. */
   document:    TypstDocument | null
   /** The title a Typst source compiled with; null for a Documint source. */
   title:       string | null
}

/** A Typst edit whose compile started ahead of the render: the tab, the document the edit was made on, and the one
 *  it gave. */
interface AheadEdit {
   documentKey: string
   previous:    TypstDocument
   document:    TypstDocument
   title:       string
}

/** The newest successful compile of a document and the Typst document it served. */
interface LastGoodCompile {
   compiled: TypstPreviewResult
   document: TypstDocument | null
}

/** Whether a compile is running, and whether it has run long enough to say so. */
export interface CompileProgress {
   /** True from the moment a compile starts until the queue drains. */
   isCompiling:   boolean
   /** True once a compile has been running for SLOW_COMPILE_THRESHOLD_MS, until the queue drains. */
   isCompileSlow: boolean
   /** True while the pending chip shows: the page trails what was typed on it. */
   isTypingBehind: boolean
}

/** The compile's progress, kept out of the renders of the page that compiles: only the status that shows it reads it. */
export interface CompileProgressStore {
   get:       () => CompileProgress
   set:       (next: CompileProgress) => void
   subscribe: (listener: () => void) => () => void
}

export interface TypstCompileState {
   /** The newest settled compile, ok or failed, or null before the first one settles. */
   result:         TypstPreviewResult | null
   /** The Typst document `result` served, so a caller can tell whether it carries a given edit. */
   resultDocument: TypstDocument | null
   /** The title `result` compiled with; null for a Documint source. */
   resultTitle:    string | null
   /** The newest successful compile, kept through later failures so the pages never blank. */
   lastGoodResult: TypstPreviewResult | null
   /** The Typst document `lastGoodResult` served: the one its pages and node boxes were drawn from. */
   lastGoodDocument: TypstDocument | null
   /** Whether a compile runs, read through useCompileProgress. */
   progress:       CompileProgressStore
   /** Queues a compile of the current document now (a manual refresh). */
   recompile:      () => void
}

// ########
// # HOOK #
// ########

/**
 * Compiles the active document to page descriptors + click-map through the native compiler whenever it changes,
 * with one compile in flight and only the newest edit queued behind it. Shared by the Typst preview pane and
 * the Typst canvas editor. Native-only: off-desktop `compileTypstPreview` resolves to the desktop-only
 * sentinel result rather than throwing.
 *
 * Results are kept per `documentKey` (the tab), so switching tabs shows that document's own last good pages at
 * once, never the previous tab's, and a compile that settles after a switch lands on the document it compiled.
 */
export function useTypstCompile(documentKey: string, source: TypstCompileSource): TypstCompileState {
   const { t, lang } = useLang()
   const [settledResult, setSettledResult]             = useState<SettledResult | null>(null)
   const [lastGoodByDocument, setLastGoodByDocument]   = useState<ReadonlyMap<string, LastGoodCompile>>(new Map())
   const [progress] = useState(createCompileProgressStore)

   const requestCompileRef = useRef<((request: CompileRequest) => void) | null>(null)
   const unpaintedTraceRef = useRef<PendingCompileTrace | null>(null)
   // When the result being rendered was applied, while the trace is on: its render's span ends at its effects.
   const appliedAtRef = useRef<number | null>(null)
   // Starts the compile queued behind the one just applied, once the render of its result has run.
   const startNextRef = useRef<(() => void) | null>(null)

   // The scheduler lives for the mount. The times of the first edit not yet picked up by a compile (when it began,
   // and when this hook saw it) are kept here too, so the trace measures from the oldest keystroke a compile
   // serves, not the newest.
   useEffect(() => {
      // An origin noted before this hook mounted belongs to no compile it serves.
      takeEditOrigin()
      if (isPerfTraceEnabled()) {
         observeLongFrames()
         clearResourceTimingsWhenFull()
      }
      let firstUnservedEditAtMs: number | null = null
      let firstUnservedOriginAtMs = 0
      let runEditSeenAtMs = 0
      let runEditOriginAtMs = 0
      let runStartedAtMs = 0
      let slowTimer: ReturnType<typeof setTimeout> | null = null
      let settleTimer: ReturnType<typeof setTimeout> | null = null
      // The same result object comes back when an unchanged document recompiles; it paints nothing new.
      let lastAppliedResult: TypstPreviewResult | null = null
      let latestRequest: CompileRequest | null = null
      // The request a Typst edit queued ahead of the render, until the render asks for the same compile.
      let aheadRequest: CompileRequest | null = null
      let nextStartTimer: ReturnType<typeof setTimeout> | null = null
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

      function recordHistory(request: CompileRequest, outcome: CompileOutcome): void {
         const { compiled } = outcome
         if (!compiled.ok) return
         const previous = historyByDocument.get(request.documentKey)
         const quarantinedIds = new Set((compiled.quarantined ?? []).map(report => report.blockId))
         historyByDocument.set(request.documentKey, {
            lastGoodNodes: nextLastGoodNodes(previous?.lastGoodNodes ?? new Map(), outcome.document, quarantinedIds),
            heightsPt:     nextHeightsPt(previous?.heightsPt ?? new Map(), compiled.clickMap, quarantinedIds),
         })
      }

      // A pending block settles into an error only through a compile that runs after the edit window closes,
      // so one is queued for then unless a newer edit has taken over. An edit's compile holding out a block
      // already in error queues one too: a raw node carried forward is tried again only there.
      function scheduleSettle(request: CompileRequest, compiled: TypstPreviewResult): void {
         const isHoldingOut = (compiled.quarantined ?? []).length > 0
         if (!isHoldingOut || request.editedAtMs === null) return
         const delayMs = Math.max(0, request.editedAtMs + PENDING_WINDOW_MS - nowMs())
         clearSettleTimer()
         settleTimer = setTimeout(() => {
            settleTimer = null
            if (latestRequest === request) scheduler.request({ ...request, editedAtMs: null })
         }, delayMs)
      }

      // The results wait for their priority image's decode in the order they settled, a newer one never applied first.
      let applying: Promise<void> = Promise.resolve()
      let pendingApplies = 0
      let isDisposed = false
      function applyInOrder(decoding: Promise<void> | null, run: () => void): void {
         if (decoding === null && pendingApplies === 0) {
            run()
            return
         }
         pendingApplies += 1
         const waited = decoding === null ? Promise.resolve() : Promise.race([decoding, new Promise<void>(resolve => setTimeout(resolve, DECODE_WAIT_MS))])
         applying = applying.then(() => waited).then(() => {
            pendingApplies -= 1
            if (!isDisposed) run()
         })
      }

      function apply(
         request: CompileRequest, compiled: TypstPreviewResult, invokeStamp: InvokeStamp | null, emitMs: number | null, document: TypstDocument | null,
      ): void {
         const { documentKey } = request
         const appliedAtMs = nowMs()
         if (isPerfTraceEnabled()) appliedAtRef.current = appliedAtMs
         setSettledResult({ documentKey, compiled, document, title: request.source.kind === 'typst' ? request.source.title : null })
         if (compiled.ok) setLastGoodByDocument(previous => new Map(previous).set(documentKey, { compiled, document }))
         if (compiled !== lastAppliedResult && isPerfTraceEnabled()) {
            // A compile started ahead of the render for this edit is the one the trace follows. An invoke that
            // started before this run for any other reason served an earlier identical compile, which this run
            // did not wait on: its invoke segments are left out.
            const ahead = invokeStamp !== null && invokeStamp.ahead !== null && invokeStamp.ahead.requestedAtMs >= runEditOriginAtMs
               ? invokeStamp.ahead
               : null
            const servedThisRun = invokeStamp !== null && (ahead !== null || invokeStamp.startedAtMs >= runStartedAtMs)
            unpaintedTraceRef.current = beginCompileTrace({
               editOriginAtMs:    runEditOriginAtMs,
               requestedAtMs:     ahead?.requestedAtMs ?? runEditSeenAtMs,
               runStartedAtMs:    ahead?.requestedAtMs ?? runStartedAtMs,
               invokeStartedAtMs: servedThisRun ? invokeStamp.startedAtMs : null,
               emitMs:            ahead?.emitMs ?? emitMs,
               rustCompileMs:     compiled.timings?.compileMs ?? null,
               rustRenderMs:      compiled.timings?.renderMs ?? null,
               rustRegionsMs:     compiled.timings?.regionsMs ?? null,
               rustGeometryMs:    compiled.timings?.geometryMs ?? null,
               rustImageMs:       compiled.timings?.imageMs ?? null,
               rustEnteredAtMs:   compiled.timings?.enteredAtMs === undefined ? null : fromWallClockMs(compiled.timings.enteredAtMs),
               rustExitedAtMs:    compiled.timings?.exitedAtMs === undefined ? null : fromWallClockMs(compiled.timings.exitedAtMs),
               invokeResolvedAtMs: servedThisRun ? compiled.invokeResolvedAtMs ?? null : null,
               coalescedAtMs:     ahead !== null ? invokeStamp?.coalescedAtMs ?? null : null,
               requestBytes:      compiled.transfer?.requestBytes ?? null,
               responseBytes:     compiled.transfer?.responseBytes ?? null,
               appliedAtMs,
            })
         }
         lastAppliedResult = compiled
      }

      const scheduler = createCompileScheduler<CompileRequest, CompileOutcome>({
         run: async request => {
            let invokeStamp: InvokeStamp | null = null
            let emitMs: number | null = null
            const onEmit = isPerfTraceEnabled()
               ? (startedAtMs: number, endedAtMs: number) => { emitMs = (emitMs ?? 0) + endedAtMs - startedAtMs }
               : undefined
            const history   = historyByDocument.get(request.documentKey)
            const isEditing = request.editedAtMs !== null && nowMs() - request.editedAtMs < PENDING_WINDOW_MS
            const { t, lang } = request
            const document = request.source.kind === 'typst'
               ? request.source.document
               : await promoteDocumintForTypst(request.source.source, t.typstDefaultMasterName)
            // The caret's page comes back with the result; a Documint source is never typed on the page.
            const priority = request.source.kind === 'typst' ? priorityPage() : null
            const compiled = await compileTypstPreview(
               document,
               envelopeOf(request.source, document, t, lang),
               stamp => { invokeStamp ??= stamp },
               {
                  lastGoodNodes: history?.lastGoodNodes ?? new Map(),
                  heightsPt:     history?.heightsPt ?? new Map(),
                  isEditing,
               },
               quarantinePanelWording(document, t),
               onEmit,
               priority,
               request.documentKey,
            )
            return { compiled, invokeStamp, emitMs, document, priorityPage: priority }
         },
         onStart: () => {
            runEditSeenAtMs   = firstUnservedEditAtMs ?? nowMs()
            runEditOriginAtMs = firstUnservedEditAtMs === null ? runEditSeenAtMs : firstUnservedOriginAtMs
            runStartedAtMs    = nowMs()
            firstUnservedEditAtMs = null
            progress.set({ ...progress.get(), isCompiling: true })
            clearSlowTimer()
            slowTimer = setTimeout(() => progress.set({ ...progress.get(), isCompileSlow: true }), SLOW_COMPILE_THRESHOLD_MS)
         },
         onSettle: (outcome, request) => {
            clearSlowTimer()
            recordHistory(request, outcome)
            // The image of the caret's page decodes as the response lands: the result is applied once it has, so the
            // render that moves the caret to the new text and the swap of that page's image fall in the same frame.
            const decoding = outcome.priorityPage === null ? null : prefetchedDecodeOf(outcome.priorityPage.page)
            applyInOrder(decoding, () => {
               apply(request, outcome.compiled, outcome.invokeStamp, outcome.emitMs, outcome.document)
               scheduleSettle(request, outcome.compiled)
            })
         },
         onFailure: (error, request) => {
            clearSlowTimer()
            // Emitting or promoting the document threw before the compiler ran: an app failure, shown in the pane.
            reportError('typst.compile.preview', error, { documentKind: request.source.kind })
            applyInOrder(null, () => apply(request, failedPreviewResult([String(error)]), null, null, request.source.kind === 'typst' ? request.source.document : null))
         },
         onIdle: () => {
            progress.set({ ...progress.get(), isCompiling: false, isCompileSlow: false })
         },
         // The next compile emits and serializes on the main thread: it waits for the render of the result just
         // applied, so that result paints first.
         beforeNext: start => {
            const startOnce = (): void => {
               if (nextStartTimer !== null) clearTimeout(nextStartTimer)
               nextStartTimer = null
               if (startNextRef.current === startOnce) startNextRef.current = null
               start()
            }
            if (nextStartTimer !== null) clearTimeout(nextStartTimer)
            nextStartTimer = setTimeout(startOnce, NEXT_START_FALLBACK_MS)
            startNextRef.current = startOnce
         },
      })

      function requestCompile(request: CompileRequest, isAhead: boolean): void {
         const originAtMs = takeEditOrigin()
         // The render asking for the compile an edit already queued ahead of it: that compile serves it, and the
         // origin the commit noted belongs to it.
         if (!isAhead && aheadRequest !== null && isSameRequest(aheadRequest, request)) {
            aheadRequest = null
            return
         }
         aheadRequest = isAhead ? request : null
         if (firstUnservedEditAtMs === null) {
            firstUnservedEditAtMs   = nowMs()
            firstUnservedOriginAtMs = originAtMs ?? firstUnservedEditAtMs
         }
         // Opening or switching to a document is not an edit, so its broken blocks show as errors at once. Nor
         // is a request that leaves the document as it was (a language switch rewording the error panels).
         const isEdit = latestRequest !== null && latestRequest.documentKey === request.documentKey && !hasSameDocument(latestRequest, request)
         const served = isEdit ? request : { ...request, editedAtMs: null }
         latestRequest = served
         clearSettleTimer()
         scheduler.request(served)
      }

      // A Typst edit made on the document this compile last asked for is queued at once, before the app renders it,
      // so its result is applied as soon as it lands. A compile showing anything else (a column drag's preview,
      // another tab) leaves it to its render.
      function takeAheadEdit(edit: AheadEdit): void {
         const latest = latestRequest
         if (latest === null || latest.documentKey !== edit.documentKey || latest.source.kind !== 'typst' || latest.source.document !== edit.previous) return
         requestCompile({ ...latest, source: { kind: 'typst', document: edit.document, title: edit.title }, editedAtMs: nowMs() }, true)
      }

      requestCompileRef.current = request => requestCompile(request, false)
      aheadListeners.add(takeAheadEdit)

      return () => {
         isDisposed = true
         clearSlowTimer()
         clearSettleTimer()
         if (nextStartTimer !== null) clearTimeout(nextStartTimer)
         scheduler.dispose()
         aheadListeners.delete(takeAheadEdit)
         requestCompileRef.current = null
         startNextRef.current = null
      }
   }, [progress])

   // A compile follows what the source holds, not the object that carries it: a caller that builds the source on each
   // render would otherwise ask a compile on each render, and each result renders it again.
   const sourceContent = source.kind === 'typst' ? source.document : source.source
   const sourceTitle = source.kind === 'typst' ? source.title : null
   const requestCompile = useEffectEvent((editedAtMs: number | null) => {
      requestCompileRef.current?.({ documentKey, source, t, lang, editedAtMs })
   })

   useEffect(() => {
      requestCompile(nowMs())
   }, [documentKey, sourceContent, sourceTitle, t, lang])

   // A page coming near the view without its text fields asks for a compile of the same document, which walks them.
   const onFieldPagesOf = useEffectEvent((missingIn: string) => {
      if (missingIn === documentKey) requestCompile(null)
   })
   useEffect(() => onFieldPagesMissing(missingIn => onFieldPagesOf(missingIn)), [])

   const isSettledHere  = settledResult?.documentKey === documentKey
   const result         = isSettledHere ? settledResult.compiled : null
   const resultDocument = isSettledHere ? settledResult.document : null
   const resultTitle    = isSettledHere ? settledResult.title : null
   const lastGood       = lastGoodByDocument.get(documentKey)
   const lastGoodResult = lastGood?.compiled ?? null
   const lastGoodDocument = lastGood?.document ?? null

   // The compile queued behind this result starts now that it has rendered. The trace ends at the paint of the commit
   // that shows the result, unless a page in view started loading a new image by then: the page then closes the trace
   // once that image is swapped in.
   useLayoutEffect(() => {
      const appliedAtMs = appliedAtRef.current
      appliedAtRef.current = null
      if (appliedAtMs !== null) noteTraceSpan('land react', nowMs() - appliedAtMs)
   }, [settledResult])
   useEffect(() => {
      startNextRef.current?.()
      const trace = unpaintedTraceRef.current
      if (trace === null) return
      unpaintedTraceRef.current = null
      return afterNextPaint(() => finishTraceWithoutImage(trace))
   }, [settledResult])

   function recompile(): void {
      requestCompileRef.current?.({ documentKey, source, t, lang, editedAtMs: null })
   }

   return { result, resultDocument, resultTitle, lastGoodResult, lastGoodDocument, progress, recompile }
}

// ############
// # PROGRESS #
// ############

const IDLE_PROGRESS: CompileProgress = { isCompiling: false, isCompileSlow: false, isTypingBehind: false }

export function createCompileProgressStore(): CompileProgressStore {
   let progress = IDLE_PROGRESS
   const listeners = new Set<() => void>()
   return {
      get:       () => progress,
      set:       next => {
         if (next.isCompiling === progress.isCompiling && next.isCompileSlow === progress.isCompileSlow && next.isTypingBehind === progress.isTypingBehind) return
         progress = next
         listeners.forEach(listener => listener())
      },
      subscribe: listener => {
         listeners.add(listener)
         return () => { listeners.delete(listener) }
      },
   }
}

// A store that never moves, for a status shown with no compile behind it.
const IDLE_PROGRESS_STORE = createCompileProgressStore()

/** The progress of a compile, rendering its reader alone when it moves; idle without a store. */
export function useCompileProgress(store: CompileProgressStore | null): CompileProgress {
   const shown = store ?? IDLE_PROGRESS_STORE
   return useSyncExternalStore(shown.subscribe, shown.get, shown.get)
}

// ###########
// # AHEAD   #
// ###########

// The mounted compiles, each offered every Typst edit compiled ahead of the render.
const aheadListeners = new Set<(edit: AheadEdit) => void>()

/** Starts the compile of a Typst document just edited before the app renders the edit, with the envelope and the
 *  priority page the page canvas compiles it with, and queues it in every mounted compile showing `previous`, the
 *  document the edit was made on, so their compile of the edit coalesces onto it without waiting for the render.
 *  False when no native compile started (see compileTypstPreviewAhead); the edit is queued either way. */
export function compileTypstEditAhead(
   documentKey: string, previous: TypstDocument, document: TypstDocument, title: string, t: T, lang: Lang,
): boolean {
   const hasStarted = compileTypstPreviewAhead(document, envelopeOf({ kind: 'typst', document, title }, document, t, lang), nowMs(), priorityPage())
   for (const listener of aheadListeners) listener({ documentKey, previous, document, title })
   return hasStarted
}

// ###########
// # HELPERS #
// ###########

/** What the emitter reads beside the payload: the title, the look (a Typst document's, or a Documint document's own
 *  theme and accent), and the words the page prints (the page number in the language of `document`, the Typst
 *  document the compile serves). */
function envelopeOf(source: TypstCompileSource, document: TypstDocument, t: T, lang: Lang): TypstEnvelope {
   const words = { pageWords: typstPageWords(document.styles.text?.lang, lang), missingImage: t.typstMissingImage }
   if (source.kind === 'typst') return { title: source.title, ...TYPST_DOCUMENT_LOOK, ...words }
   return { title: source.source.meta.title, docTheme: source.source.docTheme, docAccent: source.source.docAccent, ...words }
}

/** True when two requests compile the same document of the same tab in the same language. */
function isSameRequest(previous: CompileRequest, next: CompileRequest): boolean {
   return previous.documentKey === next.documentKey && previous.t === next.t && previous.lang === next.lang && hasSameDocument(previous, next)
}

/** True when two requests compile the same document content, whatever else differs. */
function hasSameDocument(previous: CompileRequest, next: CompileRequest): boolean {
   const before = previous.source
   const after  = next.source
   if (before.kind === 'typst' && after.kind === 'typst') {
      return before.document === after.document && before.title === after.title
   }
   if (before.kind === 'documint' && after.kind === 'documint') {
      const first = before.source
      const second = after.source
      return first.meta === second.meta && first.sections === second.sections && first.format === second.format &&
         first.presentation === second.presentation && first.docTheme === second.docTheme && first.docAccent === second.docAccent
   }
   return false
}
