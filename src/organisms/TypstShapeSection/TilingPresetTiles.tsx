/*
 * The choice of a pattern's preset: one tile per preset, each drawn with its own pattern in the pattern's color and
 * named under it. A radiogroup like the app's toggles, with the same keys: the arrows move the choice and its focus
 * together, wrapping at the ends.
 */

// -- React Imports --
import { useId, useRef } from 'react'
import type { KeyboardEvent } from 'react'

// -- Utils Imports --
import { clsx } from '../../lib/clsx'
import { TILING_PRESETS } from '../../lib/typst/model/placedPaint'
import { tileGeometry } from '../../lib/typst/tilingPresets'

// -- Type Imports --
import type { TilingPreset } from '../../lib/typst/model/types'

// #########
// # TYPES #
// #########

interface TilingPresetTilesProps {
   value:     TilingPreset
   /** The pattern's color, which the tiles are drawn in. */
   color:     string
   /** Each preset's name, shown under its tile. */
   labels:    Record<TilingPreset, string>
   ariaLabel: string
   onChange:  (preset: TilingPreset) => void
}

// #############
// # CONSTANTS #
// #############

const PREVIEW_WIDTH = 46
const PREVIEW_HEIGHT = 30

// The tile is drawn this many units a side, repeated across the preview.
const PREVIEW_TILE = 10

function points(part: readonly (readonly [number, number])[]): string {
   return part.map(([x, y]) => `${x * PREVIEW_TILE / 100},${y * PREVIEW_TILE / 100}`).join(' ')
}

// #############
// # COMPONENT #
// #############

export function TilingPresetTiles({ value, color, labels, ariaLabel, onChange }: TilingPresetTilesProps) {
   const patternId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
   const buttonRefs = useRef<(HTMLButtonElement | null)[]>([])

   function moveSelection(fromIndex: number, direction: 1 | -1): void {
      const index = (fromIndex + direction + TILING_PRESETS.length) % TILING_PRESETS.length
      onChange(TILING_PRESETS[index])
      buttonRefs.current[index]?.focus()
   }

   function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
         event.preventDefault()
         moveSelection(index, 1)
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
         event.preventDefault()
         moveSelection(index, -1)
      }
   }

   return (
      <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={ariaLabel} data-tiling-tiles="">
         {TILING_PRESETS.map((preset, index) => {
            const isSelected = preset === value
            const { polygons, circle } = tileGeometry(preset)
            const id = `${patternId}-${preset}`
            return (
               <button
                  key={preset}
                  ref={element => { buttonRefs.current[index] = element }}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  title={labels[preset]}
                  className={clsx(
                     'flex min-w-0 cursor-pointer flex-col items-center gap-[3px] rounded-md border px-0.5 pb-[3px] pt-1 text-[10px] font-medium leading-tight transition-colors',
                     isSelected
                        ? 'border-accent-fill bg-selected text-accent-text'
                        : 'border-border bg-control text-muted hover:border-faint hover:bg-hover hover:text-text',
                  )}
                  onClick={() => onChange(preset)}
                  onKeyDown={event => handleKeyDown(event, index)}
               >
                  <svg width={PREVIEW_WIDTH} height={PREVIEW_HEIGHT} viewBox={`0 0 ${PREVIEW_WIDTH} ${PREVIEW_HEIGHT}`} className="block max-w-full rounded-[3px] bg-white" aria-hidden="true">
                     <defs>
                        <pattern id={id} patternUnits="userSpaceOnUse" width={PREVIEW_TILE} height={PREVIEW_TILE}>
                           {polygons.map((part, partIndex) => <polygon key={partIndex} points={points(part)} fill={color} />)}
                           {circle !== undefined && (
                              <circle
                                 cx={(circle.x + circle.diameter / 2) * PREVIEW_TILE / 100}
                                 cy={(circle.y + circle.diameter / 2) * PREVIEW_TILE / 100}
                                 r={circle.diameter / 2 * PREVIEW_TILE / 100}
                                 fill={color}
                              />
                           )}
                        </pattern>
                     </defs>
                     <rect width={PREVIEW_WIDTH} height={PREVIEW_HEIGHT} fill={`url(#${id})`} />
                  </svg>
                  <span className="max-w-full truncate">{labels[preset]}</span>
               </button>
            )
         })}
      </div>
   )
}
