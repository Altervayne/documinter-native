/*
 * The search of the schema picker: which schemas hold every word, where each was found, and in what order they show.
 * The texts of a schema are gathered and folded once, by `readSchema`; a letter typed only compares them.
 */

// -- Utils Imports --
import { foldForSearch } from '../../foldForSearch'
import { isJsonObject } from '../model/jsonText'
import { sampleRoot } from '../press/sampleValues'
import { placedFields } from './compareSchemas'

// -- Type Imports --
import type { SchemaRecord } from '../../schemaRecord'
import type { JsonValue } from '../model/jsonText'
import type { DataField, DataPath, DataSample } from '../model/types'
import type { SchemaFollower } from './schemaLibrary'

// #########
// # TYPES #
// #########

/** Where a word was found in a field, the one that says the most first. */
export type FoundPlace = 'path' | 'label' | 'note' | 'value' | 'type'

/** Why a schema is an answer: a field and where in it, or the title of a document using the schema. `more` counts the
 *  others alike. */
export type SearchReason =
   | { by: FoundPlace; field: DataField; path: DataPath; text: string; more: number }
   | { by: 'document'; title: string; more: number }

export interface SchemaAnswer {
   /** The ids of the fields to point out. */
   hits:       string[]
   reasons:    SearchReason[]
   /** 0: found by its name. 1: one field holds the words that are not in the name. 2: the words are spread. */
   closeness:  0 | 1 | 2
}

interface FoldedText {
   text:   string
   folded: string
}

interface SearchedField {
   id:        string
   path:      DataPath
   field:     DataField
   /** The path, with and without the marks of its lists. */
   paths:     string[]
   label:     string
   note:      string
   typeWords: string[]
   values:    FoldedText[]
}

export interface SearchedSchema {
   name:   string
   fields: SearchedField[]
   titles: FoldedText[]
}

// ###########
// # READING #
// ###########

function folded(text: string): FoldedText {
   return { text, folded: foldForSearch(text) }
}

/** The texts and numbers a sample holds for each field, by the same paths as the fields. An embedded image is no text
 *  to look for. */
function gatherValues(value: JsonValue | undefined, path: string, into: Map<string, Set<string>>): void {
   if (Array.isArray(value)) {
      for (const item of value) gatherValues(item, isJsonObject(item) ? `${path}[]` : path, into)
   } else if (value !== undefined && isJsonObject(value)) {
      for (const [key, inside] of Object.entries(value)) gatherValues(inside, path === '' ? key : `${path}.${key}`, into)
   } else if ((typeof value === 'string' && value !== '' && !value.startsWith('data:')) || typeof value === 'number') {
      into.set(path, (into.get(path) ?? new Set()).add(String(value)))
   }
}

function valuesByPath(samples: readonly DataSample[]): Map<string, Set<string>> {
   const values = new Map<string, Set<string>>()
   for (const { json } of samples) gatherValues(sampleRoot(json) ?? undefined, '', values)
   return values
}

/** Everything a search looks at in a schema, folded. `typeWords` are the names of a field's type, in the language of
 *  the app. */
export function readSchema(schema: Pick<SchemaRecord, 'name' | 'published' | 'samples'>, followers: readonly SchemaFollower[], typeWords: (field: DataField) => string[]): SearchedSchema {
   const values = valuesByPath(schema.samples)
   return {
      name:   foldForSearch(schema.name),
      titles: followers.map(({ title }) => folded(title)),
      fields: placedFields(schema.published).map(({ field, path }) => ({
         id:        field.schemaFieldId ?? path,
         path, field,
         paths:     [foldForSearch(path), foldForSearch(path.replaceAll('[]', ''))],
         label:     foldForSearch(field.label ?? ''),
         note:      foldForSearch(field.note ?? ''),
         typeWords: typeWords(field).map(foldForSearch),
         values:    [...values.get(path) ?? []].map(folded),
      })),
   }
}

// #############
// # ANSWERING #
// #############

/** The words of a query, folded. */
export function searchWords(query: string): string[] {
   return foldForSearch(query).split(/\s+/).filter(word => word !== '')
}

/** A type is named by the start of its name from this length on, so "date" finds the dates and "a" finds no array. */
const LEAST_TYPE_WORD = 3

const PLACE_ORDER: readonly FoundPlace[] = ['path', 'label', 'note', 'value', 'type']
/** What is said of a field found in several places at once: the one its path does not already show. */
const TOLD_ORDER: readonly FoundPlace[] = ['note', 'value', 'label', 'path', 'type']

function isAt(place: FoundPlace, field: SearchedField, word: string): boolean {
   switch (place) {
      case 'path':  return field.paths.some(path => path.includes(word))
      case 'label': return field.label.includes(word)
      case 'note':  return field.note.includes(word)
      case 'value': return field.values.some(value => value.folded.includes(word))
      case 'type':  return word.length >= LEAST_TYPE_WORD && field.typeWords.some(name => name.startsWith(word))
   }
}

interface FoundField {
   field: SearchedField
   by:    FoundPlace
}

/** The fields that hold every one of `words`. */
function fieldsWith(fields: readonly SearchedField[], words: readonly string[]): FoundField[] {
   return fields.flatMap(field => {
      const places = words.map(word => PLACE_ORDER.find(place => isAt(place, field, word)))
      return places.includes(undefined) ? [] : [{ field, by: TOLD_ORDER.find(place => places.includes(place)) ?? 'path' }]
   })
}

function toldText({ field, by }: FoundField, words: readonly string[]): string {
   if (by === 'label') return field.field.label ?? ''
   if (by === 'note') return field.field.note ?? ''
   if (by === 'value') return field.values.find(value => words.some(word => value.folded.includes(word)))?.text ?? ''
   return field.path
}

/** The first of the fields found, one found by its path before the others. */
function fieldReason(found: readonly FoundField[], words: readonly string[]): SearchReason {
   const told = found.find(({ by }) => by === 'path') ?? found[0]
   return { by: told.by, field: told.field.field, path: told.field.path, text: toldText(told, words), more: found.length - 1 }
}

function isSameReason(first: SearchReason, second: SearchReason): boolean {
   if (first.by === 'document' || second.by === 'document') return first.by === 'document' && second.by === 'document' && first.title === second.title
   return first.by === second.by && first.path === second.path
}

const NOT_SEARCHED: SchemaAnswer = { hits: [], reasons: [], closeness: 0 }

/** How a schema answers a search, or null. Every word must be found; one field that holds them all is told before words
 *  found here and there, the documents using the schema included. */
export function answerOf(schema: SearchedSchema, words: readonly string[]): SchemaAnswer | null {
   if (words.length === 0) return NOT_SEARCHED
   const idsOf = (found: readonly FoundField[]): string[] => found.map(({ field }) => field.id)
   const titleReason = (titles: readonly FoldedText[]): SearchReason => ({ by: 'document', title: titles[0].text, more: titles.length - 1 })
   const rest = words.filter(word => !schema.name.includes(word))
   if (rest.length === 0) return { hits: idsOf(fieldsWith(schema.fields, words)), reasons: [], closeness: 0 }
   const isNamed = rest.length < words.length
   const together = fieldsWith(schema.fields, rest)
   if (together.length > 0) return { hits: idsOf(together), reasons: [fieldReason(together, rest)], closeness: isNamed ? 0 : 1 }
   const titled = schema.titles.filter(title => rest.every(word => title.folded.includes(word)))
   if (titled.length > 0) return { hits: [], reasons: [titleReason(titled)], closeness: isNamed ? 0 : 2 }
   const answer: SchemaAnswer = { hits: [], reasons: [], closeness: isNamed ? 0 : 2 }
   for (const word of rest) {
      const found = fieldsWith(schema.fields, [word])
      const titles = schema.titles.filter(title => title.folded.includes(word))
      if (found.length === 0 && titles.length === 0) return null
      const reason = found.length > 0 ? fieldReason(found, [word]) : titleReason(titles)
      answer.hits.push(...idsOf(found))
      if (!answer.reasons.some(told => isSameReason(told, reason))) answer.reasons.push(reason)
   }
   return answer
}

export interface RankedSchema {
   searched: SearchedSchema
   /** How well it fits the document, or how many follow it: the higher first. */
   rank:     number
}

/** The schemas that answer, in the order they show: found by name, then in one field, then the best ranked. */
export function searchSchemas<Schema extends RankedSchema>(schemas: readonly Schema[], query: string): (Schema & { answer: SchemaAnswer })[] {
   const words = searchWords(query)
   return schemas
      .flatMap(schema => {
         const answer = answerOf(schema.searched, words)
         return answer === null ? [] : [{ ...schema, answer }]
      })
      .sort((first, second) => first.answer.closeness - second.answer.closeness || second.rank - first.rank)
}

// ###########
// # MARKING #
// ###########

/** `text` cut where one of `words` starts or ends, accents and letter case ignored. */
export function markWords(text: string, words: readonly string[]): { text: string; isFound: boolean }[] {
   const letters = Array.from(text)
   const plain = letters.map(foldForSearch)
   const whole = plain.join('')
   // Folding can lengthen a letter, so a place in the folded text is read back to its letter.
   const letterAt = plain.flatMap((letter, index) => Array.from({ length: letter.length }, () => index))
   const isOn = letters.map(() => false)
   for (const word of words) {
      for (let at = whole.indexOf(word); at !== -1; at = whole.indexOf(word, at + 1)) {
         for (let index = at; index < at + word.length; index += 1) isOn[letterAt[index]] = true
      }
   }
   const parts: { text: string; isFound: boolean }[] = []
   letters.forEach((letter, index) => {
      const last = parts.at(-1)
      if (last !== undefined && last.isFound === isOn[index]) last.text += letter
      else parts.push({ text: letter, isFound: isOn[index] })
   })
   return parts
}
