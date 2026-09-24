/*
 * The two directions between a node and the generated source shown to the author: a node to the text range it
 * wrote in a file, and a place in a file back to the innermost node there. The source map counts UTF-8 bytes;
 * a shown file is a JavaScript string counted in UTF-16 units, so every crossing converts here.
 */

// -- Utils Imports --
import { innermostNodeSpan, type SourceMap } from './sourceMap'
import { utf8LengthOfCodePoint } from './sourceWriter'

// -- Type Imports --
import type { NodeId } from './model/types'

/** A range of a file's text in UTF-16 units, end excluded. */
export interface TextRange {
   start: number
   end:   number
}

// ##############
// # CONVERSION #
// ##############

/** The UTF-16 offset of a UTF-8 byte offset of `text`, clamped to the text. A byte inside a character maps to
 *  that character's start. */
export function utf16OffsetAtByte(text: string, byte: number): number {
   let consumed = 0
   let offset = 0
   while (offset < text.length) {
      const codePoint = text.codePointAt(offset) ?? 0
      const width = utf8LengthOfCodePoint(codePoint)
      if (consumed + width > byte) return offset
      consumed += width
      offset += codePoint > 0xFFFF ? 2 : 1
   }
   return text.length
}

/** The UTF-8 byte offset of a UTF-16 offset of `text`. */
export function byteOffsetAtUtf16(text: string, offset: number): number {
   let bytes = 0
   let position = 0
   while (position < offset && position < text.length) {
      const codePoint = text.codePointAt(position) ?? 0
      bytes += utf8LengthOfCodePoint(codePoint)
      position += codePoint > 0xFFFF ? 2 : 1
   }
   return bytes
}

// ##############
// # RESOLUTION #
// ##############

/** The file to show a node in: `preferred` when the node wrote bytes there, else the first file it wrote to,
 *  or null when it wrote nothing. */
export function fileOfNode(map: SourceMap, nodeId: NodeId, preferred: string): string | null {
   const spans = map.nodes.filter(span => span.nodeId === nodeId)
   if (spans.length === 0) return null
   return spans.some(span => span.file === preferred) ? preferred : spans[0].file
}

/** The text a node wrote in a file, or null when it wrote nothing there. */
export function nodeRangeInFile(map: SourceMap, nodeId: NodeId, file: string, text: string): TextRange | null {
   const span = map.nodes.find(candidate => candidate.nodeId === nodeId && candidate.file === file)
   if (span === undefined) return null
   return { start: utf16OffsetAtByte(text, span.start), end: utf16OffsetAtByte(text, span.end) }
}

/** The innermost node holding a place of a file's text, or null outside every node (the preamble, the page
 *  setup's own syntax). */
export function nodeAtTextOffset(map: SourceMap, file: string, text: string, offset: number): NodeId | null {
   return innermostNodeSpan(map, file, byteOffsetAtUtf16(text, offset))?.nodeId ?? null
}
