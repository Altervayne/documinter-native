/*
 * The record a save from a document writes: the next version of a schema, with the sample data along when it was asked
 * for. A schema's own samples follow the renames, moves and new types the document brings, and are never replaced; the
 * document's are added beside them, under free names and image paths.
 */

// -- Utils Imports --
import { pressOf, withPress } from '../model/pressLayer'
import { uniqueSampleName } from '../model/pressSampleImport'
import { addSample } from '../model/pressSampleOperations'
import { renameSampleImage } from '../model/sampleImages'
import { planUpdate } from './planUpdate'
import { draftOf, recordWithDraft } from './schemaDraft'
import { linkToVersion } from './schemaVersion'
import { withNextVersion } from './saveVersion'

// -- Type Imports --
import type { SchemaRecord } from '../../schemaRecord'
import type { DataField, DataSample, SampleImage, TypstDocument } from '../model/types'

export interface SavedSchemaInput {
   /** The fields to write, every one with its id. */
   fields:      DataField[]
   /** The document saved from, read only for its samples and their images. Null leaves them out. */
   samplesFrom: TypstDocument | null
   revision:    string
   now:         string
   newId:       () => string
}

/** The schema's samples rewritten as an update of a document would rewrite them. */
function samplesCarried(record: SchemaRecord, fields: DataField[], revision: string): DataSample[] {
   if (record.revision === null || record.samples.length === 0) return record.samples
   const { document } = draftOf(record)
   const version = { id: record.id, name: record.name, version: record.version, revision: record.revision, fields: record.published }
   const followed = withPress(document, { ...pressOf(document), schema: linkToVersion(version) })
   const { result } = planUpdate(followed, { ...version, version: record.version + 1, revision, fields }, {})
   return result === null ? record.samples : pressOf(result).samples
}

/** `source` with no sample image under a path `held` uses for other bytes. */
function withFreeImagePaths(source: TypstDocument, held: readonly SampleImage[]): TypstDocument {
   const taken = new Set([...held, ...pressOf(source).images ?? []].map(image => image.path.toLowerCase()))
   return (pressOf(source).images ?? []).reduce((document, image) => {
      const other = held.find(candidate => candidate.path.toLowerCase() === image.path.toLowerCase())
      if (other === undefined || other.asset === image.asset) return document
      const dot = image.path.lastIndexOf('.')
      let suffix = 2
      while (taken.has(`${image.path.slice(0, dot)}-${suffix}${image.path.slice(dot)}`.toLowerCase())) suffix += 1
      const path = `${image.path.slice(0, dot)}-${suffix}${image.path.slice(dot)}`
      taken.add(path.toLowerCase())
      return renameSampleImage(document, image.path, path).document
   }, source)
}

/** The draft of `record` with the document's samples and images added. A sample already there is not added twice. */
function withDocumentSamples(record: SchemaRecord, samplesFrom: TypstDocument, newId: () => string): SchemaRecord {
   const source = withFreeImagePaths(samplesFrom, record.images ?? [])
   const press = pressOf(source)
   const draft = draftOf(record)
   const held = pressOf(draft.document)
   const images = [...held.images ?? []]
   for (const image of press.images ?? []) {
      if (!images.some(other => other.path.toLowerCase() === image.path.toLowerCase())) images.push(image)
   }
   let document: TypstDocument = {
      ...draft.document,
      assets: { ...source.assets, ...draft.document.assets },
      press:  { ...held, ...(images.length === 0 ? {} : { images }) },
   }
   const isFirst = held.samples.length === 0
   const added = new Map<string, string>()
   for (const sample of press.samples) {
      if (pressOf(document).samples.some(other => other.name === sample.name && other.json === sample.json)) continue
      const isIdTaken = pressOf(document).samples.some(other => other.id === sample.id)
      const id = isIdTaken ? newId() : sample.id
      document = addSample(document, { id, name: uniqueSampleName(document, sample.name), json: sample.json }).document
      added.set(sample.id, id)
   }
   const shown = press.activeSample === undefined ? undefined : added.get(press.activeSample)
   if (isFirst && shown !== undefined) document = { ...document, press: { ...pressOf(document), activeSample: shown } }
   return recordWithDraft(record, { ...draft, document })
}

/** `record` with `fields` saved as its next version. A new schema is a record with no version. */
export function savedSchemaRecord(record: SchemaRecord, { fields, samplesFrom, revision, now, newId }: SavedSchemaInput): SchemaRecord {
   const carried = { ...record, samples: samplesCarried(record, fields, revision), draft: fields }
   const sampled = samplesFrom === null ? carried : withDocumentSamples(carried, samplesFrom, newId)
   return withNextVersion(sampled, revision, now)
}
