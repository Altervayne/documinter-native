/*
 * The `image-files` dictionary of a source whose images read the data: the sample images that compile holds, by the
 * path the data names, which `data-image` (pressEmit.ts) reads before the folder. The preview holds every sample
 * image, a raster by its content-addressed file in the compiler's store (never a name of its own, so two open
 * documents with the same `samples/` path never collide) and an SVG by its text. A Single .typ that carries its
 * sample holds the images that sample names, each an SVG wrapping its bytes, used only while no `--input data=` is
 * given (a path it does not hold then prints the fallback); any other export holds none and reads every path from the
 * folder.
 */

// -- Utils Imports --
import { svgTextOf } from '../imageData'
import { plainImageToSvg } from './emitBlock'
import { imageDataUrlDimensions } from './imageDimensions'
import { typstStringLiteral } from './inlineTypst'
import { activeSampleImagePaths } from './model/sampleImages'
import { sampleImageExtension } from './sampleImageFiles'

// -- Type Imports --
import type { AssetHash, PressLayer, TypstAsset } from './model/types'

// #############
// # CONSTANTS #
// #############

const PREVIEW_COMMENT = `// The sample images this compile holds, by the path the data names: a raster by its file in the compiler's store,
// an SVG by its text. A path it does not hold prints the fallback.`

const EMBEDDED_COMMENT = `// The images of the sample written here, by the path the data names, each an SVG holding its bytes, used while no
// --input data= is given; a path it does not hold then prints the fallback. With --input data= every path is read
// from the folder this file sits in.`

const EMBEDDED_EMPTY_COMMENT = `// The sample written here names no image this file holds, so while no --input data= is given every image prints its
// fallback. With --input data= every path is read from the folder this file sits in.`

const FOLDER_COMMENT = '// No image is held here: every path the data names is read from the folder this file sits in.'

// #########
// # TYPES #
// #########

/** Which images a source holds: every sample image ('preview'), the active sample's ('embedded'), or none ('folder'). */
export type ImageFilesForm = 'preview' | 'embedded' | 'folder'

// ###########
// # HELPERS #
// ###########

/** The value a sample image is held as: an SVG's text as bytes; in the preview a raster's file in the compiler's
 *  store when it holds one, else (and in a Single .typ) its bytes wrapped in an SVG. Null for a type Typst does not
 *  read. Nothing is decoded but an SVG's text: the preview writes this on every compile. */
function heldValue(source: string, form: ImageFilesForm, assetPathFor: ((dataUrl: string) => string | null) | undefined): string | null {
   if (sampleImageExtension(source) === null) return null
   const svg = svgTextOf(source)
   if (svg !== null) return `bytes(${typstStringLiteral(svg)})`
   const path = form === 'preview' ? assetPathFor?.(source) ?? null : null
   if (path !== null) return typstStringLiteral(path)
   return `bytes(${typstStringLiteral(plainImageToSvg(source, imageDataUrlDimensions(source)))})`
}

// ##############
// # PUBLIC API #
// ##############

/** The comment and the `image-files` binding of a source in `form`, ending without a newline. `assetPathFor` is the
 *  compiler's file of a raster, read in the preview. */
export function imageFilesBinding(
   press:         PressLayer,
   assets:        Readonly<Record<AssetHash, TypstAsset>>,
   form:          ImageFilesForm,
   assetPathFor?: (dataUrl: string) => string | null,
): string {
   if (form === 'folder') return `${FOLDER_COMMENT}\n#let image-files = (:)`
   const wanted = form === 'preview' ? (press.images ?? []).map(image => image.path) : activeSampleImagePaths(press)
   const entries: string[] = []
   for (const path of wanted) {
      const asset = press.images?.find(image => image.path === path)?.asset
      const source = asset === undefined ? undefined : assets[asset]?.src
      const value = source === undefined ? null : heldValue(source, form, assetPathFor)
      if (value !== null) entries.push(`  ${typstStringLiteral(path)}: ${value},`)
   }
   if (form === 'preview') return `${PREVIEW_COMMENT}\n#let image-files = ${entries.length === 0 ? '(:)' : `(\n${entries.join('\n')}\n)`}`
   if (entries.length === 0) return `${EMBEDDED_EMPTY_COMMENT}\n#let image-files = (:)`
   return `${EMBEDDED_COMMENT}\n#let image-files = if "data" in sys.inputs { (:) } else { (\n${entries.join('\n')}\n) }`
}
