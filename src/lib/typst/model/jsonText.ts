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

/** The keys from an item to an array whose items have the item's own shape (a tree's sub-items): 'sub_lines', or
 *  'meta' then 'children'. */
export type SubItemRoute = readonly string[]

/** One key on the way to the objects an edit reaches. `array` steps into every item of its array; each route in
 *  `nested` then reaches those items' sub-items too, at every depth. */
export interface JsonKeyStep {
   key:     string
   array:   boolean
   nested?: readonly SubItemRoute[]
}

/** A node with its steps from the root, then every sub-item `routes` reach under it, at every depth, in reading
 *  order (an item before its sub-items). Without routes, the node alone. */
export function withSubItems(node: JsonNode, steps: readonly JsonStep[], routes: readonly SubItemRoute[] | undefined): { node: JsonNode; steps: JsonStep[] }[] {
   const found: { node: JsonNode; steps: JsonStep[] }[] = []
   const visit = (current: JsonNode, at: JsonStep[]): void => {
      found.push({ node: current, steps: at })
      for (const route of routes ?? []) {
         let holder: JsonNode | null = current
         const routeSteps = [...at]
         for (const key of route) {
            const member: JsonMember | undefined = holder?.kind === 'object' ? holder.members.find(candidate => candidate.key === key) : undefined
            holder = member?.value ?? null
            routeSteps.push(key)
         }
         if (holder?.kind === 'array') holder.items.forEach((item, index) => visit(item, [...routeSteps, index]))
      }
   }
   visit(node, [...steps])
   return found
}

/** The objects reached by walking `keys` from the root, stepping into every item of an array met on the
 *  way ('items' then 'qty' visits the object of every item), and into the sub-items of each at every depth where
 *  the step names them. */
function objectsAlong(root: JsonNode, keys: readonly JsonKeyStep[]): Extract<JsonNode, { kind: 'object' }>[] {
   let current: JsonNode[] = [root]
   for (const { key, array, nested } of keys) {
      const next: JsonNode[] = []
      for (const node of current) {
         if (node.kind !== 'object') continue
         const member = node.members.find(candidate => candidate.key === key)
         if (member === undefined) continue
         if (array) {
            if (member.value.kind === 'array') for (const item of member.value.items) next.push(...withSubItems(item, [], nested).map(found => found.node))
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
 *  `parentKeys` lists the keys above the member; an array key steps into each of its items, and into their
 *  sub-items at every depth when it names them. */
export function renameJsonKeys(text: string, parentKeys: readonly JsonKeyStep[], from: string, to: string): KeyRenameOutcome {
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

// ==== Array items ====

/** The indentation one level adds in a text: the first member's of the root object when it sits on its own line,
 *  two spaces otherwise. */
export function jsonIndentUnit(text: string): string {
   const result = readJsonText(text)
   if (!result.ok || result.tree.kind !== 'object') return '  '
   const first = result.tree.members[0]
   if (first === undefined || !text.slice(result.tree.start, first.keyStart).includes('\n')) return '  '
   const unit = indentAt(text, first.keyStart).slice(indentAt(text, result.tree.start).length)
   return unit === '' ? '  ' : unit
}

/** The text of a node with the indentation of the line it starts on taken off its later lines, so it can be written
 *  again at another depth (insertJsonItem puts the new indentation back). */
export function jsonNodeText(text: string, node: JsonNode): string {
   const own = indentAt(text, node.start)
   const lines = text.slice(node.start, node.end).split('\n')
   return lines.map((line, index) => (index > 0 && line.startsWith(own) ? line.slice(own.length) : line)).join('\n')
}

function indented(itemText: string, indent: string): string {
   return itemText.split('\n').join(`\n${indent}`)
}

/** An array holding one item, laid out like the object it is written into: on lines of its own, one level in, when
 *  that object spans lines; inline otherwise. `lineIndent` is the indentation of the member's line. */
function oneItemArrayText(itemText: string, multiline: boolean, lineIndent: string, unit: string): string {
   if (!multiline) return `[${indented(itemText, lineIndent)}]`
   const inner = lineIndent + unit
   return `[\n${inner}${indented(itemText, inner)}\n${lineIndent}]`
}

function spansLines(text: string, node: JsonNode): boolean {
   return text.slice(node.start, node.end).includes('\n')
}

/** Inserts an item, given as jsonNodeText gives it, at `index` in the array at `arraySteps`, laid out like the items
 *  around it: on its own line at their indentation when they sit on lines of their own, after a comma and a space
 *  otherwise; an empty array takes it on a line of its own when the object holding the array spans lines. Null when
 *  the text is not JSON, no array sits there or the index is out of range. */
export function insertJsonItem(text: string, arraySteps: readonly JsonStep[], index: number, itemText: string): string | null {
   const result = readJsonText(text)
   if (!result.ok) return null
   const array = jsonNodeAt(result.tree, arraySteps)
   if (array === null || array.kind !== 'array' || !Number.isInteger(index) || index < 0 || index > array.items.length) return null
   if (array.items.length === 0) {
      const holder = jsonNodeAt(result.tree, arraySteps.slice(0, -1))
      const multiline = holder !== null && spansLines(text, holder)
      return applyReplacements(text, [{ start: array.start, end: array.end, text: oneItemArrayText(itemText, multiline, indentAt(text, array.start), jsonIndentUnit(text)) }])
   }
   const ownLines = text.slice(array.start + 1, array.items[0].start).includes('\n')
   const neighbour = array.items[Math.max(0, index - 1)]
   const indent = indentAt(text, neighbour.start)
   const placed = indented(itemText, indent)
   const separator = ownLines ? `,\n${indent}` : ', '
   if (index === 0) return applyReplacements(text, [{ start: neighbour.start, end: neighbour.start, text: placed + separator }])
   return applyReplacements(text, [{ start: neighbour.end, end: neighbour.end, text: separator + placed }])
}

/** Adds an item, given as jsonNodeText gives it, at the end of the array under `key` in the object at `objectSteps`,
 *  creating the array when the key is missing or holds null. Null when the text is not JSON, no object sits there,
 *  or the key holds anything else than an array or null. */
export function appendJsonItem(text: string, objectSteps: readonly JsonStep[], key: string, itemText: string): string | null {
   const result = readJsonText(text)
   if (!result.ok) return null
   const object = jsonNodeAt(result.tree, objectSteps)
   if (object === null || object.kind !== 'object') return null
   const member = object.members.find(candidate => candidate.key === key)
   const unit = jsonIndentUnit(text)
   const multiline = spansLines(text, object) && object.members.length > 0
   if (member === undefined) {
      const lineIndent = indentAt(text, object.members.length === 0 ? object.start : object.members[object.members.length - 1].keyStart)
      return applyReplacements(text, [appendMember(text, object, key, oneItemArrayText(itemText, multiline, lineIndent, unit))])
   }
   if (member.value.kind === 'array') return insertJsonItem(text, [...objectSteps, key], member.value.items.length, itemText)
   if (text.slice(member.value.start, member.value.end) !== 'null') return null
   return applyReplacements(text, [{ start: member.value.start, end: member.value.end, text: oneItemArrayText(itemText, multiline, indentAt(text, member.keyStart), unit) }])
}

/** Removes the item at `index` of the array at `arraySteps` with the comma that separated it, so the items around
 *  it keep their layout. Null when the text is not JSON or the item is not there. */
export function removeJsonItem(text: string, arraySteps: readonly JsonStep[], index: number): string | null {
   const result = readJsonText(text)
   if (!result.ok) return null
   const array = jsonNodeAt(result.tree, arraySteps)
   if (array === null || array.kind !== 'array' || !Number.isInteger(index) || index < 0 || index >= array.items.length) return null
   if (array.items.length === 1) return applyReplacements(text, [{ start: array.start + 1, end: array.end - 1, text: '' }])
   const item = array.items[index]
   const replacement = index > 0
      ? { start: array.items[index - 1].end, end: item.end, text: '' }
      : { start: item.start, end: array.items[1].start, text: '' }
   return applyReplacements(text, [replacement])
}

/** Moves the item at `from` of the array at `arraySteps` to `to`, its place once moved. The items trade places and
 *  every separator stays where it was. Null when the text is not JSON or either place is out of range. */
export function moveJsonItem(text: string, arraySteps: readonly JsonStep[], from: number, to: number): string | null {
   const result = readJsonText(text)
   if (!result.ok) return null
   const array = jsonNodeAt(result.tree, arraySteps)
   if (array === null || array.kind !== 'array') return null
   const count = array.items.length
   if (![from, to].every(place => Number.isInteger(place) && place >= 0 && place < count)) return null
   if (from === to) return text
   const order = array.items.map((_, index) => index)
   const [moved] = order.splice(from, 1)
   order.splice(to, 0, moved)
   const replacements = order.flatMap((source, slot) => {
      if (source === slot) return []
      const target = array.items[slot]
      return [{ start: target.start, end: target.end, text: text.slice(array.items[source].start, array.items[source].end) }]
   })
   return applyReplacements(text, replacements)
}
