/*
 * A field as one line of text, both ways: "lines[]?  number, EUR, 2 decimals  # note". A line reads into settings, and
 * an edited line is applied as the difference between what it said and what it says now, so a setting the notation
 * cannot say (a label) is never touched. A line that does not read changes nothing; `problem` says why, in no language.
 */

// -- Utils Imports --
import { isDataKey } from '../model/dataPath'
import { effectiveFormat, printedType } from '../model/pressFields'

// -- Type Imports --
import type { FieldPropertiesPatch } from '../model/pressFieldRetype'
import type { DataField, DataFieldFormat, DataFieldType } from '../model/types'

// #########
// # TYPES #
// #########

/** The types a line names: a list is written as its items' type after '[]'. */
export type WrittenType = Exclude<DataFieldType, 'array'>

export interface LineSettings {
   name:       string
   isList:     boolean
   isOptional: boolean
   /** Null when the line names none: a new field is then text (a list, of objects), an existing one keeps its own. */
   type:       WrittenType | null
   /** The list around whose items this list repeats. */
   sameAs:     string | null
   /** Undefined is the type's own format. */
   format?:    DataFieldFormat
   currency?:  string
   digits?:    number
   note:       string
}

export type LineProblem =
   | { code: 'name' }
   | { code: 'taken'; name: string }
   | { code: 'sameAs' }
   | { code: 'type'; word: string }
   | { code: 'format'; word: string; type: WrittenType }

export type LineReading =
   | { status: 'read'; settings: LineSettings }
   /** Nothing wrong yet: the line stops in the middle of a word or after a comma. */
   | { status: 'unfinished' }
   | { status: 'problem'; problem: LineProblem }

export interface LineContext {
   takenNames: ReadonlySet<string>
   /** The name of the list directly around the field, the only one "same as" may name. */
   listAround: string | null
}

export interface LineToken {
   text: string
   kind: 'name' | 'mark' | 'keyword' | 'format' | 'comma' | 'note' | 'plain'
}

export type SuggestedWord =
   | { kind: 'type'; word: string; type: WrittenType; isList: boolean }
   | { kind: 'same'; word: string }
   | { kind: 'format'; word: string; type: WrittenType; settings: Pick<LineSettings, 'format' | 'currency' | 'digits'> }

export interface LineSuggestions {
   /** The part of the text a taken word replaces. */
   start:     number
   end:       number
   options:   SuggestedWord[]
   /** The whole word at the caret. */
   current:   string
   /** The caret stands after half of an offered word. */
   isPartial: boolean
}

// #############
// # CONSTANTS #
// #############

export const WRITTEN_TYPES: readonly WrittenType[] = ['string', 'number', 'date', 'boolean', 'color', 'image', 'object']

/** The columns the types and the notes line up on, two fewer per level of indent. */
const TYPE_COLUMN = 21
const NOTE_COLUMN = 41
const INDENT = 2

const LINE_PATTERN = /^([A-Za-z_][\w-]*)(\[\])?(\?)?(?:\s+(.*))?$/
const HALF_NAME_PATTERN = /^[A-Za-z_][\w-]*\[$/
const CURRENCY_PATTERN = /^[A-Z]{3}$/
const DECIMALS_PATTERN = /^(\d{1,2}) decimals?$/
const HALF_CURRENCY_PATTERN = /^[A-Z]{1,2}$/
const HALF_DECIMALS_PATTERN = /^\d{1,2}(?: (d[a-z]*))?$/
const MAX_DECIMALS = 15

const DATE_FORMATS: Record<string, DataFieldFormat | undefined> = { long: undefined, short: 'shortDate', iso: 'isoDate' }
const NUMBER_FORMATS: Record<string, DataFieldFormat | undefined> = { plain: undefined, amount: 'amount', money: 'money', percent: 'percent' }

// ###########
// # WRITING #
// ###########

function decimalsWord(digits: number): string {
   return `${digits} ${digits === 1 ? 'decimal' : 'decimals'}`
}

function formatWords(field: DataField): string[] {
   const format = effectiveFormat(field)
   const digits = field.digits === undefined ? [] : [decimalsWord(field.digits)]
   switch (format) {
      case 'date':      return ['long']
      case 'shortDate': return ['short']
      case 'isoDate':   return ['iso']
      case 'money':     return [field.currency ?? 'money', ...digits]
      case 'amount':
      case 'percent':   return [format, ...digits]
      case 'number':    return digits
      default:          return []
   }
}

/** What follows the name: "number, EUR", or "same as lines". */
export function typeWords(field: DataField, listAround: string | null): string {
   if (field.recursive === true) return `same as ${listAround ?? ''}`.trimEnd()
   const type = printedType(field) === 'array' ? 'object' : printedType(field)
   return [type, ...formatWords(field)].join(', ')
}

export interface LineLook {
   depth:      number
   isOptional: boolean
   listAround: string | null
}

export function lineText(field: DataField, { depth, isOptional, listAround }: LineLook): string {
   const name = `${field.key}${field.type === 'array' ? '[]' : ''}${isOptional ? '?' : ''}`
   const head = `${name.padEnd(Math.max(name.length + 1, TYPE_COLUMN - depth * INDENT))}${typeWords(field, listAround)}`
   // A note is one line here, whatever breaks it was given elsewhere.
   const note = (field.note ?? '').replace(/\s+/g, ' ').trim()
   return note === '' ? head : `${head.padEnd(NOTE_COLUMN - depth * INDENT)}  # ${note}`
}

// ###########
// # READING #
// ###########

function splitNote(text: string): { body: string; note: string } {
   const hash = text.indexOf('#')
   return hash === -1 ? { body: text, note: '' } : { body: text.slice(0, hash), note: text.slice(hash + 1).trim() }
}

function isHalfOf(word: string, words: readonly string[]): boolean {
   return words.some(whole => whole !== word && whole.startsWith(word))
}

type FormatSettings = Pick<LineSettings, 'format' | 'currency' | 'digits'>
type FormatReading = { status: 'read'; settings: FormatSettings } | Exclude<LineReading, { status: 'read' }>

/** One word after the type, or null when it is no format of it. */
function readFormatWord(word: string, type: WrittenType): FormatSettings | null {
   if (type === 'date') return Object.hasOwn(DATE_FORMATS, word) ? { format: DATE_FORMATS[word] } : null
   if (type !== 'number') return null
   if (Object.hasOwn(NUMBER_FORMATS, word)) return { format: NUMBER_FORMATS[word] }
   if (CURRENCY_PATTERN.test(word)) return { format: 'money', currency: word }
   const decimals = DECIMALS_PATTERN.exec(word)
   return decimals !== null && Number(decimals[1]) <= MAX_DECIMALS ? { digits: Number(decimals[1]) } : null
}

function isHalfFormat(word: string, type: WrittenType): boolean {
   if (type === 'date') return isHalfOf(word, Object.keys(DATE_FORMATS))
   if (type !== 'number') return false
   const decimals = HALF_DECIMALS_PATTERN.exec(word)
   if (decimals !== null) return decimals[1] === undefined || isHalfOf(decimals[1], ['decimals'])
   return HALF_CURRENCY_PATTERN.test(word) || isHalfOf(word, Object.keys(NUMBER_FORMATS))
}

/** The words after the type: one format, and for a number its decimals too, in any order. */
function readFormats(words: readonly string[], type: WrittenType): FormatReading {
   const settings: FormatSettings = {}
   let styles = 0
   let decimals = 0
   for (const word of words) {
      if (word === '') return { status: 'unfinished' }
      const read = readFormatWord(word, type)
      if (read === null && isHalfFormat(word, type)) return { status: 'unfinished' }
      if (read !== null && read.digits !== undefined) decimals += 1
      else styles += 1
      if (read === null || styles > 1 || decimals > 1) return { status: 'problem', problem: { code: 'format', word, type } }
      Object.assign(settings, read)
   }
   return { status: 'read', settings }
}

export function readLine(text: string, { takenNames, listAround }: LineContext): LineReading {
   const { body, note } = splitNote(text)
   const trimmed = body.trim()
   if (trimmed === '' || HALF_NAME_PATTERN.test(trimmed)) return { status: 'unfinished' }
   const parts = LINE_PATTERN.exec(trimmed)
   if (parts === null || !isDataKey(parts[1])) return { status: 'problem', problem: { code: 'name' } }
   const [, name, brackets, question] = parts
   if (takenNames.has(name)) return { status: 'problem', problem: { code: 'taken', name } }
   const isList = brackets !== undefined
   const settings: LineSettings = { name, isList, isOptional: question !== undefined, type: null, sameAs: null, note }
   const words = (parts[4] ?? '').split(',').map(word => word.trim().replace(/\s+/g, ' '))
   const [typeWord, ...formats] = words

   if (typeWord === '') return formats.length === 0 ? { status: 'read', settings } : { status: 'unfinished' }
   const same = /^same as (\S+)$/.exec(typeWord)
   if (same !== null) {
      if (isList && listAround !== null && isHalfOf(same[1], [listAround])) return { status: 'unfinished' }
      if (!isList || same[1] !== listAround || formats.length > 0) return { status: 'problem', problem: { code: 'sameAs' } }
      return { status: 'read', settings: { ...settings, sameAs: listAround } }
   }
   const type = WRITTEN_TYPES.find(candidate => candidate === typeWord)
   if (type === undefined) {
      if (formats.length === 0 && isHalfOf(typeWord, [...WRITTEN_TYPES, 'same as '])) return { status: 'unfinished' }
      return { status: 'problem', problem: { code: 'type', word: typeWord } }
   }
   const read = readFormats(formats, type)
   return read.status === 'read' ? { status: 'read', settings: { ...settings, type, ...read.settings } } : read
}

/** What the difference between two readings of a line changes in its field. The name and the mark for an optional field
 *  are the caller's: one moves samples, the other is settled against them. */
export function linePatch(before: LineSettings, after: LineSettings): FieldPropertiesPatch {
   const patch: FieldPropertiesPatch = {}
   if (before.note !== after.note) patch.note = after.note === '' ? undefined : after.note
   if (after.sameAs !== null) return before.sameAs === after.sameAs ? patch : { ...patch, type: 'array', itemType: 'object', recursive: true }

   const type = after.type ?? before.type ?? (before.sameAs === null ? (after.isList ? 'object' : 'string') : 'object')
   const isRetyped = type !== before.type || after.isList !== before.isList || before.sameAs !== null
   if (isRetyped) {
      Object.assign(patch, after.isList ? { type: 'array', itemType: type } : { type })
      if (before.sameAs !== null && after.isList) patch.recursive = undefined
   }
   // A line whose type was wiped says nothing of the format either.
   if (after.type === null) return patch
   if (isRetyped || before.format !== after.format) patch.format = after.format
   if (isRetyped || before.currency !== after.currency) patch.currency = after.currency
   if (isRetyped || before.digits !== after.digits) patch.digits = after.digits
   return patch
}

/** What a new line is compared with. */
export function newLineSettings(name: string): LineSettings {
   return { name, isList: false, isOptional: false, type: null, sameAs: null, note: '' }
}

// ############
// # PAINTING #
// ############

/** The line cut into its parts, whose texts join back into it exactly. */
export function lineTokens(text: string): LineToken[] {
   const hash = text.indexOf('#')
   const body = hash === -1 ? text : text.slice(0, hash)
   const [, name, marks, rest] = /^(\s*[\w-]*)([[\]?]*)(.*)$/s.exec(body)!
   const tokens: LineToken[] = [{ text: name, kind: 'name' }, { text: marks, kind: 'mark' }]
   rest.split(/(,)/).forEach((part, index) => {
      if (part === ',') return tokens.push({ text: part, kind: 'comma' })
      const [, before, word, after] = /^(\s*)(.*?)(\s*)$/s.exec(part)!
      const same = /^(same as)(\s+)(\S+)$/.exec(word)
      tokens.push({ text: before, kind: 'plain' })
      if (same !== null) tokens.push({ text: same[1], kind: 'keyword' }, { text: same[2], kind: 'plain' }, { text: same[3], kind: 'name' })
      else tokens.push({ text: word, kind: index > 0 ? 'format' : WRITTEN_TYPES.some(type => type === word) ? 'keyword' : 'plain' })
      return tokens.push({ text: after, kind: 'plain' })
   })
   if (hash !== -1) tokens.push({ text: text.slice(hash), kind: 'note' })
   return tokens.filter(token => token.text !== '')
}

// ###############
// # SUGGESTIONS #
// ###############

function typeOptions(isList: boolean, listAround: string | null): SuggestedWord[] {
   const types = WRITTEN_TYPES.map((type): SuggestedWord => ({ kind: 'type', word: type, type, isList }))
   return isList && listAround !== null ? [{ kind: 'same', word: `same as ${listAround}` }, ...types] : types
}

/** The formats of a type, a currency the line already names offered in place of the euro. */
function formatOptions(type: WrittenType, isFirst: boolean, current: string): SuggestedWord[] {
   const currency = CURRENCY_PATTERN.test(current) ? current : 'EUR'
   const words = type === 'date' && isFirst ? ['long', 'short', 'iso']
      : type !== 'number' ? []
         : isFirst ? ['plain', currency, 'amount', 'percent', '2 decimals'] : ['2 decimals']
   return words.map(word => ({ kind: 'format', word, type, settings: readFormatWord(word, type) ?? {} }))
}

/** The words that may stand at the caret: the types after a name, the formats after a comma. */
export function suggestionsAt(text: string, caret: number, listAround: string | null): LineSuggestions | null {
   const hash = text.indexOf('#')
   const body = hash === -1 ? text : text.slice(0, hash)
   if (caret > body.length) return null
   const head = /^\s*[A-Za-z_][\w-]*(\[\])?\??\s+/.exec(body)
   if (head === null || caret < head[0].length) return null

   const comma = body.lastIndexOf(',', caret - 1)
   const isType = comma < head[0].length
   const partStart = isType ? head[0].length : comma + 1
   const start = partStart + /^\s*/.exec(body.slice(partStart, caret))![0].length
   const nextComma = body.indexOf(',', caret)
   const current = body.slice(start, nextComma === -1 ? body.length : nextComma).trimEnd()
   const typed = body.slice(start, caret).trimStart()

   const words = body.slice(head[0].length).split(',').map(word => word.trim())
   const type = WRITTEN_TYPES.find(candidate => candidate === words[0])
   if (!isType && type === undefined) return null
   const isFirst = body.slice(head[0].length, caret).split(',').length === 2
   const all = isType ? typeOptions(head[1] !== undefined, listAround) : formatOptions(type!, isFirst, current)
   const isWhole = all.some(option => option.word === current)
   const options = isWhole || typed === '' ? all : all.filter(option => option.word.startsWith(typed))
   return options.length === 0 ? null : { start, end: start + Math.max(current.length, caret - start), options, current, isPartial: typed !== '' && !isWhole }
}

/** The line with a word taken from the list. Taking a type drops the formats that no longer read after it. */
export function withSuggestion(text: string, { start, end }: LineSuggestions, option: SuggestedWord): { text: string; caret: number } {
   const caret = start + option.word.length
   const after = text.slice(end)
   const taken = `${text.slice(0, start)}${option.word}${after}`
   if (option.kind === 'format') return { text: taken, caret }
   const formats = /^\s*,[^#]*/.exec(after)
   if (formats === null) return { text: taken, caret }
   const words = formats[0].split(',').slice(1).map(word => word.trim())
   if (option.kind === 'type' && readFormats(words, option.type).status === 'read') return { text: taken, caret }
   const rest = after.slice(formats[0].length)
   return { text: `${text.slice(0, start)}${option.word}${rest === '' ? '' : `  ${rest}`}`, caret }
}
