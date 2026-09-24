import { describe, it, expect } from 'vitest'

import { documentToTypst, emitTypstDocument, projectEmitOptions, type QuarantinedBlock, type QuarantineErrorPanel, type TypstEmitOptions } from './emitter'
import { mathFilePath, writeBlockNode, type BlockEmitContext } from './emitBlock'
import { resolveColors } from './documintStyle'
import { typstStringLiteral } from './inlineTypst'
import { SourceWriter } from './sourceWriter'
import { DARK_GRAPH_THEME } from '../graph'
import { buildFixtureDocument } from '../../test/fixtures'
import type { Block, DocMeta, Section } from '../../types'

// ###########
// # HELPERS #
// ###########

// A minimal doc wrapping the given blocks in one section, so a targeted case skips the full fixture.
function emit(blocks: Block[], meta?: DocMeta, options?: TypstEmitOptions): string {
   const sections: Section[] = [{ id: 's1', title: 'Section', collapsed: false, blocks }]
   return documentToTypst(meta ?? { title: 'Doc', fields: [] }, sections, options)
}

// One block's source on its own, standalone and light unless the context says otherwise.
function blockSource(block: Block, context: Partial<BlockEmitContext> = {}): string {
   const writer = new SourceWriter()
   writeBlockNode(writer, block, { colors: resolveColors('light'), layout: 'standalone', ...context })
   return writer.finish().main
}

const PNG_1X1 =
   'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

// ############
// # PREAMBLE #
// ############

describe('documentToTypst preamble', () => {
   it('sets the a4-portrait page with mm margins', () => {
      const out = emit([], undefined, { format: { kind: 'a4-portrait' } })
      expect(out).toContain('#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff")')
   })

   it('flips the page for a4-landscape', () => {
      expect(emit([], undefined, { format: { kind: 'a4-landscape' } })).toContain('flipped: true')
   })

   it('uses an auto page for the infinite canvas', () => {
      expect(emit([], undefined, { format: { kind: 'infinite' } })).toContain('#set page(width: auto, height: auto, margin: 2cm, fill: rgb("#ffffff")')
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

   it('numbers level-1 headings only, through the level-1 show rule', () => {
      const out = emit([])
      expect(out).toContain('#set heading(numbering: (..nums) => if nums.pos().len() == 1 { numbering("1.", ..nums) })')
      expect(out).toContain('[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]')
      expect(out.match(/counter\(heading\)\.display/g)).toHaveLength(1)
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

// ########
// # BODY #
// ########

describe('documentToTypst body', () => {
   it('emits the styled title and a section heading the numbering rule numbers', () => {
      const out = emit([], { title: 'Title Here', fields: [] })
      expect(out).toContain('#block(below: 0.6em)[#text(size: 1.9em, weight: 700, fill: rgb("#111827"), tracking: -0.02em)[Title Here]]')
      expect(out).toContain('\n= Section\n')
      expect(out).not.toContain('= 1.')
   })

   it('counts an untitled section so the next title keeps its number', () => {
      const out = documentToTypst({ title: 'T', fields: [] }, [
         { id: 'a', title: '', collapsed: false, blocks: [{ id: 'p', type: 'p', richText: [{ text: 'Intro' }] }] },
         { id: 'b', title: 'Second', collapsed: false, blocks: [] },
      ])
      expect(out).toContain('#counter(heading).step()\n\nIntro\n\n= Second')
   })

   it('escapes a title and a section title as text', () => {
      const out = documentToTypst({ title: '#1 *draft*', fields: [] }, [{ id: 's', title: '1. Intro // notes', collapsed: false, blocks: [] }])
      expect(out).toContain('[\\#1 \\*draft\\*]]')
      expect(out).toContain('= 1\\. Intro \\// notes')
   })

   it('places above-title fields before the title and below-title after, labels in strong', () => {
      const meta: DocMeta = {
         title: 'T',
         fields: [
            { id: 'a', label: 'Module', value: 'Testing', position: 'above', color: 'accent' },
            { id: 'b', label: 'Author', value: 'Jane', position: 'below' },
            { id: 'c', label: 'Hidden', value: 'value only', position: 'below', showLabel: false, color: '#123456' },
         ],
      }
      const out = emit([], meta)
      const aboveIndex = out.indexOf('#text(fill: accent)[#strong[Module:] Testing]')
      const titleIndex = out.indexOf('tracking: -0.02em)[T]]')
      const belowIndex = out.indexOf('#text(fill: gray)[#strong[Author:] Jane]')
      expect(aboveIndex).toBeGreaterThan(-1)
      expect(titleIndex).toBeGreaterThan(aboveIndex)
      expect(belowIndex).toBeGreaterThan(titleIndex)
      expect(out).toContain('#text(fill: rgb("#123456"))[value only]')
   })
})

// ##########
// # BLOCKS #
// ##########

describe('block emission', () => {
   it('writes marks as function calls, nested inside-out', () => {
      expect(blockSource({ id: '1', type: 'p', richText: [{ text: 'x', bold: true, italic: true }] })).toBe('#strong[#emph[x]]')
      expect(blockSource({ id: '2', type: 'p', richText: [{ text: 'y', underline: true, strikethrough: true }] })).toBe('#underline[#strike[y]]')
      expect(blockSource({ id: '3', type: 'p', richText: [{ text: 'c', color: '#ff0000' }] })).toBe('#text(fill: rgb("#ff0000"))[c]')
      expect(blockSource({ id: '4', type: 'p', richText: [{ text: 'h', highlight: '#ffff00' }] })).toBe('#highlight(fill: rgb("#ffff00"))[h]')
      expect(blockSource({ id: '5', type: 'p', richText: [{ text: 'l', link: 'https://example.com/p' }] })).toBe('#link("https://example.com/p")[l]')
   })

   it('writes nothing for an empty paragraph', () => {
      expect(blockSource({ id: '1', type: 'p', richText: [] })).toBe('')
      expect(blockSource({ id: '2', type: 'p' })).toBe('')
   })

   it('emits headings with a Typst label for a handle Typst can read, and drops any other', () => {
      expect(blockSource({ id: '1', type: 'h3', richText: [{ text: 'Head' }], handle: 'my-note' })).toBe('== Head <my-note>')
      expect(blockSource({ id: '2', type: 'h4', richText: [{ text: 'Sub' }] })).toBe('=== Sub')
      expect(blockSource({ id: '3', type: 'h3', richText: [{ text: 'Head' }], handle: 'not valid>' })).toBe('== Head')
   })

   it('emits a callout block with the theme fill and left stroke', () => {
      const out = blockSource({ id: '1', type: 'callout', style: 'warning', richText: [{ text: 'heads up' }] })
      expect(out).toContain('#block(fill: rgb("#fffbeb"), stroke: (left: 3pt + rgb("#d97706"))')
      expect(out).toContain('[heads up]')
   })

   it('lets a custom callout hex override the style with a tinted fill', () => {
      const out = blockSource({ id: '1', type: 'callout', style: 'info', calloutColor: '#abcdef', richText: [{ text: 'x' }] })
      expect(out).toContain('stroke: (left: 3pt + rgb("#abcdef"))')
      expect(out).toContain('color.mix((rgb("#abcdef"), 12%), (rgb("#ffffff"), 88%), space: rgb)')
   })

   it('uses the dark callout and rule colors under the dark theme', () => {
      const out = documentToTypst({ title: 'D', fields: [] }, [
         { id: 's', title: '', collapsed: false, blocks: [{ id: 'c', type: 'callout', style: 'info', richText: [{ text: 'note' }] }, { id: 'h', type: 'hr' }] },
      ], { docTheme: 'dark' })
      expect(out).toContain('#block(fill: rgb("#051d40"), stroke: (left: 3pt + rgb("#388bfd"))')
      expect(out).toContain('#line(length: 100%, stroke: 0.5pt + rgb("#30363d"))')
   })

   it('emits code with a lang tag, and none for untagged langs, its payload a string literal', () => {
      expect(blockSource({ id: '1', type: 'code', lang: 'js', code: 'a()' })).toBe('#raw(block: true, lang: "js", "a()")')
      expect(blockSource({ id: '2', type: 'code', lang: 'plain', code: 'hi' })).toBe('#raw(block: true, lang: none, "hi")')
      expect(blockSource({ id: '3', type: 'code', lang: 'windev', code: 'Trace()' })).toContain('lang: none')
      expect(blockSource({ id: '4', type: 'code', lang: 'plain', code: 'say "hi"\nbye' })).toBe('#raw(block: true, lang: none, "say \\"hi\\"\\nbye")')
   })

   it('emits an unordered list and a numbered enum', () => {
      const item = { id: 'i', richText: [{ text: 'one' }], children: [] }
      expect(blockSource({ id: '1', type: 'list', items: [item] })).toBe(`#list(marker: [${String.fromCodePoint(0x2022)}], [one])`)
      expect(blockSource({ id: '2', type: 'list', listMarker: 'decimal', items: [item] })).toBe('#enum(numbering: "1.", [one])')
      expect(blockSource({ id: '3', type: 'list', listMarker: 'lower-alpha', items: [item] })).toContain('#enum(numbering: "a.",')
      expect(blockSource({ id: '4', type: 'list', items: [] })).toBe('')
   })

   it('nests a sub-list inside its parent item cell', () => {
      const out = blockSource({
         id: '1', type: 'list',
         items: [{ id: 'p', richText: [{ text: 'parent' }], children: [{ id: 'c', richText: [{ text: 'child' }], children: [] }] }],
      })
      expect(out).toContain('[parent #list(marker:')
      expect(out).toContain('[child]')
   })

   it('emits checklist items with checked and unchecked boxes', () => {
      const out = blockSource({
         id: '1', type: 'checklist',
         items: [
            { id: 'a', richText: [{ text: 'done' }], checked: true, children: [] },
            { id: 'b', richText: [{ text: 'todo' }], checked: false, children: [] },
         ],
      })
      expect(out).toBe(`#list(marker: [], [${String.fromCodePoint(0x2611)} done], [${String.fromCodePoint(0x2610)} todo])`)
   })

   it('emits a table with a header row and body cells', () => {
      const out = blockSource({
         id: '1', type: 'table',
         richHeaders: [[{ text: 'A' }], [{ text: 'B' }]],
         richRows: [[[{ text: 'a1' }], [{ text: 'b1' }]]],
      })
      expect(out).toBe('#table(\n  columns: 2,\n  table.header([A], [B]),\n  [a1], [b1],\n)')
      expect(blockSource({ id: '2', type: 'table', richHeaders: [], richRows: [] })).toBe('')
   })

   it('recurses into a container grid with the ratio as column widths', () => {
      const out = blockSource({
         id: '1', type: 'container', ratio: 0.25,
         left:  [{ id: 'l', type: 'p', richText: [{ text: 'left side' }] }, { id: 'l2', type: 'p', richText: [{ text: 'more' }] }],
         right: [{ id: 'r', type: 'h4', richText: [{ text: 'right head' }] }],
      })
      expect(out).toBe('#grid(\n  columns: (25%, 75%),\n  column-gutter: 1em,\n  [left side\n\nmore],\n  [=== right head],\n)')
   })

   it('emits a placeholder for a LaTeX equation that preserves its source', () => {
      const out = blockSource({ id: '1', type: 'math', latex: '\\int_0^\\infty e^{-x^2}', typstMath: 'sqrt(pi)' })
      expect(out).toContain('// documinter: math block - not yet exported')
      expect(out).toContain('Math block - not yet exported')
      expect(out).toContain('#raw("\\\\int_0^\\\\infty e^{-x^2}")')
      expect(out).not.toContain('sqrt(pi)')
   })
})

// #################
// # TYPST EQUATIONS #
// #################

describe('Typst equations', () => {
   const equation: Block = { id: 'eq', type: 'math', mathLang: 'typst', typstMath: 'a_1^2 + sum_(i=1)^n x_i' }

   it('writes the equation verbatim inside a block in the standalone layout', () => {
      expect(blockSource(equation)).toBe('#block[$ a_1^2 + sum_(i=1)^n x_i $]')
      expect(blockSource({ ...equation, mathScale: 1.5 })).toBe('#block[#text(size: 1.5em)[$ a_1^2 + sum_(i=1)^n x_i $]]')
      expect(blockSource({ ...equation, mathScale: 1 })).toBe('#block[$ a_1^2 + sum_(i=1)^n x_i $]')
   })

   it('puts the equation in its own side file in the project layout', () => {
      const writer = new SourceWriter()
      writeBlockNode(writer, { ...equation, mathScale: 1.5 }, { colors: resolveColors('light'), layout: 'project' })
      const written = writer.finish()
      expect(written.main).toBe('#block(text(size: 1.5em, include "/math/eq.typ"))')
      expect(written.sideFiles).toEqual([{ path: '/math/eq.typ', text: '$ a_1^2 + sum_(i=1)^n x_i $' }])
      expect(written.sourceMap.nodes.map(span => [span.nodeId, span.file, span.contentStartLine])).toEqual([
         ['eq', '/main.typ', 1],
         ['eq', '/math/eq.typ', 1],
      ])
   })

   it('emits nothing for an empty or absent equation', () => {
      expect(blockSource({ id: '1', type: 'math', mathLang: 'typst', typstMath: '' })).toBe('')
      expect(blockSource({ id: '2', type: 'math', mathLang: 'typst', typstMath: '   ' })).toBe('')
      expect(blockSource({ id: '3', type: 'math', mathLang: 'typst' })).toBe('')
   })

   it('names a side file safely whatever the block id', () => {
      expect(mathFilePath('0b9f-uuid-like')).toBe('/math/0b9f-uuid-like.typ')
      expect(mathFilePath('a/../b')).toBe('/math/612f2e2e2f62.typ')
   })
})

// ##########
// # IMAGES #
// ##########

describe('figure blocks embed an SVG image', () => {
   it('renders a graph as an embedded SVG image', () => {
      const out = blockSource({ id: '1', type: 'graph', graph: { type: 'bar', data: { labels: ['A'], series: [{ name: 'S', values: [1] }] }, options: {} } })
      expect(out).toContain('#image(bytes(')
      expect(out).toContain('format: "svg"')
   })

   it('renders a diagram as an embedded SVG image', () => {
      expect(blockSource({ id: '2', type: 'diagram', diagram: { nodes: [], edges: [], options: {} } })).toContain('format: "svg"')
   })

   it('renders a plain raster image as an embedded SVG, aligned', () => {
      const out = blockSource({ id: '3', type: 'image', src: PNG_1X1, align: 'right' })
      expect(out).toContain('#image(bytes(')
      expect(out).toContain('#align(right)[')
   })

   it('maps an image display height to a Typst image height', () => {
      expect(blockSource({ id: '4', type: 'image', src: PNG_1X1, imageHeight: 200 })).toContain('height: 150pt')
   })

   it('renders a marked-up image as an embedded SVG', () => {
      expect(blockSource({ id: '5', type: 'image', imageMarkup: { width: 100, height: 60, elements: [] } })).toContain('format: "svg"')
   })

   it('bakes the dark graph theme when the context is dark', () => {
      const out = blockSource(
         { id: 'g', type: 'graph', graph: { type: 'bar', data: { labels: ['A'], series: [{ name: 'S', values: [1] }] }, options: {} } },
         { docTheme: 'dark' },
      )
      expect(out).toContain(DARK_GRAPH_THEME.palette[0])
   })

   it('degrades a payload-less figure block to nothing without throwing', () => {
      expect(blockSource({ id: '1', type: 'graph' })).toBe('')
      expect(blockSource({ id: '2', type: 'diagram' })).toBe('')
      expect(blockSource({ id: '3', type: 'image' })).toBe('')
   })

   it('retargets the baked system font stack to Inter so Typst resolves the text', () => {
      const out = blockSource({ id: 'g', type: 'graph', graph: { type: 'bar', data: { labels: ['A', 'B'], series: [{ name: 'S', values: [1, 2] }] }, options: {} } })
      expect(out).not.toContain('system-ui')
      expect(out).toContain('Inter, sans-serif')
   })
})

describe('plain raster images in each asset mode', () => {
   const RASTER = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg=='
   const ASSET_PATH = '/assets/0123456789abcdef0123456789abcdef.png'
   const resolveKnown = (dataUrl: string): string | null => (dataUrl === RASTER ? ASSET_PATH : null)
   const table = { assetMode: 'table' as const, assetPathFor: resolveKnown }
   const image = (fields: Partial<Block>): Block => ({ id: 'img', type: 'image', src: RASTER, ...fields })

   it('names the asset path in table mode, full width and centered by default', () => {
      expect(emit([image({})], undefined, table)).toContain(`\n#align(center)[#image("${ASSET_PATH}", width: 100%)]\n`)
   })

   it('keeps the width, height and alignment semantics of the inline embed', () => {
      expect(emit([image({ blockWidth: 74, align: 'left' })], undefined, table)).toContain(`#align(left)[#image("${ASSET_PATH}", width: 74%)]`)
      expect(emit([image({ imageHeight: 200, align: 'right' })], undefined, table)).toContain(`#align(right)[#image("${ASSET_PATH}", height: 150pt)]`)
      expect(emit([image({ blockWidth: 50, spaceAbove: 1 })], undefined, table))
         .toContain(`#block(width: 100%, above: 1em)[#align(center)[#image("${ASSET_PATH}", width: 50%)]]`)
   })

   it('keeps the bytes out of the source in table mode', () => {
      const out = emit([image({})], undefined, table)
      expect(out).not.toContain('base64')
      expect(out).not.toContain('format: "svg"')
   })

   it('embeds inline by default, byte-identical to an explicit inline mode that ignores the resolver', () => {
      const blocks = [image({ blockWidth: 60 }), image({ id: 'tall', imageHeight: 120 })]
      const byDefault = emit(blocks)
      expect(byDefault).toContain(RASTER)
      expect(emit(blocks, undefined, { assetMode: 'inline', assetPathFor: resolveKnown })).toBe(byDefault)
   })

   it('falls back to the inline embed for an image the resolver does not hold', () => {
      const unknown = [image({ src: 'data:image/png;base64,AAAA', align: 'right' })]
      expect(emit(unknown, undefined, table)).toBe(emit(unknown))
      expect(emit([image({})], undefined, { assetMode: 'table' })).toBe(emit([image({})]))
   })

   it('resolves an image inside a container column', () => {
      const container: Block = { id: 'box', type: 'container', left: [image({})], right: [] }
      expect(emit([container], undefined, table)).toContain(`#image("${ASSET_PATH}", width: 100%)`)
   })

   it('keeps image markup, graphs and diagrams as inline SVG in table mode', () => {
      const blocks: Block[] = [
         { id: 'marked', type: 'image', src: RASTER, imageMarkup: { width: 100, height: 60, elements: [] } },
         { id: 'g', type: 'graph', graph: { type: 'bar', data: { labels: ['A'], series: [{ name: 'S', values: [1] }] }, options: {} } },
         { id: 'd', type: 'diagram', diagram: { nodes: [], edges: [], options: {} } },
      ]
      const out = emit(blocks, undefined, { assetMode: 'table', assetPathFor: () => ASSET_PATH })
      expect(out).not.toContain(ASSET_PATH)
      expect(out.split('format: "svg"').length - 1).toBe(3)
   })
})

describe('block layout (width / align / spacing)', () => {
   it('wraps a non-figure block in a width block when width is under 100', () => {
      expect(blockSource({ id: '1', type: 'p', richText: [{ text: 'narrow' }], blockWidth: 60 })).toBe('#block(width: 60%)[narrow]')
   })

   it('adds no width wrapper at 100 or when width is absent', () => {
      expect(blockSource({ id: '1', type: 'p', richText: [{ text: 'full' }], blockWidth: 100 })).toBe('full')
      expect(blockSource({ id: '2', type: 'p', richText: [{ text: 'full' }] })).toBe('full')
   })

   it('aligns a non-figure block and wraps it in its spacing', () => {
      expect(blockSource({ id: '1', type: 'p', richText: [{ text: 'mid' }], align: 'center' })).toBe('#align(center)[mid]')
      expect(blockSource({ id: '2', type: 'p', richText: [{ text: 'x' }], spaceAbove: 1, spaceBelow: 0.5 })).toBe('#block(width: 100%, above: 1em, below: 0.5em)[x]')
   })

   it('nests width inside align inside spacing', () => {
      expect(blockSource({ id: '1', type: 'p', richText: [{ text: 'x' }], blockWidth: 50, align: 'right', spaceAbove: 2 }))
         .toBe('#block(width: 100%, above: 2em)[#align(right)[#block(width: 50%)[x]]]')
   })

   it('sizes and aligns a figure in its embed, not a block wrapper', () => {
      const image = blockSource({ id: '1', type: 'image', src: PNG_1X1, blockWidth: 74 })
      expect(image).toContain('width: 74%')
      expect(image).not.toContain('#block(width:')
      const graph = blockSource({
         id: '2', type: 'graph', align: 'left', blockWidth: 80,
         graph: { type: 'bar', data: { labels: ['A'], series: [{ name: 'S', values: [1] }] }, options: {} },
      })
      expect(graph).toContain('width: 80%')
      expect(graph).toContain('#align(left)[')
      expect(graph).not.toContain('#block(width:')
   })

   it('writes no layout wrapper around a block that emits nothing', () => {
      expect(blockSource({ id: '1', type: 'p', richText: [], blockWidth: 50, spaceAbove: 1 })).toBe('')
   })
})

// ###########
// # FIXTURE #
// ###########

describe('documentToTypst over the shared fixture', () => {
   const fixture = buildFixtureDocument()
   const out = documentToTypst(fixture.meta, fixture.sections)

   it('covers the in-scope block forms end to end', () => {
      expect(out).toContain('\n= Main Section\n')
      expect(out).toContain('== Heading three <heading-three>')
      expect(out).toContain('=== Heading four')
      expect(out).toContain('#raw(block: true, lang: "js", "console.log(\\"js\\")")')
      expect(out).toContain('#raw(block: true, lang: none, "Trace(\\"windev\\")")')
      expect(out).toContain('#table(')
      expect(out).toContain('#line(length: 100%, stroke: 0.5pt + rgb("#e5e7eb"))')
      expect(out).toContain('#grid(')
   })

   it('carries every callout style through', () => {
      for (const border of ['#2563eb', '#16a34a', '#d97706', '#e11d48']) expect(out).toContain(`rgb("${border}")`)
   })

   it('renders rich inline runs as function calls', () => {
      expect(out).toContain('plain #strong[bold] #emph[italic] #underline[underline] #strike[strike] #link("https://example.com/page")[link]')
      expect(out).toContain('#text(fill: rgb("#ff0000"))[colored]')
   })

   it('wraps no block for a click map', () => {
      expect(out).not.toContain('<blk-')
      expect(emitTypstDocument(fixture.meta, fixture.sections, { layout: 'project' }).main).not.toContain('<blk-')
   })
})

// ##############
// # QUARANTINE #
// ##############

describe('quarantine stand-ins', () => {
   const broken: Block = { id: 'bad', type: 'math', mathLang: 'typst', typstMath: 'x^(' }
   const good:   Block = { id: 'bad', type: 'math', mathLang: 'typst', typstMath: 'x^2' }
   const paragraph: Block = { id: 'ok', type: 'p', richText: [{ text: 'Fine' }] }
   const container = (child: Block): Block => ({
      id: 'box', type: 'container',
      left:  [{ id: 'l1', type: 'p', richText: [{ text: 'L' }] }],
      right: [child],
   })
   const quarantined = (standIn: QuarantinedBlock): ReadonlyMap<string, QuarantinedBlock> => new Map([['bad', standIn]])

   it('emits a stub as an empty block of the known height, anchored by its label', () => {
      const out = emit([paragraph, broken], undefined, { quarantine: quarantined({ kind: 'stub', heightPt: 31.256 }) })
      expect(out).toContain('\nFine\n\n#block(width: 100%, height: 31.26pt)[] <blk-bad>\n')
      expect(out).not.toContain('x^(')
   })

   it('falls back to a default stub height when none is known', () => {
      expect(emit([broken], undefined, { quarantine: quarantined({ kind: 'stub' }) })).toContain('#block(width: 100%, height: 2.5em)[] <blk-bad>')
   })

   it('emits the last good version of a block in place of the current one, with no label', () => {
      const out = emit([paragraph, broken], undefined, { quarantine: quarantined({ kind: 'lastGood', block: good }) })
      expect(out).toContain('#block[$ x^2 $]')
      expect(out).not.toContain('x^(')
      expect(out).not.toContain('<blk-')
   })

   it('stubs a container child inside its column', () => {
      const out = emit([container(broken)], undefined, { quarantine: quarantined({ kind: 'stub', heightPt: 12 }) })
      expect(out).toContain('[#block(width: 100%, height: 12pt)[] <blk-bad>]')
   })

   const panel = (overrides: Partial<QuarantineErrorPanel> = {}): QuarantinedBlock => ({
      kind: 'errorPanel', header: 'Math error - line 1', message: 'unclosed delimiter', hints: [], hintPrefix: 'Hint: ', moreErrors: null,
      ...overrides,
   })

   it('draws an error panel in the danger-callout colors, anchored by its label', () => {
      const out = emit([paragraph, broken], undefined, { quarantine: quarantined(panel()) })
      expect(out).toContain(
         '#block(width: 100%, fill: rgb("#fff1f2"), stroke: (left: 3pt + rgb("#e11d48"), rest: 0.75pt + rgb("#e11d48").transparentize(55%)), ' +
         'radius: 3pt, inset: (x: 10pt, y: 8pt))[#{ set text(size: 0.8em); set par(spacing: 0.45em); ' +
         `text(weight: 600, fill: rgb("#e11d48"), "${String.fromCodePoint(0x26A0)} Math error - line 1"); parbreak(); ` +
         'text(fill: rgb("#374151"), "unclosed delimiter") }] <blk-bad>',
      )
      expect(out).not.toContain('x^(')
   })

   it('uses the dark document colors in the dark theme', () => {
      const out = emit([broken], undefined, { docTheme: 'dark', quarantine: quarantined(panel({ hints: ['check it'] })) })
      expect(out).toContain('fill: rgb("#1f0a0a"), stroke: (left: 3pt + rgb("#f85149"), rest: 0.75pt + rgb("#f85149").transparentize(55%))')
      expect(out).toContain('text(fill: rgb("#c9d1d9"), "unclosed delimiter")')
      expect(out).toContain('text(fill: rgb("#8b949e"), "Hint: check it")')
   })

   it('breaks a multi-line message and puts each hint, then the extra count, on its own muted line', () => {
      const out = emit([broken], undefined, { quarantine: quarantined(panel({
         message:    'expected expression\r\nfound a closing bracket',
         hints:      ['close the bracket', 'or escape it'],
         hintPrefix: 'Indice : ',
         moreErrors: '+2 de plus',
      })) })
      expect(out).toContain(
         'text(fill: rgb("#374151"), "expected expression"); linebreak(); text(fill: rgb("#374151"), "found a closing bracket"); parbreak(); ' +
         'text(fill: rgb("#6b7280"), "Indice : close the bracket"); parbreak(); text(fill: rgb("#6b7280"), "Indice : or escape it"); parbreak(); ' +
         'text(fill: rgb("#6b7280"), "+2 de plus") }] <blk-bad>',
      )
   })

   it('prints a hostile message as a plain string literal', () => {
      const hostile = '"); panic("pwned") }] <blk-ok> #let x = \\'
      const out = emit([broken], undefined, { quarantine: quarantined(panel({ header: '#strong[*x*]', message: hostile })) })
      expect(out).toContain(`text(fill: rgb("#374151"), ${typstStringLiteral(hostile)})`)
      expect(out).toContain(`"${String.fromCodePoint(0x26A0)} #strong[*x*]"`)
      expect(out).not.toContain('panic("pwned")')
      expect(out.match(/ <blk-[a-z]+>$/gm)).toEqual([' <blk-bad>'])
   })

   it('records the anchor on the stand-in node', () => {
      const written = emitTypstDocument({ title: '', fields: [] }, [{ id: 's', title: 'S', collapsed: false, blocks: [container(broken)] }], {
         quarantine: quarantined({ kind: 'stub', heightPt: 12 }),
      })
      const stub = written.sourceMap.nodes.find(span => span.nodeId === 'bad')
      expect(stub?.anchor).toBe('blk-bad')
      expect(written.main.slice(stub?.start, stub?.end)).toBe('#block(width: 100%, height: 12pt)[] <blk-bad>')
   })

   it('changes nothing without quarantine entries', () => {
      const blocks = [paragraph, container(broken)]
      expect(emit(blocks, undefined, { quarantine: new Map() })).toBe(emit(blocks))
   })
})

// ###################
// # PREVIEW VS EXPORT #
// ###################

describe('preview and export sources', () => {
   const fixture = buildFixtureDocument()
   const withEquation: Section[] = [
      ...fixture.sections,
      { id: 'eq-section', title: 'Equations', collapsed: false, blocks: [
         { id: 'eq', type: 'math', mathLang: 'typst', typstMath: 'x^2' },
         { id: 'broken', type: 'math', mathLang: 'typst', typstMath: 'x^(' },
         { id: 'after', type: 'p', richText: [{ text: 'After' }] },
      ] },
   ]
   const base: TypstEmitOptions = { format: { kind: 'a4-portrait' }, docTheme: 'dark', docAccent: '#123456' }
   const assetPathFor = (): string | null => '/assets/0123456789abcdef0123456789abcdef.png'

   it('are the same files when nothing is quarantined', () => {
      const previewed = emitTypstDocument(fixture.meta, withEquation, projectEmitOptions(base, assetPathFor, new Map()))
      const exported  = emitTypstDocument(fixture.meta, withEquation, projectEmitOptions(base, assetPathFor))
      expect(previewed.main).toBe(exported.main)
      expect(previewed.sideFiles).toEqual(exported.sideFiles)
      expect(previewed.sideFiles.map(file => file.path)).toEqual(['/math/broken.typ', '/math/eq.typ'])
   })

   it('differ only inside a quarantined node', () => {
      const quarantine = new Map<string, QuarantinedBlock>([['broken', { kind: 'stub', heightPt: 20 }]])
      const previewed = emitTypstDocument(fixture.meta, withEquation, projectEmitOptions(base, assetPathFor, quarantine))
      const exported  = emitTypstDocument(fixture.meta, withEquation, projectEmitOptions(base, assetPathFor))
      const inPreview = previewed.sourceMap.nodes.find(span => span.nodeId === 'broken' && span.file === '/main.typ')
      const inExport  = exported.sourceMap.nodes.find(span => span.nodeId === 'broken' && span.file === '/main.typ')
      if (inPreview === undefined || inExport === undefined) throw new Error('the quarantined node is mapped in both')
      const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
      const decode = (data: Uint8Array): string => new TextDecoder().decode(data)
      expect(decode(bytes(previewed.main).slice(0, inPreview.start))).toBe(decode(bytes(exported.main).slice(0, inExport.start)))
      expect(decode(bytes(previewed.main).slice(inPreview.end))).toBe(decode(bytes(exported.main).slice(inExport.end)))
      expect(previewed.sideFiles.map(file => file.path)).toEqual(['/math/eq.typ'])
   })

   it('inline equations and assets in the standalone export, which is otherwise the same document', () => {
      const project    = emitTypstDocument(fixture.meta, withEquation, { ...base, layout: 'project' }).main
      const standalone = documentToTypst(fixture.meta, withEquation, base)
      expect(standalone).toContain('#block[$ x^2 $]')
      expect(standalone).not.toContain('include')
      expect(project.replace('#block(include "/math/eq.typ")', '#block[$ x^2 $]').replace('#block(include "/math/broken.typ")', '#block[$ x^( $]'))
         .toBe(standalone)
   })
})
