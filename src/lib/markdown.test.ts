import { describe, it, expect } from 'vitest'
import { documentToMarkdown, markdownToDocument, serializeBlock } from './markdown'
import { buildFixtureDocument, buildFixtureWithoutContainers } from '../test/fixtures'
import type { Block, DocMeta, InlineContent, Section } from '../types'

describe('Markdown freeform metadata', () => {
   it('parses the title plus bold-colon fields, keeping labels with spaces and colons', () => {
      const source = [
         '# My Doc',
         '**Module:** Billing',
         '**Reviewed by:** Alice Smith',
         '**Notes:** see: the appendix',
         '---',
         '',
         '## Section',
         '',
         'body',
      ].join('\n')
      const meta = markdownToDocument(source).meta
      expect(meta.title).toBe('My Doc')
      expect(meta.fields.map(field => [field.label, field.value])).toEqual([
         ['Module', 'Billing'],
         ['Reviewed by', 'Alice Smith'],
         ['Notes', 'see: the appendix'],
      ])
   })
})

// Everything except containers round-trips losslessly (image src/alt, caption, align, height all
// survive), so the fixture keeps the image and drops only the containers.

describe('Markdown round-trip (lossless subset)', () => {
   it('is identical after serialize → parse → serialize for the container-free fixture', () => {
      const fixture  = buildFixtureWithoutContainers()
      const text1    = documentToMarkdown(fixture.sections, fixture.meta)
      const reparsed = markdownToDocument(text1)
      const text2    = documentToMarkdown(reparsed.sections, reparsed.meta)
      expect(text2).toBe(text1)
   })
})

// A minimal doc (title + one section) wrapping body lines, so parse checks skip the full fixture.
function markdownDocument(...bodyLines: string[]): string {
   return [
      '# Doc',
      '---',
      '',
      '## Section',
      ...bodyLines,
   ].join('\n')
}

describe('Markdown targeted parse', () => {
   it('parses a callout [!style] marker into style', () => {
      const source  = markdownDocument('', '> [!warning]', '> heads up')
      const callout = markdownToDocument(source).sections[0].blocks[0]
      expect(callout.type).toBe('callout')
      expect(callout.style).toBe('warning')
   })

   it('round-trips a callout custom hex color through parse -> serialize -> parse', () => {
      const source = markdownDocument('', '> [!#ff8800]', '> heads up')
      const parsed  = markdownToDocument(source)
      const callout = parsed.sections[0].blocks[0]
      expect(callout.type).toBe('callout')
      expect(callout.style).toBe('info')          // default style, unaffected by the hex
      expect(callout.calloutColor).toBe('#ff8800')

      const reserialized = documentToMarkdown(parsed.sections, parsed.meta)
      expect(reserialized).toContain('> [!#ff8800]')

      const reparsed = markdownToDocument(reserialized).sections[0].blocks[0]
      expect(reparsed.calloutColor).toBe('#ff8800')
      expect(reparsed.style).toBe('info')
   })

   it('falls back to the info preset for a malformed callout hex tag (wrong digit count)', () => {
      const source  = markdownDocument('', '> [!#ff88]', '> heads up')
      const callout = markdownToDocument(source).sections[0].blocks[0]
      expect(callout.type).toBe('callout')
      expect(callout.style).toBe('info')
      expect(callout.calloutColor).toBeUndefined()
      // The tag line is still consumed as a callout directive, not left as literal content.
      expect(callout.richText).toEqual([{ text: 'heads up' }])
   })
})

describe('Markdown quote block', () => {
   const emDash = String.fromCharCode(0x2014)

   function parsedQuote(...quoteLines: string[]): Block {
      return markdownToDocument(markdownDocument('', ...quoteLines)).sections[0].blocks[0]
   }

   function plain(runs: InlineContent | undefined): string {
      return (runs ?? []).map(run => run.text).join('')
   }

   function documentOf(block: Block): string {
      const section: Section = { id: 'section', title: 'Section', collapsed: false, blocks: [block] }
      return documentToMarkdown([section], { title: 'Doc', fields: [] })
   }

   function reserialized(block: Block): Block {
      return markdownToDocument(documentOf(block)).sections[0].blocks[0]
   }

   it('imports a plain > block as a quote, not a paragraph', () => {
      const quote = parsedQuote('> first line', '> second line')
      expect(quote.type).toBe('quote')
      expect(plain(quote.richText)).toBe('first line\nsecond line')
      expect(quote.richAttribution).toBeUndefined()
   })

   it('serializes a quote with a source as > lines, a > separator and > -- source', () => {
      const block: Block = {
         id: 'quote', type: 'quote',
         richText: [{ text: 'Line one\n\nLine two' }],
         richAttribution: [{ text: 'Author, ' }, { text: 'Work', italic: true }],
      }
      expect(serializeBlock(block)).toBe(['> Line one', '>', '> Line two', '>', '> -- Author, *Work*'].join('\n'))
   })

   it('round-trips marks, line breaks, blank lines, the source and the handle', () => {
      const block: Block = {
         id: 'quote', type: 'quote', handle: 'famous',
         richText: [{ text: 'Bold', bold: true }, { text: ' and plain\n\nafter a gap' }],
         richAttribution: [{ text: 'Someone, ' }, { text: 'A Title', italic: true }],
      }
      const text = documentOf(block)
      expect(text).toContain('<!-- handle: famous -->')
      const reparsed = markdownToDocument(text).sections[0].blocks[0]
      expect(reparsed.type).toBe('quote')
      expect(reparsed.handle).toBe('famous')
      expect(reparsed.richText).toEqual(block.richText)
      expect(reparsed.richAttribution).toEqual(block.richAttribution)
   })

   it('reads each accepted source form: --, --- and an em dash', () => {
      for (const lead of ['--', '---', emDash]) {
         const quote = parsedQuote('> The passage', '>', `> ${lead} A *source*`)
         expect(quote.type).toBe('quote')
         expect(plain(quote.richText)).toBe('The passage')
         expect(quote.richAttribution).toEqual([{ text: 'A ' }, { text: 'source', italic: true }])
      }
   })

   it('reads a source line with no blank > line before it', () => {
      const quote = parsedQuote('> The passage', '> -- Someone')
      expect(plain(quote.richText)).toBe('The passage')
      expect(plain(quote.richAttribution)).toBe('Someone')
   })

   it('escapes a passage line that would read as the source and keeps it in the passage', () => {
      for (const lead of ['--', '---', emDash]) {
         const block: Block = { id: 'quote', type: 'quote', richText: [{ text: `first\n${lead} not a source` }] }
         expect(serializeBlock(block)).toContain(`> \\${lead} not a source`)
         const reparsed = reserialized(block)
         expect(reparsed.richText).toEqual(block.richText)
         expect(reparsed.richAttribution).toBeUndefined()
      }
   })

   it('writes a source with a line break on one line', () => {
      const block: Block = {
         id: 'quote', type: 'quote', richText: [{ text: 'Text' }],
         richAttribution: [{ text: 'Name\nWork' }],
      }
      expect(serializeBlock(block)).toBe(['> Text', '>', '> -- Name Work'].join('\n'))
   })

   it('round-trips a quote with a source and no passage', () => {
      const block: Block = { id: 'quote', type: 'quote', richText: [], richAttribution: [{ text: 'Only a source' }] }
      expect(serializeBlock(block)).toBe('> -- Only a source')
      const reparsed = reserialized(block)
      expect(reparsed.type).toBe('quote')
      expect(plain(reparsed.richText)).toBe('')
      expect(plain(reparsed.richAttribution)).toBe('Only a source')
   })

   it('round-trips an empty quote', () => {
      const block: Block = { id: 'quote', type: 'quote', richText: [] }
      expect(serializeBlock(block)).toBe('>')
      const reparsed = reserialized(block)
      expect(reparsed.type).toBe('quote')
      expect(plain(reparsed.richText)).toBe('')
      expect(reparsed.richAttribution).toBeUndefined()
   })

   it('still reads a [!tag] first line as a callout', () => {
      expect(parsedQuote('> [!info]', '> -- Not a source').type).toBe('callout')
   })

   it('keeps a passage that starts with [!info] a quote', () => {
      const block: Block = { id: 'quote', type: 'quote', richText: [{ text: '[!info] literal' }] }
      const reparsed = reserialized(block)
      expect(reparsed.type).toBe('quote')
      expect(reparsed.richText).toEqual(block.richText)
   })

   it('flattens a quote in a container to a top-level quote', () => {
      const quote: Block = { id: 'quote', type: 'quote', richText: [{ text: 'Inside' }], richAttribution: [{ text: 'Them' }] }
      const container: Block = { id: 'container', type: 'container', ratio: 0.5, left: [quote], right: [] }
      const blocks = reserializedAll(container)
      expect(blocks).toHaveLength(1)
      expect(blocks[0].type).toBe('quote')
      expect(plain(blocks[0].richText)).toBe('Inside')
      expect(plain(blocks[0].richAttribution)).toBe('Them')
   })

   function reserializedAll(block: Block): Block[] {
      return markdownToDocument(documentOf(block)).sections[0].blocks
   }
})

// Containers have no Markdown form, so they flatten: wrapper and ratio dropped, inner blocks
// promoted to top level. This is a stable contract, not a bug; the JSON backup preserves containers.
describe('Markdown container flattening (by design)', () => {
   it('promotes a container\'s inner blocks to top level and drops the wrapper + ratio', () => {
      const fixture  = buildFixtureDocument()   // includes the two containers
      const reparsed = markdownToDocument(documentToMarkdown(fixture.sections, fixture.meta))
      const blocks   = reparsed.sections.flatMap(section => section.blocks)

      expect(blocks.some(block => block.type === 'container')).toBe(false)
      expect(blocks.every(block => block.ratio === undefined)).toBe(true)

      const paragraphTexts = blocks
         .filter(block => block.type === 'p')
         .map(block => (block.richText ?? []).map(run => run.text).join(''))
      expect(paragraphTexts).toContain('container left one')
      expect(paragraphTexts).toContain('container right one')
      expect(paragraphTexts).toContain('container left two')
      expect(paragraphTexts).toContain('container right two')
   })
})

// MathML is never serialized; the ```math fence carries only raw LaTeX, re-derived on load.
describe('Markdown math block', () => {
   it('parses a ```math fence into a math block, keeping the raw LaTeX', () => {
      const source = ['# Doc', '---', '', '## Section', '', '```math', 'E = mc^2', '```'].join('\n')
      const block  = markdownToDocument(source).sections[0].blocks[0]
      expect(block.type).toBe('math')
      expect(block.latex).toBe('E = mc^2')
   })

   it('round-trips a math block through serialize -> parse -> serialize with LaTeX intact', () => {
      const latex = '\\int_0^\\infty e^{-x^2}\\,dx = \\tfrac{\\sqrt{\\pi}}{2}'
      const meta: DocMeta = { title: 'Doc', fields: [] }
      const sections: Section[] = [{
         id: '00000000-0000-4000-8000-000000000009', title: 'Math', collapsed: false,
         blocks: [{ id: 'm', type: 'math', latex }],
      }]
      const text1    = documentToMarkdown(sections, meta)
      expect(text1).toContain('```math')
      const reparsed = markdownToDocument(text1)
      expect(reparsed.sections[0].blocks[0]).toMatchObject({ type: 'math', latex })
      expect(documentToMarkdown(reparsed.sections, reparsed.meta)).toBe(text1)
   })

   // The display scale is dropped so the `math` info string stays bare: GitHub disables native
   // math rendering on any info suffix.
   it('never emits scale= even when the block carries a mathScale', () => {
      const meta: DocMeta = { title: 'Doc', fields: [] }
      const sections: Section[] = [{
         id: '00000000-0000-4000-8000-00000000000a', title: 'Math', collapsed: false,
         blocks: [{ id: 'm', type: 'math', latex: 'E = mc^2', mathScale: 1.5 }],
      }]
      const text = documentToMarkdown(sections, meta)
      expect(text).toContain('```math\n')
      expect(text).not.toContain('scale=')
   })

   it('parses a bare ```math fence with no mathScale field', () => {
      const source = ['# Doc', '---', '', '## Section', '', '```math', 'E = mc^2', '```'].join('\n')
      const block  = markdownToDocument(source).sections[0].blocks[0]
      expect(block.type).toBe('math')
      expect(block.mathScale).toBeUndefined()
   })

   it('round-trips a Typst-math block through a lang=typst info token', () => {
      const typstMath = 'e^(i pi) + 1 = 0'
      const meta: DocMeta = { title: 'Doc', fields: [] }
      const sections: Section[] = [{
         id: '00000000-0000-4000-8000-00000000000b', title: 'Math', collapsed: false,
         blocks: [{ id: 'm', type: 'math', mathLang: 'typst', typstMath }],
      }]
      const text1    = documentToMarkdown(sections, meta)
      expect(text1).toContain('```math lang=typst')
      const reparsed = markdownToDocument(text1)
      expect(reparsed.sections[0].blocks[0]).toMatchObject({ type: 'math', mathLang: 'typst', typstMath })
      expect(documentToMarkdown(reparsed.sections, reparsed.meta)).toBe(text1)
   })

   it('parses a lang=typst math fence into a Typst-math block, not LaTeX', () => {
      const source = ['# Doc', '---', '', '## Section', '', '```math lang=typst', 'sum_(i=1)^n i', '```'].join('\n')
      const block  = markdownToDocument(source).sections[0].blocks[0]
      expect(block).toMatchObject({ type: 'math', mathLang: 'typst', typstMath: 'sum_(i=1)^n i' })
      expect(block.latex).toBeUndefined()
   })
})

describe('Markdown, custom list markers degrade', () => {
   const meta: DocMeta = { title: 'Doc', fields: [] }

   // Item 2 owns a lower-alpha child sub-list, item 4 a dash child: sibling sub-lists carry
   // independent markers (childMarker per item).
   function markedListSection(): Section[] {
      return [{
         id: '00000000-0000-4000-8000-00000000000b', title: 'Section', collapsed: false,
         blocks: [{
            id: 'list', type: 'list',
            listMarker: 'decimal',
            items: [
               { id: 'i1', richText: [{ text: 'one' }], children: [] },
               { id: 'i2', richText: [{ text: 'two' }], childMarker: 'lower-alpha', children: [
                  { id: 'i2a', richText: [{ text: 'alpha child' }], children: [] },
               ] },
               { id: 'i3', richText: [{ text: 'three' }], children: [] },
               { id: 'i4', richText: [{ text: 'four' }], childMarker: 'dash', children: [
                  { id: 'i4a', richText: [{ text: 'dash child' }], children: [] },
               ] },
               { id: 'i5', richText: [{ text: 'five' }], children: [] },
            ],
         }],
      }]
   }

   it('emits native numbering per sub-list but NO list-marker token in portable Markdown', () => {
      const text = documentToMarkdown(markedListSection(), meta)
      expect(text).not.toContain('list-marker')
      expect(text).toContain('1. one')
      expect(text).toContain('2. two')
      expect(text).toContain('  1. alpha child')  // ordered child sub-list keeps its digits
      expect(text).toContain('  - dash child')    // unordered child sub-list keeps its dash
   })

   it('re-imports keeping each sub-list ordered-ness, degrading style to decimal/dot', () => {
      const text  = documentToMarkdown(markedListSection(), meta)
      const block = markdownToDocument(text).sections[0].blocks[0]
      expect(block.type).toBe('list')
      // Root was ordered -> decimal; item 2's ordered child -> decimal; item 4's dash child -> dot.
      expect(block.listMarker).toBe('decimal')
      const items = block.items ?? []
      expect(items[1].childMarker).toBe('decimal')
      expect(items[3].childMarker).toBeUndefined()
   })

   it('keeps a plain (dot) list free of numbering and tokens', () => {
      const sections: Section[] = [{
         id: '00000000-0000-4000-8000-00000000000c', title: 'Section', collapsed: false,
         blocks: [{ id: 'list', type: 'list', items: [
            { id: 'a', richText: [{ text: 'one' }], children: [] },
            { id: 'b', richText: [{ text: 'two' }], children: [] },
         ] }],
      }]
      const text = documentToMarkdown(sections, meta)
      expect(text).not.toContain('list-marker')
      expect(text).toContain('- one')
      expect(markdownToDocument(text).sections[0].blocks[0].listMarker).toBeUndefined()
   })
})
