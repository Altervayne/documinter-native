// -- Utils Imports --
import { markWords } from '../../lib/typst/schemas/searchSchemas'

interface MarkedTextProps {
   text:  string
   words: readonly string[]
}

/** A text with the searched words marked in it. */
export function MarkedText({ text, words }: MarkedTextProps) {
   if (words.length === 0) return text
   return markWords(text, words).map((part, index) => (part.isFound ? <mark key={index} className="rounded-xs bg-yellow/26 text-inherit">{part.text}</mark> : part.text))
}
