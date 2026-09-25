/*
 * The language a document's text is set in (`styles.text.lang`). It decides how the data prints (number marks,
 * money signs, month names) and the page words ("Page 1 of 2"), so a document filled from data always carries
 * one: the Press sets it when the first field arrives, from the interface language.
 */

// -- Type Imports --
import type { OperationResult, TypstDocument } from './types'

/** The document's language code, or null when it names none. */
export function documentLanguageOf(document: TypstDocument): string | null {
   return document.styles.text?.lang ?? null
}

/** Sets the document language. Undo: coalesces as a document property. */
export function setDocumentLanguage(document: TypstDocument, lang: string): OperationResult {
   if (documentLanguageOf(document) === lang) return { document, touched: [] }
   const styles = { ...document.styles, text: { ...document.styles.text, lang } }
   return { document: { ...document, styles }, touched: [] }
}

/** The document with a language set when it has none; the document itself otherwise. */
export function withDocumentLanguage(document: TypstDocument, fallback: string): TypstDocument {
   return documentLanguageOf(document) === null ? setDocumentLanguage(document, fallback).document : document
}
