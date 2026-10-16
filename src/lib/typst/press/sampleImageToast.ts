/*
 * What the toast says after sample images were imported: how many were added to samples/, and how many large photos
 * were scaled down. Pure, so the wording is tested apart from the window that shows it.
 */

// -- Utils Imports --
import { SAMPLE_IMAGE_MAX_EDGE } from '../../imageDownscale'

// -- Type Imports --
import type { T } from '../../i18n'

/** "3 images added to samples/. 2 large photos were scaled down to 2480 px on their long side." */
export function sampleImagesImportedText(count: number, scaled: number, t: T): string {
   const added = count === 1 ? t.typstImportedImagesOne : t.typstImportedImages.replace('{count}', String(count))
   if (scaled === 0) return added
   const shrunk = scaled === 1 ? t.typstImportedScaledOne : t.typstImportedScaled.replace('{count}', String(scaled))
   return `${added} ${shrunk.replace('{max}', String(SAMPLE_IMAGE_MAX_EDGE))}`
}
