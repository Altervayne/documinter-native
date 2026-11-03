import { describe, it, expect } from 'vitest'
import { TILING_PRESETS } from './model/placedPaint'
import { tilingSource } from './tilingPresets'
import type { TilingPreset } from './model/types'

const PAINT = 'rgb("#8fa9c7")'

function sourceOf(preset: TilingPreset): string {
   return tilingSource({ kind: 'tiling', preset, color: '#8fa9c7', spacing: { unit: 'mm', value: 2.5 } }, PAINT)
}

/** Every polygon corner of a tile, in percent. */
function corners(source: string): [number, number][] {
   return [...source.matchAll(/\((-?[\d.]+)%, (-?[\d.]+)%\)/g)].map(match => [Number(match[1]), Number(match[2])])
}

describe('tilingSource', () => {
   it('repeats a square tile as wide as the spacing, in any unit', () => {
      expect(sourceOf('dots')).toBe('tiling(size: (2.5mm, 2.5mm))[#place(dx: 30%, dy: 30%, circle(width: 40%, fill: rgb("#8fa9c7")))]')
      expect(tilingSource({ kind: 'tiling', preset: 'grid', color: '#000000', spacing: { unit: 'pt', value: 6 } }, PAINT)).toMatch(/^tiling\(size: \(6pt, 6pt\)\)\[/)
   })

   it('draws every preset in the paint alone, inside the tile, with no stroke', () => {
      for (const preset of TILING_PRESETS) {
         const source = sourceOf(preset)
         const fills = source.match(/fill: [^,)]+\)/g) ?? []
         expect(fills.length, preset).toBeGreaterThan(0)
         expect(fills.every(fill => fill === `fill: ${PAINT}`), preset).toBe(true)
         expect(source, preset).not.toContain('stroke')
         expect(corners(source).every(([x, y]) => x >= 0 && x <= 100 && y >= 0 && y <= 100), preset).toBe(true)
      }
   })

   it('gives each preset its own tile', () => {
      const sources = TILING_PRESETS.map(sourceOf)
      expect(new Set(sources).size).toBe(TILING_PRESETS.length)
   })

   it('draws the stripes as one diagonal band whose neighbours meet it across the tile edges', () => {
      const parts = sourceOf('stripes').match(/polygon\(/g) ?? []
      expect(parts).toHaveLength(3)
      // Every corner is a tile corner or lies on a band edge, x + y = 15, 85, 115 or 185.
      expect(corners(sourceOf('stripes')).every(([x, y]) => [0, 15, 85, 100, 115, 185, 200].includes(x + y))).toBe(true)
   })

   it('draws the hatch as a single cross, so its crossing is painted once', () => {
      expect(sourceOf('hatch').match(/polygon\(/g)).toHaveLength(1)
      expect(corners(sourceOf('hatch'))).toHaveLength(16)
   })
})
