/*
 * CodeLang to Typst raw-block language tag. Typst's #raw takes a `lang` tag that its syntax highlighter
 * resolves; a null tag means no highlighting hint (Typst renders the code plain). windev has no Typst
 * grammar and plain is deliberately untagged, so both map to null.
 */

import type { CodeLang } from '../../types'

/** Maps each CodeLang to its Typst #raw `lang` tag, or null when no tag applies. */
export const CODE_LANG_TO_TYPST: Record<CodeLang, string | null> = {
   windev:   null,
   js:       'js',
   ts:       'ts',
   python:   'python',
   rust:     'rust',
   c:        'c',
   sql:      'sql',
   bash:     'bash',
   json:     'json',
   yaml:     'yaml',
   html:     'html',
   xml:      'xml',
   css:      'css',
   markdown: 'markdown',
   plain:    null,
}
