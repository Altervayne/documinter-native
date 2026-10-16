/*
 * What the Folder export says about images (scene 13, K9): how many sample images travel in samples/ and their size,
 * a warning when Image fields read file paths from the data (a path to a missing file stops the developer's
 * compile, README.md says so), and one warning per sample naming images the document does not hold. Pure: the
 * export dialog shows the lines, none of which blocks the download.
 */

// -- Utils Imports --
import { formatByteSize } from '../byteSize'
import { plainItemType } from './model/pressFields'
import { unknownImagePaths } from './model/sampleImages'
import { sampleImageByteLength } from './sampleImageFiles'

// -- Type Imports --
import type { T } from '../i18n'
import type { DataField, SampleId, TypstDocument } from './model/types'

// #########
// # TYPES #
// #########

/** A sample naming image files no sample image of the document holds. */
export interface SampleMissingImages {
   sampleId: SampleId
   name:     string
   files:    string[]
}

export interface ImageExportSummary {
   /** The Image fields, an array of images counted once. */
   imageFields:      number
   /** The sample images the folder writes, and their bytes. */
   sampleImages:     number
   sampleImageBytes: number
   /** In the samples' order. */
   missing:          SampleMissingImages[]
}

export interface ImageExportNotes {
   /** "3 sample images in samples/, about 1.9 MB.", or null when none travel. */
   imagesLine:    string | null
   /** The missing-file warning, or null for a document with no Image field. */
   fieldsWarning: string | null
   sampleWarnings: { sampleId: SampleId; text: string }[]
}

// ###########
// # HELPERS #
// ###########

function countImageFields(fields: readonly DataField[]): number {
   return fields.reduce((count, field) => {
      const own = field.type === 'image' || plainItemType(field) === 'image' ? 1 : 0
      return count + own + countImageFields(field.fields ?? [])
   }, 0)
}

// ##############
// # PUBLIC API #
// ##############

/** The image facts of the Folder export of `document`; null for a document not filled from data. */
export function imageExportSummary(document: TypstDocument): ImageExportSummary | null {
   const press = document.press
   if (press === undefined) return null
   let sampleImages = 0
   let bytes = 0
   for (const image of press.images ?? []) {
      const source = document.assets[image.asset]?.src
      const length = source === undefined ? null : sampleImageByteLength(source)
      if (length === null) continue
      sampleImages += 1
      bytes += length
   }
   const missing = press.samples.flatMap(sample => {
      const files = unknownImagePaths(press, sample.json)
      return files.length === 0 ? [] : [{ sampleId: sample.id, name: sample.name, files }]
   })
   return { imageFields: countImageFields(press.fields), sampleImages, sampleImageBytes: bytes, missing }
}

/** The lines the export dialog shows for `summary`, in the interface language. */
export function imageExportNotes(summary: ImageExportSummary, t: T): ImageExportNotes {
   const size = formatByteSize(summary.sampleImageBytes, { kilobytes: t.sizeKilobytes, megabytes: t.sizeMegabytes, decimalSeparator: t.decimalSeparator })
   const imagesLine = summary.sampleImages === 0
      ? null
      : (summary.sampleImages === 1 ? t.typstExportImagesLineOne : t.typstExportImagesLine.replace('{count}', String(summary.sampleImages))).replace('{size}', () => size)
   const fieldsWarning = summary.imageFields === 0
      ? null
      : summary.imageFields === 1 ? t.typstExportImageFieldsOne : t.typstExportImageFields.replace('{count}', String(summary.imageFields))
   const sampleWarnings = summary.missing.map(({ sampleId, name, files }) => ({
      sampleId,
      text: files.length === 1
         ? t.typstExportMissingSample.replace('{name}', () => name).replace('{file}', () => files[0])
         : t.typstExportMissingSampleMany.replace('{name}', () => name).replace('{count}', String(files.length)).replace('{files}', () => files.join(', ')),
   }))
   return { imagesLine, fieldsWarning, sampleWarnings }
}
