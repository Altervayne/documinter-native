/*
 * The `.mintschema` file: one schema as JSON under `.schemas/`, its id inside the file so a rename never loses it. The
 * stored schema is also what a Tin carries. Reading is as strict as a document's Press and repairs nothing: a file this
 * build cannot read stays on disk as it is.
 */

// -- Utils Imports --
import { walkFields } from '../typst/model/dataPath'
import { parsePressLayer } from '../typst/model/parse'
import { serializeField } from '../typst/model/serialize'

// -- Type Imports --
import type { SchemaRecord } from '../schemaRecord'
import type { AssetHash, DataField, TypstAsset } from '../typst/model/types'

/** Bumped only on an incompatible change; a file with a higher version is refused. */
export const SCHEMA_FILE_VERSION = 1

export type SchemaReadResult =
   | { status: 'ok'; schema: SchemaRecord }
   | { status: 'unreadable'; reason: string }

const RECORD_KEYS = new Set<string>([
   'id', 'name', 'createdAt', 'updatedAt', 'version', 'revision', 'savedOn', 'published', 'draft', 'samples', 'activeSample',
   'images', 'assets', 'cards', 'placed', 'folded', 'view', 'skipped',
] satisfies (keyof SchemaRecord)[])

// #########
// # WRITE #
// #########

/** The schema in its fixed key order, with only the image bytes its images name. */
export function storedSchema(schema: SchemaRecord): SchemaRecord {
   const withIds = (fields: DataField[]): DataField[] => fields.map(field => serializeField(field, { withSchemaIds: true }))
   const images = schema.images ?? []
   const assets: Record<AssetHash, TypstAsset> = {}
   for (const key of [...new Set(images.map(image => image.asset))].sort()) {
      const asset = schema.assets?.[key]
      if (asset !== undefined) assets[key] = asset
   }
   return {
      id:        schema.id,
      name:      schema.name,
      createdAt: schema.createdAt,
      updatedAt: schema.updatedAt,
      version:   schema.version,
      revision:  schema.revision,
      savedOn:   schema.savedOn,
      published: withIds(schema.published),
      draft:     withIds(schema.draft),
      samples:   schema.samples.map(sample => ({ id: sample.id, name: sample.name, json: sample.json })),
      ...(schema.activeSample === undefined ? {} : { activeSample: schema.activeSample }),
      ...(images.length === 0 ? {} : { images, assets }),
      cards:     schema.cards,
      placed:    schema.placed,
      folded:    schema.folded,
      view:      schema.view,
      skipped:   schema.skipped,
   }
}

export function serializeSchemaFile(schema: SchemaRecord): string {
   return JSON.stringify({ documinterSchema: true, formatVersion: SCHEMA_FILE_VERSION, schema: storedSchema(schema) }, null, 2)
}

// ########
// # READ #
// ########

function isObject(value: unknown): value is Record<string, unknown> {
   return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isText(value: unknown): value is string {
   return typeof value === 'string' && value !== ''
}

function isTextList(value: unknown): boolean {
   return Array.isArray(value) && value.every(isText)
}

function isPlace(value: unknown): boolean {
   return isObject(value) && Number.isFinite(value.x) && Number.isFinite(value.y)
}

function isAsset(value: unknown): boolean {
   const isSide = (side: unknown): boolean => side === undefined || (typeof side === 'number' && Number.isFinite(side) && side > 0)
   return isObject(value) && isText(value.src) && isSide(value.widthPx) && isSide(value.heightPx)
}

/** Why the fields and samples cannot be read, or null. Every field needs an id of its own: it is how documents follow it. */
function pressProblem(raw: Record<string, unknown>): string | null {
   const draft = parsePressLayer({
      fields: raw.draft, samples: raw.samples,
      ...('activeSample' in raw ? { activeSample: raw.activeSample } : {}),
      ...('images' in raw ? { images: raw.images } : {}),
   })
   if (draft.status !== 'ok') return `${draft.path}: ${draft.reason}`
   const published = parsePressLayer({ fields: raw.published, samples: [] })
   if (published.status !== 'ok') return `published ${published.path}: ${published.reason}`
   for (const fields of [draft.press.fields, published.press.fields]) {
      const ids = new Set<string>()
      let count = 0
      walkFields(fields, field => {
         count += 1
         if (field.schemaFieldId !== undefined) ids.add(field.schemaFieldId)
      })
      if (ids.size !== count) return 'a field without an id of its own'
   }
   const assets = raw.assets ?? {}
   if (!isObject(assets)) return 'assets: expected an object'
   if ((draft.press.images ?? []).some(image => !isAsset(assets[image.asset]))) return 'an image without its bytes'
   return null
}

function recordProblem(raw: Record<string, unknown>): string | null {
   const unknownKey = Object.keys(raw).find(key => !RECORD_KEYS.has(key))
   if (unknownKey !== undefined) return `unknown key ${unknownKey}`
   if (!isText(raw.id)) return 'no id'
   if (typeof raw.name !== 'string') return 'no name'
   if (!isText(raw.createdAt) || !isText(raw.updatedAt)) return 'no dates'
   if (!Number.isInteger(raw.version) || (raw.version as number) < 0) return 'version: expected a whole number from 0'
   if (raw.version === 0) {
      if (raw.revision !== null || raw.savedOn !== null) return 'a revision without a version'
      if (!Array.isArray(raw.published) || raw.published.length > 0) return 'published fields without a version'
   } else if (!isText(raw.revision) || !isText(raw.savedOn)) {
      return 'a version without its revision'
   }
   if (!isObject(raw.cards) || !Object.values(raw.cards).every(isPlace)) return 'cards: expected places'
   if (!isTextList(raw.placed) || !isTextList(raw.folded)) return 'placed, folded: expected ids'
   if (raw.view !== 'map' && raw.view !== 'written' && raw.view !== 'cases') return 'view: expected a known view'
   if (!isObject(raw.skipped) || !Object.values(raw.skipped).every(isText)) return 'skipped: expected revisions'
   return pressProblem(raw)
}

/** Reads a stored schema, from its file or from a Tin. Total: never throws. */
export function readStoredSchema(raw: unknown): SchemaReadResult {
   if (!isObject(raw)) return { status: 'unreadable', reason: 'not a schema' }
   const reason = recordProblem(raw)
   return reason === null ? { status: 'ok', schema: raw as unknown as SchemaRecord } : { status: 'unreadable', reason }
}

/** Reads the text of a `.mintschema` file. Total: never throws. */
export function parseSchemaFile(text: string): SchemaReadResult {
   let raw: unknown
   try {
      raw = JSON.parse(text)
   } catch {
      return { status: 'unreadable', reason: 'not JSON' }
   }
   if (!isObject(raw) || raw.documinterSchema !== true) return { status: 'unreadable', reason: 'not a schema' }
   if (typeof raw.formatVersion !== 'number') return { status: 'unreadable', reason: 'no format version' }
   if (raw.formatVersion > SCHEMA_FILE_VERSION) return { status: 'unreadable', reason: 'written by a newer version of the app' }
   return readStoredSchema(raw.schema)
}
