/*
 * Storage-agnostic document record logic shared by every binder backend: the pure record-building and
 * read-time migration bodies, no transaction plumbing. Both document kinds build their light record here,
 * so the index, the search text and the card preview never depend on which backend wrote them.
 */

import { buildPreviewSections, extractDocumentText } from './documentPreview'
import { migrateIds, migrateMeta, migrateFormatPageBreaks, migrateFormatBands } from './documentMigration'
import { normalizePresentation, type DocPresentationExtras } from './presentation'
import { normalizeFormat, type DocFormat } from './format'
import { cloneBlock } from './document'
import { typstHeadingTitles, typstSearchText } from './typst/model/text'
import { canonicalPath, walkFields } from './typst/model/dataPath'
import { pathUsages } from './typst/model/pressCascade'
import { isPressDocument } from './typst/press/isPressDocument'
import type {
   DocMeta, DocState, Section, DocumentChrome, DocumentContent,
   BinderDocumentRecord, DocumentSchemaFacts, PreviewSection,
} from '../types'
import type { DataPath, TypstDocument } from './typst/model/types'

export const RECORD_SCHEMA_VERSION = 4   // v4: field zones (position) + color on freeform meta

/** Full editable document returned by loadDocument: the content by kind plus the envelope. `updatedAt` is
 *  the disk version this read reflects, so a tab can record which version it is in sync with in one round
 *  trip. */
export type LoadedDocument = DocumentChrome & {
   meta:      DocMeta
   docTheme:  'light' | 'dark'
   docAccent: string
   updatedAt: string
}

/** Persisted per-document alongside the DocState. `presentation` carries the image-bearing export /
 *  editor extras (watermark, ...); `format` rides the same bundle, absent means infinite / normal
 *  behavior. Both are Documint-only: a Typst document passes neither. */
export interface DocPresentation {
   docTheme:  'light' | 'dark'
   docAccent: string
   presentation?: DocPresentationExtras
   format?: DocFormat
}

// ####################
// # LIGHT RECORD BUILD #
// ####################

/** The caller-supplied identity + placement + presentation fields. Everything derived (sectionTitles,
 *  contentText, previewSections, press, schema, schemaVersion) comes from `content`, so save and duplicate can never
 *  drift there. `meta` is taken verbatim; the caller chooses live-state vs migrated. */
export interface DocumentRecordParams {
   id:           string
   content:      DocumentContent
   meta:         DocMeta
   docTheme:     'light' | 'dark'
   docAccent:    string
   createdAt:    string
   updatedAt:    string
   lastOpenedAt: string | undefined
   folderId:     string
   sortOrder:    number
}

/** The schema a document follows, with the places that print each of its fields. A condition reads a field and prints
 *  nothing, so it is no place. */
export function schemaFactsOf(typst: TypstDocument): DocumentSchemaFacts | undefined {
   const press = typst.press
   if (press?.schema === undefined) return undefined
   const idByPath = new Map<DataPath, string>()
   walkFields(press.fields, (field, path) => {
      if (field.schemaFieldId !== undefined) idByPath.set(path, field.schemaFieldId)
   })
   const uses: Record<string, number> = {}
   for (const usage of pathUsages(typst, () => true)) {
      if (usage.kind === 'visibility' || usage.kind === 'style') continue
      const id = idByPath.get(canonicalPath(press.fields, usage.path))
      if (id !== undefined) uses[id] = (uses[id] ?? 0) + 1
   }
   return { id: press.schema.id, revision: press.schema.revision, version: press.schema.version, uses }
}

/** The derived card fields: a Documint document reads its sections, a Typst document its level-1
 *  headings and every text leaf (its card draws the stored page, so it keeps no mini preview).
 *  `press` is the one list fact a card shows beyond the kind: a Documint document is never Press, a Typst document
 *  is when it is filled from data. */
function derivedRecordFields(content: DocumentContent): { sectionTitles: string[]; contentText: string; previewSections: PreviewSection[]; press: boolean; schema?: DocumentSchemaFacts } {
   if (content.kind === 'typst') {
      const schema = schemaFactsOf(content.typst)
      return {
         sectionTitles:   typstHeadingTitles(content.typst),
         contentText:     typstSearchText(content.typst),
         previewSections: [],
         press:           isPressDocument(content.typst),
         ...(schema === undefined ? {} : { schema }),
      }
   }
   return {
      sectionTitles:   content.sections.map(section => section.title),
      contentText:     extractDocumentText(content.sections),
      previewSections: buildPreviewSections(content.sections),
      press:           false,
   }
}

/** The light card record (no content, no base64). Derived fields come from `content`. */
export function buildDocumentRecord(params: DocumentRecordParams): BinderDocumentRecord {
   return {
      id:            params.id,
      kind:          params.content.kind,
      meta:          params.meta,
      createdAt:     params.createdAt,
      updatedAt:     params.updatedAt,
      lastOpenedAt:  params.lastOpenedAt,
      folderId:      params.folderId,
      sortOrder:     params.sortOrder,
      ...derivedRecordFields(params.content),
      docTheme:      params.docTheme,
      docAccent:     params.docAccent,
      schemaVersion: RECORD_SCHEMA_VERSION,
   }
}

/** Deep-clone sections with fresh section + block ids, so no aliasing between copies. The id factory
 *  is injectable, so the function stays testable without stubbing global crypto. */
export function cloneSectionsWithFreshIds(sections: Section[], newId: () => string = () => crypto.randomUUID()): Section[] {
   return sections.map(section => ({
      ...section,
      id:     newId(),
      blocks: section.blocks.map(cloneBlock),
   }))
}

// ####################
// # READ-TIME ASSEMBLY #
// ####################

/** The raw stored halves of a Documint document fed into assembleLoadedDocument. */
export interface LoadedDocumentInput {
   meta:      DocMeta
   sections:  Section[]
   docTheme:  'light' | 'dark'
   docAccent: string
   presentation?: DocPresentationExtras
   format?: DocFormat
   // The disk version this document reflects. Absent for a builder with no timestamp on hand (a Tin
   // record, a bare-meta assemble); each loadDocument site fills it from the record / parsed file.
   updatedAt?: string
}

/** The Documint read-time pipeline: migrate ids first (so page-break anchors resolve against the migrated
 *  block ids), then normalize presentation and format after their own legacy migrations. Absent
 *  presentation collapses to undefined; absent format becomes DEFAULT_FORMAT. A Typst payload is read by
 *  its own strict parser instead (see mintFile.ts). */
export function assembleLoadedDocument(input: LoadedDocumentInput): LoadedDocument {
   const migrated = migrateIds({ meta: input.meta, sections: input.sections })
   return {
      kind: 'documint',
      meta: migrated.meta,
      sections: migrated.sections,
      docTheme: input.docTheme,
      docAccent: input.docAccent,
      // Normalize defensively on read: clamp opacity, drop an empty-src watermark.
      presentation: normalizePresentation(input.presentation),
      format: normalizeFormat(migrateFormatBands(migrateFormatPageBreaks(input.format, migrated.sections))),
      updatedAt: input.updatedAt ?? '',
   }
}

/** A loaded document as the state + presentation pair a save takes. */
export function splitLoadedDocument(loaded: LoadedDocument): { state: DocState; presentation: DocPresentation } {
   const theme = { docTheme: loaded.docTheme, docAccent: loaded.docAccent }
   if (loaded.kind === 'typst') {
      return { state: { kind: 'typst', meta: loaded.meta, typst: loaded.typst }, presentation: theme }
   }
   return {
      state:        { kind: 'documint', meta: loaded.meta, sections: loaded.sections },
      presentation: { ...theme, presentation: loaded.presentation, format: loaded.format },
   }
}

/** Normalize a light record's legacy flat meta up to the freeform { title, fields } shape on read.
 *  Shared by every backend's list reader. */
export function migrateListRecord(record: BinderDocumentRecord): BinderDocumentRecord {
   return { ...record, meta: migrateMeta(record.meta) }
}
