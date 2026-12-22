/*
 * The echo's layer: while its switch is on, each typed edit (an insert, a deletion, or both) is drawn on a
 * canvas over its page, called by the page's text input in the task of the key itself, right after the field's text
 * and the caret moved, from the shown page image and the shown geometry. While an echo stands, the caret it puts
 * after the edit is published for the page's caret, which draws there in the same frame. A landing counts once both
 * the page image and the shown geometry moved: a page that carries the field's text as typed takes the echo and its
 * caret away in the next frame; an older one, while keys are still pending, gets the rest of the edit echoed over it
 * at once, so neither the letters nor the caret step back. Keys typed on after a standing echo that cannot be echoed
 * themselves leave it standing, the caret after it, until a landing draws the rest. Each echo and each landing is
 * traced while the perf trace is on (echoLog.ts).
 */

// -- Utils Imports --
import { echoFont, nativeAdvanceEm } from '../../lib/typst/echo/echoFonts'
import {
   bandDifference, echoCaretOf, echoClasses, echoGate, echoLanding, planEcho, type EchoCaret, type EchoCaretSource, type EchoPlan, type LearnedSetting,
} from '../../lib/typst/echo/echoPlan'
import { printedLettersOf } from '../../lib/typst/echo/printedLetters'
import { isCellFieldKey } from '../../lib/typst/textLeafTable'
import { printingOfCaret, printingsOf, spliceBetween } from '../../lib/typst/textGeometry'
import { bandPixels, drawEcho, groundOf, measureInsert, type EchoMeasure, type ImageBand } from './echoCanvas'
import { logEchoLine, logLanding, points } from './echoLog'
import { shownPageSurfaceOf, surfacePaintOf, surfacePixelSize, type PageSurface } from '../../lib/typst/pageImage'
import { isPerfTraceEnabled, noteTraceSpan } from '../../lib/typst/perfTrace'

// -- Type Imports --
import type { ClickRegion, FieldGeometry } from '../../lib/typst/compilePreview'
import type { EchoMode } from '../../lib/typst/echo/echoSwitch'
import type { EditedField } from '../../hooks/useTypstTextEditing'

// #########
// # TYPES #
// #########

/** What the page's text input asks of the echo. */
export interface EchoLayer extends EchoCaretSource {
   /** Draws the echo of everything typed and deleted in `field` since the shown compile; `originMs` is the key's
    *  time, null for a redraw. `field` carries its text as typed. */
   draw:          (field: EditedField, originMs: number | null) => void
   /** The field the input edits now, its text as typed included: its shown geometry moving is half a landing. */
   follow:        (field: EditedField | null) => void
   /** Whether an echo stands drawing every typed character of the field `key` (`nodeId|geometry key`) with `modelText`
    *  as its text: the page then shows what was typed, and nothing is pending to say. */
   covers:        (key: string, modelText: string) => boolean
   /** The shown compile's node boxes, which bound the line an echo may grow into. */
   setRegions:    (regions: readonly ClickRegion[]) => void
   /** The scrolling canvas the pages are found in. */
   attach:        (canvas: HTMLElement | null) => void
   /** A key went down on the input: a dead key makes the next insert an accent. */
   noteKey:       (event: KeyboardEvent) => void
   /** A composition ended: its result is drawn as an accent. */
   noteComposed:  () => void
   /** A split or a join moved the caret: the echo goes, never carried into the field the caret is now in. */
   drop:          () => void
   dispose:       () => void
}

/** An echo on screen: its canvas, the surface and the paint of it it was drawn over, the shown text and geometry it
 *  was planned from (a pair the surface's pixels agree with), and what it drew. */
interface EchoSession {
   canvas:     HTMLCanvasElement
   image:      PageSurface
   imagePaint: number
   observer:   MutationObserver
   shownText:  string
   fields:     readonly FieldGeometry[]
   plan:       EchoPlan
   measure:    EchoMeasure
   band:       ImageBand
   key:        string
   modelText:  string
   classes:    string[]
   shows:      boolean
   latencyMs:  number | null
}

// #############
// # CONSTANTS #
// #############

/** How many landings in a row must see the glyphs before the caret move before a field is held for it. */
const OTHER_CONFIRMATIONS = 2

// ###########
// # HELPERS #
// ###########

function pageElementOf(canvas: HTMLElement | null, page: number): HTMLElement | null {
   return canvas?.querySelector<HTMLElement>(`[data-page-index="${page}"]`) ?? null
}

/**
 * How many printings the echo must agree with: the printings of the caret's own copy. Another copy of a repeat
 * catches up when the page lands, and a repeated row's cell (`print` set) is one printing per row; a field printed
 * more than once in the caret's copy (a band on every page) still counts every printing, which the gate refuses.
 */
function printingsInEchoScope(fields: readonly FieldGeometry[], nodeId: string, key: string, copy: readonly number[] | undefined, print: number | undefined): number {
   if (print !== undefined) return 1
   const trail = copy?.join('.')
   return printingsOf(fields, nodeId, key).filter(printing => printing[0].copy?.join('.') === trail).length
}

function removeSession(session: EchoSession | null): void {
   if (session === null) return
   session.observer.disconnect()
   session.canvas.remove()
}

// ###########
// # FACTORY #
// ###########

/** The echo layer of a canvas in `mode`, or null when the switch is off. */
export function createEchoLayer(mode: EchoMode): EchoLayer | null {
   if (mode === 'off') return null
   let canvasElement: HTMLElement | null = null
   const canvasOf = (): HTMLElement | null => canvasElement
   let session: EchoSession | null = null
   let field: EditedField | null = null
   let regions: readonly ClickRegion[] = []
   let isDeadPending = false
   let isAccent = false
   const learned = new Map<string, LearnedSetting>()
   const othersSeen = new Map<string, number>()
   let echoCaret: EchoCaret | null = null
   const caretListeners = new Set<() => void>()
   let ground: { image: PageSurface; paint: number; top: number; color: string } | null = null

   function setCaret(next: EchoCaret | null): void {
      if (next === echoCaret) return
      echoCaret = next
      caretListeners.forEach(listener => listener())
   }

   function removeCanvas(): void {
      removeSession(session)
      session = null
   }

   function clear(): void {
      removeCanvas()
      setCaret(null)
   }

   /** Whether the session's surface still shows the pixels it was drawn over. */
   function isOverShownPixels(current: EchoSession): boolean {
      const pageElement = pageElementOf(canvasOf(), current.plan.page)
      const image = pageElement === null ? null : shownPageSurfaceOf(pageElement)
      return image === current.image && surfacePaintOf(image) === current.imagePaint
   }

   /** A landing of a field that was not the plain successor of the echo it measured never teaches the field a
    *  setting: a rewrap moves the glyphs of the lines it joins. A field is held for moving the glyphs before the
    *  caret only once OTHER_CONFIRMATIONS landings in a row saw it. */
   function learnSetting(key: string, setting: LearnedSetting): void {
      if (setting === 'start') {
         othersSeen.delete(key)
         learned.set(key, 'start')
         return
      }
      const seen = (othersSeen.get(key) ?? 0) + 1
      othersSeen.set(key, seen)
      if (seen >= OTHER_CONFIRMATIONS) learned.set(key, 'other')
   }

   /**
    * Keeps the echo on screen as drawn when `edited` only types on after it and the new keys cannot be echoed: the
    * letters drawn stay, and the caret stays after them, given the model's text and offset, so it never steps back
    * to the older page while keys are pending. The next landing draws the rest. False when no echo of the field
    * stands or the edit is not a plain insert after it; the caller then clears it.
    */
   function holdStanding(edited: EditedField, key: string, reason: string): boolean {
      const current = session
      if (current === null || current.key !== key || echoCaret === null || echoCaret.key !== key) return false
      const extension = spliceBetween(current.modelText, edited.modelText)
      if (extension === null || extension.deleteLength > 0 || extension.insert === '') return false
      setCaret({ ...echoCaret, modelText: edited.modelText, offset: extension.offset + extension.insert.length })
      logEchoLine(`held standing | ${reason}`)
      return true
   }

   /** Clears the echo, unless it stands for `edited` and can be kept (holdStanding). */
   function refuse(edited: EditedField, key: string, reason: string): void {
      if (holdStanding(edited, key, reason)) return
      logEchoLine(reason)
      clear()
   }

   /** The page's ground at the left edge of a band, read once per surface paint and band. */
   function groundAt(image: PageSurface, top: number, pageElement: HTMLElement): string {
      const paint = surfacePaintOf(image)
      if (ground !== null && ground.image === image && ground.paint === paint && ground.top === top) return ground.color
      const color = groundOf(image, { top, height: 1 }) ?? getComputedStyle(image.parentElement?.parentElement ?? pageElement).backgroundColor
      ground = { image, paint, top, color }
      return color
   }

   /** Draws the echo of `edited`; a redraw (`originMs` null) carries on an echo already shown past the gate. While the
    *  echo stands over the same pixels it is planned from the text and geometry it was first drawn from, so geometry
    *  that landed before its page's pixels never plans letters the pixels do not hold. */
   function draw(edited: EditedField, originMs: number | null): void {
      const startedMs = performance.now()
      field = edited
      const { nodeId, copy, print } = edited.target
      const key = `${nodeId}|${edited.key}`
      const pinned = session !== null && session.key === key && isOverShownPixels(session) ? session : null
      const shownText = pinned?.shownText ?? edited.shownText
      const fields = pinned?.fields ?? edited.fields
      if (shownText === null) {
         refuse(edited, key, 'none: no shown text')
         return
      }
      // The echo draws in the font of the run at the caret, which text typed in a toggled mark does not print in.
      if (edited.isMarked === true) {
         refuse(edited, key, 'none: typed in a mark the run at the caret does not have')
         return
      }
      const printing = printingOfCaret(fields, nodeId, edited.key, copy ?? undefined, edited.defaultPage, print)
      if (printing === null) {
         refuse(edited, key, 'none: no printing')
         return
      }
      const printings = printingsInEchoScope(fields, nodeId, edited.key, copy ?? undefined, print)
      const plan = planEcho(printing, printings, shownText, edited.modelText)
      if (typeof plan === 'string') {
         if (plan === 'nothing pending') clear()
         else refuse(edited, key, `none: ${plan}`)
         return
      }
      const font = echoFont(plan.run.font)
      const pageElement = pageElementOf(canvasOf(), plan.page)
      const image = pageElement === null ? null : shownPageSurfaceOf(pageElement)
      const pageWidthPt = Number(pageElement?.dataset.pageWidthPt)
      if (font === null || pageElement === null || image === null || !(pageWidthPt > 0)) {
         refuse(edited, key, `none: ${font === null ? 'font loading' : 'no page image'}`)
         return
      }
      const imagePaint = surfacePaintOf(image)
      const kept = session !== null && session.image === image && session.imagePaint === imagePaint && session.key === key ? session : null
      const canvas = kept?.canvas ?? document.createElement('canvas')
      const imageSize = surfacePixelSize(image)
      // Setting a canvas's size clears it and may reallocate its backing store, so only a change sets it.
      if (canvas.width !== imageSize.width) canvas.width = imageSize.width
      if (canvas.height !== imageSize.height) canvas.height = imageSize.height
      if (kept === null) canvas.className = 'pointer-events-none absolute inset-0 h-full w-full'
      const context = canvas.getContext('2d')
      if (context === null) {
         clear()
         return
      }
      const pixelsPerPt = imageSize.width / pageWidthPt
      const measure = measureInsert(context, plan, font, printedLettersOf(edited.document, nodeId))
      const nativeEm = nativeAdvanceEm(font, plan.insert)
      const boxes = regions.filter(region => region.id === nodeId && region.page === plan.page)
      // A cell's room ends at its column, which no region of the node tells: its own lines are the only measure.
      const boxRight = boxes.length === 0 || isCellFieldKey(edited.key) ? null : Math.max(...boxes.map(region => region.x + region.width))
      const gate = echoGate(plan, measure.canvasAdvance, learned.get(key), boxRight)
      const isKerned = plan.insert !== '' && (Math.abs(measure.canvasAdvance - measure.bareAdvance) > 0.01 || Math.abs(measure.glyphX - plan.caretX) > 0.01)
      const classes = echoClasses(plan, shownText, isAccent, isKerned)
      isAccent = false
      const isCarriedOn = originMs === null
      const shows = mode === 'all' || gate.shows || isCarriedOn
      const advances = `advance canvas ${points(measure.canvasAdvance)}, native ${points(nativeEm === null ? null : nativeEm * plan.run.size)}, deleted ${points(plan.deletedWidth)}`
      if (!shows) {
         refuse(edited, key, `held | ${classes.join(', ')} | ${gate.reason} | ${advances}`)
         return
      }
      if (kept === null) removeCanvas()
      const color = groundAt(image, Math.floor((plan.line.top - 1) * pixelsPerPt), pageElement)
      const band = drawEcho(canvas, image, plan, font, measure, pixelsPerPt, color)
      const drawMs = performance.now() - startedMs
      if (kept === null) {
         image.parentElement?.after(canvas)
         const observer = new MutationObserver(() => { void settle() })
         // A strip painted onto the shown canvas changes its data-page-surface attribute; a new surface replaces it.
         observer.observe(image.parentElement ?? pageElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-page-surface'] })
         session = {
            canvas, image, imagePaint, observer, shownText, fields, plan, measure, band, key, modelText: edited.modelText, classes, shows: gate.shows, latencyMs: null,
         }
      } else {
         Object.assign(kept, { plan, measure, band, modelText: edited.modelText, classes, shows: gate.shows })
      }
      setCaret(echoCaretOf(plan, measure.canvasAdvance, key, edited.modelText))
      if (!isPerfTraceEnabled()) return
      noteTraceSpan('key echo', drawMs)
      const drawn = session
      const verdict = isCarriedOn && !gate.shows && mode !== 'all' ? `carried on past: ${gate.reason}` : `${gate.shows ? 'shows' : 'holds'}: ${gate.reason}`
      // The frame that shows the echo: from the key to its first animation frame.
      requestAnimationFrame(() => {
         const latencyMs = originMs === null ? null : performance.now() - originMs
         if (drawn !== null && originMs !== null) drawn.latencyMs = latencyMs
         logEchoLine(
            `shown ${latencyMs === null ? 'redraw' : `${latencyMs.toFixed(1)} ms after the key`} (draw ${drawMs.toFixed(2)} ms) | ` +
            `${classes.join(', ')} | gate ${verdict} | ${advances}`,
         )
      })
   }

   /**
    * Runs when the page's pixels or the field's shown geometry moved. Until both moved the echo stands as drawn (the
    * page's pixels and its geometry can land a frame apart). A page carrying the text as typed is measured, then the
    * echo goes after its paint; an older one gets the rest of the edit drawn over it now, in the same task, so no
    * frame shows the older page without the echo of the newer keys.
    */
   async function settle(): Promise<void> {
      const current = session
      if (current === null || field === null) return
      if (isOverShownPixels(current) || field.shownText === current.shownText) return
      const pageElement = pageElementOf(canvasOf(), current.plan.page)
      const image = pageElement === null ? null : shownPageSurfaceOf(pageElement)
      if (image === null) return
      const startedMs = performance.now()
      if (image instanceof HTMLImageElement) await image.decode().catch(() => undefined)
      if (session !== current || field === null) return
      const edited = field
      if (edited.shownText !== edited.modelText) {
         logEchoLine('landed partly: the rest is drawn over the new page')
         draw(edited, null)
         if (isPerfTraceEnabled()) noteTraceSpan('land echo', performance.now() - startedMs)
         return
      }
      if (edited.shownText === current.modelText) {
         const { nodeId, copy, print } = edited.target
         const truth = printingOfCaret(edited.fields, nodeId, edited.key, copy ?? undefined, current.plan.page, print)
         const landing = echoLanding(current.plan, truth, current.measure.canvasAdvance, current.measure.glyphX)
         // The pixels compared are read back from the page, which costs a frame's worth: only while the trace is on.
         const width = current.canvas.width
         const echoPixels = isPerfTraceEnabled() && surfacePixelSize(image).width === width ? bandPixels(current.canvas, current.band, width) : null
         const truePixels = echoPixels === null ? null : bandPixels(image, current.band, width)
         const changedShare = echoPixels === null || truePixels === null ? null : bandDifference(echoPixels, truePixels).changedShare
         if (landing.setting !== null && !landing.isRewrap) learnSetting(current.key, landing.setting)
         logLanding({ classes: current.classes, shows: current.shows, latencyMs: current.latencyMs, landing, changedShare })
      }
      if (isPerfTraceEnabled()) noteTraceSpan('land echo', performance.now() - startedMs)
      requestAnimationFrame(() => {
         if (session === current) clear()
      })
   }

   return {
      draw,
      caret:        () => echoCaret,
      covers:       (key, modelText) => session !== null && session.key === key && session.modelText === modelText,
      subscribe:    listener => {
         caretListeners.add(listener)
         return () => { caretListeners.delete(listener) }
      },
      follow:       edited => {
         field = edited
         void settle()
      },
      setRegions:   next => { regions = next },
      attach:       canvas => { canvasElement = canvas },
      noteKey:      event => {
         isAccent = isDeadPending && event.key !== 'Dead'
         isDeadPending = event.key === 'Dead'
      },
      noteComposed: () => { isAccent = true },
      drop:         clear,
      dispose:      clear,
   }
}
