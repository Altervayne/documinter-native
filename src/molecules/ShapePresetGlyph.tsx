// -- Utils Imports --
import { presetFitBox, presetOutlineData } from '../lib/typst/shapePresets'

// -- Type Imports --
import type { ShapePreset } from '../lib/typst/shapePresets'

interface ShapePresetGlyphProps {
   preset:     ShapePreset
   /** The side of the square the shape is fitted in. */
   size:       number
   /** The class that paints the outline. */
   shapeClass: string
}

/** A preset drawn from its parameters or its nodes, centered in a square of `size`. */
export function ShapePresetGlyph({ preset, size, shapeClass }: ShapePresetGlyphProps) {
   const box = presetFitBox(preset, size)
   return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
         <path
            className={shapeClass}
            transform={`translate(${(size - box.width) / 2} ${(size - box.height) / 2})`}
            d={presetOutlineData(preset, box.width, box.height)}
         />
      </svg>
   )
}
