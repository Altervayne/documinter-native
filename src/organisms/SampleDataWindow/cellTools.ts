// -- Type Imports --
import type { SampleImageImportOptions } from '../../lib/typst/model/sampleImageImport'
import type { SampleId } from '../../lib/typst/model/types'

/** A sample image as the cells show it: its path and its picture. */
export interface SampleImageView {
   path: string
   src:  string
}

/** What the Color and Image cells of the Sample data form share: the sample they edit, the colors it holds, the sample
 *  images, which one picker is open (one at a time, by cell key) and how an import starts. */
export interface CellTools {
   sampleId:   SampleId
   /** The sample's colors, for the color picker's "In this sample" swatches. */
   swatches:   string[]
   images:     SampleImageView[]
   openCell:   string | null
   onOpenCell: (key: string | null) => void
   onImport:   (options?: SampleImageImportOptions) => void
}

/** The key of a cell's picker. */
export function cellKey(kind: 'color' | 'image', location: string): string {
   return `${kind}:${location}`
}

/** A checkerboard under a color with opacity. */
export const CHECKER = 'repeating-conic-gradient(#d4d7dd 0 25%, #ffffff 0 50%) 0 0 / 8px 8px'
