/*
 * The Sample data window's test document: the logo sheet's sample images (an opaque PNG logo, an SVG logo, a poster)
 * under a press whose one sample holds colors (a fair accent, a wash with opacity) and two exhibitors, each with a
 * logo and a brand color. Built by hand as a model, no UI.
 */

// -- Utils Imports --
import { IMAGE_PATHS, buildImagesDocument } from './imagesDocument'

// -- Type Imports --
import type { DataField, TypstDocument } from '../model/types'

export const SAMPLE_CELLS_SAMPLE_ID = 'fair'

const FIELDS: DataField[] = [
   { key: 'fair', type: 'object', fields: [{ key: 'name', type: 'string' }, { key: 'accent', type: 'color' }, { key: 'wash', type: 'color' }] },
   { key: 'exhibitors', type: 'array', itemType: 'object', fields: [{ key: 'name', type: 'string' }, { key: 'logo', type: 'image' }, { key: 'brand', type: 'color' }] },
]

/** The values the second exhibitor can take. The first names a held logo and a color in every test. */
export interface SampleCellsOverrides {
   logo?:  string
   brand?: string
}

/** The sheet over the fair sample; the second exhibitor's logo is the held SVG and its brand `2f6b4f` unless given. */
export function buildSampleCellsDocument(overrides: SampleCellsOverrides = {}): TypstDocument {
   const base = buildImagesDocument()
   const data = {
      fair:       { name: 'Spring fair', accent: '#2f6b4f', wash: '#c01c2880' },
      exhibitors: [
         { name: 'Atelier Pli', logo: IMAGE_PATHS.logoPng, brand: '#1a5fb4' },
         { name: 'Encres Delorme', logo: overrides.logo ?? IMAGE_PATHS.logoSvg, brand: overrides.brand ?? '2f6b4f' },
      ],
   }
   return {
      ...base,
      press: { ...base.press!, fields: FIELDS, samples: [{ id: SAMPLE_CELLS_SAMPLE_ID, name: 'Fair', json: `${JSON.stringify(data, null, 2)}\n` }], activeSample: SAMPLE_CELLS_SAMPLE_ID },
   }
}
