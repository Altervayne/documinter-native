/*
 * The echo spike's layer: while its switch is on, each typed edit (an insert, a deletion, or both) is drawn on a
 * canvas over its page, called by the page's text input in the task of the key itself, right after the field's text
 * and the caret moved, from the shown page image and the shown geometry. While an echo stands, the caret it puts
 * after the edit is published for the page's caret, which draws there in the same frame. A landing counts once both
 * the page image and the shown geometry moved: a page that carries the field's text as typed takes the echo and its
 * caret away in the next frame; an older one, while keys are still pending, gets the rest of the edit echoed over it
 * at once, so neither the letters nor the caret step back. Each echo and each landing is traced (echoLog.ts). A
 * developer tool, English only, off by default.
 */

// -- Utils Imports --
import { echoFont, nativeAdvanceEm } from '../../lib/typst/echoSpike/echoFonts'
import {
   bandDifference, echoCaretOf, echoClasses, echoGate, echoLanding, planEcho, type EchoCaret, type EchoCaretSource, type EchoPlan, type LearnedSetting,
} from '../../lib/typst/echoSpike/echoPlan'
import { printingOfCaret, printingsOf } from '../../lib/typst/textGeometry'
import { bandPixels, drawEcho, groundOf, measureInsert, type EchoMeasure, type ImageBand } from './echoCanvas'
import { logEchoLine, logLanding, points } from './echoLog'
import { shownPageSurfaceOf, surfacePixelSize, type PageSurface } from '../../lib/typst/pageImage'

// -- Type Imports --
import type { ClickRegion } from '../../lib/typst/compilePreview'
import type { EchoSpikeMode } from '../../lib/typst/echoSpike/echoSwitch'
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
   /** The shown compile's node boxes, which bound the line an echo may grow into. */
   setRegions:    (regions: readonly ClickRegion[]) => void
   /** The scrolling canvas the pages are found in. */
   attach:        (canvas: HTMLElement | null) => void
   /** A key went down on the input: a dead key makes the next insert an accent. */
   noteKey:       (event: KeyboardEvent) => void
   /** A composition ended: its result is drawn as an accent. */
   noteComposed:  () => void
   dispose:       () => void
}

/** An echo on screen: its canvas, the image and the shown text it was drawn from, and what it drew. */
interface EchoSession {
   canvas:    HTMLCanvasElement
   image:     PageSurface
   observer:  MutationObserver
   shownText: string
   plan:      EchoPlan
   measure:   EchoMeasure
   band:      ImageBand
   key:       string
   modelText: string
   classes:   string[]
   shows:     boolean
   latencyMs: number | null
}

// ###########
// # HELPERS #
// ###########

function pageElementOf(canvas: HTMLElement | null, page: number): HTMLElement | null {
   return canvas?.querySelector<HTMLElement>(`[data-page-index="${page}"]`) ?? null
}

function shownImageOf(pageElement: HTMLElement): PageSurface | null {
   return shownPageSurfaceOf(pageElement)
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
export function createEchoLayer(mode: EchoSpikeMode): EchoLayer | null {
   if (mode === 'off') return null
   let canvasElement: HTMLElement | null = null
   const canvasOf = (): HTMLElement | null => canvasElement
   let session: EchoSession | null = null
   let field: EditedField | null = null
   let regions: readonly ClickRegion[] = []
   let isDeadPending = false
   let isAccent = false
   const learned = new Map<string, LearnedSetting>()
   let echoCaret: EchoCaret | null = null
   const caretListeners = new Set<() => void>()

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

   /** Draws the echo of `edited`; a redraw (`originMs` null) carries on an echo already shown past the gate. */
   function draw(edited: EditedField, originMs: number | null): void {
      const startedMs = performance.now()
      field = edited
      const shownText = edited.shownText
      if (shownText === null) return
      const { nodeId, copy } = edited.target
      const printing = printingOfCaret(edited.fields, nodeId, edited.key, copy ?? undefined, edited.defaultPage)
      if (printing === null) return
      const printings = printingsOf(edited.fields, nodeId, edited.key).length
      const plan = planEcho(printing, printings, shownText, edited.modelText)
      if (typeof plan === 'string') {
         if (plan !== 'nothing pending') logEchoLine(`none: ${plan}`)
         clear()
         return
      }
      const font = echoFont(plan.run.font)
      const pageElement = pageElementOf(canvasOf(), plan.page)
      const image = pageElement === null ? null : shownImageOf(pageElement)
      const pageWidthPt = Number(pageElement?.dataset.pageWidthPt)
      if (font === null || pageElement === null || image === null || !(pageWidthPt > 0)) {
         logEchoLine(`none: ${font === null ? 'font loading' : 'no page image'}`)
         clear()
         return
      }
      const key = `${nodeId}|${edited.key}`
      const kept = session !== null && session.image === image && session.key === key ? session : null
      if (kept === null) removeCanvas()
      const canvas = kept?.canvas ?? document.createElement('canvas')
      const imageSize = surfacePixelSize(image)
      canvas.width = imageSize.width
      canvas.height = imageSize.height
      canvas.className = 'pointer-events-none absolute inset-0 h-full w-full'
      const context = canvas.getContext('2d')
      if (context === null) {
         clear()
         return
      }
      const pixelsPerPt = imageSize.width / pageWidthPt
      const measure = measureInsert(context, plan, font)
      const nativeEm = nativeAdvanceEm(font, plan.insert)
      const boxes = regions.filter(region => region.id === nodeId && region.page === plan.page)
      const boxRight = boxes.length === 0 ? null : Math.max(...boxes.map(region => region.x + region.width))
      const gate = echoGate(plan, measure.canvasAdvance, learned.get(key), boxRight)
      const isKerned = plan.insert !== '' && (Math.abs(measure.canvasAdvance - measure.bareAdvance) > 0.01 || Math.abs(measure.glyphX - plan.caretX) > 0.01)
      const classes = echoClasses(plan, shownText, isAccent, isKerned)
      isAccent = false
      const isCarriedOn = originMs === null
      const shows = mode === 'all' || gate.shows || isCarriedOn
      const advances = `advance canvas ${points(measure.canvasAdvance)}, native ${points(nativeEm === null ? null : nativeEm * plan.run.size)}, deleted ${points(plan.deletedWidth)}`
      if (!shows) {
         clear()
         logEchoLine(`held | ${classes.join(', ')} | ${gate.reason} | ${advances}`)
         return
      }
      const ground = groundOf(image, { top: Math.floor((plan.line.top - 1) * pixelsPerPt), height: 1 }) ?? getComputedStyle(image.parentElement?.parentElement ?? pageElement).backgroundColor
      const band = drawEcho(canvas, image, plan, font, measure, pixelsPerPt, ground)
      const drawMs = performance.now() - startedMs
      if (kept === null) {
         image.parentElement?.after(canvas)
         const observer = new MutationObserver(() => { void settle() })
         observer.observe(image.parentElement ?? pageElement, { childList: true })
         session = { canvas, image, observer, shownText, plan, measure, band, key, modelText: edited.modelText, classes, shows: gate.shows, latencyMs: null }
      } else {
         Object.assign(kept, { shownText, plan, measure, band, modelText: edited.modelText, classes, shows: gate.shows })
      }
      setCaret(echoCaretOf(plan, measure.canvasAdvance, key, edited.modelText))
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
    * Runs when the page image or the field's shown geometry moved. Until both moved the echo stands as drawn (the
    * page's image and its geometry can land a frame apart). A page carrying the text as typed is measured, then the
    * echo goes after its paint; an older one gets the rest of the edit drawn over it now.
    */
   async function settle(): Promise<void> {
      const current = session
      if (current === null || field === null) return
      const pageElement = pageElementOf(canvasOf(), current.plan.page)
      const image = pageElement === null ? null : shownPageSurfaceOf(pageElement)
      if (image === null || image === current.image || field.shownText === current.shownText) return
      if (image instanceof HTMLImageElement) await image.decode().catch(() => undefined)
      if (session !== current || field === null) return
      const edited = field
      if (edited.shownText !== edited.modelText) {
         logEchoLine('landed partly: the rest is drawn over the new page')
         draw(edited, null)
         return
      }
      if (edited.shownText === current.modelText) {
         const { nodeId, copy } = edited.target
         const truth = printingOfCaret(edited.fields, nodeId, edited.key, copy ?? undefined, current.plan.page)
         const landing = echoLanding(current.plan, truth, current.measure.canvasAdvance, current.measure.glyphX)
         const width = current.canvas.width
         const echoPixels = surfacePixelSize(image).width === width ? bandPixels(current.canvas, current.band, width) : null
         const truePixels = echoPixels === null ? null : bandPixels(image, current.band, width)
         const changedShare = echoPixels === null || truePixels === null ? null : bandDifference(echoPixels, truePixels).changedShare
         if (landing.setting !== null) learned.set(current.key, landing.setting)
         logLanding({ classes: current.classes, shows: current.shows, latencyMs: current.latencyMs, landing, changedShare })
      }
      requestAnimationFrame(() => {
         if (session === current) clear()
      })
   }

   return {
      draw,
      caret:        () => echoCaret,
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
      dispose:      clear,
   }
}
