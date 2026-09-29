/*
 * A placed item's own pixels lifted off its page: the page drawn again without the item, and the item's layer on
 * top of it where it is being moved, turned or scaled to. Laid over the page image, so the page under a drag shows
 * without the item and the item follows the pointer as itself, not as a copy. With a fit, the layer is an image
 * frame's picture filling a frame of a new shape the way Typst fills it. Never takes the pointer.
 *
 * The two images show together or not at all: until both have loaded the page under them stays as it was, the
 * item drawn in place, so the base never hides the item before its layer is there. One that fails to load, or a
 * pair not loaded within LIFT_SHOW_TIMEOUT_MS, is given up on for as long as it is drawn, and the page stays as it
 * was (the frame outline the chrome draws shows where the item goes).
 */

// -- React Imports --
import { useEffect, useEffectEvent, useRef, useState } from 'react'

// -- Type Imports --
import type { ImageFit } from '../lib/typst/model/types'
import type { PageRect } from '../lib/typst/pageContentArea'

// -- Utils Imports --
import { nowMs } from '../lib/typst/perfTrace'
import { msSince, traceLift } from '../lib/typst/liftTrace'

// #########
// # TYPES #
// #########

interface TypstLiftedPixelsProps {
   baseUrl:  string
   layerUrl: string
   /** Where the layer is drawn, in page points. */
   layer:    PageRect
   /** Degrees the layer turns about `pivot`, in page points. */
   rotation: number
   pivot:    { x: number; y: number }
   /** How the layer fills its box, for a picture drawn in a frame of a new shape; absent for lifted pixels. */
   fit?:     ImageFit
   /** The page's pt->px scale. */
   scale:    number
}

type LiftPart = 'base' | 'layer'

/** Loading until both images load, then shown; given up on after an error or the timeout, and never shown then. */
interface LiftShowing {
   loaded: ReadonlySet<LiftPart>
   phase:  'loading' | 'shown' | 'givenUp'
}

// #############
// # CONSTANTS #
// #############

/** How long a pair may take to load before the page stays as it is instead. */
export const LIFT_SHOW_TIMEOUT_MS = 300

const LOADING: LiftShowing = { loaded: new Set(), phase: 'loading' }

// Typst centers a fitted picture in its frame, as the CSS object-fit does.
const OBJECT_FITS: Record<ImageFit, 'cover' | 'contain' | 'fill'> = { cover: 'cover', contain: 'contain', stretch: 'fill' }

// ###########
// # HELPERS #
// ###########

function withLoaded(current: LiftShowing, part: LiftPart): LiftShowing {
   if (current.phase !== 'loading' || current.loaded.has(part)) return current
   const loaded = new Set(current.loaded).add(part)
   return { loaded, phase: loaded.size === 2 ? 'shown' : 'loading' }
}

function hasPixels(image: HTMLImageElement | null): boolean {
   return image !== null && image.complete && image.naturalWidth > 0
}

// #############
// # COMPONENT #
// #############

/** Keyed by its two URLs, so a new lift starts loading afresh rather than inheriting the last one's state. */
export function TypstLiftedPixels(props: TypstLiftedPixelsProps) {
   return <LiftedPair key={`${props.baseUrl}\n${props.layerUrl}`} {...props} />
}

function LiftedPair({ baseUrl, layerUrl, layer, rotation, pivot, fit, scale }: TypstLiftedPixelsProps) {
   const mountedAtMs = useRef<number | null>(null)
   const [showing, setShowing] = useState<LiftShowing>(LOADING)

   const sinceMount = (): number => {
      if (mountedAtMs.current === null) mountedAtMs.current = nowMs()
      return msSince(mountedAtMs.current)
   }

   const markLoaded = (part: LiftPart, how: string): void => {
      if (showing.phase !== 'loading' || showing.loaded.has(part)) return
      traceLift(`${part} ${how}`, { url: part === 'base' ? baseUrl : layerUrl, ms: sinceMount() })
      setShowing(current => withLoaded(current, part))
   }

   const giveUp = (reason: string): void => {
      if (showing.phase !== 'loading') return
      traceLift(`${reason}, the page stays as it is`, { baseUrl, layerUrl, ms: sinceMount() })
      setShowing(current => (current.phase === 'loading' ? { ...current, phase: 'givenUp' } : current))
   }
   const giveUpOnTimeout = useEffectEvent(() => giveUp(`not loaded within ${LIFT_SHOW_TIMEOUT_MS} ms`))

   // An image the webview already holds is complete as soon as it is attached, before a paint, so a lift decoded
   // ahead shows without a frame of the page as it was.
   const takeIfComplete = (part: LiftPart) => (image: HTMLImageElement | null): void => {
      sinceMount()
      if (hasPixels(image)) markLoaded(part, 'already loaded')
   }

   useEffect(() => {
      const timer = window.setTimeout(giveUpOnTimeout, LIFT_SHOW_TIMEOUT_MS)
      return () => window.clearTimeout(timer)
   }, [])

   const isShown = showing.phase === 'shown'
   useEffect(() => {
      if (isShown) traceLift('shown', { baseUrl, layerUrl, ms: sinceMount() })
   }, [isShown, baseUrl, layerUrl])

   const visibility = isShown ? '' : 'invisible'
   return (
      <>
         <img
            ref={takeIfComplete('base')}
            src={baseUrl}
            alt=""
            draggable={false}
            aria-hidden="true"
            data-lifted-part="base"
            onLoad={() => markLoaded('base', 'loaded')}
            onError={() => giveUp('base failed to load')}
            className={`pointer-events-none absolute inset-0 z-[1] h-full w-full select-none rounded-sm ${visibility}`}
         />
         <img
            ref={takeIfComplete('layer')}
            src={layerUrl}
            alt=""
            draggable={false}
            aria-hidden="true"
            data-lifted-part="layer"
            onLoad={() => markLoaded('layer', 'loaded')}
            onError={() => giveUp('layer failed to load')}
            className={`pointer-events-none absolute z-[2] max-w-none select-none ${visibility}`}
            style={{
               left:            layer.x * scale,
               top:             layer.y * scale,
               width:           layer.width * scale,
               height:          layer.height * scale,
               transformOrigin: `${(pivot.x - layer.x) * scale}px ${(pivot.y - layer.y) * scale}px`,
               transform:       rotation === 0 ? undefined : `rotate(${rotation}deg)`,
               objectFit:       fit === undefined ? undefined : OBJECT_FITS[fit],
            }}
         />
      </>
   )
}
