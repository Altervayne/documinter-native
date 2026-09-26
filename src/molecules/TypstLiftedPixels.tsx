/*
 * A placed item's own pixels lifted off its page: the page drawn again without the item, and the item's layer on
 * top of it where it is being moved, turned or scaled to. Laid over the page image, so the page under a drag shows
 * without the item and the item follows the pointer as itself, not as a copy. Never takes the pointer.
 */

// -- Type Imports --
import type { PageRect } from '../lib/typst/pageContentArea'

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
   /** The page's pt->px scale. */
   scale:    number
}

// #############
// # COMPONENT #
// #############

export function TypstLiftedPixels({ baseUrl, layerUrl, layer, rotation, pivot, scale }: TypstLiftedPixelsProps) {
   return (
      <>
         <img
            src={baseUrl}
            alt=""
            draggable={false}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[1] h-full w-full select-none rounded-sm"
         />
         <img
            src={layerUrl}
            alt=""
            draggable={false}
            aria-hidden="true"
            className="pointer-events-none absolute z-[2] max-w-none select-none"
            style={{
               left:            layer.x * scale,
               top:             layer.y * scale,
               width:           layer.width * scale,
               height:          layer.height * scale,
               transformOrigin: `${(pivot.x - layer.x) * scale}px ${(pivot.y - layer.y) * scale}px`,
               transform:       rotation === 0 ? undefined : `rotate(${rotation}deg)`,
            }}
         />
      </>
   )
}
