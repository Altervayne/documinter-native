import { describe, it, expect } from 'vitest'

import { SourceWriter, bundleFiles, utf8LengthOfCodePoint, type LeafRun } from './sourceWriter'
import { inlineLeafRuns } from './inlineTypst'
import { innermostNodeSpan, leafAt, locateInSourceMap, modelOffsetAt, nodeTable, ownerAt, type LeafMap } from './sourceMap'
import type { InlineRun } from '../../types'

// ###########
// # HELPERS #
// ###########

const E_ACUTE   = String.fromCodePoint(0xE9)
const A_GRAVE   = String.fromCodePoint(0xC0)
const C_CEDILLA = String.fromCodePoint(0xE7)
const THUMBS_UP = String.fromCodePoint(0x1F44D)
const COMBINING_ACUTE = String.fromCodePoint(0x301)

function utf8(text: string): Uint8Array {
   return new TextEncoder().encode(text)
}

/** One leaf written alone: its source and its map. */
function writeLeaf(runs: InlineRun[]): { source: string; leaf: LeafMap } {
   const writer = new SourceWriter()
   writer.leaf('node', { kind: 'body' }, inlineLeafRuns(runs))
   const written = writer.finish()
   return { source: written.main, leaf: written.sourceMap.leaves[0] }
}

function escaped(text: string): string {
   return writeLeaf([{ text }]).source
}

// ###########
// # ESCAPES #
// ###########

describe('leaf escapes', () => {
   it('always escapes the markup specials', () => {
      expect(escaped('a*b_c#d$e`f@g<h[i]j\\k~l')).toBe('a\\*b\\_c\\#d\\$e\\`f\\@g\\<h\\[i\\]j\\\\k\\~l')
   })

   it('escapes comment openers, which also breaks an autolink', () => {
      expect(escaped('a // b /* c */ d')).toBe('a \\// b \\/\\* c \\*/ d')
      expect(escaped('https://x.y/(z')).toBe('https:\\//x.y/(z')
   })

   it('escapes list, enum, heading and term markers only where a marker would start', () => {
      expect(escaped('- a')).toBe('\\- a')
      expect(escaped('+ a')).toBe('\\+ a')
      expect(escaped('= a')).toBe('\\= a')
      expect(escaped('/ a: b')).toBe('\\/ a: b')
      expect(escaped('12. a')).toBe('12\\. a')
      expect(escaped('  - a')).toBe('  \\- a')
      expect(escaped('a - b + c = d / e 3. f')).toBe('a - b + c = d / e 3. f')
      expect(escaped('+a =b')).toBe('+a =b')
   })

   it('prints the typographic shorthands as typed', () => {
      expect(escaped('a--b---c...d-?e -5 1-2')).toBe('a\\--b\\-\\--c\\...d\\-?e \\-5 1\\-2')
   })

   it('keeps straight quotes for Typst to curl', () => {
      expect(escaped('"it\'s"')).toBe('"it\'s"')
   })

   it('escapes what would continue an embedded expression right after a mark', () => {
      expect(writeLeaf([{ text: 'a', strikethrough: true }, { text: '(b).c;d' }]).source).toBe('#strike[a]\\(b).c;d')
      expect(writeLeaf([{ text: 'a', bold: true }, { text: '.b' }]).source).toBe('#strong[a]\\.b')
      expect(writeLeaf([{ text: 'a', bold: true }, { text: ' (b)' }]).source).toBe('#strong[a] (b)')
   })

   it('treats the start of every mark as a place where markers are live', () => {
      expect(writeLeaf([{ text: 'x ' }, { text: '- y', bold: true }]).source).toBe('x #strong[\\- y]')
   })

   it('writes every Typst newline as one line break', () => {
      expect(escaped('a\nb\r\nc\rd\u000Be\u000Cf\u0085g\u2028h\u2029i')).toBe('a \\ b \\ c \\ d \\ e \\ f \\ g \\ h \\ i')
   })

   it('replaces an unpaired surrogate so the source stays valid UTF-8', () => {
      const { source, leaf } = writeLeaf([{ text: 'a\uD800b' }])
      expect(source).toBe('a\uFFFDb')
      expect(leaf.segments.map(segment => segment.kind)).toEqual(['text', 'escape', 'text'])
   })
})

// ############
// # SEGMENTS #
// ############

describe('leaf segments', () => {
   it('cover the leaf source contiguously, merging plain text', () => {
      const { source, leaf } = writeLeaf([{ text: 'un' }, { text: 'bel*', bold: true }, { text: 'able\nnext' }])
      expect(source).toBe('un#strong[bel\\*]able \\ next')
      expect(leaf.modelText).toBe('unbel*able\nnext')
      expect(leaf.segments).toEqual([
         { sourceStart: 0,  sourceEnd: 2,  modelStart: 0,  modelEnd: 2,  kind: 'text' },
         { sourceStart: 2,  sourceEnd: 10, modelStart: 2,  modelEnd: 2,  kind: 'syntax' },
         { sourceStart: 10, sourceEnd: 13, modelStart: 2,  modelEnd: 5,  kind: 'text' },
         { sourceStart: 13, sourceEnd: 15, modelStart: 5,  modelEnd: 6,  kind: 'escape' },
         { sourceStart: 15, sourceEnd: 16, modelStart: 6,  modelEnd: 6,  kind: 'syntax' },
         { sourceStart: 16, sourceEnd: 20, modelStart: 6,  modelEnd: 10, kind: 'text' },
         { sourceStart: 20, sourceEnd: 23, modelStart: 10, modelEnd: 11, kind: 'linebreak' },
         { sourceStart: 23, sourceEnd: 27, modelStart: 11, modelEnd: 15, kind: 'text' },
      ])
   })

   it('count source bytes in UTF-8 and model offsets in UTF-16, French accents and emoji included', () => {
      const text = `${A_GRAVE} l'${E_ACUTE}cole ${C_CEDILLA}a ${THUMBS_UP}!`
      const { source, leaf } = writeLeaf([{ text }])
      expect(source).toBe(text)
      expect(leaf.segments).toEqual([{ sourceStart: 0, sourceEnd: utf8(text).length, modelStart: 0, modelEnd: text.length, kind: 'text' }])
      // Three two-byte accents (one unit each) and a four-byte emoji (two units).
      expect(utf8(text).length).toBe(text.length + 5)
   })

   it('give a CRLF two model units for one line break', () => {
      const { leaf } = writeLeaf([{ text: `${E_ACUTE}\r\n${E_ACUTE}` }])
      expect(leaf.segments).toEqual([
         { sourceStart: 0, sourceEnd: 2, modelStart: 0, modelEnd: 1, kind: 'text' },
         { sourceStart: 2, sourceEnd: 5, modelStart: 1, modelEnd: 3, kind: 'linebreak' },
         { sourceStart: 5, sourceEnd: 7, modelStart: 3, modelEnd: 4, kind: 'text' },
      ])
   })

   it('map every source byte back to the model character it stands for', () => {
      const text = `Caf${E_ACUTE} e${COMBINING_ACUTE} ${THUMBS_UP} a--b\r\n#c`
      const { source, leaf } = writeLeaf([{ text: text.slice(0, 5) }, { text: text.slice(5, 12), italic: true }, { text: text.slice(12) }])
      const sourceBytes = utf8(source)
      const seen = new Set<number>()
      for (let byte = 0; byte < sourceBytes.length; byte += 1) {
         const model = modelOffsetAt(leaf, byte)
         if (model === null) continue
         seen.add(model)
         const segment = leaf.segments.find(candidate => byte >= candidate.sourceStart && byte < candidate.sourceEnd)
         if (segment?.kind !== 'text') continue
         // Inside text the byte is part of the model code point's own UTF-8 encoding.
         const codePoint = text.codePointAt(model) ?? 0
         const start = byte - (byte - segment.sourceStart - utf8(text.slice(segment.modelStart, model)).length)
         expect(new TextDecoder().decode(sourceBytes.slice(start, start + utf8LengthOfCodePoint(codePoint)))).toBe(String.fromCodePoint(codePoint))
      }
      const expected = new Set<number>()
      for (let unit = 0; unit < text.length; unit += (text.codePointAt(unit) ?? 0) > 0xFFFF ? 2 : 1) expected.add(unit)
      expected.delete(text.indexOf('\n'))
      expect(seen).toEqual(expected)
   })

   it('resolve a byte inside a surrogate pair to the pair start', () => {
      const { leaf } = writeLeaf([{ text: `a${THUMBS_UP}b` }])
      expect([1, 2, 3, 4].map(byte => modelOffsetAt(leaf, byte))).toEqual([1, 1, 1, 1])
      expect(modelOffsetAt(leaf, 5)).toBe(3)
   })
})

// #############
// # STRUCTURE #
// #############

describe('nodes, wrappers and side files', () => {
   const run = (text: string): LeafRun[] => [{ open: '', text, close: '' }]

   it('record each node range with its parent and its starting line, in pre-order', () => {
      const writer = new SourceWriter()
      writer.owned('template', preamble => preamble.syntax('#set text(size: 10pt)\n'))
      writer.node('first', 'p', node => node.leaf('first', { kind: 'body' }, run('One')), { leading: '\n' })
      writer.node('box', 'container', node => {
         node.syntax('#grid(\n  [')
         node.node('left', 'p', child => child.leaf('left', { kind: 'body' }, run(E_ACUTE)))
         node.syntax('],\n  [')
         node.node('right', 'p', child => child.leaf('right', { kind: 'body' }, run('R')))
         node.syntax('],\n)')
      }, { leading: '\n\n' })
      const { main, sourceMap } = writer.finish()
      expect(main).toBe(`#set text(size: 10pt)\n\nOne\n\n#grid(\n  [${E_ACUTE}],\n  [R],\n)`)
      const slice = (start: number, end: number): string => new TextDecoder().decode(utf8(main).slice(start, end))
      expect(sourceMap.nodes.map(span => [span.nodeId, slice(span.start, span.end), span.parent, span.contentStartLine])).toEqual([
         ['first', 'One', -1, 3],
         ['box', `#grid(\n  [${E_ACUTE}],\n  [R],\n)`, -1, 5],
         ['left', E_ACUTE, 1, 6],
         ['right', 'R', 1, 7],
      ])
      expect(sourceMap.owners).toEqual([{ owner: 'template', file: '/main.typ', start: 0, end: 22 }])
      expect(sourceMap.leaves.map(leaf => [leaf.nodeId, slice(leaf.segments[0].sourceStart, leaf.segments[0].sourceEnd)])).toEqual([
         ['first', 'One'], ['left', E_ACUTE], ['right', 'R'],
      ])
   })

   it('leave no trace of a node or a wrapper that writes nothing', () => {
      const writer = new SourceWriter()
      expect(writer.node('empty', 'p', node => node.wrapped('#block[', ']', core => core.leaf('empty', { kind: 'body' }, [])), { leading: '\n\n' })).toBe(false)
      const written = writer.finish()
      expect(written.main).toBe('')
      expect(written.sourceMap).toEqual({ nodes: [], leaves: [], owners: [] })
   })

   it('write a side file with its own map, main first in the bundle', () => {
      const writer = new SourceWriter()
      writer.node('eq', 'math', node => {
         node.sideFile('/math/eq.typ', file => file.node('eq', 'math', math => math.syntax('$ x\n+ y $')))
         node.syntax('#block(include "/math/eq.typ")')
      })
      const written = writer.finish()
      expect(bundleFiles(written)).toEqual([
         { path: '/main.typ', text: '#block(include "/math/eq.typ")' },
         { path: '/math/eq.typ', text: '$ x\n+ y $' },
      ])
      expect(nodeTable(written.sourceMap)).toEqual([
         { id: 'eq', file: '/main.typ', start: 0, end: 30 },
         { id: 'eq', file: '/math/eq.typ', start: 0, end: 9 },
      ])
   })
})

// ##############
// # RESOLUTION #
// ##############

describe('source map resolution', () => {
   const writer = new SourceWriter()
   writer.owned('document', heading => heading.syntax('= Title\n\n'))
   writer.node('box', 'container', node => {
      node.syntax('#grid([')
      node.node('cell', 'p', child => child.leaf('cell', { kind: 'body' }, inlineLeafRuns([{ text: `${E_ACUTE}t${E_ACUTE}` }])))
      node.syntax('])')
   })
   writer.node('eq', 'math', node => {
      node.sideFile('/math/eq.typ', file => file.node('eq', 'math', math => math.syntax('$ a\n  b $')))
      node.syntax('\n\n#block(include "/math/eq.typ")')
   })
   const { sourceMap } = writer.finish()

   it('finds the innermost node holding a byte, or the owner outside every node', () => {
      expect(innermostNodeSpan(sourceMap, '/main.typ', 9)?.nodeId).toBe('box')
      expect(innermostNodeSpan(sourceMap, '/main.typ', 16)?.nodeId).toBe('cell')
      expect(innermostNodeSpan(sourceMap, '/math/eq.typ', 4)?.nodeId).toBe('eq')
      expect(innermostNodeSpan(sourceMap, '/main.typ', 2)).toBeNull()
      expect(ownerAt(sourceMap, '/main.typ', 2)).toBe('document')
   })

   it('finds the leaf of a node holding a byte', () => {
      expect(leafAt(sourceMap, 'cell', '/main.typ', 17)?.modelText).toBe(`${E_ACUTE}t${E_ACUTE}`)
      expect(leafAt(sourceMap, 'cell', '/main.typ', 9)).toBeNull()
   })

   it('passes over an empty grid cell for the grid holding it: the cell is boxed but is no node', () => {
      const grid = new SourceWriter()
      grid.node('grid', 'grid', node => {
         node.syntax('#grid([')
         node.node('grid-cell', 'cell', cell => cell.syntax('#hide[x] <blk-grid-cell>'), { anchor: 'blk-grid-cell' })
         node.syntax('])')
      })
      const written = grid.finish().sourceMap
      expect(innermostNodeSpan(written, '/main.typ', 10)?.nodeId).toBe('grid')
      expect(nodeTable(written).map(entry => entry.id)).toEqual(['grid', 'grid-cell'])
   })

   it('places a compiler diagnostic in its node with a node-relative line', () => {
      expect(locateInSourceMap(sourceMap, '/math/eq.typ', 6, 2)).toEqual({ blockId: 'eq', blockLine: 2 })
      expect(locateInSourceMap(sourceMap, '/math/eq.typ', 9, 2)).toEqual({ blockId: 'eq', blockLine: 2 })
      expect(locateInSourceMap(sourceMap, '/main.typ', 17, 3)).toEqual({ blockId: 'cell', blockLine: 1 })
      expect(locateInSourceMap(sourceMap, '/main.typ', 0, 1)).toEqual({ blockId: null, blockLine: null })
      expect(locateInSourceMap(sourceMap, null, null, null)).toEqual({ blockId: null, blockLine: null })
   })
})
