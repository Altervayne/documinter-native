/*
 * The rules of a Typst document's stored page one, the image a Binder card draws: when a settled compile may be
 * captured, at what density, and what a capture writes against what is stored. The live compile is reused, so a
 * capture costs one raster of one page, and only when page one's visual hash moved.
 */

// -- Lib Imports --
import { MIN_PIXELS_PER_PT, MAX_PIXELS_PER_PT, PIXELS_PER_PT_STEP } from '../templateLibrary/templateThumbnail'

// -- Type Imports --
import type { BinderDocumentRecord, DocumentPreviewFacts, SaveStatus } from '../../../types'
import type { TypstPageDescriptor, TypstPreviewResult } from '../compilePreview'
import type { TypstDocument } from '../model/types'
import type { SavedTypstContent } from './savedTypstContent'

// #############
// # CONSTANTS #
// #############

/** Raised whenever the fonts, the density or the renderer change, so every stored image is taken again. */
export const PREVIEW_RENDER_VERSION = 1

/** The width page one is drawn at: twice the page a card draws. */
export const PREVIEW_WIDTH_PX = 440

// A tall page is drawn narrower so its long side stays under this.
const PREVIEW_LONG_SIDE_PX = 900

/** An encoded page one past this is kept with no image: the card's paper outline stands in for it. */
export const MAX_PREVIEW_BYTES = 1024 * 1024

// #########
// # TYPES #
// #########

/** What the capture of one settled compile stores: page one and the facts the row keeps. */
export interface PreviewCaptureRequest {
   documentId:   string
   page:         TypstPageDescriptor
   pageCount:    number
   forUpdatedAt: string
}

/** What a tab and its compile say when a compile settles or the tab's save state moves. */
export interface PreviewCaptureInput {
   documentId:      string | null
   syncedUpdatedAt: string | null
   saveStatus:      SaveStatus
   /** The tab's content and title as they are now. */
   typst:           TypstDocument
   title:           string
   result:          TypstPreviewResult | null
   resultDocument:  TypstDocument | null
   resultTitle:     string | null
   /** What the document's last save in this session wrote, or null. */
   saved:           SavedTypstContent | null
}

/** What a capture writes against the stored row: nothing, the facts alone, or page one's image and the facts. */
export type PreviewWrite = 'none' | 'facts' | 'image'

// ###########
// # HELPERS #
// ###########

/** The density that draws page one PREVIEW_WIDTH_PX wide, on the native side's steps, narrower when its long side
 *  would pass PREVIEW_LONG_SIDE_PX. Null for a page with no size, or one too large even at the lowest density. */
export function previewPixelsPerPt(page: Pick<TypstPageDescriptor, 'widthPt' | 'heightPt'>): number | null {
   if (!(page.widthPt > 0) || !(page.heightPt > 0)) return null
   const longSidePt = Math.max(page.widthPt, page.heightPt)
   const nearest = Math.round(PREVIEW_WIDTH_PX / page.widthPt / PIXELS_PER_PT_STEP) * PIXELS_PER_PT_STEP
   const withinLongSide = Math.floor(PREVIEW_LONG_SIDE_PX / longSidePt / PIXELS_PER_PT_STEP) * PIXELS_PER_PT_STEP
   const stepped = Math.min(MAX_PIXELS_PER_PT, Math.max(MIN_PIXELS_PER_PT, nearest), withinLongSide)
   return stepped < MIN_PIXELS_PER_PT ? null : stepped
}

/**
 * The capture a settled compile asks for, or null when it may not be captured. It may when the tab is bound to a
 * record and not mid-save, the compile is ok with nothing held out, and it compiled the content the disk holds: the
 * content its last save wrote when that save is the version the tab is synced to, else the tab's own content while
 * the tab is clean (a document opened or reloaded, never edited since).
 */
export function previewCaptureRequestOf(input: PreviewCaptureInput): PreviewCaptureRequest | null {
   const { documentId, syncedUpdatedAt, saveStatus, result } = input
   if (documentId === null || syncedUpdatedAt === null) return null
   if (saveStatus === 'dirty' || saveStatus === 'saving') return null
   if (result === null || !result.ok || (result.quarantined?.length ?? 0) > 0 || result.pages.length === 0) return null
   const onDisk = input.saved !== null && input.saved.updatedAt === syncedUpdatedAt
      ? input.saved
      : saveStatus === 'clean' ? { typst: input.typst, title: input.title } : null
   if (onDisk === null || input.resultDocument !== onDisk.typst || input.resultTitle !== onDisk.title) return null
   return { documentId, page: result.pages[0], pageCount: result.pages.length, forUpdatedAt: syncedUpdatedAt }
}

/** The facts a capture stores. */
export function previewFactsOf(request: PreviewCaptureRequest): DocumentPreviewFacts {
   return {
      pageCount:     request.pageCount,
      widthPt:       request.page.widthPt,
      heightPt:      request.page.heightPt,
      hash:          request.page.hash,
      forUpdatedAt:  request.forUpdatedAt,
      renderVersion: PREVIEW_RENDER_VERSION,
   }
}

/** What storing `next` over `stored` takes: a new image only when page one looks different or was drawn by an older
 *  renderer; the facts alone when only the page count or the disk version moved. */
export function previewWriteOf(stored: DocumentPreviewFacts | undefined, next: DocumentPreviewFacts): PreviewWrite {
   if (stored === undefined || stored.renderVersion !== next.renderVersion || stored.hash !== next.hash) return 'image'
   if (stored.widthPt !== next.widthPt || stored.heightPt !== next.heightPt) return 'image'
   if (stored.pageCount !== next.pageCount || stored.forUpdatedAt !== next.forUpdatedAt) return 'facts'
   return 'none'
}

/** True when the record's stored page one was drawn for another version of the file than the one indexed (an edit
 *  made outside the app, or one not captured yet). */
export function isPreviewStale(record: Pick<BinderDocumentRecord, 'updatedAt' | 'preview'>): boolean {
   return record.preview !== undefined && record.preview.forUpdatedAt !== record.updatedAt
}

/** The stored facts a card draws its page and page count from: a Typst record's last stored page, stale or not (the
 *  last good image stands until the next open replaces it). Undefined reads as unknown: a paper outline, no count. */
export function cardPreviewOf(record: Pick<BinderDocumentRecord, 'kind' | 'updatedAt' | 'preview'>): DocumentPreviewFacts | undefined {
   if (record.kind !== 'typst' || record.preview === undefined) return undefined
   return record.preview
}
