/*
 * A Typst template: what a new Typst document starts from. It always keeps every page template with its items
 * (locks, layers, first and following parts, the first page's text start), the paper, orientation and margins,
 * the styles with the document language, the raw preamble, the accent, the theme and the images the kept content
 * shows. With the text it also keeps the flow and the whole Press; without it the flow is one empty paragraph and
 * the Press only holds the data fields the page templates read. Slots are always saved empty and a title with no
 * data in it is blanked, as a Documint template blanks its meta values; the document's own name is never kept.
 *
 * The stored body mirrors a Typst `.mint`: the payload under `typst`, written by serializeTypstDocument and read
 * back strictly by parseTypstDocument, so a template file and a Tin carry the same bytes a document would.
 */

// -- Utils Imports --
import { cloneTypstWithFreshIds } from '../model/clone'
import { parseTypstDocument } from '../model/parse'
import { referencedAssetKeys, serializeTypstDocument } from '../model/serialize'
import { isSlot } from '../model/slotSetting'
import { mapEveryNode } from '../model/treeUpdate'
import { pageTemplatePress } from './pageTemplateFields'

// -- Type Imports --
import type { StoredTypstPayload } from '../model/serialize'
import type { AssetHash, DataField, FlowNode, NodeId, TypstAsset, TypstDocument } from '../model/types'

// #########
// # TYPES #
// #########

/** What a new document made from the template starts with: the page templates alone, or with the text. */
export type TypstTemplateStart = 'pageTemplate' | 'pageTemplateAndText'

export interface TypstTemplate {
   kind:       'typst'
   id:         string
   name:       string
   createdAt:  number
   updatedAt:  number
   startsWith: TypstTemplateStart
   docTheme:   'light' | 'dark'
   docAccent:  string
   /** The content a new document is a copy of, slots empty. */
   typst:      TypstDocument
   /** Page one as a PNG data URL, taken when the template was saved. Absent when no page was at hand. */
   thumbnail?: string
}

/** The template minus its identity: what a Tin carries and what an import turns into a fresh template. */
export type TypstTemplateBody = Pick<TypstTemplate, 'startsWith' | 'docTheme' | 'docAccent' | 'typst' | 'thumbnail'>

/** The body as it is written, in its fixed key order. */
export interface StoredTypstTemplateBody {
   kind:       'typst'
   startsWith: TypstTemplateStart
   typst:      StoredTypstPayload
   docTheme:   'light' | 'dark'
   docAccent:  string
   thumbnail?: string
}

/** What a Save as template reads from the document it saves. */
export interface TypstTemplateSource {
   typst:     TypstDocument
   docTheme:  'light' | 'dark'
   docAccent: string
}

/** A new document's content, made from a template. */
export interface InstantiatedTypstTemplate {
   typst:     TypstDocument
   docTheme:  'light' | 'dark'
   docAccent: string
}

const PNG_DATA_URL_PREFIX = 'data:image/png;base64,'

// ###########
// # CONTENT #
// ###########

/** A slot block comes back empty (a quote's source removed too), with its placeholders and its formatting; a title
 *  keeps its text only when it prints data. */
function emptiedNode(node: FlowNode): FlowNode {
   if (isSlot(node)) {
      if ((node.richText ?? []).length === 0 && node.richAttribution === undefined && node.ranges === undefined) return node
      const { ranges: _ranges, richAttribution: _source, ...kept } = node
      return { ...kept, richText: [] }
   }
   if (node.kind === 'title' && !node.richText.some(run => run.field !== undefined)) {
      if (node.richText.length === 0 && node.ranges === undefined) return node
      const { ranges: _ranges, ...title } = node
      return { ...title, richText: [] }
   }
   return node
}

function referencedAssets(document: TypstDocument): Record<AssetHash, TypstAsset> {
   const referenced = referencedAssetKeys(document)
   const assets: Record<AssetHash, TypstAsset> = {}
   for (const key of Object.keys(document.assets).sort()) {
      if (referenced.has(key)) assets[key] = document.assets[key]
   }
   return assets
}

/**
 * The content a template keeps from `document`: slots emptied and plain titles blanked everywhere, the flow and
 * Press whole with the text, else one empty paragraph (named by `newId`) and the Press reduced to what the page
 * templates read. Only the images the kept content shows are kept.
 */
export function templateContent(document: TypstDocument, startsWith: TypstTemplateStart, newId: () => NodeId): TypstDocument {
   const emptied = mapEveryNode(document, emptiedNode)
   let kept: TypstDocument
   if (startsWith === 'pageTemplateAndText') {
      kept = emptied
   } else {
      const { press: _press, ...withoutPress } = emptied
      const press = pageTemplatePress(emptied)
      kept = {
         ...withoutPress,
         flow: [{ kind: 'block', id: newId(), type: 'p', richText: [] }],
         ...(press === null ? {} : { press }),
      }
   }
   return { ...kept, assets: referencedAssets(kept) }
}

// The id of the empty paragraph a page-template-only thumbnail compiles with: fixed, so the same choice compiles the
// same source twice.
const THUMBNAIL_PARAGRAPH_ID = 'template-thumbnail-paragraph'

/** What a template's page-one thumbnail is compiled from: the content the template keeps, so a slot filled in the
 *  document shows empty, as a document made from the template starts. */
export function templateThumbnailDocument(document: TypstDocument, startsWith: TypstTemplateStart): TypstDocument {
   return templateContent(document, startsWith, () => THUMBNAIL_PARAGRAPH_ID)
}

// ######################
// # CAPTURE / USE      #
// ######################

export interface CaptureTypstTemplateOptions {
   name:       string
   source:     TypstTemplateSource
   startsWith: TypstTemplateStart
   thumbnail:  string | null
   id:         string
   /** When the template was first saved; the save time for a new one. */
   createdAt:  number
   now:        number
   newId:      () => NodeId
}

/** A named template from a document, as Save as template stores it. A deep copy: the template never shares
 *  structure with the open document. */
export function captureTypstTemplate(options: CaptureTypstTemplateOptions): TypstTemplate {
   const { name, source, startsWith, thumbnail, id, createdAt, now, newId } = options
   return {
      kind:       'typst',
      id,
      name,
      createdAt,
      updatedAt:  now,
      startsWith,
      docTheme:   source.docTheme,
      docAccent:  source.docAccent,
      typst:      structuredClone(templateContent(source.typst, startsWith, newId)),
      ...(thumbnail !== null && isPngDataUrl(thumbnail) ? { thumbnail } : {}),
   }
}

/** A new document's content from a template: a deep copy with a fresh id on every node, grid cell, list item and
 *  master, its images and Press copied along. */
export function instantiateTypstTemplate(template: TypstTemplate, newId: () => NodeId): InstantiatedTypstTemplate {
   return {
      typst:     cloneTypstWithFreshIds(structuredClone(template.typst), newId),
      docTheme:  template.docTheme,
      docAccent: template.docAccent,
   }
}

// ###########
// # READING #
// ###########

export function isPngDataUrl(value: unknown): value is string {
   return typeof value === 'string' && value.startsWith(PNG_DATA_URL_PREFIX) && value.length > PNG_DATA_URL_PREFIX.length
}

function countLeafFields(fields: readonly DataField[]): number {
   return fields.reduce((count, field) => count + (field.fields === undefined ? 1 : countLeafFields(field.fields)), 0)
}

/** The data fields a document fills: every field that prints a value, an object or an array of objects counted
 *  by its own fields. */
export function dataFieldCount(document: TypstDocument): number {
   return countLeafFields(document.press?.fields ?? [])
}

// #########################
// # SERIALIZE / PARSE     #
// #########################

/** The body in its written form and fixed key order; the thumbnail only when there is one. */
export function storedTypstTemplateBody(body: TypstTemplateBody): StoredTypstTemplateBody {
   return {
      kind:       'typst',
      startsWith: body.startsWith,
      typst:      serializeTypstDocument(body.typst),
      docTheme:   body.docTheme,
      docAccent:  body.docAccent,
      ...(body.thumbnail !== undefined ? { thumbnail: body.thumbnail } : {}),
   }
}

/** Reads a stored body, or null when it is not a Typst template this build can open (a payload that is newer,
 *  malformed or missing, an unknown start, a bad theme or accent). A thumbnail that is not a PNG data URL is
 *  left out rather than refusing the template. */
export function readTypstTemplateBody(raw: Readonly<Record<string, unknown>>): TypstTemplateBody | null {
   if (raw.kind !== 'typst') return null
   if (raw.startsWith !== 'pageTemplate' && raw.startsWith !== 'pageTemplateAndText') return null
   if (raw.docTheme !== 'light' && raw.docTheme !== 'dark') return null
   if (typeof raw.docAccent !== 'string') return null
   if (!('typst' in raw) || 'sections' in raw) return null
   const parsed = parseTypstDocument(raw.typst)
   if (parsed.status !== 'ok') return null
   return {
      startsWith: raw.startsWith,
      typst:      parsed.document,
      docTheme:   raw.docTheme,
      docAccent:  raw.docAccent,
      ...(isPngDataUrl(raw.thumbnail) ? { thumbnail: raw.thumbnail } : {}),
   }
}
