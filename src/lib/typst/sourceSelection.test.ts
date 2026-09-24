import { describe, it, expect } from 'vitest'

import { byteOffsetAtUtf16, fileOfNode, nodeAtTextOffset, nodeRangeInFile, utf16OffsetAtByte } from './sourceSelection'
import { emitTypstDocument, projectEmitOptions } from './emitDocument'
import { MAIN_FILE, bundleFiles } from './sourceWriter'
import { rawFilePath } from './emitNode'
import { buildTypstFixture, FRENCH_TITLE } from './model/fixtures'

const ENVELOPE = { title: 'Rapport', docTheme: 'light' as const, docAccent: '#0f766e' }

function emitFixture() {
   const bundle = emitTypstDocument(buildTypstFixture(), ENVELOPE, projectEmitOptions(() => null))
   const textOf = (path: string) => bundleFiles(bundle).find(file => file.path === path)?.text ?? ''
   return { bundle, map: bundle.sourceMap, main: textOf(MAIN_FILE), textOf }
}

describe('UTF-8 and UTF-16 offsets of a shown file', () => {
   const eAcute = String.fromCharCode(0xe9)
   const smiley = String.fromCodePoint(0x1F600)
   const text = `caf${eAcute} ${smiley}!`

   it('converts both ways across two-byte and four-byte characters', () => {
      expect(byteOffsetAtUtf16(text, 4)).toBe(5)
      expect(byteOffsetAtUtf16(text, 7)).toBe(10)
      expect(utf16OffsetAtByte(text, 5)).toBe(4)
      expect(utf16OffsetAtByte(text, 10)).toBe(7)
   })

   it('maps a byte inside a character to its start, and clamps to the text', () => {
      expect(utf16OffsetAtByte(text, 4)).toBe(3)
      expect(utf16OffsetAtByte(text, 8)).toBe(5)
      expect(utf16OffsetAtByte(text, 999)).toBe(text.length)
   })
})

describe('a node and its source', () => {
   it('highlights the text a node wrote, accented text included', () => {
      const { map, main } = emitFixture()
      const paragraph = nodeRangeInFile(map, 'paragraph', MAIN_FILE, main)!
      expect(main.slice(paragraph.start, paragraph.end)).toContain('Bonjour')
      const title = nodeRangeInFile(map, 'title', MAIN_FILE, main)!
      expect(main.slice(title.start, title.end)).toContain(FRENCH_TITLE.slice(-3))
      expect(nodeRangeInFile(map, 'paragraph', rawFilePath('raw'), main)).toBeNull()
   })

   it('shows a node in the file on show when it wrote there, else in its first file', () => {
      const { map } = emitFixture()
      expect(fileOfNode(map, 'raw', MAIN_FILE)).toBe(MAIN_FILE)
      expect(fileOfNode(map, 'raw', rawFilePath('raw'))).toBe(rawFilePath('raw'))
      expect(fileOfNode(map, 'paragraph', rawFilePath('raw'))).toBe(MAIN_FILE)
      expect(fileOfNode(map, 'missing', MAIN_FILE)).toBeNull()
   })

   it('reaches a side file node and its whole source', () => {
      const { map, textOf } = emitFixture()
      const rawText = textOf(rawFilePath('raw'))
      const range = nodeRangeInFile(map, 'raw', rawFilePath('raw'), rawText)!
      expect(rawText.slice(range.start, range.end)).toBe('#lorem(5)')
      expect(nodeAtTextOffset(map, rawFilePath('raw'), rawText, 2)).toBe('raw')
   })

   it('selects the innermost node at a place in the source, and nothing in the preamble', () => {
      const { map, main } = emitFixture()
      expect(nodeAtTextOffset(map, MAIN_FILE, main, main.indexOf('monde'))).toBe('paragraph')
      expect(nodeAtTextOffset(map, MAIN_FILE, main, main.indexOf('Droite'))).toBe('cell-text')
      expect(nodeAtTextOffset(map, MAIN_FILE, main, main.indexOf('Ancr'))).toBe('placed-text')
      expect(nodeAtTextOffset(map, MAIN_FILE, main, 0)).toBeNull()
   })

   it('round-trips: the range of the node at a place holds that place', () => {
      const { map, main } = emitFixture()
      const offset = main.indexOf(FRENCH_TITLE.slice(-3))
      const nodeId = nodeAtTextOffset(map, MAIN_FILE, main, offset)!
      const range = nodeRangeInFile(map, nodeId, MAIN_FILE, main)!
      expect(nodeId).toBe('title')
      expect(range.start <= offset && offset < range.end).toBe(true)
   })
})
