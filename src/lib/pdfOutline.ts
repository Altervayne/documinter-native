import type { Block, Section } from '../types'
import type { Page } from './pageModel'
import type { NavModel } from './presentation'
import { reconcileNav } from './presentation'
import { isSafeLinkHref } from './text'

const ABSOLUTE_LINK = /^(https?:|mailto:)/i

// ###############
// # PDF OUTLINE #
// ###############

/** Where a bookmark goes: a page of the printed PDF (0-based, top of the page) or an external address. */
export type PdfOutlineTarget =
   | { type: 'page'; pageIndex: number }
   | { type: 'url';  href: string }

/** One bookmark. The list is flat, in nav order. */
export interface PdfOutlineEntry {
   title:  string
   target: PdfOutlineTarget
}

function blockCarriesHandle(block: Block, handle: string): boolean {
   if (block.handle === handle) return true
   return [...(block.left ?? []), ...(block.right ?? [])].some(inner => inner.handle === handle)
}

/** The 0-based index of the first page holding the anchored block (container inner blocks included). */
function pageIndexOfHandle(pages: Page[], handle: string): number {
   return pages.findIndex(page => page.slices.some(slice => slice.blocks.some(block => blockCarriesHandle(block, handle))))
}

/** The 0-based index of the page where a section's title is drawn. */
function pageIndexOfSection(pages: Page[], sectionId: string): number {
   return pages.findIndex(page => page.slices.some(slice => slice.isSectionStart && slice.section.id === sectionId))
}

/**
 * The PDF bookmarks for a paged document, from the nav the sidebar shows (reconcileNav, so the default nav,
 * a custom nav, hidden entries and broken targets behave as they do in the exported HTML). Titles keep the
 * sidebar's number prefix. Dividers, unsafe URLs and targets with no page are left out. An infinite
 * document has no pages and yields an empty list.
 */
export function buildPdfOutline(nav: NavModel | undefined, sections: Section[], pages: Page[]): PdfOutlineEntry[] {
   if (pages.length === 0) return []

   const entries: PdfOutlineEntry[] = []
   for (const link of reconcileNav(nav, sections)) {
      if (link.kind === 'divider') continue
      const title = link.number !== undefined ? `${link.number}. ${link.label}` : link.label

      if (link.external) {
         // A PDF bookmark has no page to resolve a relative link against, so only absolute web and mail links.
         if (isSafeLinkHref(link.href) && ABSOLUTE_LINK.test(link.href.trim())) entries.push({ title, target: { type: 'url', href: link.href } })
         continue
      }

      const sectionPrefix = '#section-'
      const pageIndex = link.href.startsWith(sectionPrefix)
         ? pageIndexOfSection(pages, link.href.slice(sectionPrefix.length))
         : pageIndexOfHandle(pages, link.href.slice(1))
      if (pageIndex < 0) continue
      entries.push({ title, target: { type: 'page', pageIndex } })
   }
   return entries
}
