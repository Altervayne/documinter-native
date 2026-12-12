/*
 * The echo spike: while its switch is on, each typed insert is drawn on a canvas over its page in the task that
 * committed it, from the shown page image and the shown geometry, and the canvas goes in the frame after the true
 * page image lands. It reads the input's EditContext after the page's own listener, so it never changes what is
 * typed. Each echo and each landing is traced (echoLog.ts). A developer tool, English only, off by default.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { RefObject } from 'react'

// -- Utils Imports --
import { echoFont, nativeAdvanceEm } from '../../lib/typst/echoSpike/echoFonts'
import { bandDifference, echoClasses, echoGate, echoLanding, planEcho, type EchoPlan, type LearnedSetting } from '../../lib/typst/echoSpike/echoPlan'
import { echoSpikeMode, syncNativeEchoSpike, type EchoSpikeMode } from '../../lib/typst/echoSpike/echoSwitch'
import { printingOfCaret, printingsOf } from '../../lib/typst/textGeometry'
import { bandPixels, drawEcho, groundOf, measureInsert, type EchoMeasure, type ImageBand } from './echoCanvas'
import { logEchoLine, logLanding, points } from './echoLog'

// -- Type Imports --
import type { ClickRegion } from '../../lib/typst/compilePreview'
import type { EditedField } from '../../hooks/useTypstTextEditing'

// #########
// # TYPES #
// #########

interface EchoSpikeProps {
   field:     EditedField | null
   regions:   readonly ClickRegion[]
   canvasRef: RefObject<HTMLElement | null>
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

// #############
// # COMPONENT #
// #############

export function EchoSpike(props: EchoSpikeProps) {
   const [mode] = useState(echoSpikeMode)
   return mode === 'off' ? null : <EchoSpikeLayer {...props} mode={mode} />
}

function EchoSpikeLayer({ field, regions, canvasRef, mode }: EchoSpikeProps & { mode: EchoSpikeMode }) {
   const sessionRef = useRef<EchoSession | null>(null)
   const keyRef = useRef<{ atMs: number | null; isDeadPending: boolean; isAccent: boolean }>({ atMs: null, isDeadPending: false, isAccent: false })
   const learnedRef = useRef(new Map<string, LearnedSetting>())
   // The landing handler, reached by an echo's observer, which is made before the handler is declared.
   const onLandedRef = useRef<() => void>(() => undefined)

   const clear = (): void => {
      removeSession(sessionRef.current)
      sessionRef.current = null
   }

   /** Draws the echo of everything typed since the shown compile; `originMs` is the key's time, null for a redraw. */
   const echo = useEffectEvent((originMs: number | null) => {
      const startedMs = performance.now()
      if (field === null || field.shownText === null) return
      const { nodeId, copy } = field.target
      const printing = printingOfCaret(field.fields, nodeId, field.key, copy ?? undefined, field.defaultPage)
      if (printing === null) return
      const printings = printingsOf(field.fields, nodeId, field.key).length
      const plan = planEcho(printing, printings, field.shownText, field.modelText)
      if (typeof plan === 'string') {
         if (plan !== 'nothing pending') logEchoLine(`none: ${plan}`)
         clear()
         return
      }
      const font = echoFont(plan.run.font)
      const pageElement = pageElementOf(canvasRef.current, plan.page)
      const image = pageElement === null ? null : shownImageOf(pageElement)
      const pageWidthPt = Number(pageElement?.dataset.pageWidthPt)
      if (font === null || pageElement === null || image === null || !(pageWidthPt > 0)) {
         logEchoLine(`none: ${font === null ? 'font loading' : 'no page image'}`)
         return
      }
      const key = `${nodeId}|${field.key}`
      const previous = sessionRef.current
      const session = previous !== null && previous.image === image && previous.key === key ? previous : null
      if (session === null) clear()
      const canvas = session?.canvas ?? document.createElement('canvas')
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
      const gate = echoGate(plan, measure.canvasAdvance, learnedRef.current.get(key), boxRight)
      const isKerned = Math.abs(measure.canvasAdvance - measure.bareAdvance) > 0.01 || Math.abs(measure.glyphX - plan.caretX) > 0.01
      const classes = echoClasses(plan, field.shownText, keyRef.current.isAccent, isKerned)
      const shows = mode === 'all' || gate.shows
      const advances = `advance canvas ${points(measure.canvasAdvance)}, native ${points(nativeEm === null ? null : nativeEm * plan.run.size)}`
      if (!shows) {
         clear()
         logEchoLine(`held | ${classes.join(', ')} | ${gate.reason} | ${advances}`)
         return
      }
      const band = drawEcho(canvas, image, plan, font, measure, pixelsPerPt, groundOf(image, { top: Math.floor((plan.line.top - 1) * pixelsPerPt), height: 1 }) ?? getComputedStyle(image.parentElement?.parentElement ?? pageElement).backgroundColor)
      const drawMs = performance.now() - startedMs
      if (session === null) {
         image.parentElement?.after(canvas)
         const observer = new MutationObserver(() => onLandedRef.current())
         observer.observe(image.parentElement ?? pageElement, { childList: true })
         sessionRef.current = { canvas, image, observer, plan, measure, band, key, modelText: field.modelText, classes, shows: gate.shows, latencyMs: null }
      } else {
         Object.assign(session, { plan, measure, band, modelText: field.modelText, classes, shows: gate.shows })
      }
      const drawn = sessionRef.current
      requestAnimationFrame(() => {
         const latencyMs = originMs === null ? null : performance.now() - originMs
         if (drawn !== null && originMs !== null) drawn.latencyMs = latencyMs
         logEchoLine(
            `shown ${latencyMs === null ? 'redraw' : `${latencyMs.toFixed(1)} ms after the key`} (draw ${drawMs.toFixed(2)} ms) | ` +
            `${classes.join(', ')} | gate ${gate.shows ? 'shows' : 'holds'}: ${gate.reason} | ${advances}`,
         )
      })
   })

   /** The true page image replaced the one the echo was drawn from: measure, then drop the echo after its paint. */
   const landed = useEffectEvent(async () => {
      const session = sessionRef.current
      if (session === null || field === null) return
      const pageElement = pageElementOf(canvasRef.current, session.plan.page)
      const image = pageElement?.querySelector('img') ?? null
      if (image === null || image === session.image) return
      await image.decode().catch(() => undefined)
      if (sessionRef.current !== session) return
      const isWhole = field.shownText === session.modelText
      if (isWhole) {
         const { nodeId, copy } = field.target
         const truth = printingOfCaret(field.fields, nodeId, field.key, copy ?? undefined, session.plan.page)
         const landing = echoLanding(session.plan, truth, session.measure.canvasAdvance, session.measure.glyphX)
         const width = session.canvas.width
         const echoPixels = image.naturalWidth === width ? bandPixels(session.canvas, session.band, width) : null
         const truePixels = echoPixels === null ? null : bandPixels(image, session.band, width)
         const changedShare = echoPixels === null || truePixels === null ? null : bandDifference(echoPixels, truePixels).changedShare
         if (landing.setting !== null) learnedRef.current.set(session.key, landing.setting)
         logLanding({ classes: session.classes, shows: session.shows, latencyMs: session.latencyMs, landing, changedShare })
      } else {
         logEchoLine('landed partly: the echo is drawn again from the new page')
      }
      requestAnimationFrame(() => {
         if (sessionRef.current !== session) return
         clear()
         if (!isWhole) echo(null)
      })
   })

   useEffect(() => {
      onLandedRef.current = () => { void landed() }
   })

   const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
      const keys = keyRef.current
      keys.atMs = event.timeStamp
      keys.isAccent = keys.isDeadPending && event.key !== 'Dead'
      keys.isDeadPending = event.key === 'Dead'
   })

   const onTextUpdate = useEffectEvent((isComposing: boolean) => {
      if (isComposing) return
      const keys = keyRef.current
      echo(keys.atMs)
      keys.atMs = null
   })

   useEffect(() => {
      void syncNativeEchoSpike(mode)
   }, [mode])

   useEffect(() => {
      let attached: EventTarget | null = null
      let isComposing = false
      const handleTextUpdate = (): void => onTextUpdate(isComposing)
      const handleCompositionStart = (): void => { isComposing = true }
      const handleCompositionEnd = (): void => {
         isComposing = false
         keyRef.current.isAccent = true
         onTextUpdate(false)
      }
      const detach = (): void => {
         attached?.removeEventListener('textupdate', handleTextUpdate)
         attached?.removeEventListener('compositionstart', handleCompositionStart)
         attached?.removeEventListener('compositionend', handleCompositionEnd)
         attached = null
      }
      // The input's EditContext is found from the focused element; listeners added after the page's run after it.
      const handleKeyDown = (event: KeyboardEvent): void => {
         onKeyDown(event)
         const context = (document.activeElement as (Element & { editContext?: EventTarget | null }) | null)?.editContext ?? null
         if (context === attached) return
         detach()
         if (context === null) return
         attached = context
         context.addEventListener('textupdate', handleTextUpdate)
         context.addEventListener('compositionstart', handleCompositionStart)
         context.addEventListener('compositionend', handleCompositionEnd)
      }
      window.addEventListener('keydown', handleKeyDown, { capture: true })
      return () => {
         window.removeEventListener('keydown', handleKeyDown, { capture: true })
         detach()
         removeSession(sessionRef.current)
         sessionRef.current = null
      }
   }, [])

   return null
}
