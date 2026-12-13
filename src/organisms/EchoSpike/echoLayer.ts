/*
 * The echo spike's layer: while its switch is on, each typed insert is drawn on a canvas over its page, called by the
 * page's text input in the task of the key itself, right after the field's text and the caret moved, from the shown
 * page image and the shown geometry. The canvas goes in the frame after the true page image lands. Each echo and each
 * landing is traced (echoLog.ts). A developer tool, English only, off by default.
 */

// -- Utils Imports --
import { echoFont, nativeAdvanceEm } from '../../lib/typst/echoSpike/echoFonts'
import { bandDifference, echoClasses, echoGate, echoLanding, planEcho, type EchoPlan, type LearnedSetting } from '../../lib/typst/echoSpike/echoPlan'
import { printingOfCaret, printingsOf } from '../../lib/typst/textGeometry'
import { bandPixels, drawEcho, groundOf, measureInsert, type EchoMeasure, type ImageBand } from './echoCanvas'
import { logEchoLine, logLanding, points } from './echoLog'

// -- Type Imports --
import type { ClickRegion } from '../../lib/typst/compilePreview'
import type { EchoSpikeMode } from '../../lib/typst/echoSpike/echoSwitch'
import type { EditedField } from '../../hooks/useTypstTextEditing'

// #########
// # TYPES #
// #########

/** What the page's text input asks of the echo. */
export interface EchoLayer {
   /** Draws the echo of everything typed in `field` since the shown compile; `originMs` is the key's time, null for
    *  a redraw. `field` carries its text as typed. */
   draw:          (field: EditedField, originMs: number | null) => void
   /** The field the input edits now, its text as typed included, which a landing measures against. */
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

/** An echo on screen: its canvas, the image it was drawn from, and what it drew. */
interface EchoSession {
   canvas:    HTMLCanvasElement
   image:     HTMLImageElement
   observer:  MutationObserver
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

function shownImageOf(pageElement: HTMLElement): HTMLImageElement | null {
   const image = pageElement.querySelector('img')
   return image !== null && image.complete && image.naturalWidth > 0 ? image : null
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

   function clear(): void {
      removeSession(session)
      session = null
   }

   function draw(edited: EditedField, originMs: number | null): void {
      const startedMs = performance.now()
      field = edited
      if (edited.shownText === null) return
      const { nodeId, copy } = edited.target
      const printing = printingOfCaret(edited.fields, nodeId, edited.key, copy ?? undefined, edited.defaultPage)
      if (printing === null) return
      const printings = printingsOf(edited.fields, nodeId, edited.key).length
      const plan = planEcho(printing, printings, edited.shownText, edited.modelText)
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
         return
      }
      const key = `${nodeId}|${edited.key}`
      const kept = session !== null && session.image === image && session.key === key ? session : null
      if (kept === null) clear()
      const canvas = kept?.canvas ?? document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      canvas.className = 'pointer-events-none absolute inset-0 h-full w-full'
      const context = canvas.getContext('2d')
      if (context === null) return
      const pixelsPerPt = image.naturalWidth / pageWidthPt
      const measure = measureInsert(context, plan, font)
      const nativeEm = nativeAdvanceEm(font, plan.insert)
      const boxes = regions.filter(region => region.id === nodeId && region.page === plan.page)
      const boxRight = boxes.length === 0 ? null : Math.max(...boxes.map(region => region.x + region.width))
      const gate = echoGate(plan, measure.canvasAdvance, learned.get(key), boxRight)
      const isKerned = Math.abs(measure.canvasAdvance - measure.bareAdvance) > 0.01 || Math.abs(measure.glyphX - plan.caretX) > 0.01
      const classes = echoClasses(plan, edited.shownText, isAccent, isKerned)
      isAccent = false
      const shows = mode === 'all' || gate.shows
      const advances = `advance canvas ${points(measure.canvasAdvance)}, native ${points(nativeEm === null ? null : nativeEm * plan.run.size)}`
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
         const observer = new MutationObserver(() => { void landed() })
         observer.observe(image.parentElement ?? pageElement, { childList: true })
         session = { canvas, image, observer, plan, measure, band, key, modelText: edited.modelText, classes, shows: gate.shows, latencyMs: null }
      } else {
         Object.assign(kept, { plan, measure, band, modelText: edited.modelText, classes, shows: gate.shows })
      }
      const drawn = session
      // The frame that shows the echo: from the key to its first animation frame.
      requestAnimationFrame(() => {
         const latencyMs = originMs === null ? null : performance.now() - originMs
         if (drawn !== null && originMs !== null) drawn.latencyMs = latencyMs
         logEchoLine(
            `shown ${latencyMs === null ? 'redraw' : `${latencyMs.toFixed(1)} ms after the key`} (draw ${drawMs.toFixed(2)} ms) | ` +
            `${classes.join(', ')} | gate ${gate.shows ? 'shows' : 'holds'}: ${gate.reason} | ${advances}`,
         )
      })
   }

   /** The true page image replaced the one the echo was drawn from: measure, then drop the echo after its paint. */
   async function landed(): Promise<void> {
      const current = session
      if (current === null || field === null) return
      const pageElement = pageElementOf(canvasOf(), current.plan.page)
      const image = pageElement?.querySelector('img') ?? null
      if (image === null || image === current.image) return
      await image.decode().catch(() => undefined)
      if (session !== current || field === null) return
      const edited = field
      const isWhole = edited.shownText === current.modelText
      if (isWhole) {
         const { nodeId, copy } = edited.target
         const truth = printingOfCaret(edited.fields, nodeId, edited.key, copy ?? undefined, current.plan.page)
         const landing = echoLanding(current.plan, truth, current.measure.canvasAdvance, current.measure.glyphX)
         const width = current.canvas.width
         const echoPixels = image.naturalWidth === width ? bandPixels(current.canvas, current.band, width) : null
         const truePixels = echoPixels === null ? null : bandPixels(image, current.band, width)
         const changedShare = echoPixels === null || truePixels === null ? null : bandDifference(echoPixels, truePixels).changedShare
         if (landing.setting !== null) learned.set(current.key, landing.setting)
         logLanding({ classes: current.classes, shows: current.shows, latencyMs: current.latencyMs, landing, changedShare })
      } else {
         logEchoLine('landed partly: the echo is drawn again from the new page')
      }
      requestAnimationFrame(() => {
         if (session !== current) return
         clear()
         if (!isWhole && field !== null) draw(field, null)
      })
   }

   return {
      draw,
      follow:       edited => { field = edited },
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
