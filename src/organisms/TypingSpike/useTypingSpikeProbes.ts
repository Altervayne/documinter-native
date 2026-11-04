/*
 * The typing spike's measurements, logged to the console under `[typing-spike]`: page swaps while a composition is
 * open, `typstpage` requests counted until the page goes idle, and the stall a driven burst leaves (per painted
 * compile of the caret's page, the field's characters in the model minus those on the painted page). The console API
 * `typingSpike` loads a fixture into the tab, starts the driver, breaks and mends the compile, and holds the leaf table
 * back.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useRef } from 'react'
import type { RefObject } from 'react'

// -- Lib / Context Imports --
import { nowMs, takeEditOrigin } from '../../lib/typst/perfTrace'
import { modelField } from '../../lib/typst/typingSpike/fieldText'
import { setLeafTableSent } from '../../lib/typst/typingSpike/spikeFlag'
import { maximumStall, pageHashOfUrl, watchPageFetches, watchPageSwaps, type StallSample } from '../../lib/typst/typingSpike/spikeProbes'
import { useTypstEditing } from '../../contexts/TypstEditingContext'

// -- Type Imports --
import type { TypstPreviewResult } from '../../lib/typst/compilePreview'
import type { TypstDocument } from '../../lib/typst/model/types'
import type { TypingFixtureName } from '../../lib/typst/typingFixtures'
import type { SpikeCaret } from './TypingSpikeOverlay'

// #############
// # CONSTANTS #
// #############

const LOG = '[typing-spike]'

// What the driver types, over and over.
const DRIVER_TEXT = 'Voilà une phrase tapée à dix caractères par seconde, sans relâche. '

// A request this long after the last one ends a fetch burst.
const FETCH_IDLE_MS = 1000

// Written at the end of the preamble to fail every compile, and taken back to mend it.
const FAULT = '\n#let typing-spike-fault = ('

interface DriveOptions {
   seconds?:   number
   perSecond?: number
}

export interface SpikeProbesOptions {
   scrollRef:     RefObject<HTMLDivElement | null>
   shown:         TypstPreviewResult | null
   shownDocument: TypstDocument | null
   caret:         SpikeCaret | null
   /** The caret field's length in the model. */
   modelLength:   number
   isComposing:   () => boolean
   type:          (insert: string) => void
}

// ########
// # HOOK #
// ########

export function useTypingSpikeProbes({ scrollRef, shown, shownDocument, caret, modelLength, isComposing, type }: SpikeProbesOptions): void {
   const editing = useTypstEditing()
   // The caret field's length on each page image the spike has seen compiled, by the image's hash.
   const lengthsRef = useRef(new Map<string, number>())
   const burstRef = useRef<{ startedAtMs: number; samples: StallSample[]; timer: ReturnType<typeof setInterval> | null } | null>(null)
   const swapsWhileComposingRef = useRef(0)

   useEffect(() => {
      if (caret === null || shown === null || shownDocument === null) return
      const hash = shown.pages[caret.page]?.hash
      const field = modelField(shownDocument, caret.node, caret.field)
      if (hash !== undefined && field !== null) lengthsRef.current.set(hash, field.text.length)
   }, [caret, shown, shownDocument])

   const onSwap = useEffectEvent((page: number, hash: string | null) => {
      if (isComposing()) {
         swapsWhileComposingRef.current += 1
         console.log(`${LOG} page ${page + 1} swapped while composing (${swapsWhileComposingRef.current} so far)`)
      }
      const burst = burstRef.current
      if (burst === null || caret === null || page !== caret.page || hash === null) return
      const paintedChars = lengthsRef.current.get(hash)
      if (paintedChars !== undefined) burst.samples.push({ atMs: nowMs(), modelChars: modelLength, paintedChars })
   })

   const pageOfHash = useEffectEvent((hash: string | null): number => shown?.pages.findIndex(page => page.hash === hash) ?? -1)
   const pageCount = useEffectEvent((): number => shown?.pages.length ?? 0)

   useEffect(() => {
      const root = scrollRef.current
      if (root === null) return
      const stopSwaps = watchPageSwaps(root, (page, hash) => onSwap(page, hash))
      let near: number[] = []
      let far: number[] = []
      let idle: ReturnType<typeof setTimeout> | null = null
      const stopFetches = watchPageFetches(url => {
         const page = pageOfHash(pageHashOfUrl(url))
         const box = root.querySelector(`[data-page-index="${page}"]`)?.getBoundingClientRect()
         const view = root.getBoundingClientRect()
         // Near as the page loader reads it: within one viewport height above or below the visible part.
         const isNear = box !== undefined && box.bottom >= view.top - view.height && box.top <= view.bottom + view.height
         if (isNear && far.length === 0) near.push(page + 1)
         else far.push(page + 1)
         if (idle !== null) clearTimeout(idle)
         idle = setTimeout(() => {
            console.log(`${LOG} typstpage fetches: ${near.length} before the first far page (pages ${near.join(', ')}), then ${far.length} more (pages ${far.join(', ')}) of ${pageCount()}`)
            near = []
            far = []
         }, FETCH_IDLE_MS)
      })
      return () => {
         stopSwaps()
         stopFetches()
         if (idle !== null) clearTimeout(idle)
      }
   }, [scrollRef])

   const typeNext = useEffectEvent((index: number) => type(DRIVER_TEXT[index % DRIVER_TEXT.length]))

   const stop = useEffectEvent(() => {
      const burst = burstRef.current
      if (burst === null) return
      if (burst.timer !== null) clearInterval(burst.timer)
      burstRef.current = null
      const stall = maximumStall(burst.samples, burst.startedAtMs)
      console.log(`${LOG} burst done: ${burst.samples.length} painted compiles, max stall after the first second ${stall ?? '-'} characters`)
      console.table(burst.samples.map(sample => ({ atMs: Math.round(sample.atMs - burst.startedAtMs), model: sample.modelChars, painted: sample.paintedChars, stall: sample.modelChars - sample.paintedChars })))
   })

   const drive = useEffectEvent(({ seconds = 30, perSecond = 10 }: DriveOptions = {}) => {
      if (caret === null) {
         console.log(`${LOG} click in a text field first`)
         return
      }
      stop()
      // An origin left by a commit that did not recompile would count as a long first wait.
      takeEditOrigin()
      let typed = 0
      const burst = { startedAtMs: nowMs(), samples: [] as StallSample[], timer: null as ReturnType<typeof setInterval> | null }
      burst.timer = setInterval(() => {
         typeNext(typed)
         typed += 1
         if (typed >= seconds * perSecond) stop()
      }, 1000 / perSecond)
      burstRef.current = burst
      console.log(`${LOG} typing ${seconds * perSecond} characters at ${perSecond} a second`)
   })

   const showDocument = useEffectEvent((document: TypstDocument) => editing.applyView(() => ({ document, touched: [] })))

   const setFault = useEffectEvent((isBroken: boolean) => {
      editing.applyView(document => {
         const preamble = (document.preamble ?? '').replace(FAULT, '')
         return { document: { ...document, preamble: isBroken ? preamble + FAULT : preamble }, touched: [] }
      })
      console.log(`${LOG} compile ${isBroken ? 'broken' : 'mended'}`)
   })

   useEffect(() => {
      const api = {
         // Loaded on demand, so the fixtures stay out of the app's bundle.
         load:       async (name: TypingFixtureName) => {
            const { typingFixture } = await import('../../lib/typst/typingFixtures')
            showDocument(typingFixture(name).document)
            console.log(`${LOG} ${name} loaded into this tab`)
         },
         drive:      (options?: DriveOptions) => drive(options),
         stop:       () => stop(),
         fault:      () => setFault(true),
         clearFault: () => setFault(false),
         geometry:   (sent: boolean) => {
            setLeafTableSent(sent)
            console.log(`${LOG} leaf table ${sent ? 'sent' : 'held back'} from the next compile`)
         },
         editInput:  () => console.log(`${LOG} input: ${'EditContext' in globalThis ? 'EditContext' : 'hidden textarea'}`),
      }
      const host = window as unknown as { typingSpike?: typeof api }
      host.typingSpike = api
      return () => {
         stop()
         delete host.typingSpike
      }
   }, [])
}
