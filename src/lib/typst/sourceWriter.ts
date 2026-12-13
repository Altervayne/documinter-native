/*
 * The Typst source writer: the one path every emitted byte goes through. The emitter hands it syntax it
 * authored, model nodes and text leaves; it escapes leaf text by the markup rules, counts UTF-8 bytes and lines
 * as it appends, and records the source map (node byte ranges per file, leaf segment tables, owned ranges) as it
 * goes, so no offset is ever computed in a second pass. Nodes, wrappers and side files are built in child
 * writers whose offsets are relative to their own start and rebased when appended, which is also what lets a
 * node that writes nothing leave no trace. This module is the only place UTF-16 model offsets and UTF-8 source
 * offsets are converted.
 */

// -- Type Imports --
import type { LeafField, LeafMap, LeafSegment, NodeSpan, OwnerSpan, SegmentKind, SourceMap } from './sourceMap'

// -- Utils Imports --
import {
   isTypstNewline, markerPositionState, needsEscape, stateAfterCharacter, stateAfterSyntax, type MarkupState,
} from './markupEscape'

// #############
// # CONSTANTS #
// #############

/** The virtual path of the main source file. */
export const MAIN_FILE = '/main.typ'

// The ` \ ` Typst hard line break a model newline is written as.
const LINE_BREAK = ' \\ '

const REPLACEMENT_CHARACTER = '\uFFFD'

const OBJECT_REPLACEMENT_CHARACTER = '\uFFFC'

// #########
// # TYPES #
// #########

/** One styled run of a leaf: the syntax opening its marks, its model text, and the syntax closing them. A bound
 *  value carries `atom`: the expression printing it (written after a `#`), or null when it prints nothing
 *  where it sits; its model text is then its one placeholder unit, never written. */
export interface LeafRun {
   open:  string
   text:  string
   close: string
   atom?: string | null
}

/** The marker of an empty field: the syntax opening it, the hidden glyph the field's line is measured on, and the
 *  syntax closing it. */
export interface BlankMarker {
   open:  string
   glyph: string
   close: string
}

/** One file of a bundle: its virtual path and its text. */
export interface SourceFile {
   path: string
   text: string
}

/** A finished write: the main source, the side files it includes, and the map of both. */
export interface WrittenSource {
   main:      string
   sideFiles: SourceFile[]
   sourceMap: SourceMap
}

/** A node span while its writer is still open: offsets relative to that writer, the count of newlines before
 *  it, and its parent as an index into the same writer's spans (-1 = whatever holds the writer). */
interface NodeDraft {
   nodeId:     string
   kind:       string
   start:      number
   end:        number
   lineOffset: number
   parent:     number
   anchor?:    string
   measuresOverflow?: true
   repeat?:    true
}

/** Every file of a bundle, the main source first. */
export function bundleFiles(bundle: WrittenSource): SourceFile[] {
   return [{ path: MAIN_FILE, text: bundle.main }, ...bundle.sideFiles]
}

// ########
// # UTF8 #
// ########

/** The UTF-8 byte length of one code point. */
export function utf8LengthOfCodePoint(codePoint: number): number {
   if (codePoint < 0x80) return 1
   if (codePoint < 0x800) return 2
   if (codePoint < 0x10000) return 3
   return 4
}

function isSurrogate(codeUnit: number): boolean {
   return codeUnit >= 0xD800 && codeUnit <= 0xDFFF
}

/** The UTF-8 byte length of a string that holds no unpaired surrogate. */
function utf8Length(text: string): number {
   let length = 0
   for (const character of text) length += utf8LengthOfCodePoint(character.codePointAt(0) ?? 0)
   return length
}

/** The string with every unpaired surrogate replaced, so it survives the trip to the compiler as valid UTF-8
 *  and its byte length is what the compiler counts. */
function wellFormed(text: string): string {
   let result = ''
   for (const character of text) {
      result += character.length === 1 && isSurrogate(character.charCodeAt(0)) ? REPLACEMENT_CHARACTER : character
   }
   return result
}

// ##########
// # WRITER #
// ##########

export class SourceWriter {
   private readonly chunks: string[] = []
   private byteLength = 0
   private newlineCount = 0
   private state: MarkupState = markerPositionState()
   private readonly nodes: NodeDraft[] = []
   private readonly leaves: LeafMap[] = []
   private readonly owners: OwnerSpan[] = []

   private readonly file:      string
   /** Shared by every writer of one bundle, keyed by path. */
   private readonly sideFiles: Map<string, SourceWriter>

   constructor(file: string = MAIN_FILE, sideFiles: Map<string, SourceWriter> = new Map()) {
      this.file = file
      this.sideFiles = sideFiles
   }

   /** True while nothing has been written. */
   get isEmpty(): boolean {
      return this.byteLength === 0
   }

   // ==== Syntax and text ====

   /** Emitter-authored Typst, written verbatim. */
   syntax(text: string): void {
      if (text.length === 0) return
      this.push(wellFormed(text))
      this.state = stateAfterSyntax(this.state, text)
   }

   /** Model text owned by no leaf (the document title, a section heading), escaped like a leaf. */
   text(value: string): void {
      this.state = markerPositionState()
      this.writeText(value, 0, null)
   }

   /** One text leaf of a node: each run's opening syntax, its escaped text, its closing syntax, recorded as a
    *  leaf with its segment table. A leaf may sit where markup markers are live, so it starts escaping as if it
    *  were at a line start. A `marker` is written first, its glyph a blank segment at the leaf's start. */
   leaf(nodeId: string, field: LeafField, runs: readonly LeafRun[], marker?: BlankMarker): void {
      this.state = markerPositionState()
      const segments: LeafSegment[] = []
      const record = (segment: LeafSegment): void => {
         const last = segments[segments.length - 1]
         const extendsText = segment.kind === 'text' && last?.kind === 'text'
            && last.sourceEnd === segment.sourceStart && last.modelEnd === segment.modelStart
         if (extendsText) {
            last.sourceEnd = segment.sourceEnd
            last.modelEnd = segment.modelEnd
         } else {
            segments.push(segment)
         }
      }
      if (marker !== undefined) {
         this.recordSyntax(marker.open, 0, record)
         const sourceStart = this.byteLength
         this.syntax(marker.glyph)
         record({ sourceStart, sourceEnd: this.byteLength, modelStart: 0, modelEnd: 0, kind: 'blank' })
         this.recordSyntax(marker.close, 0, record)
      }
      let modelOffset = 0
      for (const run of runs) {
         const modelEnd = modelOffset + run.text.length
         if (run.atom === null) {
            record({ sourceStart: this.byteLength, sourceEnd: this.byteLength, modelStart: modelOffset, modelEnd, kind: 'atom' })
         } else if (run.atom !== undefined) {
            this.recordSyntax(run.open, modelOffset, record)
            const sourceStart = this.byteLength
            // Written as syntax so the escape state knows an expression just closed: a `(`, `.` or `;` typed
            // right after the chip is escaped instead of continuing the call.
            this.syntax(`#${run.atom}`)
            record({ sourceStart, sourceEnd: this.byteLength, modelStart: modelOffset, modelEnd, kind: 'atom' })
            this.recordSyntax(run.close, modelEnd, record)
         } else {
            this.recordSyntax(run.open, modelOffset, record)
            this.writeText(run.text, modelOffset, record)
            this.recordSyntax(run.close, modelEnd, record)
         }
         modelOffset = modelEnd
      }
      this.leaves.push({ nodeId, field, file: this.file, modelText: runs.map(run => run.text).join(''), segments })
   }

   // ==== Structure ====

   /** Writes one model node, its byte range recorded under `nodeId`. `build` writes the node's source into a
    *  child writer; when it writes nothing, nothing is written (not even `leading`) and false comes back.
    *  `leading` is syntax written before the node, outside its range (a separator). `anchor` is the label the
    *  node's source ends with, for a node with nothing drawable to hit; `measuresOverflow` asks the compiler how far
    *  the content of that labeled box runs past it; `repeat` marks a node whose copies carry copy labels. */
   node(
      nodeId:  string,
      kind:    string,
      build:   (writer: SourceWriter) => void,
      options: { leading?: string; anchor?: string; measuresOverflow?: boolean; repeat?: boolean } = {},
   ): boolean {
      const child = this.child()
      build(child)
      if (child.isEmpty) return false
      if (options.leading !== undefined) this.syntax(options.leading)
      const index = this.nodes.length
      this.nodes.push({
         nodeId, kind,
         start:      this.byteLength,
         end:        this.byteLength + child.byteLength,
         lineOffset: this.newlineCount,
         parent:     -1,
         ...(options.anchor === undefined ? {} : { anchor: options.anchor }),
         ...(options.measuresOverflow === true ? { measuresOverflow: true } : {}),
         ...(options.repeat === true ? { repeat: true } : {}),
      })
      this.append(child, index)
      return true
   }

   /** Writes `open`, the source `build` writes, then `close`, or nothing at all when `build` writes nothing. */
   wrapped(open: string, close: string, build: (writer: SourceWriter) => void): boolean {
      const child = this.child()
      build(child)
      if (child.isEmpty) return false
      this.syntax(open)
      this.append(child, -1)
      this.syntax(close)
      return true
   }

   /** Records the bytes `build` writes here as owned by no node. */
   owned(owner: OwnerSpan['owner'], build: (writer: SourceWriter) => void): void {
      const start = this.byteLength
      build(this)
      if (this.byteLength > start) this.owners.push({ owner, file: this.file, start, end: this.byteLength })
   }

   /** True once the side file at `path` has been built. */
   hasSideFile(path: string): boolean {
      return this.sideFiles.has(path)
   }

   /** Builds the side file at `path` (a virtual path such as `/math/<id>.typ`) with its own writer. */
   sideFile(path: string, build: (writer: SourceWriter) => void): void {
      const writer = new SourceWriter(path, this.sideFiles)
      build(writer)
      this.sideFiles.set(path, writer)
   }

   /** A writer for a fragment written apart, appended later by `appendFragment`: the same file, side files of its
    *  own. A finished fragment is never written to again, so it can be appended any number of times. */
   detached(): SourceWriter {
      return new SourceWriter(this.file, new Map())
   }

   /** Appends a fragment from `detached` as if it had been written here: its offsets rebased, its side files
    *  added. */
   appendFragment(fragment: SourceWriter): void {
      this.append(fragment, -1)
      for (const [path, writer] of fragment.sideFiles) this.sideFiles.set(path, writer)
   }

   /** The main source, the side files in path order, and the map of all of them. Called on the main writer. */
   finish(): WrittenSource {
      const sideWriters = [...this.sideFiles.entries()].sort(([first], [second]) => (first < second ? -1 : first > second ? 1 : 0))
      const writers = [this as SourceWriter, ...sideWriters.map(([, writer]) => writer)]
      const nodes: NodeSpan[] = []
      for (const writer of writers) {
         const base = nodes.length
         for (const draft of writer.nodes) {
            nodes.push({
               nodeId:           draft.nodeId,
               kind:             draft.kind,
               file:             writer.file,
               start:            draft.start,
               end:              draft.end,
               contentStartLine: draft.lineOffset + 1,
               parent:           draft.parent === -1 ? -1 : draft.parent + base,
               ...(draft.anchor === undefined ? {} : { anchor: draft.anchor }),
               ...(draft.measuresOverflow === undefined ? {} : { measuresOverflow: draft.measuresOverflow }),
               ...(draft.repeat === undefined ? {} : { repeat: draft.repeat }),
            })
         }
      }
      return {
         main:      this.chunks.join(''),
         sideFiles: sideWriters.map(([path, writer]) => ({ path, text: writer.chunks.join('') })),
         sourceMap: {
            nodes,
            leaves: writers.flatMap(writer => writer.leaves),
            owners: writers.flatMap(writer => writer.owners),
         },
      }
   }

   // ==== Internals ====

   private child(): SourceWriter {
      return new SourceWriter(this.file, this.sideFiles)
   }

   private push(text: string): void {
      this.chunks.push(text)
      this.byteLength += utf8Length(text)
      for (let index = text.indexOf('\n'); index !== -1; index = text.indexOf('\n', index + 1)) this.newlineCount += 1
   }

   /** Appends a finished child writer, rebasing its offsets; its top-level spans get `rootParent` as parent. */
   private append(child: SourceWriter, rootParent: number): void {
      const byteBase = this.byteLength
      const lineBase = this.newlineCount
      const nodeBase = this.nodes.length
      for (const draft of child.nodes) {
         this.nodes.push({
            ...draft,
            start:      draft.start + byteBase,
            end:        draft.end + byteBase,
            lineOffset: draft.lineOffset + lineBase,
            parent:     draft.parent === -1 ? rootParent : draft.parent + nodeBase,
         })
      }
      for (const leaf of child.leaves) {
         this.leaves.push({
            ...leaf,
            segments: leaf.segments.map(segment => ({
               ...segment, sourceStart: segment.sourceStart + byteBase, sourceEnd: segment.sourceEnd + byteBase,
            })),
         })
      }
      for (const owned of child.owners) {
         this.owners.push({ ...owned, start: owned.start + byteBase, end: owned.end + byteBase })
      }
      this.chunks.push(child.chunks.join(''))
      this.byteLength += child.byteLength
      this.newlineCount += child.newlineCount
      this.state = child.state
   }

   private recordSyntax(syntax: string, modelOffset: number, record: (segment: LeafSegment) => void): void {
      if (syntax.length === 0) return
      const sourceStart = this.byteLength
      this.syntax(syntax)
      record({ sourceStart, sourceEnd: this.byteLength, modelStart: modelOffset, modelEnd: modelOffset, kind: 'syntax' })
   }

   /** Writes model text as escaped markup, one code point at a time. `modelBase` is the UTF-16 offset of the
    *  text's first unit in its leaf; `record` receives each segment, or is null for text owned by no leaf. */
   private writeText(text: string, modelBase: number, record: ((segment: LeafSegment) => void) | null): void {
      const characters = Array.from(text)
      // Nothing written here holds a newline, so the text is gathered and pushed once, the byte count kept live.
      let written = ''
      let modelOffset = modelBase
      let index = 0
      while (index < characters.length) {
         const character = characters[index]
         const next = characters[index + 1]
         const sourceStart = this.byteLength
         let output: string
         let kind: SegmentKind
         let modelWidth = character.length
         let consumed = 1

         if (isTypstNewline(character)) {
            if (character === '\r' && next === '\n') {
               modelWidth = 2
               consumed = 2
            }
            output = LINE_BREAK
            kind = 'linebreak'
            this.state = { ...this.state, afterExpression: false }
         } else if (character === OBJECT_REPLACEMENT_CHARACTER) {
            // The placeholder a chip is stored as, left without its field (a pasted chip): it never prints.
            output = ''
            kind = 'escape'
         } else if (character.length === 1 && isSurrogate(character.charCodeAt(0))) {
            output = REPLACEMENT_CHARACTER
            kind = 'escape'
            this.state = stateAfterCharacter(this.state, REPLACEMENT_CHARACTER)
         } else {
            const escaped = needsEscape(character, characters[index - 1], next, characters[index + 2], this.state)
            output = escaped ? `\\${character}` : character
            kind = escaped ? 'escape' : 'text'
            this.state = stateAfterCharacter(this.state, character)
         }

         written += output
         this.byteLength += utf8Length(output)
         record?.({ sourceStart, sourceEnd: this.byteLength, modelStart: modelOffset, modelEnd: modelOffset + modelWidth, kind })
         modelOffset += modelWidth
         index += consumed
      }
      if (written.length > 0) this.chunks.push(written)
   }
}
