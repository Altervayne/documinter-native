// -- React Imports --
import { useRef } from 'react'
import type { HTMLAttributes } from 'react'

// -- Type Imports --
import type { LabelFlip } from '../lib/typst/canvasLabelPlacement'

// -- Hook Imports --
import { useCanvasLabelClamp } from '../hooks/useCanvasLabelClamp'

interface TypstCanvasLabelProps extends HTMLAttributes<HTMLSpanElement> {
   /** The label sits above or below its target and goes over to the other side when its own runs out of view. */
   flip?: LabelFlip
}

/** A floating label over the canvas pages (a tooltip, a readout, a chip), kept inside the visible canvas. Positioned
 *  by left and top like any page chrome; see useCanvasLabelClamp. */
export function TypstCanvasLabel({ flip, ...attributes }: TypstCanvasLabelProps) {
   const ref = useRef<HTMLSpanElement>(null)
   useCanvasLabelClamp(ref, flip ?? null)
   return <span ref={ref} {...attributes} />
}
