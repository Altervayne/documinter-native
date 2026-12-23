/*
 * The words of a printed page number ("Page 1 of 2", "Page 1 sur 2") and the title of a table of contents. They
 * belong to the document, not to the app: a French document prints "sur" on an English interface. The document's language is the one its text is
 * set in (`styles.text.lang`); a document with none, or with a language the app has no words for, keeps the
 * interface language.
 */

// -- Utils Imports --
import { translations, type Lang } from '../i18n'

// -- Type Imports --
import type { PageNumberWords } from './emitNode'

/** The app language a Typst language code names, or null when the app has no words for it. Typst reads the
 *  code case-insensitively. */
function wordsLanguageOf(documentLanguage: string | undefined): Lang | null {
   const code = documentLanguage?.toLowerCase()
   return code === 'en' || code === 'fr' ? code : null
}

/** The page-number words of a document set in `documentLanguage`, the interface language standing in when the
 *  document names none the app has words for. */
export function typstPageWords(documentLanguage: string | undefined, interfaceLanguage: Lang): PageNumberWords {
   const words = translations[wordsLanguageOf(documentLanguage) ?? interfaceLanguage]
   return { page: words.pageNumberWordPage, of: words.pageNumberWordOf }
}

/** The title a table of contents prints with none of its own, as Typst words it: a document with no language is set
 *  in English. */
export function contentsTitleOf(documentLanguage: string | undefined): string {
   return translations[wordsLanguageOf(documentLanguage) ?? 'en'].typstContentsDefaultTitle
}
