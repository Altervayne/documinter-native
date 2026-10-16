/*
 * Importing sample images as one step: every file added at a free path under `samples/`, the first one optionally
 * moved to a path an Image value already names (Import it... on an unknown image) and optionally written into a
 * sample's Image value (an Image cell's Import...), so the import and the value it fills are one undo step.
 */

// -- Utils Imports --
import { pressOf } from './pressLayer'
import { setSampleValue } from './pressSampleOperations'
import { addSampleImage, canRenameSampleImage, renameSampleImage } from './sampleImages'

// -- Type Imports --
import type { JsonStep } from './jsonText'
import type { SampleImageImport } from './sampleImages'
import type { OperationResult, SampleId, TypstDocument } from './types'

/** Where an import lands beyond the end of the list. */
export interface SampleImageImportOptions {
   /** The path the first image takes when it is free and valid, whatever its file is called. */
   as?:       string
   /** The Image value that takes the first image's path. */
   assignTo?: { sampleId: SampleId; steps: readonly JsonStep[] }
}

/** Adds the images in order and returns the path each landed at. Undo: structural. */
export function addSampleImages(document: TypstDocument, images: readonly SampleImageImport[], options: SampleImageImportOptions = {}): OperationResult & { paths: string[] } {
   let current = document
   const paths: string[] = []
   for (const image of images) {
      const added = addSampleImage(current, image)
      current = added.document
      paths.push(added.path)
   }
   if (paths.length === 0) return { document, touched: [], paths }
   const wanted = options.as
   if (wanted !== undefined && wanted !== paths[0] && canRenameSampleImage(pressOf(current), paths[0], wanted)) {
      current = renameSampleImage(current, paths[0], wanted).document
      paths[0] = wanted
   }
   if (options.assignTo !== undefined) {
      current = setSampleValue(current, options.assignTo.sampleId, options.assignTo.steps, JSON.stringify(paths[0])).document
   }
   return { document: current, touched: [], paths }
}
