/*
 * The sample images: the image files the samples name, stored as document assets and exported under `samples/`
 * beside the sample files, shared by every sample. An Image value names one by its exact path. A well-formed value
 * naming none prints the fallback on the page, is a sample problem, and stops a compile of the exported folder (the
 * file is missing there). Importing gives an image a free path under `samples/`; renaming one rewrites, in the same
 * step, every Image value of every sample equal to the old path, those bytes only; removing one leaves the values
 * naming it as they are. Paths are compared without case to tell whether one is free, since an unzipped folder on
 * Windows or macOS holds one file for both spellings.
 */

// -- Utils Imports --
import { slugify } from '../../text'
import { childPath } from './dataPath'
import { looksLikeImagePath, safeImagePath } from './dataValues'
import { isJsonObject, readJsonObject, setJsonValue } from './jsonText'
import { pressOf, unchanged, withPress } from './pressLayer'

// -- Type Imports --
import type { JsonObject, JsonStep, JsonValue } from './jsonText'
import type { AssetHash, DataField, DataPath, OperationResult, PressLayer, SampleImage, TypstAsset, TypstDocument } from './types'

// #############
// # CONSTANTS #
// #############

/** The folder every sample image sits in, in the document and in the exported folder. */
export const SAMPLE_IMAGE_FOLDER = 'samples'

const FOLDER_PREFIX = `${SAMPLE_IMAGE_FOLDER}/`

// The stem an imported file takes when its own name keeps no letter or digit.
const DEFAULT_STEM = 'image'

// #########
// # TYPES #
// #########

/** One Image value of a sample: its location from the root, its value path with item indices
 *  ('exhibitors[1].logo'), the field it belongs to (an array of images for one of its items) and the value. */
export interface ImageValue {
   steps:     JsonStep[]
   path:      string
   fieldPath: DataPath
   value:     JsonValue
}

/** An image ready to be added: the name of the file it came from (its stem names the path), its asset key and
 *  record, and the size it had before it was scaled down, when it was. */
export interface SampleImageImport {
   name:              string
   extension:         string
   asset:             AssetHash
   record:            TypstAsset
   originalWidthPx?:  number
   originalHeightPx?: number
}

// ###########
// # HELPERS #
// ###########

function caseless(path: string): string {
   return path.toLowerCase()
}

/** The press with `images`, the key left out once the list is empty. */
function withImages(press: PressLayer, images: SampleImage[]): PressLayer {
   const { images: _previous, ...rest } = press
   return images.length === 0 ? rest : { ...rest, images }
}

function collectImageValues(fields: readonly DataField[], object: JsonObject, steps: JsonStep[], valuePath: string | null, parentPath: DataPath | null, parentIsArray: boolean, found: ImageValue[]): void {
   for (const field of fields) {
      if (!Object.hasOwn(object, field.key)) continue
      const value = object[field.key]
      const fieldPath = childPath(parentPath, parentIsArray, field.key)
      const path = valuePath === null ? field.key : `${valuePath}.${field.key}`
      const here = [...steps, field.key]
      if (field.type === 'image') found.push({ steps: here, path, fieldPath, value })
      else if (field.type === 'object' && isJsonObject(value)) collectImageValues(field.fields ?? [], value, here, path, fieldPath, false, found)
      else if (field.type === 'array' && Array.isArray(value)) {
         value.forEach((item, index) => {
            const itemPath = `${path}[${index}]`
            if (field.itemType === 'image') found.push({ steps: [...here, index], path: itemPath, fieldPath, value: item })
            else if (field.itemType === 'object' && isJsonObject(item)) collectImageValues(field.fields ?? [], item, [...here, index], itemPath, fieldPath, true, found)
         })
      }
   }
}

// ##############
// # PUBLIC API #
// ##############

/** Whether `path` can name a sample image: a path every system reads, under `samples/`, ending in an image
 *  extension (so it never takes the name of a sample's own file). */
export function isSampleImagePath(path: string): boolean {
   return path.startsWith(FOLDER_PREFIX) && looksLikeImagePath(path)
}

/** The paths of the sample images the document holds. */
export function heldImagePaths(press: PressLayer | undefined): Set<string> {
   return new Set((press?.images ?? []).map(image => image.path))
}

/** Every Image value of a sample's data, in field order, items in their order. */
export function imageValues(fields: readonly DataField[], data: JsonObject): ImageValue[] {
   const found: ImageValue[] = []
   collectImageValues(fields, data, [], null, null, false, found)
   return found
}

/** The well-formed image paths a sample's Image values name that no sample image holds, each once, in order. Empty
 *  for text that is not a JSON object. */
export function unknownImagePaths(press: PressLayer, json: string): string[] {
   const read = readJsonObject(json)
   if (read === null) return []
   const held = heldImagePaths(press)
   const unknown = new Set<string>()
   for (const { value } of imageValues(press.fields, read.value)) {
      const path = safeImagePath(value)
      if (path !== null && !held.has(path)) unknown.add(path)
   }
   return [...unknown]
}

/** The sample image paths a sample's Image values name, each once, in order. */
export function namedImagePaths(press: PressLayer, json: string): string[] {
   const read = readJsonObject(json)
   if (read === null) return []
   const held = heldImagePaths(press)
   const named = new Set<string>()
   for (const { value } of imageValues(press.fields, read.value)) {
      const path = safeImagePath(value)
      if (path !== null && held.has(path)) named.add(path)
   }
   return [...named]
}

/** The sample image paths the active sample names: the images a source carrying that sample needs. */
export function activeSampleImagePaths(press: PressLayer): string[] {
   const sample = press.samples.find(candidate => candidate.id === press.activeSample)
   return sample === undefined ? [] : namedImagePaths(press, sample.json)
}

/** A free path under `samples/` for a file named `name` of `extension` ("Moulin Vallis.PNG" gives
 *  samples/moulin-vallis.png, then samples/moulin-vallis-2.png): the stem in lower case letters, digits and
 *  hyphens, a number added while the path is taken or not a path every system reads (a device name). */
export function sampleImagePathFor(press: PressLayer, name: string, extension: string): string {
   const stem = name.replace(/\.[^.]*$/, '')
   const slug = /[a-z0-9]/i.test(stem) ? slugify(stem) : DEFAULT_STEM
   const taken = new Set((press.images ?? []).map(image => caseless(image.path)))
   const ending = `.${extension.toLowerCase()}`
   let path = `${FOLDER_PREFIX}${slug}${ending}`
   for (let suffix = 2; taken.has(caseless(path)) || !isSampleImagePath(path); suffix += 1) path = `${FOLDER_PREFIX}${slug}-${suffix}${ending}`
   return path
}

/** Adds an image at the end of the list, at a free path under `samples/` made from its file name, its asset
 *  registered with the document's. `path` is where it landed. Undo: structural. */
export function addSampleImage(document: TypstDocument, image: SampleImageImport): OperationResult & { path: string } {
   const press = pressOf(document)
   const path = sampleImagePathFor(press, image.name, image.extension)
   const entry: SampleImage = { path, asset: image.asset }
   if (image.originalWidthPx !== undefined && image.originalHeightPx !== undefined) {
      entry.originalWidthPx = image.originalWidthPx
      entry.originalHeightPx = image.originalHeightPx
   }
   const assets = Object.hasOwn(document.assets, image.asset) ? document.assets : { ...document.assets, [image.asset]: image.record }
   const next = withPress({ ...document, assets }, withImages(press, [...press.images ?? [], entry]))
   return { document: next, touched: [], path }
}

/** Moves a sample image to `to`, and every Image value of every sample equal to `from` with it, in the same step:
 *  only those values' bytes change. Refused for an image the document does not hold, a path that is not one under
 *  `samples/` every system reads, or one another image takes. Undo: structural. */
export function renameSampleImage(document: TypstDocument, from: string, to: string): OperationResult {
   const press = pressOf(document)
   const images = press.images ?? []
   const index = images.findIndex(image => image.path === from)
   if (index === -1 || from === to || !isSampleImagePath(to)) return unchanged(document)
   if (images.some((image, other) => other !== index && caseless(image.path) === caseless(to))) return unchanged(document)
   const renamed = images.map((image, other) => (other === index ? { ...image, path: to } : image))
   const valueText = JSON.stringify(to)
   const samples = press.samples.map(sample => {
      const read = readJsonObject(sample.json)
      if (read === null) return sample
      let json = sample.json
      for (const located of imageValues(press.fields, read.value)) {
         if (located.value !== from) continue
         json = setJsonValue(json, located.steps, valueText) ?? json
      }
      return json === sample.json ? sample : { ...sample, json }
   })
   return { document: withPress(document, { ...withImages(press, renamed), samples }), touched: [] }
}

/** Removes a sample image. The values naming it stay, and name no image from then on (a sample problem). Its bytes
 *  leave the file on the next save unless a node shows them. Undo: structural. */
export function removeSampleImage(document: TypstDocument, path: string): OperationResult {
   const press = pressOf(document)
   const images = press.images ?? []
   if (!images.some(image => image.path === path)) return unchanged(document)
   return { document: withPress(document, withImages(press, images.filter(image => image.path !== path))), touched: [] }
}
