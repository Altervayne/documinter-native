/*
 * What the New document dialog opens on, remembered per install: the document type made last, and the paper of the
 * last Typst document made from Blank. First run: Documint, A4 portrait. Settings can fix either one instead
 * (lib/appSettings); the last one made keeps being remembered meanwhile. Storage can be missing or refuse a write;
 * the dialog then opens on the first-run choices and nothing breaks.
 */

// -- Utils Imports --
import { readNewDocumentKindPreference, readNewDocumentPaperPreference } from './appSettings'

// -- Utils Imports --
import { isCustomSide, isNamedPaper } from './typst/paperCatalog'

// -- Type Imports --
import type { DocumentKind } from '../types'
import type { PageShape } from './typst/paperCatalog'

export interface NewDocumentDefaults {
   kind:           DocumentKind
   blankTypstPage: PageShape
}

const KIND_KEY  = 'documinter-new-document-kind'
const PAPER_KEY = 'documinter-new-typst-paper'

export const FIRST_RUN_TYPST_PAGE: PageShape = { paper: 'a4', landscape: false }

/** A stored page, or null when it is not one this build draws. */
function readPage(raw: unknown): PageShape | null {
   if (typeof raw !== 'object' || raw === null) return null
   const { paper, landscape } = raw as { paper?: unknown; landscape?: unknown }
   if (typeof landscape !== 'boolean') return null
   if (isNamedPaper(paper)) return { paper, landscape }
   if (typeof paper !== 'object' || paper === null) return null
   const { width, height } = paper as { width?: unknown; height?: unknown }
   if (typeof width !== 'number' || typeof height !== 'number' || !isCustomSide(width) || !isCustomSide(height)) return null
   return { paper: { width, height }, landscape: false }
}

export function readNewDocumentDefaults(): NewDocumentDefaults {
   let kind: DocumentKind = 'documint'
   let blankTypstPage = FIRST_RUN_TYPST_PAGE
   try {
      if (localStorage.getItem(KIND_KEY) === 'typst') kind = 'typst'
      const storedPaper = localStorage.getItem(PAPER_KEY)
      if (storedPaper !== null) blankTypstPage = readPage(JSON.parse(storedPaper)) ?? FIRST_RUN_TYPST_PAGE
   } catch {
      // Unreadable storage or a malformed page: the first-run choices.
   }
   const kindPreference = readNewDocumentKindPreference()
   if (kindPreference !== 'last') kind = kindPreference
   const paperPreference = readNewDocumentPaperPreference()
   if (paperPreference !== 'last') blankTypstPage = { paper: paperPreference, landscape: false }
   return { kind, blankTypstPage }
}

/** Notes a document just made: its type, and for a Blank Typst document its page. */
export function rememberNewDocument(kind: DocumentKind, blankTypstPage: PageShape | null): void {
   try {
      localStorage.setItem(KIND_KEY, kind)
      if (blankTypstPage !== null) localStorage.setItem(PAPER_KEY, JSON.stringify(blankTypstPage))
   } catch {
      // Not remembered; the next dialog opens on the first-run choices.
   }
}
