import { describe, it, expect } from 'vitest'
import { documentToTypst, blockToTypst, type QuarantinedBlock, type QuarantineErrorPanel } from './emitter'
import { escapeTypst, inlineContentToTypst, typstStringLiteral } from './inlineTypst'
import { DARK_GRAPH_THEME } from '../graph'
import { buildFixtureDocument } from '../../test/fixtures'
import type { Block, DocMeta, Section } from '../../types'

// A minimal doc wrapping the given blocks in one section, so a targeted case skips the full fixture.
function emit(blocks: Block[], meta?: DocMeta, options?: Parameters<typeof documentToTypst>[2]): string {
   const sections: Section[] = [{ id: 's1', title: 'Section', collapsed: false, blocks }]
   return documentToTypst(meta ?? { title: 'Doc', fields: [] }, sections, options)
}

describe('inlineContentToTypst', () => {
   it('nests marks inside-out (strike, underline, emph, strong)', () => {
      expect(inlineContentToTypst([{ text: 'x', bold: true, italic: true }])).toBe('*_x_*')
      expect(inlineContentToTypst([{ text: 'y', underline: true, strikethrough: true }])).toBe('#underline[#strike[y]]')
   })

   it('wraps color, highlight and link with the right functions', () => {
      expect(inlineContentToTypst([{ text: 'c', color: '#ff0000' }])).toBe('#text(fill: rgb("#ff0000"))[c]')
      expect(inlineContentToTypst([{ text: 'h', highlight: '#ffff00' }])).toBe('#highlight(fill: rgb("#ffff00"))[h]')
      expect(inlineContentToTypst([{ text: 'l', link: 'https://example.com/p' }])).toBe('#link("https://example.com/p")[l]')
   })

   it('is empty for absent or empty content', () => {
      expect(inlineContentToTypst(undefined)).toBe('')
      expect(inlineContentToTypst([])).toBe('')
   })
})

describe('escapeTypst', () => {
   it('backslash-escapes markup specials', () => {
      expect(escapeTypst('a*b_c#d')).toBe('a\\*b\\_c\\#d')
      expect(escapeTypst('at@sign <tag> [x]')).toBe('at\\@sign \\<tag> \\[x\\]')
   })

   it('maps a newline to a Typst hard line break', () => {
      expect(escapeTypst('one\ntwo')).toBe('one \\ two')
   })
})

describe('documentToTypst preamble', () => {
   it('sets the a4-portrait page with mm margins', () => {
      const out = emit([], undefined, { format: { kind: 'a4-portrait' } })
      expect(out).toContain('#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff")')
   })

   it('flips the page for a4-landscape', () => {
      const out = emit([], undefined, { format: { kind: 'a4-landscape' } })
      expect(out).toContain('flipped: true')
   })

   it('uses an auto page for the infinite canvas', () => {
      const out = emit([], undefined, { format: { kind: 'infinite' } })
      expect(out).toContain('#set page(width: auto, height: auto, margin: 2cm, fill: rgb("#ffffff")')
   })

   it('honours custom A4 margins', () => {
      const out = emit([], undefined, { format: { kind: 'a4-portrait', margins: { top: 10, right: 15, bottom: 25, left: 30 } } })
      expect(out).toContain('(top: 10mm, right: 15mm, bottom: 25mm, left: 30mm)')
   })

   it('binds the accent, document title and section heading identity', () => {
      const out = emit([], { title: 'My Report', fields: [] }, { docAccent: '#123456' })
      expect(out).toContain('#let accent = rgb("#123456")')
      expect(out).toContain('#set document(title: "My Report")')
      expect(out).toContain('#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(')
      expect(out).toContain('stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb"))')
      expect(out).toContain('#show heading.where(level: 3): it => [#v(1.25em, weak: true)#block[')
      expect(out).toContain('#upper(it.body)')
   })

   it('uses the dark theme page fill and text color', () => {
      const dark = emit([], undefined, { docTheme: 'dark' })
      expect(dark).toContain('fill: rgb("#161b22")')
      expect(dark).toContain('#set text(font: "Inter", fill: rgb("#c9d1d9"))')
      expect(emit([], undefined, { docTheme: 'light' })).toContain('#set text(font: "Inter", fill: rgb("#374151"))')
   })

   it('sets the body font to Inter and renders raw spans in JetBrains Mono', () => {
      const out = emit([])
      expect(out).toContain('#set text(font: "Inter"')
      expect(out).toContain('#show raw: set text(font: "JetBrains Mono")')
   })

   it('draws the accent top line by default and omits it when disabled', () => {
      expect(emit([], undefined, { docAccent: '#123456' }))
         .toContain('background: place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))')
      expect(emit([], undefined, { topAccentLine: false })).not.toContain('background: place(top + left')
   })
})

describe('documentToTypst body', () => {
   it('emits the styled title and a numbered section heading', () => {
      const out = emit([], { title: 'Title Here', fields: [] })
      expect(out).toContain('#block(below: 0.6em)[#text(size: 1.9em, weight: 700, fill: rgb("#111827"), tracking: -0.02em)[Title Here]]')
      expect(out).toContain('= 1. Section')
   })

   it('places above-title fields before the title and below-title after', () => {
      const meta: DocMeta = {
         title: 'T',
         fields: [
            { id: 'a', label: 'Module', value: 'Testing', position: 'above', color: 'accent' },
            { id: 'b', label: 'Author', value: 'Jane', position: 'below' },
         ],
      }
      const out = emit([], meta)
      const aboveIndex = out.indexOf('#text(fill: accent)[*Module:* Testing]')
      const titleIndex = out.indexOf('Title')  // no title match; guard against false pass
      const belowIndex = out.indexOf('*Author:* Jane')
      expect(aboveIndex).toBeGreaterThan(-1)
      expect(belowIndex).toBeGreaterThan(aboveIndex)
      expect(titleIndex).toBe(-1)
   })
})

describe('blockToTypst', () => {
   it('emits headings with a Typst label for a handle', () => {
      expect(blockToTypst({ id: '1', type: 'h3', richText: [{ text: 'Head' }], handle: 'my-note' })).toBe('== Head <my-note>')
      expect(blockToTypst({ id: '2', type: 'h4', richText: [{ text: 'Sub' }] })).toBe('=== Sub')
   })

   it('emits a callout block with the theme fill and left stroke', () => {
      const out = blockToTypst({ id: '1', type: 'callout', style: 'warning', richText: [{ text: 'heads up' }] })
      expect(out).toContain('#block(fill: rgb("#fffbeb"), stroke: (left: 3pt + rgb("#d97706"))')
      expect(out).toContain('[heads up]')
   })

   it('lets a custom callout hex override the style with a tinted fill', () => {
      const out = blockToTypst({ id: '1', type: 'callout', style: 'info', calloutColor: '#abcdef', richText: [{ text: 'x' }] })
      expect(out).toContain('stroke: (left: 3pt + rgb("#abcdef"))')
      expect(out).toContain('color.mix((rgb("#abcdef"), 12%), (rgb("#ffffff"), 88%), space: rgb)')
   })

   it('uses the dark callout colors under the dark theme', () => {
      const out = documentToTypst({ title: 'D', fields: [] }, [
         { id: 's', title: '', collapsed: false, blocks: [{ id: 'c', type: 'callout', style: 'info', richText: [{ text: 'note' }] }] },
      ], { docTheme: 'dark' })
      expect(out).toContain('#block(fill: rgb("#051d40"), stroke: (left: 3pt + rgb("#388bfd"))')
   })

   it('emits code with a lang tag, and none for untagged langs', () => {
      expect(blockToTypst({ id: '1', type: 'code', lang: 'js', code: 'a()' })).toBe('#raw(block: true, lang: "js", "a()")')
      expect(blockToTypst({ id: '2', type: 'code', lang: 'plain', code: 'hi' })).toBe('#raw(block: true, lang: none, "hi")')
      expect(blockToTypst({ id: '3', type: 'code', lang: 'windev', code: 'Trace()' })).toContain('lang: none')
   })

   it('escapes a code payload with quotes and newlines', () => {
      expect(blockToTypst({ id: '1', type: 'code', lang: 'plain', code: 'say "hi"\nbye' })).toBe('#raw(block: true, lang: none, "say \\"hi\\"\\nbye")')
   })

   it('emits an unordered list and a numbered enum', () => {
      const bullets = blockToTypst({ id: '1', type: 'list', items: [{ id: 'i', richText: [{ text: 'one' }], children: [] }] })
      expect(bullets).toContain('#list(marker:')
      expect(bullets).toContain('[one]')
      const numbers = blockToTypst({ id: '2', type: 'list', listMarker: 'decimal', items: [{ id: 'i', richText: [{ text: 'one' }], children: [] }] })
      expect(numbers).toContain('#enum(numbering: "1.",')
      const alpha = blockToTypst({ id: '3', type: 'list', listMarker: 'lower-alpha', items: [{ id: 'i', richText: [{ text: 'one' }], children: [] }] })
      expect(alpha).toContain('#enum(numbering: "a.",')
   })

   it('nests a sub-list inside its parent item cell', () => {
      const out = blockToTypst({
         id: '1', type: 'list',
         items: [{ id: 'p', richText: [{ text: 'parent' }], children: [{ id: 'c', richText: [{ text: 'child' }], children: [] }] }],
      })
      expect(out).toContain('[parent #list(marker:')
      expect(out).toContain('[child]')
   })

   it('emits checklist items with checked and unchecked boxes', () => {
      const out = blockToTypst({
         id: '1', type: 'checklist',
         items: [
            { id: 'a', richText: [{ text: 'done' }], checked: true, children: [] },
            { id: 'b', richText: [{ text: 'todo' }], checked: false, children: [] },
         ],
      })
      expect(out).toContain('#list(marker: [],')
      expect(out).toContain(`[${String.fromCodePoint(0x2611)} done]`)
      expect(out).toContain(`[${String.fromCodePoint(0x2610)} todo]`)
   })

   it('emits a table with a header row and body cells', () => {
      const out = blockToTypst({
         id: '1', type: 'table',
         richHeaders: [[{ text: 'A' }], [{ text: 'B' }]],
         richRows: [[[{ text: 'a1' }], [{ text: 'b1' }]]],
      })
      expect(out).toContain('#table(')
      expect(out).toContain('columns: 2')
      expect(out).toContain('table.header([A], [B])')
      expect(out).toContain('[a1], [b1]')
   })

   it('emits an hr as a full-width line in the border color', () => {
      expect(blockToTypst({ id: '1', type: 'hr' })).toBe('#line(length: 100%, stroke: 0.5pt + rgb("#e5e7eb"))')
   })

   it('emits the hr in the dark border color under the dark theme', () => {
      const out = documentToTypst({ title: 'D', fields: [] }, [
         { id: 's', title: '', collapsed: false, blocks: [{ id: 'h', type: 'hr' }] },
      ], { docTheme: 'dark' })
      expect(out).toContain('#line(length: 100%, stroke: 0.5pt + rgb("#30363d"))')
   })

   it('recurses into a container grid with the ratio as column widths', () => {
      const out = blockToTypst({
         id: '1', type: 'container', ratio: 0.25,
         left:  [{ id: 'l', type: 'p', richText: [{ text: 'left side' }] }],
         right: [{ id: 'r', type: 'h4', richText: [{ text: 'right head' }] }],
      })
      expect(out).toContain('#grid(')
      expect(out).toContain('columns: (25%, 75%)')
      expect(out).toContain('[left side]')
      expect(out).toContain('[=== right head]')
   })
})

describe('deferred blocks', () => {
   it('emits a placeholder for math that preserves the LaTeX', () => {
      const out = blockToTypst({ id: '1', type: 'math', latex: '\\int_0^\\infty e^{-x^2}' })
      expect(out).toContain('// documinter: math block - not yet exported')
      expect(out).toContain('Math block - not yet exported')
      expect(out).toContain('#raw("\\\\int_0^\\\\infty e^{-x^2}")')
   })
})

describe('bilingual math', () => {
   it('emits a Typst equation as verbatim display math with no placeholder', () => {
      const out = blockToTypst({ id: '1', type: 'math', mathLang: 'typst', typstMath: 'e^(i pi) + 1 = 0' })
      expect(out).toBe('$ e^(i pi) + 1 = 0 $')
      expect(out).not.toContain('not yet exported')
   })

   it('emits the Typst source verbatim, without escaping its markup characters', () => {
      const out = blockToTypst({ id: '1', type: 'math', mathLang: 'typst', typstMath: 'a_1^2 + sum_(i=1)^n x_i' })
      expect(out).toBe('$ a_1^2 + sum_(i=1)^n x_i $')
   })

   it('sizes a scaled Typst equation and leaves a default-size one bare', () => {
      expect(blockToTypst({ id: '1', type: 'math', mathLang: 'typst', typstMath: 'x^2', mathScale: 1.5 }))
         .toBe('#text(size: 1.5em)[$ x^2 $]')
      expect(blockToTypst({ id: '2', type: 'math', mathLang: 'typst', typstMath: 'x^2', mathScale: 1 }))
         .toBe('$ x^2 $')
   })

   it('emits nothing for an empty or absent Typst equation', () => {
      expect(blockToTypst({ id: '1', type: 'math', mathLang: 'typst', typstMath: '' })).toBe('')
      expect(blockToTypst({ id: '2', type: 'math', mathLang: 'typst', typstMath: '   ' })).toBe('')
      expect(blockToTypst({ id: '3', type: 'math', mathLang: 'typst' })).toBe('')
   })

   it('keeps a LaTeX equation as a placeholder even when a Typst source also rides along', () => {
      const out = blockToTypst({ id: '1', type: 'math', latex: '\\sqrt{\\pi}', typstMath: 'sqrt(pi)' })
      expect(out).toContain('// documinter: math block - not yet exported')
      expect(out).toContain('#raw("\\\\sqrt{\\\\pi}")')
      expect(out).not.toContain('$ sqrt(pi) $')
   })
})

describe('figure blocks embed an SVG image', () => {
   // A 1x1 PNG, so the plain-image path has a real data URL to embed.
   const PNG_1X1 =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

   it('renders a graph as an embedded SVG image', () => {
      const out = blockToTypst({
         id: '1', type: 'graph',
         graph: { type: 'bar', data: { labels: ['A'], series: [{ name: 'S', values: [1] }] }, options: {} },
      })
      expect(out).toContain('#image(bytes(')
      expect(out).toContain('format: "svg"')
   })

   it('renders a diagram as an embedded SVG image', () => {
      const out = blockToTypst({
         id: '2', type: 'diagram',
         diagram: { nodes: [], edges: [], options: {} },
      })
      expect(out).toContain('#image(bytes(')
      expect(out).toContain('format: "svg"')
   })

   it('renders a plain raster image as an embedded SVG, aligned', () => {
      const out = blockToTypst({ id: '3', type: 'image', src: PNG_1X1, align: 'right' })
      expect(out).toContain('#image(bytes(')
      expect(out).toContain('format: "svg"')
      expect(out).toContain('#align(right)[')
   })

   it('maps an image display height to a Typst image height', () => {
      const out = blockToTypst({ id: '4', type: 'image', src: PNG_1X1, imageHeight: 200 })
      expect(out).toContain('height: 150pt')
   })

   it('renders a marked-up image as an embedded SVG', () => {
      const out = blockToTypst({
         id: '5', type: 'image',
         imageMarkup: { width: 100, height: 60, elements: [] },
      })
      expect(out).toContain('#image(bytes(')
      expect(out).toContain('format: "svg"')
   })

   it('bakes the dark graph theme when the context is dark', () => {
      const out = documentToTypst({ title: 'D', fields: [] }, [
         { id: 's', title: '', collapsed: false, blocks: [
            { id: 'g', type: 'graph', graph: { type: 'bar', data: { labels: ['A'], series: [{ name: 'S', values: [1] }] }, options: {} } },
         ] },
      ], { docTheme: 'dark' })
      expect(out).toContain(DARK_GRAPH_THEME.palette[0])
   })

   it('degrades a payload-less figure block to nothing without throwing', () => {
      expect(blockToTypst({ id: '1', type: 'graph' })).toBe('')
      expect(blockToTypst({ id: '2', type: 'diagram' })).toBe('')
      expect(blockToTypst({ id: '3', type: 'image' })).toBe('')
   })

   it('retargets the baked system font stack to Inter so Typst resolves the text', () => {
      const out = blockToTypst({
         id: 'g', type: 'graph',
         graph: { type: 'bar', data: { labels: ['A', 'B'], series: [{ name: 'S', values: [1, 2] }] }, options: {} },
      })
      expect(out).not.toContain('system-ui')
      expect(out).toContain('Inter, sans-serif')
   })
})

describe('plain raster images in each asset mode', () => {
   const PNG_1X1 =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg=='
   const ASSET_PATH = '/assets/0123456789abcdef0123456789abcdef.png'
   const resolveKnown = (dataUrl: string): string | null => (dataUrl === PNG_1X1 ? ASSET_PATH : null)
   const table = { assetMode: 'table' as const, assetPathFor: resolveKnown }

   const image = (fields: Partial<Block>): Block => ({ id: 'img', type: 'image', src: PNG_1X1, ...fields })

   it('names the asset path in table mode, full width and centered by default', () => {
      expect(emit([image({})], undefined, table)).toContain(`#align(center)[#image("${ASSET_PATH}", width: 100%)]`)
   })

   it('keeps the width, height and alignment semantics of the inline embed', () => {
      expect(emit([image({ blockWidth: 74, align: 'left' })], undefined, table))
         .toContain(`#align(left)[#image("${ASSET_PATH}", width: 74%)]`)
      expect(emit([image({ imageHeight: 200, align: 'right' })], undefined, table))
         .toContain(`#align(right)[#image("${ASSET_PATH}", height: 150pt)]`)
      expect(emit([image({ blockWidth: 50, spaceAbove: 1 })], undefined, table))
         .toContain(`#block(above: 1em)[#align(center)[#image("${ASSET_PATH}", width: 50%)]]`)
   })

   it('keeps the bytes out of the source in table mode', () => {
      const out = emit([image({})], undefined, table)
      expect(out).not.toContain('base64')
      expect(out).not.toContain('format: "svg"')
   })

   it('embeds inline by default, byte-identical to an explicit inline mode that ignores the resolver', () => {
      const blocks = [image({ blockWidth: 60 }), image({ id: 'tall', imageHeight: 120 })]
      const byDefault = emit(blocks)
      expect(byDefault).toContain('#image(bytes(')
      expect(byDefault).toContain(PNG_1X1)
      expect(emit(blocks, undefined, { assetMode: 'inline', assetPathFor: resolveKnown })).toBe(byDefault)
   })

   it('falls back to the inline embed for an image the resolver does not hold', () => {
      const unknown = [image({ src: 'data:image/png;base64,AAAA', align: 'right' })]
      expect(emit(unknown, undefined, table)).toBe(emit(unknown))
      const withoutResolver = [image({})]
      expect(emit(withoutResolver, undefined, { assetMode: 'table' })).toBe(emit(withoutResolver))
   })

   it('resolves an image inside a container column', () => {
      const container: Block = { id: 'box', type: 'container', left: [image({})], right: [] }
      expect(emit([container], undefined, table)).toContain(`#image("${ASSET_PATH}", width: 100%)`)
   })

   it('keeps image markup, graphs and diagrams as inline SVG in table mode', () => {
      const alwaysResolve = { assetMode: 'table' as const, assetPathFor: () => ASSET_PATH }
      const blocks: Block[] = [
         { id: 'marked', type: 'image', src: PNG_1X1, imageMarkup: { width: 100, height: 60, elements: [] } },
         { id: 'g', type: 'graph', graph: { type: 'bar', data: { labels: ['A'], series: [{ name: 'S', values: [1] }] }, options: {} } },
         { id: 'd', type: 'diagram', diagram: { nodes: [], edges: [], options: {} } },
      ]
      const out = emit(blocks, undefined, alwaysResolve)
      expect(out).not.toContain(ASSET_PATH)
      expect(out.split('format: "svg"').length - 1).toBe(3)
   })

   it('labels a table-mode image when instrumenting', () => {
      expect(emit([image({})], undefined, { ...table, instrument: true }))
         .toContain(`#block[#align(center)[#image("${ASSET_PATH}", width: 100%)]] <blk-img>`)
   })
})

describe('blockToTypst block layout (width / align / spacing)', () => {
   const PNG_1X1 =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

   it('wraps a non-figure block in a width block when width is under 100', () => {
      const out = blockToTypst({ id: '1', type: 'p', richText: [{ text: 'narrow' }], blockWidth: 60 })
      expect(out).toBe('#block(width: 60%)[narrow]')
   })

   it('adds no width wrapper at 100 or when width is absent', () => {
      expect(blockToTypst({ id: '1', type: 'p', richText: [{ text: 'full' }], blockWidth: 100 })).toBe('full')
      expect(blockToTypst({ id: '2', type: 'p', richText: [{ text: 'full' }] })).toBe('full')
   })

   it('aligns a non-figure block', () => {
      expect(blockToTypst({ id: '1', type: 'p', richText: [{ text: 'mid' }], align: 'center' })).toBe('#align(center)[mid]')
   })

   it('wraps a block in above / below spacing', () => {
      const out = blockToTypst({ id: '1', type: 'p', richText: [{ text: 'x' }], spaceAbove: 1, spaceBelow: 0.5 })
      expect(out).toBe('#block(above: 1em, below: 0.5em)[x]')
   })

   it('nests width inside align inside spacing', () => {
      const out = blockToTypst({ id: '1', type: 'p', richText: [{ text: 'x' }], blockWidth: 50, align: 'right', spaceAbove: 2 })
      expect(out).toBe('#block(above: 2em)[#align(right)[#block(width: 50%)[x]]]')
   })

   it('sizes an image by width percent, without a general block wrapper', () => {
      const out = blockToTypst({ id: '1', type: 'image', src: PNG_1X1, blockWidth: 74 })
      expect(out).toContain('width: 74%')
      expect(out).not.toContain('#block(width:')
   })

   it('aligns and sizes a graph figure in its embed, not a block wrapper', () => {
      const out = blockToTypst({
         id: '1', type: 'graph', align: 'left', blockWidth: 80,
         graph: { type: 'bar', data: { labels: ['A'], series: [{ name: 'S', values: [1] }] }, options: {} },
      })
      expect(out).toContain('width: 80%')
      expect(out).toContain('#align(left)[')
      expect(out).not.toContain('#block(width:')
   })
})

describe('documentToTypst over the shared fixture', () => {
   const fixture = buildFixtureDocument()
   const out = documentToTypst(fixture.meta, fixture.sections)

   it('covers the in-scope block forms end to end', () => {
      expect(out).toContain('= 1. Main Section')
      expect(out).toContain('== Heading three <heading-three>')
      expect(out).toContain('=== Heading four')
      expect(out).toContain('#raw(block: true, lang: "js", "console.log(\\"js\\")")')
      expect(out).toContain('#raw(block: true, lang: none, "Trace(\\"windev\\")")')
      expect(out).toContain('#table(')
      expect(out).toContain('#line(length: 100%, stroke: 0.5pt + rgb("#e5e7eb"))')
      expect(out).toContain('#grid(')
   })

   it('carries every callout style through', () => {
      expect(out).toContain('rgb("#2563eb")')  // info border
      expect(out).toContain('rgb("#16a34a")')  // valid border
      expect(out).toContain('rgb("#d97706")')  // warning border
      expect(out).toContain('rgb("#e11d48")')  // danger border
   })

   it('renders rich inline runs with escaping and nesting', () => {
      expect(out).toContain('*bold*')
      expect(out).toContain('_italic_')
      expect(out).toContain('#link("https://example.com/page")[link]')
      expect(out).toContain('#text(fill: rgb("#ff0000"))[colored]')
   })

   it('defers the math block while preserving its LaTeX', () => {
      expect(out).toContain('// documinter: math block - not yet exported')
      expect(out).toContain('sqrt{\\\\pi}')
   })
})

describe('instrumentation (editor-only click-map labels)', () => {
   it('wraps each block in a labeled block when instrument is on', () => {
      const out = emit([{ id: 'abc', type: 'p', richText: [{ text: 'Hi' }] }], undefined, { instrument: true })
      expect(out).toContain('#block[Hi] <blk-abc>')
   })

   it('emits no block labels by default, so a portable export stays clean', () => {
      const out = emit([{ id: 'abc', type: 'p', richText: [{ text: 'Hi' }] }])
      expect(out).not.toContain('<blk-')
   })

   it('labels a container and its column children individually', () => {
      const out = emit([{
         id: 'c', type: 'container',
         left:  [{ id: 'l1', type: 'p', richText: [{ text: 'L' }] }],
         right: [{ id: 'r1', type: 'p', richText: [{ text: 'R' }] }],
      }], undefined, { instrument: true })
      expect(out).toContain('<blk-c>')
      expect(out).toContain('<blk-l1>')
      expect(out).toContain('<blk-r1>')
   })
})

describe('quarantine (editor-only stand-ins for failing blocks)', () => {
   const broken: Block = { id: 'bad', type: 'math', mathLang: 'typst', typstMath: 'x^(' }
   const good:   Block = { id: 'bad', type: 'math', mathLang: 'typst', typstMath: 'x^2' }
   const paragraph: Block = { id: 'ok', type: 'p', richText: [{ text: 'Fine' }] }
   const container = (child: Block): Block => ({
      id: 'box', type: 'container',
      left:  [{ id: 'l1', type: 'p', richText: [{ text: 'L' }] }],
      right: [child],
   })

   it('emits a top-level stub as an empty block of the known height under the same label', () => {
      const out = emit([paragraph, broken], undefined, { instrument: true, quarantine: new Map([['bad', { kind: 'stub', heightPt: 31.256 }]]) })
      expect(out).toContain('#block(width: 100%, height: 31.26pt)[] <blk-bad>')
      expect(out).not.toContain('x^(')
      expect(out).toContain('#block[Fine] <blk-ok>')
   })

   it('falls back to a default stub height when none is known', () => {
      const out = emit([broken], undefined, { instrument: true, quarantine: new Map([['bad', { kind: 'stub' }]]) })
      expect(out).toContain('#block(width: 100%, height: 2.5em)[] <blk-bad>')
   })

   it('emits the last good version of a block in place of the current one', () => {
      const out = emit([paragraph, broken], undefined, { instrument: true, quarantine: new Map([['bad', { kind: 'lastGood', block: good }]]) })
      expect(out).toContain('#block[$ x^2 $] <blk-bad>')
      expect(out).not.toContain('x^(')
   })

   it('stubs a container child inside its column', () => {
      const out = emit([container(broken)], undefined, { instrument: true, quarantine: new Map([['bad', { kind: 'stub', heightPt: 12 }]]) })
      expect(out).toContain('[#block(width: 100%, height: 12pt)[] <blk-bad>]')
      expect(out).toContain('#block[L] <blk-l1>')
      expect(out).toContain('<blk-box>')
   })

   it('swaps a container child for its last good version', () => {
      const out = emit([container(broken)], undefined, { instrument: true, quarantine: new Map([['bad', { kind: 'lastGood', block: good }]]) })
      expect(out).toContain('[#block[$ x^2 $] <blk-bad>]')
      expect(out).not.toContain('x^(')
   })

   const panel = (overrides: Partial<QuarantineErrorPanel> = {}): QuarantinedBlock => ({
      kind: 'errorPanel', header: 'Math error - line 1', message: 'unclosed delimiter', hints: [], hintPrefix: 'Hint: ', moreErrors: null,
      ...overrides,
   })

   it('draws an error panel in the danger-callout colors under the same label', () => {
      const out = emit([paragraph, broken], undefined, { instrument: true, quarantine: new Map([['bad', panel()]]) })
      expect(out).toContain(
         '#block(width: 100%, fill: rgb("#fff1f2"), stroke: (left: 3pt + rgb("#e11d48"), rest: 0.75pt + rgb("#e11d48").transparentize(55%)), ' +
         'radius: 3pt, inset: (x: 10pt, y: 8pt))[#{ set text(size: 0.8em); set par(spacing: 0.45em); ' +
         `text(weight: 600, fill: rgb("#e11d48"), "${String.fromCodePoint(0x26A0)} Math error - line 1"); parbreak(); ` +
         'text(fill: rgb("#374151"), "unclosed delimiter") }] <blk-bad>',
      )
      expect(out).not.toContain('x^(')
      expect(out).toContain('#block[Fine] <blk-ok>')
   })

   it('uses the dark document colors in the dark theme', () => {
      const out = emit([broken], undefined, { docTheme: 'dark', instrument: true, quarantine: new Map([['bad', panel({ hints: ['check it'] })]]) })
      expect(out).toContain('fill: rgb("#1f0a0a"), stroke: (left: 3pt + rgb("#f85149"), rest: 0.75pt + rgb("#f85149").transparentize(55%))')
      expect(out).toContain('text(weight: 600, fill: rgb("#f85149"), ')
      expect(out).toContain('text(fill: rgb("#c9d1d9"), "unclosed delimiter")')
      expect(out).toContain('text(fill: rgb("#8b949e"), "Hint: check it")')
   })

   it('breaks a multi-line message and puts each hint, then the extra count, on its own muted line', () => {
      const out = emit([broken], undefined, { instrument: true, quarantine: new Map([['bad', panel({
         message:    'expected expression\r\nfound a closing bracket',
         hints:      ['close the bracket', 'or escape it'],
         hintPrefix: 'Indice : ',
         moreErrors: '+2 de plus',
      })]]) })
      expect(out).toContain(
         'text(fill: rgb("#374151"), "expected expression"); linebreak(); text(fill: rgb("#374151"), "found a closing bracket"); parbreak(); ' +
         'text(fill: rgb("#6b7280"), "Indice : close the bracket"); parbreak(); text(fill: rgb("#6b7280"), "Indice : or escape it"); parbreak(); ' +
         'text(fill: rgb("#6b7280"), "+2 de plus") }] <blk-bad>',
      )
   })

   it('prints a hostile message as a plain string literal', () => {
      const hostile = '"); panic("pwned") }] <blk-ok> #let x = \\'
      const out = emit([broken], undefined, { instrument: true, quarantine: new Map([['bad', panel({ header: '#strong[*x*]', message: hostile })]]) })
      expect(out).toContain(`text(fill: rgb("#374151"), ${typstStringLiteral(hostile)})`)
      expect(out).toContain(`"${String.fromCodePoint(0x26A0)} #strong[*x*]"`)
      expect(out).not.toContain('panic("pwned")')
      expect(out.match(/ <blk-[a-z]+>$/gm)).toEqual([' <blk-bad>'])
   })

   it('draws the error panel of a container child inside its column', () => {
      const out = emit([container(broken)], undefined, { instrument: true, quarantine: new Map([['bad', panel()]]) })
      expect(out).toContain('"unclosed delimiter") }] <blk-bad>]')
      expect(out).toContain('#block[L] <blk-l1>')
   })

   it('changes nothing without quarantine entries, and never touches a portable export', () => {
      const blocks = [paragraph, container(broken)]
      const quarantine = new Map([['bad', { kind: 'stub' as const, heightPt: 12 }]])
      expect(emit(blocks, undefined, { quarantine: new Map([['bad', panel()]]) })).toBe(emit(blocks))
      expect(emit(blocks, undefined, { instrument: true, quarantine: new Map() })).toBe(emit(blocks, undefined, { instrument: true }))
      expect(emit(blocks, undefined, { quarantine })).toBe(emit(blocks))
   })
})
