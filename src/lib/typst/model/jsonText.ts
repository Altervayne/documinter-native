/*
 * A strict JSON reader that keeps where every key and value sits in the text, so a sample's JSON can be
 * edited in place: renaming a key or replacing one value rewrites only those bytes and leaves the rest of
 * the developer's text (spacing, key order, number spelling, escapes) exactly as it was. The value it
 * returns equals JSON.parse's, except that a repeated key keeps its last value in the tree of spans too.
 * Objects and arrays nested deeper than the Typst compiler's JSON reader goes are refused, so the app never
 * accepts data the compile stops on, and a deep text reports a failure instead of overflowing the stack.
 */

// #########
// # TYPES #
// #########

export type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject
export interface JsonObject { [key: string]: JsonValue }

export interface JsonMember {
   key:      string
   keyStart: number
   keyEnd:   number
   value:    JsonNode
}

/** A value and its span [start, end) in the text. */
export type JsonNode =
   | { kind: 'object'; start: number; end: number; members: JsonMember[] }
   | { kind: 'array';  start: number; end: number; items: JsonNode[] }
   | { kind: 'scalar'; start: number; end: number }

export type JsonTextResult =
   | { ok: true; value: JsonValue; tree: JsonNode }
   /** `line` and `column` are 1-based. `reason` is 'tooDeep' for objects and arrays nested more than
    *  `JSON_MAX_DEPTH` deep, absent for text that is not JSON. */
   | { ok: false; reason?: 'tooDeep'; offset: number; line: number; column: number }

/** One step into a JSON value: an object key or an array index. */
export type JsonStep = string | number

// ##########
// # READER #
// ##########

/** The most objects and arrays nested in each other that the compiler's JSON reader (serde_json) takes. */
export const JSON_MAX_DEPTH = 127

class JsonSyntaxError extends Error {
   readonly offset: number
   readonly isTooDeep: boolean

   constructor(offset: number, isTooDeep = false) {
      super('invalid JSON')
      this.offset = offset
      this.isTooDeep = isTooDeep
   }
}

const NUMBER_PATTERN = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y
const WHITESPACE = new Set([' ', '\t', '\n', '\r'])

/** Defines an own property, so a key such as `__proto__` stays data. */
export function setOwn(object: JsonObject, key: string, value: JsonValue): void {
   Object.defineProperty(object, key, { value, enumerable: true, writable: true, configurable: true })
}

class Reader {
   private position = 0
   private depth = 0
   private readonly text: string

   constructor(text: string) {
      this.text = text
   }

   read(): { value: JsonValue; tree: JsonNode } {
      const result = this.readValue()
      this.skipWhitespace()
      if (this.position !== this.text.length) this.fail()
      return result
   }

   private fail(): never {
      throw new JsonSyntaxError(this.position)
   }

   /** Enters an object or an array, refused past the deepest nesting the compiler reads. */
   private enter(): void {
      if (this.depth === JSON_MAX_DEPTH) throw new JsonSyntaxError(this.position, true)
      this.depth += 1
   }

   private leave<Result>(result: Result): Result {
      this.depth -= 1
      return result
   }

   private skipWhitespace(): void {
      while (this.position < this.text.length && WHITESPACE.has(this.text[this.position])) this.position += 1
   }

   private expect(character: string): void {
      if (this.text[this.position] !== character) this.fail()
      this.position += 1
   }

   private readValue(): { value: JsonValue; tree: JsonNode } {
      this.skipWhitespace()
      const start = this.position
      const character = this.text[this.position]
      if (character === '{') return this.readObject()
      if (character === '[') return this.readArray()
      if (character === '"') {
         const value = this.readString()
         return { value, tree: { kind: 'scalar', start, end: this.position } }
      }
      for (const [word, value] of [['true', true], ['false', false], ['null', null]] as const) {
         if (this.text.startsWith(word, start)) {
            this.position += word.length
            return { value, tree: { kind: 'scalar', start, end: this.position } }
         }
      }
      NUMBER_PATTERN.lastIndex = start
      const match = NUMBER_PATTERN.exec(this.text)
      if (match === null) this.fail()
      this.position += match[0].length
      return { value: Number(match[0]), tree: { kind: 'scalar', start, end: this.position } }
   }

   private readString(): string {
      const start = this.position
      this.expect('"')
      while (this.position < this.text.length) {
         const character = this.text[this.position]
         if (character === '"') {
            this.position += 1
            return JSON.parse(this.text.slice(start, this.position)) as string
         }
         if (character === '\\') {
            const escape = this.text[this.position + 1]
            if (escape === 'u') {
               if (!/^[0-9a-fA-F]{4}$/.test(this.text.slice(this.position + 2, this.position + 6))) this.fail()
               this.position += 6
            } else if (escape !== undefined && '"\\/bfnrt'.includes(escape)) {
               this.position += 2
            } else {
               this.fail()
            }
            continue
         }
         if (character < ' ') this.fail()
         this.position += 1
      }
      return this.fail()
   }

   private readObject(): { value: JsonValue; tree: JsonNode } {
      const start = this.position
      this.enter()
      this.expect('{')
      const value: JsonObject = {}
      const members: JsonMember[] = []
      this.skipWhitespace()
      if (this.text[this.position] === '}') {
         this.position += 1
         return this.leave({ value, tree: { kind: 'object', start, end: this.position, members } })
      }
      for (;;) {
         this.skipWhitespace()
         const keyStart = this.position
         const key = this.readString()
         const keyEnd = this.position
         this.skipWhitespace()
         this.expect(':')
         const member = this.readValue()
         setOwn(value, key, member.value)
         const previous = members.findIndex(existing => existing.key === key)
         if (previous !== -1) members.splice(previous, 1)
         members.push({ key, keyStart, keyEnd, value: member.tree })
         this.skipWhitespace()
         if (this.text[this.position] === ',') {
            this.position += 1
            continue
         }
         this.expect('}')
         return this.leave({ value, tree: { kind: 'object', start, end: this.position, members } })
      }
   }

   private readArray(): { value: JsonValue; tree: JsonNode } {
      const start = this.position
      this.enter()
      this.expect('[')
      const value: JsonValue[] = []
      const items: JsonNode[] = []
      this.skipWhitespace()
      if (this.text[this.position] === ']') {
         this.position += 1
         return this.leave({ value, tree: { kind: 'array', start, end: this.position, items } })
      }
      for (;;) {
         const item = this.readValue()
         value.push(item.value)
         items.push(item.tree)
         this.skipWhitespace()
         if (this.text[this.position] === ',') {
            this.position += 1
            continue
         }
         this.expect(']')
         return this.leave({ value, tree: { kind: 'array', start, end: this.position, items } })
      }
   }
}

function lineAndColumn(text: string, offset: number): { line: number; column: number } {
   const before = text.slice(0, offset)
   const lineStart = before.lastIndexOf('\n') + 1
   return { line: before.split('\n').length, column: offset - lineStart + 1 }
}

/** Reads JSON text, strictly (RFC 8259: no comments, no trailing comma), at most `JSON_MAX_DEPTH` objects and
 *  arrays deep. */
export function readJsonText(text: string): JsonTextResult {
   try {
      return { ok: true, ...new Reader(text).read() }
   } catch (error) {
      if (!(error instanceof JsonSyntaxError)) throw error
      return { ok: false, ...(error.isTooDeep ? { reason: 'tooDeep' as const } : {}), offset: error.offset, ...lineAndColumn(text, error.offset) }
   }
}

/** The root object of a JSON text, or null when the text is not JSON or its root is not an object. */
export function readJsonObject(text: string): { value: JsonObject; tree: Extract<JsonNode, { kind: 'object' }> } | null {
   const result = readJsonText(text)
   if (!result.ok || result.tree.kind !== 'object') return null
   return { value: result.value as JsonObject, tree: result.tree }
}

export function isJsonObject(value: JsonValue | undefined): value is JsonObject {
   return value !== null && typeof value === 'object' && !Array.isArray(value)
}

// ###########
// # EDITING #
// ###########

interface TextReplacement {
   start: number
   end:   number
   text:  string
}

function applyReplacements(text: string, replacements: readonly TextReplacement[]): string {
   let next = text
   for (const replacement of [...replacements].sort((first, second) => second.start - first.start)) {
      next = next.slice(0, replacement.start) + replacement.text + next.slice(replacement.end)
   }
   return next
}

/** The objects reached by walking `keys` from the root, stepping into every item of an array met on the
 *  way ('items' then 'qty' visits the object of every item). */
function objectsAlong(root: JsonNode, keys: readonly { key: string; array: boolean }[]): Extract<JsonNode, { kind: 'object' }>[] {
   let current: JsonNode[] = [root]
   for (const { key, array } of keys) {
      const next: JsonNode[] = []
      for (const node of current) {
         if (node.kind !== 'object') continue
         const member = node.members.find(candidate => candidate.key === key)
         if (member === undefined) continue
         if (array) {
            if (member.value.kind === 'array') next.push(...member.value.items)
         } else {
            next.push(member.value)
         }
      }
      current = next
   }
   return current.filter((node): node is Extract<JsonNode, { kind: 'object' }> => node.kind === 'object')
}

export type KeyRenameOutcome =
   | { status: 'renamed'; text: string; count: number }
   /** An object holding the old key already holds the new one. */
   | { status: 'conflict' }
   | { status: 'invalid' }

/** Renames the member `from` to `to` in every object `parentKeys` leads to, rewriting only the key tokens.
 *  `parentKeys` lists the keys above the member; an array key steps into each of its items. */
export function renameJsonKeys(text: string, parentKeys: readonly { key: string; array: boolean }[], from: string, to: string): KeyRenameOutcome {
   const result = readJsonText(text)
   if (!result.ok) return { status: 'invalid' }
   const replacements: TextReplacement[] = []
   for (const object of objectsAlong(result.tree, parentKeys)) {
      const member = object.members.find(candidate => candidate.key === from)
      if (member === undefined) continue
      if (object.members.some(candidate => candidate.key === to)) return { status: 'conflict' }
      replacements.push({ start: member.keyStart, end: member.keyEnd, text: JSON.stringify(to) })
   }
   return { status: 'renamed', text: applyReplacements(text, replacements), count: replacements.length }
}

/** The indentation of the line a position sits on. */
function indentAt(text: string, position: number): string {
   const lineStart = text.lastIndexOf('\n', position - 1) + 1
   return /^[ \t]*/.exec(text.slice(lineStart))?.[0] ?? ''
}

/** A member appended to an object, matching the object's layout: on its own line, indented like the last
 *  member, when the object spans lines; inline otherwise. */
function appendMember(text: string, object: Extract<JsonNode, { kind: 'object' }>, key: string, valueText: string): TextReplacement {
   const entry = `${JSON.stringify(key)}: ${valueText}`
   const last = object.members[object.members.length - 1]
   if (last === undefined) return { start: object.start + 1, end: object.end - 1, text: entry }
   const multiline = text.slice(object.start, object.end).includes('\n')
   const separator = multiline ? `,\n${indentAt(text, last.keyStart)}` : ', '
   return { start: last.value.end, end: last.value.end, text: separator + entry }
}

/** Sets the value at a concrete location (keys and array indices from the root) to `valueText`, a JSON
 *  value's text: the value's bytes are replaced when the key exists, the member is appended to its object
 *  when only the last key is missing. Null when the text is not JSON or the location cannot be reached. */
export function setJsonValue(text: string, steps: readonly JsonStep[], valueText: string): string | null {
   const result = readJsonText(text)
   if (!result.ok || steps.length === 0) return null
   let node: JsonNode = result.tree
   for (let index = 0; index < steps.length; index += 1) {
      const step = steps[index]
      const isLast = index === steps.length - 1
      if (typeof step === 'number') {
         if (node.kind !== 'array' || step < 0 || step >= node.items.length) return null
         const item: JsonNode = node.items[step]
         if (isLast) return applyReplacements(text, [{ start: item.start, end: item.end, text: valueText }])
         node = item
         continue
      }
      if (node.kind !== 'object') return null
      const member: JsonMember | undefined = node.members.find(candidate => candidate.key === step)
      if (member === undefined) return isLast ? applyReplacements(text, [appendMember(text, node, step, valueText)]) : null
      if (isLast) return applyReplacements(text, [{ start: member.value.start, end: member.value.end, text: valueText }])
      node = member.value
   }
   return null
}

export type JsonObjectNode = Extract<JsonNode, { kind: 'object' }>

/** The node at a concrete location (keys and array indices from the root), or null. */
export function jsonNodeAt(tree: JsonNode, steps: readonly JsonStep[]): JsonNode | null {
   let node: JsonNode = tree
   for (const step of steps) {
      if (typeof step === 'number') {
         if (node.kind !== 'array' || step < 0 || step >= node.items.length) return null
         node = node.items[step]
         continue
      }
      if (node.kind !== 'object') return null
      const member: JsonMember | undefined = node.members.find(candidate => candidate.key === step)
      if (member === undefined) return null
      node = member.value
   }
   return node
}

/** Removes the member `key` of the object at `objectSteps` with the comma that separated it, so the members
 *  around it keep their layout. Null when the text is not JSON or the member is not there. */
export function removeJsonMember(text: string, objectSteps: readonly JsonStep[], key: string): string | null {
   const result = readJsonText(text)
   if (!result.ok) return null
   const object = jsonNodeAt(result.tree, objectSteps)
   if (object === null || object.kind !== 'object') return null
   const index = object.members.findIndex(candidate => candidate.key === key)
   if (index === -1) return null
   const member = object.members[index]
   if (object.members.length === 1) return applyReplacements(text, [{ start: object.start + 1, end: object.end - 1, text: '' }])
   // The comma before it goes with it; the first member takes the comma after it instead.
   const replacement = index > 0
      ? { start: object.members[index - 1].value.end, end: member.value.end, text: '' }
      : { start: member.keyStart, end: object.members[1].keyStart, text: '' }
   return applyReplacements(text, [replacement])
}
