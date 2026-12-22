import { describe, it, expect } from 'vitest'

import { emitTypstDocument, projectEmitOptions, TYPST_DOCUMENT_LOOK, typstDocumentSource, type TypstEmitOptions, type TypstEnvelope } from './emitDocument'
import { DEFAULT_DOC_ACCENT } from '../documentTemplate'
import { mathFilePath, writeBlockNode, type BlockEmitContext, type QuarantinedNode, type QuarantineErrorPanel } from './emitBlock'
import { rawFilePath } from './emitNode'
import type { LeafBindings } from './model/leafBlock'
import { masterFilePath } from './emitPageSetup'
import { nodeTable } from './sourceMap'
import { TEMPLATE_FILE, TEMPLATE_IMPORT } from './templateModule'
import { typstExportHeader } from './exportHeader'
import { resolveColors } from './documintStyle'
import { typstStringLiteral } from './inlineTypst'
import { SourceWriter } from './sourceWriter'
import { DARK_GRAPH_THEME } from '../graph'
import { buildFixtureDocument } from '../../test/fixtures'
import { buildPressFixture } from './model/fixtures'
import { atomTable } from './atomBoxes'
import {
   documintSource, flowDocument, imageLeaf, leaf, promotedDocument, testAssetKey, testMaster, TEST_ENVELOPE,
} from './emitTestDocuments'
import type { Block, DocMeta } from '../../types'
import type { FlowNode, GridNode, PageMaster, PlacedNode, TrackSize, TypstDocument, TypstStyles } from './model/types'

// ###########
// # HELPERS #
// ###########

function emit(flow: FlowNode[], options: TypstEmitOptions = {}, envelope: Partial<TypstEnvelope> = {}, styles?: TypstStyles, masters?: PageMaster[]): string {
   return emitTypstDocument(flowDocument(flow, { styles, masters }), { ...TEST_ENVELOPE, ...envelope }, options).main
}

// One block's source on its own, standalone and light unless the context says otherwise.
function blockSource(block: Block, context: Partial<BlockEmitContext> = {}, bindings: LeafBindings = {}): string {
   const writer = new SourceWriter()
   writeBlockNode(writer, block, { colors: resolveColors('light'), layout: 'standalone', ...context }, undefined, undefined, bindings)
   return writer.finish().main
}

function text(id: string, value: string): FlowNode {
   return leaf(id, 'p', { richText: [{ text: value }] })
}

function title(value: string): FlowNode {
   return { kind: 'title', id: 't', richText: [{ text: value }] }
}

function grid(id: string, cells: FlowNode[][], extra: Partial<GridNode> = {}): GridNode {
   return {
      kind: 'grid', id, columns: cells.map(() => ({ kind: 'fr', value: 1 })),
      cells: cells.map((body, index) => ({ id: `${id}-cell-${index}`, body })),
      ...extra,
   }
}

const PNG_1X1 =
   'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const PLAIN: TypstStyles = { base: 'plain' }

// ############
// # PREAMBLE #
// ############

describe('preamble and page setup', () => {
   it('sets an A4 page from the first master, its margins in mm', () => {
      expect(emit([])).toContain('#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff")')
      const custom = emit([], {}, {}, undefined, [testMaster({ margins: { top: 10, right: 15, bottom: 25, left: 30 } })])
      expect(custom).toContain('(top: 10mm, right: 15mm, bottom: 25mm, left: 30mm)')
   })

   it('flips a landscape master and names the paper of every master', () => {
      expect(emit([], {}, {}, undefined, [testMaster({ landscape: true })])).toContain('flipped: true')
      expect(emit([], {}, {}, undefined, [testMaster({ paper: 'us-letter' })])).toContain('#set page(paper: "us-letter"')
   })

   it('binds the accent and the document title, and draws the Documint look', () => {
      const out = emit([], {}, { title: 'My Report', docAccent: '#123456' })
      expect(out.startsWith('#let accent = rgb("#123456")\n#let accent-bar = place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))\n')).toBe(true)
      expect(out).toContain('#set document(title: "My Report")')
      expect(out).toContain('#show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(')
      expect(out).toContain('stroke: (left: 3pt + accent, bottom: 0.5pt + rgb("#e5e7eb"))')
      expect(out).toContain('#upper(it.body)')
      expect(out).toContain(', background: accent-bar)')
   })

   it('imports the accent and the template helpers from their own file in the project layout', () => {
      const written = emitTypstDocument(flowDocument([]), { ...TEST_ENVELOPE, docAccent: '#123456' }, { layout: 'project' })
      expect(written.main.startsWith(`${TEMPLATE_IMPORT}\n#set text(`)).toBe(true)
      expect(written.sideFiles.find(file => file.path === TEMPLATE_FILE)?.text).toBe(
         '#let accent = rgb("#123456")\n#let accent-bar = place(top + left, rect(width: 100%, height: 3pt, fill: accent, stroke: none))\n',
      )
      expect(written.sourceMap.owners.filter(owned => owned.file === TEMPLATE_FILE).map(owned => owned.owner)).toEqual(['template'])
      const plain = emitTypstDocument(flowDocument([], { styles: PLAIN }), TEST_ENVELOPE, { layout: 'project' })
      expect(plain.sideFiles.find(file => file.path === TEMPLATE_FILE)?.text).toBe('#let accent = rgb("#2dcea8")\n')
   })

   it('opens the flow with page one\'s own content start, measured from the paper edge', () => {
      const master = testMaster({ margins: { top: 24, right: 18, bottom: 28, left: 18 }, firstContentTop: { unit: 'mm', value: 51 } })
      const written = emitTypstDocument(flowDocument([text('a', 'A')], { masters: [master] }), TEST_ENVELOPE)
      expect(written.main).toMatch(/\)\n#v\(51mm - 24mm\)\n\nA\n$/)
      const start = written.main.indexOf('#v(')
      expect(written.sourceMap.owners.some(owned => owned.owner === 'template' && owned.start <= start && owned.end > start)).toBe(true)
      expect(emit([text('a', 'A')])).toMatch(/\)\n\nA\n$/)
   })

   it('numbers level-1 headings only when the styles ask for it', () => {
      const numbered = emit([])
      expect(numbered).toContain('#set heading(numbering: (..nums) => if nums.pos().len() == 1 { numbering("1.", ..nums) })')
      expect(numbered.match(/counter\(heading\)\.display/g)).toHaveLength(1)
      expect(emit([], {}, {}, { base: 'documint' })).not.toContain('#set heading(numbering')
   })

   it('makes the outermost wrapper of a heading sticky on either base, and no other wrapper', () => {
      const wrapped = [leaf('a', 'h2', { richText: [{ text: 'A' }], spaceAbovePt: 11, blockWidth: 50 }), leaf('b', 'h4', { richText: [{ text: 'B' }], blockWidth: 50 })]
      const out = emit(wrapped)
      expect(out).toContain('#block(sticky: true, width: 100%, above: 11pt)[#block(width: 50%)[= A]]')
      expect(out).toContain('#block(sticky: true, width: 50%)[=== B]')
      expect(emit(wrapped, {}, {}, PLAIN)).toContain('#block(sticky: true, width: 50%)[=== B]')
      expect(emit([leaf('d', 'h2', { richText: [{ text: 'D' }] })])).not.toContain('sticky')
      expect(emit([leaf('c', 'p', { richText: [{ text: 'C' }], blockWidth: 50 })])).not.toContain('sticky')
   })

   it('keeps stock headings and no accent bar on the plain base, in the bundled face', () => {
      const out = emit([], {}, {}, PLAIN)
      expect(out).not.toContain('#show heading.where')
      expect(out).not.toContain('background:')
      expect(out).toContain('#set text(font: "Inter", fill: rgb("#374151"))')
   })

   it('applies the text styles and the dark theme', () => {
      const out = emit([], {}, { docTheme: 'dark' }, { base: 'plain', text: { font: 'JetBrains Mono', sizePt: 12, lang: 'fr' } })
      expect(out).toContain('#set text(font: "JetBrains Mono", fill: rgb("#c9d1d9"), size: 12pt, lang: "fr")')
      expect(out).toContain('fill: rgb("#161b22")')
   })

   it('prints a Typst document light, in the default accent, whatever theme and accent its tab carries', () => {
      const tab: Partial<TypstEnvelope> = { docTheme: 'dark', docAccent: '#ff8800' }
      const out = emit([], {}, { ...tab, ...TYPST_DOCUMENT_LOOK })
      expect(TYPST_DOCUMENT_LOOK).toEqual({ docTheme: 'light', docAccent: DEFAULT_DOC_ACCENT })
      expect(out.startsWith('#let accent = rgb("#2dcea8")\n')).toBe(true)
      expect(out).toContain('fill: rgb("#ffffff")')
      expect(out).not.toContain('#ff8800')
   })

   it('writes the raw preamble after the styles', () => {
      const document: TypstDocument = { ...flowDocument([]), preamble: '#let brand = "x"' }
      expect(emitTypstDocument(document, TEST_ENVELOPE).main).toContain('#show raw: set text(font: "JetBrains Mono")\n#let brand = "x"\n')
   })
})

// ###################
// # TITLE, HEADINGS #
// ###################

describe('title and headings', () => {
   it('prints the title node in the look of its base, and one hidden line of that look for an empty one', () => {
      expect(emit([title('Title Here')]))
         .toContain('#block(below: 0.6em)[#text(size: 1.9em, weight: 700, fill: rgb("#111827"), tracking: -0.02em)[Title Here]]')
      expect(emit([title('Plain')], {}, {}, PLAIN)).toContain('#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[Plain]]')
      const hidden = '#hide[#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[#block(width: 100%)[X]]]]'
      expect(emit([title('  ')], {}, {}, PLAIN)).toContain(hidden)
      expect(emit([{ kind: 'title', id: 't', richText: [] }], {}, {}, PLAIN)).toContain(hidden)
      expect(emit([{ kind: 'title', id: 't', richText: [] }], { layout: 'project' }, {}, PLAIN))
         .toContain('#hide[#block(below: 0.8em)[#text(size: 1.6em, weight: 700)[#block(width: 100%)[X#metadata(none)] <blk-t>]]]')
   })

   it('prints the marks of a rich title', () => {
      expect(emit([{ kind: 'title', id: 't', richText: [{ text: 'Rapport ' }, { text: 'annuel', italic: true }] }], {}, {}, PLAIN))
         .toContain('#text(size: 1.6em, weight: 700)[Rapport #emph[annuel]]]')
   })

   it('writes a level-1 heading leaf the numbering rule numbers, the number never baked in', () => {
      const out = emit([leaf('h', 'h2', { richText: [{ text: 'Section' }] })])
      expect(out).toContain('\n= Section\n')
      expect(out).not.toContain('= 1.')
   })

   it('escapes the title and heading text', () => {
      const out = emit([title('#1 *draft*'), leaf('h', 'h2', { richText: [{ text: '1. Intro // notes' }] })])
      expect(out).toContain('[\\#1 \\*draft\\*]]')
      expect(out).toContain('= 1\\. Intro \\// notes')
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

   it('writes one hidden line for an empty paragraph, under its anchor label in the project layout', () => {
      expect(blockSource({ id: '1', type: 'p', richText: [] })).toBe('#hide[#block(width: 100%)[X]]')
      expect(blockSource({ id: '2', type: 'p', richText: [{ text: '  ' }] })).toBe('#hide[#block(width: 100%)[X]]')
      expect(blockSource({ id: '3', type: 'p' }, { layout: 'project' })).toBe('#hide[#block(width: 100%)[X#metadata(none)] <blk-3>]')
   })

   it('writes an empty heading as an unnumbered heading kept out of the outline and the bookmarks', () => {
      expect(blockSource({ id: '1', type: 'h3', richText: [] }))
         .toBe('#hide[#heading(level: 2, outlined: false, bookmarked: false, numbering: none)[#block(width: 100%)[X]]]')
      expect(blockSource({ id: '2', type: 'h2', richText: [], handle: 'intro' }))
         .toBe('#hide[#heading(level: 1, outlined: false, bookmarked: false, numbering: none)[#block(width: 100%)[X]] <intro>]')
   })

   it('keeps a blank box for an empty equation, figure, table and code line', () => {
      expect(blockSource({ id: '1', type: 'code', code: '' })).toBe('#hide[#block(width: 100%)[#raw(block: true, lang: none, "X")]]')
      expect(blockSource({ id: '2', type: 'image', blockWidth: 40, align: 'right' }, { layout: 'project' }))
         .toBe('#align(right)[#block(width: 40%, height: 8em)[] <blk-2>]')
      expect(blockSource({ id: '3', type: 'math', mathLang: 'latex', latex: '' })).toBe('#block(width: 100%, height: 2.5em)[]')
   })

   it('emits headings with a Typst label for a handle Typst can read, and drops any other', () => {
      expect(blockSource({ id: '0', type: 'h2', richText: [{ text: 'Top' }], handle: 'top' })).toBe('= Top <top>')
      expect(blockSource({ id: '1', type: 'h3', richText: [{ text: 'Head' }], handle: 'my-note' })).toBe('== Head <my-note>')
      expect(blockSource({ id: '2', type: 'h4', richText: [{ text: 'Sub' }] })).toBe('=== Sub')
      expect(blockSource({ id: '3', type: 'h3', richText: [{ text: 'Head' }], handle: 'not valid>' })).toBe('== Head')
   })

   it('emits a callout block with the theme fill and left stroke, a custom hex tinting it', () => {
      const out = blockSource({ id: '1', type: 'callout', style: 'warning', richText: [{ text: 'heads up' }] })
      expect(out).toContain('#block(fill: rgb("#fffbeb"), stroke: (left: 3pt + rgb("#d97706"))')
      expect(out).toContain('[heads up]')
      const custom = blockSource({ id: '2', type: 'callout', style: 'info', calloutColor: '#abcdef', richText: [{ text: 'x' }] })
      expect(custom).toContain('color.mix((rgb("#abcdef"), 12%), (rgb("#ffffff"), 88%), space: rgb)')
   })

   it('uses the dark callout and rule colors under the dark theme', () => {
      const out = emit([leaf('c', 'callout', { style: 'info', richText: [{ text: 'note' }] }), leaf('h', 'hr')], {}, { docTheme: 'dark' })
      expect(out).toContain('#block(fill: rgb("#051d40"), stroke: (left: 3pt + rgb("#388bfd"))')
      expect(out).toContain('#line(length: 100%, stroke: 0.5pt + rgb("#30363d"))')
   })

   it('emits code with a lang tag, and none for untagged langs, its payload a string literal', () => {
      expect(blockSource({ id: '1', type: 'code', lang: 'js', code: 'a()' })).toBe('#raw(block: true, lang: "js", "a()")')
      expect(blockSource({ id: '2', type: 'code', lang: 'plain', code: 'hi' })).toBe('#raw(block: true, lang: none, "hi")')
      expect(blockSource({ id: '4', type: 'code', lang: 'plain', code: 'say "hi"\nbye' })).toBe('#raw(block: true, lang: none, "say \\"hi\\"\\nbye")')
   })

   it('emits lists, enums, nested lists and checklists', () => {
      const item = { id: 'i', richText: [{ text: 'one' }], children: [] }
      expect(blockSource({ id: '1', type: 'list', items: [item] })).toBe(`#list(marker: [${String.fromCodePoint(0x2022)}], [one])`)
      expect(blockSource({ id: '2', type: 'list', listMarker: 'decimal', items: [item] })).toBe('#enum(numbering: "1.", [one])')
      expect(blockSource({ id: '4', type: 'list', items: [] })).toBe(`#hide[#list(marker: [${String.fromCodePoint(0x2022)}], [#block(width: 100%)[X]])]`)
      expect(blockSource({ id: '4', type: 'checklist', items: [{ id: 'e', richText: [], children: [] }] }))
         .toBe(`#hide[#list(marker: [], [#block(width: 100%)[${String.fromCodePoint(0x2610)} X]])]`)
      const nested = blockSource({ id: '5', type: 'list', items: [{ id: 'p', richText: [{ text: 'parent' }], children: [{ id: 'c', richText: [{ text: 'child' }], children: [] }] }] })
      expect(nested).toContain('[parent #list(marker:')
      const checklist = blockSource({ id: '6', type: 'checklist', items: [
         { id: 'a', richText: [{ text: 'done' }], checked: true, children: [] },
         { id: 'b', richText: [{ text: 'todo' }], checked: false, children: [] },
      ] })
      expect(checklist).toBe(`#list(marker: [], [${String.fromCodePoint(0x2611)} done], [${String.fromCodePoint(0x2610)} todo])`)
   })

   it('emits a table with equal-share columns, a header row and body cells', () => {
      const out = blockSource({ id: '1', type: 'table', richHeaders: [[{ text: 'A' }], [{ text: 'B' }]], richRows: [[[{ text: 'a1' }], [{ text: 'b1' }]]] })
      expect(out).toBe('#table(\n  columns: (1fr, 1fr),\n  stroke: (rest: none, bottom: 0.5pt + table-rule),\n  table.header([A], [B], table.hline(stroke: 1pt + table-ink)),\n  [a1], [b1],\n)')
      const single = blockSource({ id: '3', type: 'table', richHeaders: [], richRows: [[[{ text: 'only' }]]] })
      expect(single).toBe('#table(\n  columns: (1fr,),\n  stroke: (rest: none, bottom: 0.5pt + table-rule),\n  [only],\n)')
   })

   it('writes a table\'s own column widths, and fits every fr column to its content inside a width-less placed item', () => {
      const block: Block = { id: '1', type: 'table', richHeaders: [[{ text: 'A' }], [{ text: 'B' }], [{ text: 'C' }]], richRows: [] }
      const columnWidths: TrackSize[] = [{ kind: 'auto' }, { kind: 'fr', value: 2 }, { kind: 'length', length: { unit: 'mm', value: 30 } }]
      const sized = new SourceWriter()
      writeBlockNode(sized, block, { colors: resolveColors('light'), layout: 'standalone' }, undefined, undefined, { columnWidths })
      expect(sized.finish().main).toContain('columns: (auto, 2fr, 30mm),')
      expect(blockSource(block, { fitsContent: true })).toContain('columns: (auto, auto, auto),')
   })

   it('fits a table to its content in a width-less placed item only', () => {
      const table = leaf('tbl', 'table', { richHeaders: [[{ text: 'A' }], [{ text: 'B' }]], richRows: [], columnWidths: [{ kind: 'fr', value: 1 }, { kind: 'percent', value: 40 }] })
      const at = { align: 'top-left', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 } } as const
      expect(emit([{ kind: 'placed', id: 'p', ...at, body: [table] }])).toContain('columns: (auto, 40%),')
      expect(emit([{ kind: 'placed', id: 'p', ...at, width: { unit: 'mm', value: 80 }, body: [table] }])).toContain('columns: (1fr, 40%),')
      expect(emit([{ kind: 'placed', id: 'p', ...at, body: [{ kind: 'placed', id: 'q', ...at, width: { unit: 'mm', value: 80 }, body: [table] }] }])).toContain('columns: (1fr, 40%),')
      expect(emit([grid('g', [[table], [text('x', 'X')]])])).toContain('columns: (1fr, 40%),')
      expect(emit([{ kind: 'columns', id: 'c', count: 2, body: [table] }])).toContain('columns: (1fr, 40%),')
      expect(blockSource({ id: '2', type: 'table', richHeaders: [], richRows: [] })).toBe('#block(width: 100%, height: 2.5em)[]')
   })

   it('emits a placeholder for a LaTeX equation that preserves its source', () => {
      const out = blockSource({ id: '1', type: 'math', latex: '\\int_0^\\infty e^{-x^2}', typstMath: 'sqrt(pi)' })
      expect(out).toContain('// LaTeX math, not exported: its source follows as raw text')
      expect(out).toContain('#raw("\\\\int_0^\\\\infty e^{-x^2}")')
      expect(out).not.toContain('sqrt(pi)')
   })
})

// ##########
// # QUOTES #
// ##########

describe('quotes', () => {
   const QUOTE_RULE = '#show quote.where(block: true): it => pad(x: 1.5em, { emph(it.body); let cited = type(it.attribution) == label; let source = if cited { cite(it.attribution, form: "prose") } else { it.attribution }; if source != none { context if cited or measure(source).width > 0pt { align(end, block(above: 0.4em, text(size: 0.85em, fill: rgb("#5b6b73"))[---~#source])) } } })'

   it('writes the stock call, the source as the attribution only when it prints something', () => {
      expect(blockSource({ id: '1', type: 'quote', richText: [{ text: 'Passage' }], richAttribution: [{ text: 'Author' }] }))
         .toBe('#quote(block: true, attribution: [Author])[Passage]')
      expect(blockSource({ id: '2', type: 'quote', richText: [{ text: 'Passage' }] })).toBe('#quote(block: true)[Passage]')
      expect(blockSource({ id: '3', type: 'quote', richText: [{ text: 'Passage' }], richAttribution: [{ text: '  ' }] })).toBe('#quote(block: true)[Passage]')
   })

   it('writes italic runs as emphasis and line breaks in both fields', () => {
      const out = blockSource({
         id: '1', type: 'quote',
         richText: [{ text: 'One ' }, { text: 'inner', italic: true }, { text: '\nTwo' }],
         richAttribution: [{ text: 'Author, ' }, { text: 'Work', italic: true }],
      })
      expect(out).toBe('#quote(block: true, attribution: [Author, #emph[Work]])[One #emph[inner] \\ Two]')
   })

   it('escapes hostile strings in the passage and the source as it does in a paragraph', () => {
      const hostile = '])[#panic("x") *bold* _i_ $x$ <l> @r \\ // c'
      const escaped = blockSource({ id: 'p', type: 'p', richText: [{ text: hostile }] })
      expect(escaped).toContain('\\#panic')
      expect(blockSource({ id: '1', type: 'quote', richText: [{ text: hostile }], richAttribution: [{ text: hostile }] }))
         .toBe(`#quote(block: true, attribution: [${escaped}])[${escaped}]`)
   })

   it('keeps one hidden line for a blank passage under a source, and one hidden quote line for an empty quote', () => {
      expect(blockSource({ id: '1', type: 'quote', richText: [], richAttribution: [{ text: 'Author' }] }))
         .toBe('#quote(block: true, attribution: [Author])[#hide[X]]')
      expect(blockSource({ id: '2', type: 'quote', richText: [] })).toBe('#hide[#quote(block: true)[#block(width: 100%)[X]]]')
      expect(blockSource({ id: '3', type: 'quote' }, { layout: 'project' })).toBe('#hide[#quote(block: true)[#block(width: 100%)[X#metadata(none)] <blk-3>]]')
   })

   it('maps the passage and the source to their own leaves, a chip in each an atom of its field', () => {
      const press = buildPressFixture()
      const chip = (path: string) => ({ text: '\uFFFC', field: path })
      const quote = leaf('q', 'quote', { richText: [{ text: 'Invoice ' }, chip('invoice.number')], richAttribution: [{ text: 'For ' }, chip('client.name')] })
      const written = emitTypstDocument({ ...press, flow: [quote] }, TEST_ENVELOPE)
      expect(written.main).toContain('#quote(block: true, attribution: [For #field("client.name")])[Invoice #field("invoice.number")]')
      const leaves = written.sourceMap.leaves.filter(mapped => mapped.nodeId === 'q')
      expect(leaves.map(mapped => [mapped.field.kind, mapped.modelText])).toEqual([['attribution', 'For \uFFFC'], ['body', 'Invoice \uFFFC']])
      const atoms = atomTable(written.sourceMap).filter(row => row.id.includes('q'))
      expect(atoms.map(row => written.main.slice(row.start, row.end))).toEqual(['#field("client.name")', '#field("invoice.number")'])
   })

   it('writes a source of chips alone as the attribution, the rule dropping the source line when it prints nothing', () => {
      const press = buildPressFixture()
      const chip = (path: string) => ({ text: '￼', field: path })
      const quote = leaf('q', 'quote', { richText: [{ text: 'Passage' }], richAttribution: [{ ...chip('client.missing'), italic: true }] })
      const written = emitTypstDocument({ ...press, flow: [quote] }, TEST_ENVELOPE)
      expect(written.main).toContain('#quote(block: true, attribution: [#emph[#field("client.missing")]])[Passage]')
      expect(written.main).toContain('context if cited or measure(source).width > 0pt {')
   })

   it('writes the quote rule once, in either base, only when the document holds a quote', () => {
      const quote = leaf('q', 'quote', { richText: [{ text: 'Passage' }] })
      expect(emit([text('a', 'A')])).not.toContain('#show quote')
      expect(emit([text('a', 'A')], {}, {}, PLAIN)).not.toContain('#show quote')
      for (const styles of [undefined, PLAIN]) {
         const out = emit([quote, grid('g', [[{ ...quote, id: 'q2' }]])], {}, {}, styles)
         expect(out.split(QUOTE_RULE)).toHaveLength(2)
         expect(out.indexOf(QUOTE_RULE)).toBeLessThan(out.indexOf('#set page('))
      }
   })

   it('mutes the source in the dark theme color under the dark theme', () => {
      const out = emit([leaf('q', 'quote', { richText: [{ text: 'Passage' }] })], {}, { docTheme: 'dark' })
      expect(out).toContain(QUOTE_RULE.replace('#5b6b73', '#8b949e'))
   })
})

// ###################
// # TYPST EQUATIONS #
// ###################

describe('Typst equations', () => {
   const equation: Block = { id: 'eq', type: 'math', mathLang: 'typst', typstMath: 'a_1^2 + sum_(i=1)^n x_i' }

   it('writes the equation verbatim inside a block in the standalone layout', () => {
      expect(blockSource(equation)).toBe('#block[$ a_1^2 + sum_(i=1)^n x_i $]')
      expect(blockSource({ ...equation, mathScale: 1.5 })).toBe('#block[#text(size: 1.5em)[$ a_1^2 + sum_(i=1)^n x_i $]]')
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

   it('keeps a blank box for an empty equation, and names side files safely', () => {
      expect(blockSource({ id: '1', type: 'math', mathLang: 'typst', typstMath: '   ' })).toBe('#block(width: 100%, height: 2.5em)[]')
      expect(mathFilePath('0b9f-uuid-like')).toBe('/math/0b9f-uuid-like.typ')
      expect(mathFilePath('a/../b')).toBe('/math/612f2e2e2f62.typ')
   })
})

// ###########
// # FIGURES #
// ###########

describe('figure leaves', () => {
   const bars = { type: 'bar' as const, data: { labels: ['A'], series: [{ name: 'S', values: [1] }] }, options: {} }

   it('embeds graphs, diagrams and marked-up images as SVG, in the dark theme when asked', () => {
      expect(blockSource({ id: '1', type: 'graph', graph: bars })).toContain('format: "svg"')
      expect(blockSource({ id: '2', type: 'diagram', diagram: { nodes: [], edges: [], options: {} } })).toContain('format: "svg"')
      expect(blockSource({ id: '5', type: 'image', imageMarkup: { width: 100, height: 60, elements: [] } })).toContain('format: "svg"')
      expect(blockSource({ id: 'g', type: 'graph', graph: bars }, { docTheme: 'dark' })).toContain(DARK_GRAPH_THEME.palette[0])
      expect(blockSource({ id: 'g', type: 'graph', graph: bars })).not.toContain('system-ui')
   })

   it('sizes a marked-up image by the display height the author set, else by its width, else to fill', () => {
      const markup = { width: 100, height: 60, elements: [] }
      const height = blockSource({ id: '1', type: 'image', imageHeight: 120, imageMarkup: markup })
      expect(height).toContain('height: 90pt')
      expect(height).not.toContain('width: 100%')
      expect(blockSource({ id: '2', type: 'image', imageHeight: 120, blockWidth: 50, imageMarkup: markup })).toContain('width: 50%')
      expect(blockSource({ id: '3', type: 'image', imageMarkup: markup })).toContain('width: 100%')
   })

   it('keeps a blank box for a payload-less figure', () => {
      expect(blockSource({ id: '1', type: 'graph' })).toBe('#align(center)[#block(width: 100%, height: 8em)[]]')
      expect(blockSource({ id: '3', type: 'image' })).toBe('#align(center)[#block(width: 100%, height: 8em)[]]')
   })

   it('reads an image leaf from the asset table, sized and aligned like before', () => {
      const out = emit([imageLeaf('img', PNG_1X1, { align: 'right', imageHeight: 200 })])
      expect(out).toContain('#align(right)[#image(bytes(')
      expect(out).toContain('height: 150pt')
   })

   it('names the asset path in table mode and keeps the bytes out of the source', () => {
      const path = `/assets/${testAssetKey(PNG_1X1)}.png`
      const out = emit([imageLeaf('img', PNG_1X1, { blockWidth: 74, align: 'left' })], { assetMode: 'table', assetPathFor: source => (source === PNG_1X1 ? path : null) })
      expect(out).toContain(`#align(left)[#image("${path}", width: 74%)]`)
      expect(out).not.toContain('base64')
   })

   it('prints a visible box for an image whose bytes are missing', () => {
      const orphan = leaf('lost', 'image', { asset: '0123456789abcdef0123456789abcdef' })
      const out = emit([orphan], {}, { missingImage: 'Image manquante' })
      expect(out).toContain('#block(width: 100%, stroke: 1pt + gray, inset: 6pt, radius: 3pt)[#text(fill: gray, "Image manquante")]')
   })
})

describe('image frames', () => {
   const path = `/assets/${testAssetKey(PNG_1X1)}.png`
   const table = { assetMode: 'table', assetPathFor: (source: string) => (source === PNG_1X1 ? path : null) } as const
   const at = { dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 } } as const
   const size = { width: { unit: 'mm', value: 60 }, height: { unit: 'mm', value: 15 } } as const
   const frame = (image: FlowNode, sides: Partial<PlacedNode> = size): FlowNode => ({ kind: 'placed', id: 'frame', ...at, ...sides, body: [image] })

   it('fills a frame of a set size by each fit, the frame clipping it, whatever the image own size and alignment', () => {
      const own = { blockWidth: 40, align: 'right', imageHeight: 90, spaceAbovePt: 11 } as const
      expect(emit([frame(imageLeaf('img', PNG_1X1, own))], table))
         .toContain(`#flow-item-marker(left, dx: 0mm, dy: 0mm)[#box[#box(width: 60mm, height: 15mm, clip: true)[#image("${path}", width: 100%, height: 100%, fit: "cover")]]]`)
      expect(emit([frame(imageLeaf('img', PNG_1X1, { ...own, fit: 'contain' }))], table))
         .toContain(`#box(width: 60mm, height: 15mm, clip: true)[#image("${path}", width: 100%, height: 100%, fit: "contain")]`)
      expect(emit([frame(imageLeaf('img', PNG_1X1, { fit: 'stretch' }))], table))
         .toContain(`#box(width: 60mm, height: 15mm, clip: true)[#image("${path}", width: 100%, height: 100%, fit: "stretch")]`)
   })

   it('writes a frame that follows its image as before, fills a frame with a height alone, and an image outside a frame as before', () => {
      expect(emit([frame(imageLeaf('img', PNG_1X1, { fit: 'contain' }), { width: size.width })], table))
         .toContain(`#box(width: 60mm)[#align(center)[#image("${path}", width: 100%)]]`)
      expect(emit([frame(imageLeaf('img', PNG_1X1), { height: size.height })], table))
         .toContain(`#box(height: 15mm)[#image("${path}", height: 100%)]`)
      expect(emit([imageLeaf('img', PNG_1X1, { blockWidth: 74, align: 'left', fit: 'stretch' })], table)).toContain(`#align(left)[#image("${path}", width: 74%)]`)
      const shared: FlowNode = { kind: 'placed', id: 'frame', ...at, ...size, body: [imageLeaf('img', PNG_1X1, { blockWidth: 50 }), text('t', 'T')] }
      expect(emit([shared], table)).toContain(`#box(width: 60mm, height: 15mm)[#align(center)[#image("${path}", width: 50%)]`)
   })

   it('keeps a blank box under its anchor for an image with no file: the frame, or the fallback shape inside its padding', () => {
      const written = (sides: Partial<PlacedNode>): string =>
         emitTypstDocument(flowDocument([frame(leaf('img', 'image'), sides)]), TEST_ENVELOPE, { layout: 'project' }).main
      expect(written(size)).toContain('#box(width: 60mm, height: 15mm, clip: true)[#block(width: 100%, height: 100%)[] <blk-img>]')
      expect(written({ width: size.width, frame: { inset: { unit: 'mm', value: 2 } } }))
         .toContain('#box(width: 60mm, inset: 2mm)[#block(width: 100%, height: (60mm - 2 * 2mm) * 0.625)[] <blk-img>]')
      expect(written({ height: size.height })).toContain('#box(height: 15mm)[#block(width: 15mm * 1.6, height: 100%)[] <blk-img>]')
   })

   it('places an image frame\'s picture by its fit alone, whatever content alignment the frame carries', () => {
      const aligned = { ...size, contentAlign: { horizontal: 'right', vertical: 'bottom' } } as const
      expect(emit([frame(imageLeaf('img', PNG_1X1, { fit: 'contain' }), aligned)], table))
         .toContain(`#box(width: 60mm, height: 15mm, clip: true)[#image("${path}", width: 100%, height: 100%, fit: "contain")]`)
      expect(emit([frame(imageLeaf('img', PNG_1X1), aligned)], table)).not.toContain('#align(right')
   })
})

describe('content alignment in a placed frame', () => {
   const at = { dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 } } as const
   const wide = { width: { unit: 'mm', value: 60 } } as const
   const sized = { width: { unit: 'mm', value: 60 }, height: { unit: 'mm', value: 15 } } as const

   it('aligns a flow item\'s content inside its frame through its marker, down only in a frame with a height', () => {
      const item = (extra: Partial<PlacedNode>): FlowNode => ({ kind: 'placed', id: 'box', ...at, body: [text('x', 'X')], ...extra })
      expect(emit([item({ ...sized, contentAlign: { horizontal: 'right', vertical: 'bottom' } }), text('a', 'A')]))
         .toContain('#flow-item-marker(left, dx: 0mm, dy: 0mm)[#box[#box(width: 60mm, height: 15mm)[#align(right + bottom)[X]]]]')
      expect(emit([item({ ...sized, contentAlign: { horizontal: 'left', vertical: 'horizon' } }), text('a', 'A')]))
         .toContain('[#box(width: 60mm, height: 15mm)[#align(horizon)[X]]]')
      expect(emit([item({ ...wide, contentAlign: { horizontal: 'center', vertical: 'bottom' } }), text('a', 'A')]))
         .toContain('[#box(width: 60mm)[#align(center)[X]]]')
      expect(emit([item({ contentAlign: { horizontal: 'right', vertical: 'top' } }), text('a', 'A')]))
         .toContain('#flow-item-marker(left, dx: 0mm, dy: 0mm)[#box[#align(right)[X]]]')
      expect(emit([item({ ...wide, contentAlign: { horizontal: 'left', vertical: 'bottom' } }), text('a', 'A')]))
         .toContain('#flow-item-marker(left, dx: 0mm, dy: 0mm)[#box[#box(width: 60mm)[X]]]')
   })

   it('leaves a paragraph with an alignment of its own where it is, and the defaults written as nothing', () => {
      const body = [leaf('own', 'p', { align: 'left', richText: [{ text: 'Own' }] }), text('free', 'Free')]
      expect(emit([{ kind: 'placed', id: 'box', ...at, ...sized, contentAlign: { horizontal: 'right', vertical: 'bottom' }, body }, text('a', 'A')]))
         .toContain('[#box(width: 60mm, height: 15mm)[#align(right + bottom)[#align(left)[Own]\n\nFree]]]')
      expect(emit([{ kind: 'placed', id: 'box', ...at, ...sized, contentAlign: { horizontal: 'left', vertical: 'top' }, body: [text('x', 'X')] }, text('a', 'A')]))
         .toContain('#flow-item-marker(left, dx: 0mm, dy: 0mm)[#box[#box(width: 60mm, height: 15mm)[X]]]')
   })

   it('aligns a page item\'s page number to the right of its frame', () => {
      const corner = testMaster({ items: [{
         kind: 'placed', id: 'corner', align: 'bottom-right', dx: { unit: 'mm', value: -18 }, dy: { unit: 'mm', value: -12 }, ...wide,
         contentAlign: { horizontal: 'right', vertical: 'top' }, body: [{ kind: 'pageNumber', id: 'n', style: 'page' }],
      }] })
      expect(emit([], {}, {}, PLAIN, [corner])).toContain(
         ', foreground: [#place(bottom + right, dx: -18mm, dy: -12mm)[#box[#box(width: 60mm)[#align(right)[#context { "Page " + str(counter(page).get().first()) }]]]]])',
      )
   })

   it('aligns a flow item nested in a placed body, in its in-flow form', () => {
      const inner: FlowNode = { kind: 'placed', id: 'inner', dx: { unit: 'mm', value: 1 }, dy: { unit: 'mm', value: 0 }, contentAlign: { horizontal: 'center', vertical: 'top' }, body: [text('i', 'I')] }
      const out = emit([{ kind: 'placed', id: 'outer', ...at, ...wide, contentAlign: { horizontal: 'right', vertical: 'top' }, body: [inner, text('o', 'O')] }, text('a', 'A')])
      expect(out).toContain('#flow-item-marker(left, dx: 0mm, dy: 0mm)[#box[#box(width: 60mm)[#align(right)['
         + '#block(sticky: true, below: 0pt, width: 100%)[#place(left, dx: 1mm, dy: 0mm)[#box[#align(center)[I]]]]\n\nO]]]]')
   })

   it('aligns inside a shrinking frame, a turned frame, and a frame with padding and a background', () => {
      const slot: FlowNode = { kind: 'block', id: 'address', type: 'p', richText: [{ text: 'Claire' }], slot: { label: 'Address', placeholder: '', overflow: 'shrink' } }
      const window = testMaster({ items: [{
         kind: 'placed', id: 'window', align: 'top-left', dx: { unit: 'mm', value: 110 }, dy: { unit: 'mm', value: 45 }, ...sized,
         frame: { inset: { unit: 'mm', value: 1 } }, contentAlign: { horizontal: 'right', vertical: 'horizon' }, body: [slot],
      }] })
      expect(emit([], {}, {}, PLAIN, [window])).toContain('#box[#shrink-fit(60mm, 15mm, inset: 1mm)[#align(right + horizon)[Claire]]]')
      expect(emit([{ kind: 'placed', id: 'stamp', ...at, ...sized, rotation: -10, contentAlign: { horizontal: 'center', vertical: 'horizon' }, body: [text('p', 'PAID')] }, text('a', 'A')]))
         .toContain('[#box[#rotate(-10deg, reflow: false)[#box(width: 60mm, height: 15mm)[#align(center + horizon)[PAID]]]]]')
      expect(emit([{ kind: 'placed', id: 'note', ...at, ...sized, frame: { fill: '#fde8e6', inset: { unit: 'mm', value: 2 } }, contentAlign: { horizontal: 'right', vertical: 'bottom' }, body: [text('n', 'Note')] }, text('a', 'A')]))
         .toContain('[#box(width: 60mm, height: 15mm, fill: rgb("#fde8e6"), inset: 2mm)[#align(right + bottom)[Note]]]')
   })
})

describe('leaf layout (width / align / spacing)', () => {
   it('wraps, aligns and spaces a non-figure leaf, nesting width inside align inside spacing', () => {
      expect(blockSource({ id: '1', type: 'p', richText: [{ text: 'narrow' }], blockWidth: 60 })).toBe('#block(width: 60%)[narrow]')
      expect(blockSource({ id: '2', type: 'p', richText: [{ text: 'full' }], blockWidth: 100 })).toBe('full')
      expect(blockSource({ id: '3', type: 'p', richText: [{ text: 'x' }], blockWidth: 50, align: 'right' }, {}, { spaceAbovePt: 22 }))
         .toBe('#block(width: 100%, above: 22pt)[#align(right)[#block(width: 50%)[x]]]')
      expect(blockSource({ id: '4', type: 'p', richText: [], blockWidth: 50 }, {}, { spaceAbovePt: 11 }))
         .toBe('#block(width: 100%, above: 11pt)[#block(width: 50%)[#hide[#block(width: 100%)[X]]]]')
   })

   it('writes a typed point value as typed', () => {
      expect(emit([leaf('a', 'p', { richText: [{ text: 'x' }], spaceAbovePt: 7.35, spaceBelowPt: 0 })]))
         .toContain('#block(width: 100%, above: 7.35pt, below: 0pt)[x]')
   })

   it('justifies a text block, its last line on the left, and no other block', () => {
      expect(emit([leaf('a', 'p', { richText: [{ text: 'x' }], align: 'justify' })])).toContain('#align(left)[#set par(justify: true)\nx]')
      expect(emit([leaf('a', 'code', { code: 'y', align: 'justify' })])).not.toContain('justify')
   })

   it('turns justification off for an own side only under a preamble that can justify', () => {
      const flow = [leaf('a', 'p', { richText: [{ text: 'x' }], align: 'left' }), leaf('b', 'p', { richText: [{ text: 'z' }] })]
      expect(emit(flow)).toContain('#align(left)[x]')
      const justified = emitTypstDocument({ ...flowDocument(flow), preamble: '#set par(justify: true)' }, TEST_ENVELOPE).main
      expect(justified).toContain('#align(left)[#set par(justify: false)\nx]')
      expect(justified.match(/justify: false/g)).toHaveLength(1)
   })
})

// #####################
// # STRUCTURED NODES #
// #####################

describe('structured nodes', () => {
   it('writes a grid with its tracks, gutter and one content block per cell', () => {
      const out = emit([{
         kind: 'grid', id: 'g', columns: [{ kind: 'percent', value: 25 }, { kind: 'percent', value: 75 }], columnGap: { unit: 'em', value: 1 },
         cells: [
            { id: 'left', body: [text('l', 'left side'), text('l2', 'more')] },
            { id: 'right', body: [leaf('r', 'h4', { richText: [{ text: 'right head' }] })] },
         ],
      }])
      expect(out).toContain('#grid(\n  columns: (25%, 75%),\n  column-gutter: 1em,\n  [left side\n\nmore],\n  [=== right head],\n)')
   })

   it('writes cell spans, fills, alignment, rows and an empty cell, which keeps a hidden line', () => {
      const out = emit([{
         kind: 'grid', id: 'g', columns: [{ kind: 'auto' }, { kind: 'length', length: { unit: 'mm', value: 30 } }], rows: [{ kind: 'fr', value: 1 }],
         rowGap: { unit: 'pt', value: 4 },
         cells: [{ id: 'c1', body: [text('a', 'A')], colSpan: 2, fill: '#eeeeee', align: 'center' }, { id: 'c2', body: [] }],
      }])
      expect(out).toContain('columns: (auto, 30mm),\n  rows: (1fr,),\n  row-gutter: 4pt')
      expect(out).toContain('grid.cell(colspan: 2, fill: rgb("#eeeeee"), align: center)[A]')
      // In an `auto` column the blank line keeps to its glyph; a full-width one would take the grid's free width.
      expect(out).toContain(',\n  [#hide[#block[X]]],\n)')
      const fixed = emit([{ kind: 'grid', id: 'g', columns: [{ kind: 'auto' }, { kind: 'length', length: { unit: 'mm', value: 30 } }], cells: [{ id: 'c1', body: [text('a', 'A')] }, { id: 'c2', body: [] }] }])
      expect(fixed).toContain('  [A],\n  [#hide[#block(width: 100%)[X]]],\n)')
   })

   it('sits the cells of a taller row at the grid\'s vertical alignment, a cell\'s own alignment keeping it', () => {
      const out = emit([grid('g', [[text('a', 'A')], [text('b', 'B')]], { verticalAlign: 'bottom' })])
      expect(out).toContain('#grid(\n  columns: (1fr, 1fr),\n  align: bottom,\n  [A],\n  [B],\n)')
      const aligned = grid('g', [[text('a', 'A')]], { verticalAlign: 'horizon' })
      const withCell: GridNode = { ...aligned, cells: [{ ...aligned.cells[0], align: 'right' }] }
      expect(emit([withCell])).toContain('grid.cell(align: right + horizon)[A]')
   })

   it('writes a cell\'s own Align content over its row\'s, and nothing for the left and a vertical it follows', () => {
      const cellWith = (extra: Partial<GridNode['cells'][number]>, row?: GridNode['verticalAlign']): string => {
         const base = grid('g', [[text('a', 'A')], [{ kind: 'pageNumber', id: 'n', style: 'pageOf' }]], row === undefined ? {} : { verticalAlign: row })
         return emit([{ ...base, cells: [base.cells[0], { ...base.cells[1], ...extra }] }])
      }
      expect(cellWith({})).toContain('  [A],\n  [#context {')
      expect(cellWith({ verticalAlign: 'top' })).toContain('  [A],\n  [#context {')
      expect(cellWith({ align: 'right' })).toContain('  grid.cell(align: right)[#context {')
      expect(cellWith({ verticalAlign: 'bottom' })).toContain('  grid.cell(align: bottom)[#context {')
      expect(cellWith({ align: 'center', verticalAlign: 'bottom' })).toContain('  grid.cell(align: center + bottom)[#context {')
      expect(cellWith({ verticalAlign: 'top' }, 'horizon')).toContain('  grid.cell(align: top)[#context {')
      expect(cellWith({ align: 'right' }, 'bottom')).toContain('  grid.cell(align: right + bottom)[#context {')
   })

   it('maps a leaf inside a grid cell to its own node, under the grid', () => {
      const written = emitTypstDocument(flowDocument([grid('g', [[text('inner', 'Inner')], [text('other', 'Other')]])]), TEST_ENVELOPE)
      const gridIndex = written.sourceMap.nodes.findIndex(span => span.nodeId === 'g')
      const inner = written.sourceMap.nodes.find(span => span.nodeId === 'inner')
      expect(inner?.parent).toBe(gridIndex)
      expect(written.main.slice(inner?.start, inner?.end)).toBe('Inner')
   })

   it('writes columns and placed nodes around their bodies', () => {
      expect(emit([{ kind: 'columns', id: 'c', count: 2, gutter: { unit: 'em', value: 1 }, body: [text('a', 'A'), text('b', 'B')] }]))
         .toContain('#columns(2, gutter: 1em)[A\n\nB]')
      expect(emit([{ kind: 'placed', id: 'p', align: 'top-left', dx: { unit: 'mm', value: 5 }, dy: { unit: 'pt', value: 3 }, body: [text('x', 'Anchored')] }]))
         .toContain('#place(top + left, dx: 5mm, dy: 3pt)[#box[Anchored]]')
      expect(emit([{
         kind: 'placed', id: 'p', align: 'bottom-right', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 },
         width: { unit: 'mm', value: 40 }, height: { unit: 'mm', value: 10 }, clip: true, rotation: 15, body: [text('x', 'X')],
      }])).toContain('#place(bottom + right, dx: 0mm, dy: 0mm)[#box[#rotate(15deg, reflow: false)[#box(width: 40mm, height: 10mm, clip: true)[X]]]]')
   })

   it('places a flow item on its anchor\'s side, at the flow position', () => {
      const item = (id: string): FlowNode => ({ kind: 'placed', id, dx: { unit: 'mm', value: 2 }, dy: { unit: 'mm', value: 1 }, body: [text(`${id}-text`, id)] })
      const out = emit([
         item('left'), text('plain', 'Plain'),
         item('right'), { kind: 'block', id: 'totals', type: 'p', align: 'right', richText: [{ text: 'Totals' }] },
         item('loose'),
      ])
      expect(out).toContain('\n#flow-item-marker(left, dx: 2mm, dy: 1mm)[#box[left]]\n\nPlain\n')
      expect(out).toContain('\n#flow-item-marker(right, dx: 2mm, dy: 1mm)[#box[right]]\n\n#align(right)[Totals]\n')
      expect(out).toContain('\n#flow-item-marker(left, dx: 2mm, dy: 1mm)[#box[loose]]\n')
   })

   it('writes a flow item behind the text through its marker\'s layer', () => {
      const out = emit([{ kind: 'placed', id: 'mark', layer: 'background', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [text('m', 'M')] }, text('a', 'A')])
      expect(out).toContain('\n#flow-item-marker(left, dx: 0mm, dy: 0mm, layer: "behind")[#box[M]]\n')
   })

   it('places a flow item inside a placed body or a page template in the flow, as wide as its container', () => {
      const at = { dx: { unit: 'mm', value: 1 }, dy: { unit: 'mm', value: 0 } } as const
      const inner: FlowNode = { kind: 'placed', id: 'inner', ...at, body: [text('i', 'I')] }
      const out = emit([{ kind: 'placed', id: 'outer', ...at, body: [inner, text('o', 'O')] }, text('a', 'A')])
      expect(out).toContain('#flow-item-marker(left, dx: 1mm, dy: 0mm)[#box[#block(sticky: true, below: 0pt, width: 100%)[#place(left, dx: 1mm, dy: 0mm)[#box[I]]]\n\nO]]')
      const header = emit([text('a', 'A')], {}, {}, undefined, [testMaster({ header: [{ ...inner, id: 'in-header' }, text('h', 'H')] })])
      expect(header).toContain('#block(sticky: true, below: 0pt, width: 100%)[#place(left, dx: 1mm, dy: 0mm)[#box[I]]]\n\nH')
      expect(header).not.toContain('flow-item')
   })

   it('ends every page rule with the flow items of its page, behind the text and in front of it, in a document holding one', () => {
      const logo: FlowNode = { kind: 'placed', id: 'logo', align: 'top-left', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [text('l', 'LOGO')] }
      const wide = testMaster({ id: 'wide', paper: 'a5', landscape: true, items: [logo] })
      const flow: FlowNode[] = [
         { kind: 'placed', id: 'stamp', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [text('s', 'S')] },
         text('a', 'A'), { kind: 'break', id: 'switch', break: 'page', master: 'wide' }, text('b', 'B'),
      ]
      const out = emit(flow, {}, {}, PLAIN, [testMaster(), wide])
      const rules = out.split('\n').filter(line => line.startsWith('#set page('))
      expect(rules).toHaveLength(2)
      expect(rules[0]).toMatch(/, background: flow-items\("behind"\), foreground: flow-items\("front"\)\)$/)
      expect(rules[1]).toMatch(/, background: flow-items\("behind"\), foreground: \{ \[#place\(top \+ left, .*LOGO.*\]; flow-items\("front"\) \}\)$/)
      expect(out).toContain('\n#let flow-items(layer) = context {\n')
      const plain = emit(flow.slice(1), {}, {}, PLAIN, [testMaster(), wide])
      expect(plain).not.toContain('flow-item')
   })

   it('labels a placed item\'s outer box in the preview only, its node measuring the frame when it has a height', () => {
      const at = { dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 } } as const
      const items: FlowNode[] = [
         { kind: 'placed', id: 'loose', ...at, body: [text('a', 'A')] },
         { kind: 'placed', id: 'sized', ...at, width: { unit: 'mm', value: 40 }, height: { unit: 'mm', value: 10 }, body: [text('b', 'B')] },
         text('anchor', 'Anchor'),
      ]
      const written = emitTypstDocument(flowDocument(items), TEST_ENVELOPE, { layout: 'project' })
      expect(written.main).toContain('#flow-item-marker(left, dx: 0mm, dy: 0mm)[#box[A] <place-loose>]')
      expect(written.main).toContain('[#box[#box(width: 40mm, height: 10mm)[B]] <place-sized>]\n')
      const rows = nodeTable(written.sourceMap).filter(row => row.id === 'loose' || row.id === 'sized')
      expect(rows.map(({ id, anchor, measuresOverflow }) => ({ id, anchor, measuresOverflow }))).toEqual([
         { id: 'loose', anchor: 'place-loose', measuresOverflow: undefined },
         { id: 'sized', anchor: 'place-sized', measuresOverflow: true },
      ])
      expect(emit(items)).not.toContain('<place-')
   })

   it('styles the frame of a placed item, turned with it', () => {
      const out = emit([{
         kind: 'placed', id: 'stamp', dx: { unit: 'mm', value: 20 }, dy: { unit: 'mm', value: 4 }, rotation: -10,
         width: { unit: 'mm', value: 44 }, height: { unit: 'mm', value: 20 },
         frame: { stroke: { widthPt: 2, color: '#c0392b' }, radius: { unit: 'mm', value: 3 }, fill: '#fde8e6', inset: { unit: 'mm', value: 2 } },
         body: [text('paid', 'PAID')],
      }, text('totals', 'Totals')])
      expect(out).toContain('#flow-item-marker(left, dx: 20mm, dy: 4mm)[#box[#rotate(-10deg, reflow: false)['
         + '#box(width: 44mm, height: 20mm, stroke: 2pt + rgb("#c0392b"), radius: 3mm, fill: rgb("#fde8e6"), inset: 2mm)[PAID]]]]\n')
   })

   it('fits a slot\'s frame by its overflow rule once the frame has a height', () => {
      const slot = (overflow?: 'shrink' | 'clip' | 'warn'): FlowNode => ({
         kind: 'block', id: 'address', type: 'p', richText: [{ text: 'Claire' }], slot: { label: 'Address', placeholder: '', ...overflow === undefined ? {} : { overflow } },
      })
      const window = (body: FlowNode[], size: Partial<PlacedNode> = { width: { unit: 'mm', value: 85 }, height: { unit: 'mm', value: 22 } }): PageMaster => testMaster({
         items: [{ kind: 'placed', id: 'window', align: 'top-left', dx: { unit: 'mm', value: 110 }, dy: { unit: 'mm', value: 45 }, frame: { inset: { unit: 'mm', value: 1 } }, body, ...size }],
      })
      const written = (master: PageMaster): string => emit([], {}, {}, PLAIN, [master])
      expect(written(window([slot('clip')]))).toContain('[#box[#box(width: 85mm, height: 22mm, clip: true, inset: 1mm)[Claire]]]')
      expect(written(window([slot('warn')]))).toContain('[#box[#box(width: 85mm, height: 22mm, inset: 1mm)[Claire]]]')
      expect(written(window([slot()]))).toContain('[#box[#box(width: 85mm, height: 22mm, inset: 1mm)[Claire]]]')
      const shrunk = written(window([{ kind: 'grid', id: 'g', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'c', body: [slot('shrink')] }] }]))
      expect(shrunk).toContain('#box[#shrink-fit(85mm, 22mm, inset: 1mm)[#grid(')
      expect(shrunk).toContain('\n#let shrink-fit(width, height, body, minimum: 8pt, inset: 0pt, ..frame) = context {\n')
      expect(written(window([slot('shrink')], { width: undefined, height: { unit: 'mm', value: 22 } }))).toContain('[#box[#box(height: 22mm, clip: true, inset: 1mm)[Claire]]]')
      expect(written(window([slot('clip')], { width: { unit: 'mm', value: 85 } }))).toContain('[#box[#box(width: 85mm, inset: 1mm)[Claire]]]')
      expect(written(window([slot('warn')]))).not.toContain('shrink-fit')
      const heading: FlowNode = { kind: 'block', id: 'address', type: 'h3', align: 'right', richText: [{ text: 'Claire' }], slot: { label: 'Address', placeholder: '', overflow: 'shrink' } }
      expect(written(window([heading]))).toContain('[#box[#shrink-fit(85mm, 22mm, inset: 1mm)[#align(right)[== Claire]]]]')
   })

   it('writes an empty heading slot as a hidden line with no number, outline or bookmark entry', () => {
      const subject: FlowNode = { kind: 'block', id: 'subject', type: 'h4', richText: [], slot: { label: 'Subject', placeholder: 'Subject of the letter' } }
      const out = emit([subject])
      expect(out).toContain('#hide[#heading(level: 3, outlined: false, bookmarked: false, numbering: none)[#block(width: 100%)[X')
      expect(out).not.toContain('Subject')
   })

   it('breaks the page or column, and switches master from the next page on', () => {
      const wide = testMaster({ id: 'wide', paper: 'a5', landscape: true })
      const out = emit([text('a', 'A'), { kind: 'break', id: 'b1', break: 'page' }, text('b', 'B'), { kind: 'break', id: 'b2', break: 'column' },
         { kind: 'break', id: 'b3', break: 'page', master: 'wide' }, text('c', 'C')], {}, {}, undefined, [testMaster(), wide])
      expect(out).toContain('A\n\n#pagebreak()\n\nB\n\n#colbreak()\n\n#set page(paper: "a5"')
      expect(out).toMatch(/#set page\(paper: "a5".*flipped: true.*\)\n\nC\n$/)
   })

   it('writes raw source to its own file in the project layout, evaluated in a block standalone', () => {
      const document = flowDocument([{ kind: 'raw', id: 'r1', source: '#rect(width: 1cm' }])
      const project = emitTypstDocument(document, TEST_ENVELOPE, { layout: 'project' })
      expect(project.main).toContain('#block(include "/raw/r1.typ")')
      expect(project.sideFiles.find(file => file.path === '/raw/r1.typ')).toEqual({ path: '/raw/r1.typ', text: '#rect(width: 1cm' })
      expect(project.sourceMap.nodes.filter(span => span.nodeId === 'r1').map(span => span.file)).toEqual(['/main.typ', '/raw/r1.typ'])
      expect(typstDocumentSource(document, TEST_ENVELOPE)).toContain(`#block(eval(${typstStringLiteral('#rect(width: 1cm')}, mode: "markup"))`)
      expect(emit([{ kind: 'raw', id: 'r2', source: '  ' }])).not.toContain('eval(')
      expect(rawFilePath('a/b')).toBe('/raw/612f62.typ')
   })

   it('writes a raw stub into the raw file under its anchor, the main source unchanged', () => {
      const raw: FlowNode = { kind: 'raw', id: 'r1', source: '#rect(width: 1cm' }
      const document = flowDocument([text('a', 'Before'), raw, text('b', 'After')])
      const plain = emitTypstDocument(document, TEST_ENVELOPE, { layout: 'project' })
      const stubbed = (heightPt?: number) => emitTypstDocument(document, TEST_ENVELOPE, {
         layout: 'project', quarantine: new Map<string, QuarantinedNode>([['r1', { kind: 'stub', heightPt }]]),
      })
      const kept = stubbed(41.237)
      expect(kept.main).toBe(plain.main)
      expect(kept.sideFiles.find(file => file.path === '/raw/r1.typ')?.text).toBe('#block(width: 100%, height: 41.24pt)[] <blk-r1>')
      expect(stubbed().sideFiles.find(file => file.path === '/raw/r1.typ')?.text).toBe('#block(width: 100%, height: 2.5em)[] <blk-r1>')
      const spans = kept.sourceMap.nodes.filter(span => span.nodeId === 'r1')
      expect(spans.map(span => [span.file, span.anchor])).toEqual([['/main.typ', undefined], ['/raw/r1.typ', 'blk-r1']])
      expect(spans[0]).toEqual(plain.sourceMap.nodes.find(span => span.nodeId === 'r1' && span.file === '/main.typ'))
      expect(kept.sideFiles.filter(file => file.path !== '/raw/r1.typ')).toEqual(plain.sideFiles.filter(file => file.path !== '/raw/r1.typ'))
   })

   it('keeps the main source of a raw stub inside a grid cell', () => {
      const grid: GridNode = { kind: 'grid', id: 'g', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'c', body: [{ kind: 'raw', id: 'r1', source: '#broken(' }] }] }
      const document = flowDocument([grid])
      const plain = emitTypstDocument(document, TEST_ENVELOPE, { layout: 'project' })
      const kept = emitTypstDocument(document, TEST_ENVELOPE, { layout: 'project', quarantine: new Map<string, QuarantinedNode>([['r1', { kind: 'stub', heightPt: 12 }]]) })
      expect(kept.main).toBe(plain.main)
      expect(kept.sideFiles.find(file => file.path === '/raw/r1.typ')?.text).toBe('#block(width: 100%, height: 12pt)[] <blk-r1>')
   })

   it('writes a raw last good version into the raw file, the main source unchanged', () => {
      const document = flowDocument([{ kind: 'raw', id: 'r1', source: '#rect(width: 1cm' }])
      const plain = emitTypstDocument(document, TEST_ENVELOPE, { layout: 'project' })
      const lastGood: QuarantinedNode = { kind: 'lastGood', node: { kind: 'raw', id: 'r1', source: '#rect(width: 1cm)' } }
      const held = emitTypstDocument(document, TEST_ENVELOPE, { layout: 'project', quarantine: new Map([['r1', lastGood]]) })
      expect(held.main).toBe(plain.main)
      expect(held.sideFiles.find(file => file.path === '/raw/r1.typ')?.text).toBe('#rect(width: 1cm)')
   })

   it('writes a raw stub in the main source standalone, where there is no raw file, and other kinds as before', () => {
      const document = flowDocument([{ kind: 'raw', id: 'r1', source: '#rect(width: 1cm' }, text('p', 'Para')])
      const quarantine = new Map<string, QuarantinedNode>([['r1', { kind: 'stub', heightPt: 12 }], ['p', { kind: 'stub', heightPt: 30 }]])
      const standalone = emitTypstDocument(document, TEST_ENVELOPE, { layout: 'standalone', quarantine })
      expect(standalone.main).toContain('#block(width: 100%, height: 12pt)[] <blk-r1>')
      expect(standalone.main).not.toContain('eval(')
      const project = emitTypstDocument(document, TEST_ENVELOPE, { layout: 'project', quarantine })
      expect(project.main).toContain('#block(width: 100%, height: 30pt)[] <blk-p>')
      expect(project.main).not.toContain('<blk-r1>')
   })

   it('writes a slot as its text, and nothing while it is empty', () => {
      expect(emit([{ kind: 'block', id: 's', type: 'p', richText: [{ text: 'ACME', bold: true }], slot: { label: 'Client', placeholder: 'Name' } }])).toContain('\n#strong[ACME]\n')
      expect(emit([{ kind: 'block', id: 's', type: 'p', richText: [], slot: { label: 'Client', placeholder: 'Name' } }])).not.toContain('Name')
   })
})

// ###########
// # MASTERS #
// ###########

describe('page masters', () => {
   const numbered = testMaster({
      header: [text('h', 'Header text')],
      footer: [{ kind: 'pageNumber', id: 'n', style: 'pageOf' }],
      items:  [
         { kind: 'placed', id: 'stamp', align: 'top-right', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, layer: 'background', body: [text('d', 'Draft')] },
         { kind: 'placed', id: 'seal', align: 'bottom', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [text('s', 'Seal')] },
      ],
   })

   it('writes the header, footer and placed items into the page setup, page numbers in the page words', () => {
      const out = emit([], {}, { pageWords: { page: 'Page', of: 'sur' } }, PLAIN, [numbered])
      expect(out).toContain(', header: [Header text]')
      expect(out).toContain(', footer: [#context { "Page " + str(counter(page).get().first()) + " sur " + str(counter(page).final().first()) }]')
      expect(out).toContain(', background: [#place(top + right, dx: 0mm, dy: 0mm)[#box[Draft]]]')
      expect(out).toContain(', foreground: [#place(bottom + center, dx: 0mm, dy: 0mm)[#box[Seal]]]')
   })

   it('prints every page-number style, in a page item too', () => {
      const styles = ['plain', 'page', 'slash', 'dashes'] as const
      const expected = ['str(counter(page).get().first())', '"Page " + str(', ' + " / " + str(counter(page).final()', '"- " + str(']
      styles.forEach((style, index) => {
         const out = emit([], {}, {}, PLAIN, [testMaster({ footer: [{ kind: 'pageNumber', id: 'n', style }] })])
         expect(out).toContain(expected[index])
      })
      const corner = testMaster({ items: [{
         kind: 'placed', id: 'corner', align: 'bottom-right', dx: { unit: 'mm', value: -18 }, dy: { unit: 'mm', value: -12 },
         body: [{ kind: 'pageNumber', id: 'n', style: 'slash' }],
      }] })
      expect(emit([], {}, {}, PLAIN, [corner])).toContain(
         ', foreground: [#place(bottom + right, dx: -18mm, dy: -12mm)[#box[#context { str(counter(page).get().first()) + " / " + str(counter(page).final().first()) }]]])',
      )
   })

   it('adds the first-page and following-page parts of a region to its every-page part, page one by its place', () => {
      const out = emit([], {}, {}, PLAIN, [testMaster({
         header: [text('r', 'Every')], first: { header: [text('f', 'First')] }, following: { header: [text('n', 'Next')] },
      })])
      expect(out).toContain(', header: context { [Every]; if here().page() == 1 [First] else [Next] })')
      const followingOnly = emit([], {}, {}, PLAIN, [testMaster({ following: { header: [text('n', 'Next')] } })])
      expect(followingOnly).toContain(', header: context if here().page() > 1 [Next])')
      const firstOnly = emit([], {}, {}, PLAIN, [testMaster({ first: { footer: [text('f', 'First')] } })])
      expect(firstOnly).toContain(', footer: context if here().page() == 1 [First])')
   })

   it('writes page items of every scope on their layer', () => {
      const item = (id: string, layer?: 'background'): PlacedNode => ({
         kind: 'placed', id, align: 'center', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [text(`${id}-text`, id)],
         ...layer === undefined ? {} : { layer },
      })
      const out = emit([], {}, {}, PLAIN, [testMaster({ first: { items: [item('mark', 'background'), item('seal')] } })])
      expect(out).toContain(', background: context if here().page() == 1 [#place(horizon + center, dx: 0mm, dy: 0mm)[#box[mark]]]')
      expect(out).toContain(', foreground: context if here().page() == 1 [#place(horizon + center, dx: 0mm, dy: 0mm)[#box[seal]]]')
      const documint = emit([], {}, {}, undefined, [testMaster({ items: [item('logo', 'background')], following: { items: [item('stamp', 'background')] } })])
      expect(documint).toContain(', background: context { accent-bar; [#place(horizon + center, dx: 0mm, dy: 0mm)[#box[logo]]]; if here().page() > 1 [#place(')
   })

   it('writes each list of a master to its own side file, included by a context closure, in the project layout', () => {
      const master = testMaster({
         id: 'letter',
         header: [text('r', 'Every')],
         footer: [{ kind: 'pageNumber', id: 'n', style: 'plain' }],
         items: [{ kind: 'placed', id: 'logo', align: 'top-left', dx: { unit: 'mm', value: 18 }, dy: { unit: 'mm', value: 8 }, layer: 'background', body: [text('l', 'Logo')] }],
         first: { header: [text('f', 'First')] },
         following: { header: [text('x', 'Next')], items: [{ kind: 'placed', id: 'seal', align: 'bottom', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [text('s', 'Seal')] }] },
      })
      const written = emitTypstDocument(flowDocument([text('a', 'A')], { masters: [master] }), TEST_ENVELOPE, { layout: 'project' })
      const setup = written.main.split('\n').find(line => line.startsWith('#set page('))
      expect(setup).toBe('#set page(paper: "a4", margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm), fill: rgb("#ffffff"), '
         + 'header: context { include "/master/letter/every/header.typ"; if here().page() == 1 { include "/master/letter/first/header.typ" } else { include "/master/letter/following/header.typ" } }, '
         + 'footer: context include "/master/letter/every/footer.typ", '
         + 'background: context { accent-bar; include "/master/letter/every/background.typ" }, '
         + 'foreground: context if here().page() > 1 { include "/master/letter/following/foreground.typ" })')
      const file = (path: string): string | undefined => written.sideFiles.find(candidate => candidate.path === path)?.text
      expect(file(masterFilePath('letter', 'every', 'header'))).toBe('Every')
      expect(file(masterFilePath('letter', 'first', 'header'))).toBe('First')
      expect(file(masterFilePath('letter', 'every', 'background'))).toBe('#place(top + left, dx: 18mm, dy: 8mm)[#box[Logo] <place-logo>]')
      expect(file(masterFilePath('letter', 'following', 'foreground'))).toBe('#place(bottom + center, dx: 0mm, dy: 0mm)[#box[Seal] <place-seal>]')
      const logo = written.sourceMap.nodes.find(span => span.nodeId === 'l')
      expect(logo?.file).toBe(masterFilePath('letter', 'every', 'background'))
      expect(written.sourceMap.nodes.filter(span => span.nodeId === 'r')).toHaveLength(1)
      expect(masterFilePath('m/1', 'every', 'header')).toBe('/master/6d2f31/every/header.typ')
   })

   it('imports into a master side file the helpers its content calls', () => {
      const window: PlacedNode = {
         kind: 'placed', id: 'window', align: 'top-left', dx: { unit: 'mm', value: 110 }, dy: { unit: 'mm', value: 45 },
         width: { unit: 'mm', value: 85 }, height: { unit: 'mm', value: 22 },
         body: [{ kind: 'block', id: 'address', type: 'p', richText: [{ text: 'Claire' }], slot: { label: 'Address', placeholder: '', overflow: 'shrink' } }],
      }
      const written = emitTypstDocument(flowDocument([], { masters: [testMaster({ items: [window] })], styles: PLAIN }), TEST_ENVELOPE, { layout: 'project' })
      expect(written.sideFiles.find(file => file.path === masterFilePath('master', 'every', 'foreground'))?.text)
         .toBe(`${TEMPLATE_IMPORT}\n#place(top + left, dx: 110mm, dy: 45mm)[#box[#shrink-fit(85mm, 22mm)[Claire]] <place-window>]`)
      expect(written.sideFiles.find(file => file.path === TEMPLATE_FILE)?.text).toContain('#let shrink-fit(')
   })

   it('writes the files of a master switched to twice once, and a master of one page setup only', () => {
      const wide = testMaster({ id: 'wide', paper: 'a5', header: [text('w', 'Wide')] })
      const pageBreak = (id: string): FlowNode => ({ kind: 'break', id, break: 'page', master: 'wide' })
      const written = emitTypstDocument(flowDocument([text('a', 'A'), pageBreak('b1'), text('b', 'B'), pageBreak('b2'), text('c', 'C')], { masters: [testMaster(), wide] }), TEST_ENVELOPE, { layout: 'project' })
      expect(written.main.match(/include "\/master\/wide\/every\/header\.typ"/g)).toHaveLength(2)
      expect(written.sideFiles.filter(file => file.path.startsWith('/master/')).map(file => file.path)).toEqual(['/master/wide/every/header.typ'])
      expect(written.sourceMap.nodes.filter(span => span.nodeId === 'w')).toHaveLength(1)
   })

   it('keeps master content selectable: its nodes are mapped outside the template range', () => {
      const written = emitTypstDocument(flowDocument([], { masters: [numbered] }), TEST_ENVELOPE)
      const header = written.sourceMap.nodes.find(span => span.nodeId === 'h')
      expect(written.main.slice(header?.start, header?.end)).toBe('Header text')
      expect(written.sourceMap.owners.every(owned => header === undefined || owned.end <= header.start || owned.start >= header.end)).toBe(true)
   })
})

// ##############
// # QUARANTINE #
// ##############

describe('quarantine stand-ins', () => {
   const broken = leaf('bad', 'math', { mathLang: 'typst', typstMath: 'x^(' })
   const good   = leaf('bad', 'math', { mathLang: 'typst', typstMath: 'x^2' })
   const paragraph = text('ok', 'Fine')
   const quarantined = (standIn: QuarantinedNode): ReadonlyMap<string, QuarantinedNode> => new Map([['bad', standIn]])
   const panel = (overrides: Partial<QuarantineErrorPanel> = {}): QuarantinedNode => ({
      kind: 'errorPanel', header: 'Math error - line 1', message: 'unclosed delimiter', hints: [], hintPrefix: 'Hint: ', moreErrors: null,
      ...overrides,
   })

   it('emits a stub as an empty block of the known height, anchored by its label', () => {
      const out = emit([paragraph, broken], { quarantine: quarantined({ kind: 'stub', heightPt: 31.256 }) })
      expect(out).toContain('\nFine\n\n#block(width: 100%, height: 31.26pt)[] <blk-bad>\n')
      expect(out).not.toContain('x^(')
      expect(emit([broken], { quarantine: quarantined({ kind: 'stub' }) })).toContain('#block(width: 100%, height: 2.5em)[] <blk-bad>')
   })

   it('emits the last good version of a node in place of the current one, with no label', () => {
      const out = emit([paragraph, broken], { quarantine: quarantined({ kind: 'lastGood', node: good }) })
      expect(out).toContain('#block[$ x^2 $]')
      expect(out).not.toContain('x^(')
      expect(out).not.toContain('<blk-')
   })

   it('stubs a leaf inside a grid cell, and any other node kind', () => {
      expect(emit([grid('g', [[text('l', 'L')], [broken]])], { quarantine: quarantined({ kind: 'stub', heightPt: 12 }) }))
         .toContain('[#block(width: 100%, height: 12pt)[] <blk-bad>]')
      expect(emit([{ kind: 'raw', id: 'bad', source: '#(' }], { quarantine: quarantined({ kind: 'stub', heightPt: 8 }) }))
         .toContain('#block(width: 100%, height: 8pt)[] <blk-bad>')
   })

   it('draws an error panel in the danger-callout colors, anchored by its label', () => {
      const out = emit([paragraph, broken], { quarantine: quarantined(panel()) })
      expect(out).toContain(
         '#block(width: 100%, fill: rgb("#fff1f2"), stroke: (left: 3pt + rgb("#e11d48"), rest: 0.75pt + rgb("#e11d48").transparentize(55%)), ' +
         'radius: 3pt, inset: (x: 10pt, y: 8pt))[#{ set text(size: 0.8em); set par(spacing: 0.45em); ' +
         `text(weight: 600, fill: rgb("#e11d48"), "${String.fromCodePoint(0x26A0)} Math error - line 1"); parbreak(); ` +
         'text(fill: rgb("#374151"), "unclosed delimiter") }] <blk-bad>',
      )
      const dark = emit([broken], { quarantine: quarantined(panel({ hints: ['check it'] })) }, { docTheme: 'dark' })
      expect(dark).toContain('text(fill: rgb("#8b949e"), "Hint: check it")')
   })

   it('prints a hostile message as a plain string literal', () => {
      const hostile = '"); panic("pwned") }] <blk-ok> #let x = \\'
      const out = emit([broken], { quarantine: quarantined(panel({ header: '#strong[*x*]', message: hostile })) })
      expect(out).toContain(`text(fill: rgb("#374151"), ${typstStringLiteral(hostile)})`)
      expect(out).not.toContain('panic("pwned")')
      expect(out.match(/ <blk-[a-z]+>$/gm)).toEqual([' <blk-bad>'])
   })

   it('records the anchor on the stand-in node', () => {
      const written = emitTypstDocument(flowDocument([grid('g', [[broken]])]), TEST_ENVELOPE, { quarantine: quarantined({ kind: 'stub', heightPt: 12 }) })
      const stub = written.sourceMap.nodes.find(span => span.nodeId === 'bad')
      expect(stub?.anchor).toBe('blk-bad')
      expect(written.main.slice(stub?.start, stub?.end)).toBe('#block(width: 100%, height: 12pt)[] <blk-bad>')
   })

   it('changes nothing without quarantine entries', () => {
      const flow = [paragraph, grid('g', [[broken]])]
      expect(emit(flow, { quarantine: new Map() })).toBe(emit(flow))
   })
})

// #####################
// # PREVIEW VS EXPORT #
// #####################

describe('preview and export sources', () => {
   const fixture = buildFixtureDocument()
   const document = flowDocument([
      ...promotedDocument(documintSource(fixture.meta, fixture.sections)).flow,
      grid('eq-grid', [[leaf('eq', 'math', { mathLang: 'typst', typstMath: 'x^2' })], [leaf('broken', 'math', { mathLang: 'typst', typstMath: 'x^(' })]]),
      { kind: 'raw', id: 'raw', source: '#lorem(3)' },
      text('after', 'After'),
   ])
   const envelope: TypstEnvelope = { title: 'Fixture', docTheme: 'dark', docAccent: '#123456' }
   const assetPathFor = (): string | null => '/assets/0123456789abcdef0123456789abcdef.png'

   it('are the same files when nothing is quarantined', () => {
      const previewed = emitTypstDocument(document, envelope, projectEmitOptions(assetPathFor, new Map()))
      const exported  = emitTypstDocument(document, envelope, projectEmitOptions(assetPathFor))
      expect(previewed.main).toBe(exported.main)
      expect(previewed.sideFiles).toEqual(exported.sideFiles)
      expect(previewed.sideFiles.map(file => file.path)).toEqual(['/math/broken.typ', '/math/eq.typ', '/raw/raw.typ', TEMPLATE_FILE])
      expect(previewed.main).not.toContain('<blk-')
   })

   it('differ only inside a quarantined node', () => {
      const quarantine = new Map<string, QuarantinedNode>([['broken', { kind: 'stub', heightPt: 20 }]])
      const previewed = emitTypstDocument(document, envelope, projectEmitOptions(assetPathFor, quarantine))
      const exported  = emitTypstDocument(document, envelope, projectEmitOptions(assetPathFor))
      const inPreview = previewed.sourceMap.nodes.find(span => span.nodeId === 'broken' && span.file === '/main.typ')
      const inExport  = exported.sourceMap.nodes.find(span => span.nodeId === 'broken' && span.file === '/main.typ')
      if (inPreview === undefined || inExport === undefined) throw new Error('the quarantined node is mapped in both')
      const bytes = (value: string): Uint8Array => new TextEncoder().encode(value)
      const decode = (data: Uint8Array): string => new TextDecoder().decode(data)
      expect(decode(bytes(previewed.main).slice(0, inPreview.start))).toBe(decode(bytes(exported.main).slice(0, inExport.start)))
      expect(decode(bytes(previewed.main).slice(inPreview.end))).toBe(decode(bytes(exported.main).slice(inExport.end)))
      expect(previewed.sideFiles.map(file => file.path)).toEqual(['/math/eq.typ', '/raw/raw.typ', TEMPLATE_FILE])
   })

   it('inline equations and raw sources in the standalone export, which is otherwise the same document', () => {
      const written    = emitTypstDocument(document, envelope, { layout: 'project' })
      const template   = written.sideFiles.find(file => file.path === TEMPLATE_FILE)?.text ?? ''
      const project    = written.main.replace(`${TEMPLATE_IMPORT}\n`, template)
      const exported   = typstDocumentSource(document, envelope)
      const header     = typstExportHeader(document, 'fixture', null)
      const standalone = exported.slice(header.length)
      expect(exported.startsWith(header)).toBe(true)
      expect(standalone).not.toContain('include')
      expect(project
         .replace('#block(include "/math/eq.typ")', '#block[$ x^2 $]')
         .replace('#block(include "/math/broken.typ")', '#block[$ x^( $]')
         .replace('#block(include "/raw/raw.typ")', `#block(eval(${typstStringLiteral('#lorem(3)')}, mode: "markup"))`))
         .toBe(standalone)
   })
})

// #######################################
// # A DOCUMINT DOCUMENT THROUGH PROMOTION #
// #######################################

describe('a Documint document emitted through its promotion', () => {
   const meta: DocMeta = {
      title: 'Report',
      fields: [
         { id: 'a', label: 'Module', value: 'Testing', position: 'above', color: 'accent' },
         { id: 'b', label: 'Author', value: 'Jane', position: 'below' },
      ],
   }
   const fixture = buildFixtureDocument()
   const out = emitTypstDocument(promotedDocument(documintSource(meta, [
      { id: 'untitled', title: '', collapsed: false, blocks: [{ id: 'intro', type: 'p', richText: [{ text: 'Intro' }] }] },
      ...fixture.sections,
   ])), { ...TEST_ENVELOPE, title: meta.title }).main

   it('prints the fields around the title as one row each, the rule under them, and each titled section as a numbered heading', () => {
      const above = out.indexOf('#text(fill: rgb("#2dcea8"))[Module:\u00a0')
      const title = out.indexOf('tracking: -0.02em)[Report]]')
      const below = out.indexOf('Author:\u00a0Jane')
      const rule = out.indexOf('#block(width: 100%, above: 16.5pt, below: 33pt)[#line(length: 100%')
      expect(above).toBeGreaterThan(-1)
      expect(title).toBeGreaterThan(above)
      expect(below).toBeGreaterThan(title)
      expect(rule).toBeGreaterThan(below)
      expect(out).toContain('\n= Main Section\n')
      expect(out).not.toContain('#counter(heading).step()')
   })

   it('turns a container into a two-column grid and keeps every block form', () => {
      expect(out).toContain('#grid(')
      expect(out).toContain('== Heading three <heading-three>')
      expect(out).toContain('#raw(block: true, lang: "js", "console.log(\\"js\\")")')
      expect(out).toContain('plain #strong[bold] #emph[italic] #underline[underline] #strike[strike] #link("https://example.com/page")[link]')
      for (const border of ['#2563eb', '#16a34a', '#d97706', '#e11d48']) expect(out).toContain(`rgb("${border}")`)
   })
})

// ###############
// # EMPTY CELLS #
// ###############

describe('a grid cell holding nothing', () => {
   const grid: GridNode = {
      kind: 'grid', id: 'row', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }],
      cells: [{ id: 'row-left', body: [] }, { id: 'row-right', body: [leaf('text', 'p', { richText: [{ text: 'Text' }] })] }],
   }

   it('keeps one hidden line under its own anchor in the preview, recorded under the cell, and the grid none', () => {
      const bundle = emitTypstDocument(flowDocument([grid]), TEST_ENVELOPE, projectEmitOptions(() => null))
      expect(bundle.main).toContain('[#hide[#block(width: 100%)[X#metadata(none)] <blk-row-left>]]')
      const table = nodeTable(bundle.sourceMap)
      expect(table.find(entry => entry.id === 'row-left')?.anchor).toBe('blk-row-left')
      expect(table.find(entry => entry.id === 'row')?.anchor).toBeUndefined()
      expect(bundle.sourceMap.nodes.find(span => span.nodeId === 'row-left')?.kind).toBe('cell')
   })

   it('keeps the same hidden line without a label in the export', () => {
      expect(typstDocumentSource(flowDocument([grid]), TEST_ENVELOPE)).toContain('[#hide[#block(width: 100%)[X]]]')
   })
})
