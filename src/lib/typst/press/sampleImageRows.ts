/*
 * The rows of the Data panel's Sample images list: each image's path, its picture, and the line under the path (its
 * size in pixels, "SVG" when it has none, and its stored size; a photo scaled down on import also says what it
 * was). Pure, so the wording is tested apart from the panel.
 */

// -- Utils Imports --
import { formatByteSize } from '../../byteSize'
import { sampleImageByteLength } from '../sampleImageFiles'

// -- Type Imports --
import type { T } from '../../i18n'
import type { PressLayer, TypstAsset } from '../model/types'

export interface SampleImageRow {
   path:        string
   /** The picture, a data URL; null when the asset is missing. */
   src:         string | null
   /** "2480 x 1653, scaled down from 6000 x 4000, 401 KB". */
   detail:      string
   isScaledDown: boolean
}

function pixelSize(width: number | undefined, height: number | undefined): string | null {
   return width === undefined || height === undefined ? null : `${width} x ${height}`
}

/** The rows of the list, in the list's order. */
export function sampleImageRows(press: PressLayer | undefined, assets: Readonly<Record<string, TypstAsset>>, t: T): SampleImageRow[] {
   return (press?.images ?? []).map(image => {
      const asset = assets[image.asset]
      const bytes = asset === undefined ? null : sampleImageByteLength(asset.src)
      const stored = pixelSize(asset?.widthPx, asset?.heightPx) ?? (/\.svg$/i.test(image.path) ? 'SVG' : '')
      const original = pixelSize(image.originalWidthPx, image.originalHeightPx)
      const size = bytes === null ? '' : formatByteSize(bytes, { kilobytes: t.sizeKilobytes, megabytes: t.sizeMegabytes, decimalSeparator: t.decimalSeparator })
      const dimensions = original === null ? stored : t.typstScaledDownFrom.replace('{size}', () => stored).replace('{from}', () => original)
      return {
         path:         image.path,
         src:          asset?.src ?? null,
         detail:       [dimensions, size].filter(part => part !== '').join(', '),
         isScaledDown: original !== null,
      }
   })
}
