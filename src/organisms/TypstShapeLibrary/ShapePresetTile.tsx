// -- React Imports --
import type { PointerEvent as ReactPointerEvent } from 'react'

// -- Type Imports --
import type { ShapePreset } from '../../lib/typst/shapePresets'

// -- Lib / Context Imports --
import { presetLandingText } from '../../lib/typst/shapePresets'
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { ShapePresetGlyph } from '../../molecules/ShapePresetGlyph'

// The side of the square the preset is drawn in, inside its paper.
const GLYPH_SIZE = 46

/** 'lifted' marks the tile being dragged, 'ghost' the copy under the pointer. */
type ShapePresetTileVariant = 'default' | 'lifted' | 'ghost'

interface ShapePresetTileProps {
   preset:         ShapePreset
   variant:        ShapePresetTileVariant
   onClick?:       (tile: HTMLElement) => void
   onPointerDown?: (event: ReactPointerEvent<HTMLElement>) => void
   onHover?:       (isHovered: boolean) => void
}

/** One tile of the Shape library: the preset drawn on paper, its name, and what it lands as. A click drops it at
 *  the center of the page in view; a drag carries it onto the page. */
export function ShapePresetTile({ preset, variant, onClick, onPointerDown, onHover }: ShapePresetTileProps) {
   const { t } = useLang()
   const landing = preset.shape.kind
   return (
      <button
         type="button"
         data-preset={preset.id}
         data-lands={landing}
         onClick={onClick === undefined ? undefined : event => onClick(event.currentTarget)}
         onPointerDown={onPointerDown}
         onPointerEnter={onHover === undefined ? undefined : () => onHover(true)}
         onPointerLeave={onHover === undefined ? undefined : () => onHover(false)}
         onFocus={onHover === undefined ? undefined : () => onHover(true)}
         onBlur={onHover === undefined ? undefined : () => onHover(false)}
         className={`shape-library-tile is-${variant}`}
      >
         <span className="shape-library-paper">
            <ShapePresetGlyph preset={preset} size={GLYPH_SIZE} shapeClass="shape-library-outline" />
         </span>
         <span className="shape-library-name">{t[preset.nameKey]}</span>
         <span className={`shape-library-landing is-${landing}`}>{presetLandingText(preset, t)}</span>
      </button>
   )
}
