import { describe, expect, it } from 'vitest'
import type { Block, Section } from '../types'
import type { Page } from './pageModel'
import type { NavModel } from './presentation'
import { buildPdfOutline } from './pdfOutline'
import { translations } from './i18n'

function block(id: string, extra: Partial<Block> = {}): Block {
   return { id, type: 'p', ...extra }
}

function section(id: string, title: string, blocks: Block[] = []): Section {
   return { id, title, collapsed: false, blocks }
}

/** A page from slice specs: a section, whether the slice starts it, and its blocks. */
function page(...slices: [Section, boolean, Block[]][]): Page {
   return {
      id: 'page',
      slices: slices.map(([owner, isSectionStart, blocks]) => ({ section: owner, blocks, isSectionStart, isSectionEnd: true })),
   }
}

const intro = section('s1', 'Introduction', [block('b1')])
const methods = section('s2', 'Méthodes', [block('b2', { handle: 'method-note' })])
const results = section('s3', 'Results', [block('b3')])
const sections = [intro, methods, results]
const pages = [
   page([intro, true, intro.blocks]),
   page([methods, true, methods.blocks]),
   page([results, true, results.blocks]),
]

describe('buildPdfOutline', () => {
   it('gives one numbered entry per section for the default nav', () => {
      expect(buildPdfOutline(undefined, sections, pages)).toEqual([
         { title: '1. Introduction', target: { type: 'page', pageIndex: 0 } },
         { title: '2. Méthodes', target: { type: 'page', pageIndex: 1 } },
         { title: '3. Results', target: { type: 'page', pageIndex: 2 } },
      ])
   })

   it('returns an empty list for an empty document', () => {
      expect(buildPdfOutline(undefined, [], [])).toEqual([])
   })

   it('returns an empty list when there are no pages (infinite format)', () => {
      expect(buildPdfOutline(undefined, sections, [])).toEqual([])
   })

   it('keeps French accents in titles', () => {
      const titles = buildPdfOutline(undefined, sections, pages).map(entry => entry.title)
      expect(titles).toContain('2. Méthodes')
   })

   it('leaves out a hidden section and renumbers the rest', () => {
      const nav: NavModel = { entries: [{ kind: 'auto', sectionId: 's2', hidden: true }] }
      expect(buildPdfOutline(nav, sections, pages).map(entry => entry.title)).toEqual(['1. Introduction', '2. Results'])
   })

   it('uses a renamed label', () => {
      const nav: NavModel = { entries: [{ kind: 'auto', sectionId: 's1', label: 'Overview' }] }
      expect(buildPdfOutline(nav, sections, pages)[0]).toEqual({ title: '1. Overview', target: { type: 'page', pageIndex: 0 } })
   })

   it('follows the nav order', () => {
      const nav: NavModel = { entries: [{ kind: 'auto', sectionId: 's3' }, { kind: 'auto', sectionId: 's1' }] }
      expect(buildPdfOutline(nav, sections, pages).map(entry => entry.title)).toEqual(['1. Results', '2. Introduction', '3. Méthodes'])
   })

   it('sends a custom section target to the first page of that section', () => {
      const longSection = section('s4', 'Long', [block('l1'), block('l2')])
      const longPages = [
         page([intro, true, intro.blocks]),
         page([longSection, true, [longSection.blocks[0]]]),
         page([longSection, false, [longSection.blocks[1]]]),
      ]
      const nav: NavModel = { entries: [{ kind: 'custom', id: 'c1', label: 'Go long', target: { type: 'section', sectionId: 's4' } }] }
      const outline = buildPdfOutline(nav, [intro, longSection], longPages)
      expect(outline[0]).toEqual({ title: '1. Go long', target: { type: 'page', pageIndex: 1 } })
   })

   it('ignores a continuation slice when locating a section', () => {
      const split = section('s5', 'Split', [block('x1'), block('x2')])
      const splitPages = [
         page([intro, true, intro.blocks]),
         page([split, false, [split.blocks[0]]]),
         page([split, true, [split.blocks[1]]]),
      ]
      const nav: NavModel = { entries: [{ kind: 'auto', sectionId: 's5' }] }
      expect(buildPdfOutline(nav, [intro, split], splitPages)[0].target).toEqual({ type: 'page', pageIndex: 2 })
   })

   it('sends an anchor entry to the page holding the block, unnumbered', () => {
      const nav: NavModel = { entries: [{ kind: 'custom', id: 'a1', label: 'Note', target: { type: 'anchor', handle: 'method-note' } }] }
      const outline = buildPdfOutline(nav, sections, pages)
      expect(outline[0]).toEqual({ title: 'Note', target: { type: 'page', pageIndex: 1 } })
   })

   it('finds an anchored block inside a container', () => {
      const container = block('ct', { type: 'container', left: [block('in1', { handle: 'deep' })], right: [block('in2')] })
      const holder = section('s6', 'Holder', [container])
      const nav: NavModel = { entries: [{ kind: 'custom', id: 'a2', label: 'Deep', target: { type: 'anchor', handle: 'deep' } }] }
      const outline = buildPdfOutline(nav, [intro, holder], [page([intro, true, intro.blocks]), page([holder, true, [container]])])
      expect(outline[0]).toEqual({ title: 'Deep', target: { type: 'page', pageIndex: 1 } })
   })

   it('finds an anchored block in a right column on a later page', () => {
      const container = block('ct', { type: 'container', left: [block('in1')], right: [block('in2', { handle: 'far' })] })
      const holder = section('s6', 'Holder', [block('h1'), container])
      const holderPages = [
         page([holder, true, [holder.blocks[0]]]),
         page([holder, false, [container]]),
      ]
      const nav: NavModel = { entries: [{ kind: 'custom', id: 'a3', label: 'Far', target: { type: 'anchor', handle: 'far' } }] }
      expect(buildPdfOutline(nav, [holder], holderPages)[0].target).toEqual({ type: 'page', pageIndex: 1 })
   })

   it('drops an anchor entry whose block is gone', () => {
      const nav: NavModel = { entries: [{ kind: 'custom', id: 'a4', label: 'Gone', target: { type: 'anchor', handle: 'missing' } }] }
      expect(buildPdfOutline(nav, sections, pages).map(entry => entry.title)).not.toContain('Gone')
   })

   it('drops an anchor entry whose block is on no page', () => {
      const nav: NavModel = { entries: [{ kind: 'custom', id: 'a5', label: 'Offpage', target: { type: 'anchor', handle: 'method-note' } }] }
      const outline = buildPdfOutline(nav, sections, [page([intro, true, intro.blocks])])
      expect(outline.map(entry => entry.title)).not.toContain('Offpage')
   })

   it('drops a custom section target whose section is gone', () => {
      const nav: NavModel = { entries: [{ kind: 'custom', id: 'c2', label: 'Dead', target: { type: 'section', sectionId: 'nope' } }] }
      expect(buildPdfOutline(nav, sections, pages).map(entry => entry.title)).not.toContain('1. Dead')
   })

   it('turns a safe URL entry into a URL target', () => {
      const nav: NavModel = { entries: [{ kind: 'custom', id: 'u1', label: 'Site', target: { type: 'url', href: 'https://example.com/a' } }] }
      expect(buildPdfOutline(nav, sections, pages)[0]).toEqual({ title: 'Site', target: { type: 'url', href: 'https://example.com/a' } })
   })

   it('drops an unsafe URL entry', () => {
      const nav: NavModel = { entries: [{ kind: 'custom', id: 'u2', label: 'Bad', target: { type: 'url', href: 'javascript:alert(1)' } }] }
      expect(buildPdfOutline(nav, sections, pages).map(entry => entry.title)).not.toContain('Bad')
   })

   it('drops a relative URL entry, which a PDF cannot resolve', () => {
      const nav: NavModel = { entries: [{ kind: 'custom', id: 'u5', label: 'Page', target: { type: 'url', href: 'page.html' } }] }
      expect(buildPdfOutline(nav, sections, pages).map(entry => entry.title)).not.toContain('Page')
   })

   it('drops an empty URL entry', () => {
      const nav: NavModel = { entries: [{ kind: 'custom', id: 'u3', label: 'Blank', target: { type: 'url', href: '  ' } }] }
      expect(buildPdfOutline(nav, sections, pages).map(entry => entry.title)).not.toContain('Blank')
   })

   it('does not number URL or anchor entries and does not let them consume a number', () => {
      const nav: NavModel = {
         entries: [
            { kind: 'auto', sectionId: 's1' },
            { kind: 'custom', id: 'u4', label: 'Site', target: { type: 'url', href: 'https://example.com' } },
            { kind: 'auto', sectionId: 's2' },
         ],
      }
      expect(buildPdfOutline(nav, sections, pages).map(entry => entry.title)).toEqual(['1. Introduction', 'Site', '2. Méthodes', '3. Results'])
   })

   it('skips dividers', () => {
      const nav: NavModel = { entries: [{ kind: 'divider', id: 'd1', label: 'Part two' }, { kind: 'auto', sectionId: 's1' }] }
      const titles = buildPdfOutline(nav, sections, pages).map(entry => entry.title)
      expect(titles).not.toContain('Part two')
      expect(titles[0]).toBe('1. Introduction')
   })

   it('lands on the first page of a section that starts mid-page', () => {
      const shared = [page([intro, true, intro.blocks], [methods, true, methods.blocks]), page([results, true, results.blocks])]
      const titles = buildPdfOutline(undefined, sections, shared).map(entry => entry.target)
      expect(titles).toEqual([
         { type: 'page', pageIndex: 0 },
         { type: 'page', pageIndex: 0 },
         { type: 'page', pageIndex: 1 },
      ])
   })

   it('drops a section that appears on no page', () => {
      const outline = buildPdfOutline(undefined, sections, [page([intro, true, intro.blocks])])
      expect(outline.map(entry => entry.title)).toEqual(['1. Introduction'])
   })
})

describe('the saved-without-bookmarks sentence', () => {
   it('exists in both languages, French with its accents', () => {
      expect(translations.en.pdfSavedWithoutBookmarks).toBe('The PDF was saved without bookmarks.')
      expect(translations.fr.pdfSavedWithoutBookmarks).toBe('Le PDF a été enregistré sans signets.')
   })
})
