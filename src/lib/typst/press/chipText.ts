/*
 * Chips through the clipboard. A chip copies as the text "{path}", so it pastes anywhere as plain text; pasted
 * into the text of a document filled from data, "{path}" becomes a chip again only when it names a field that
 * can print there exactly. Anything else stays literal text: a paste never makes a broken chip.
 */

// -- Utils Imports --
import { FIELD_CHIP_TEXT, fieldChipRun } from '../../inline'

// -- Type Imports --
import type { InlineContent, InlineRun } from '../../../types'

const CHIP_TOKEN = /\{([^{}\s]+)\}/g

/** The text of some content as it copies: chips as "{path}". */
export function clipboardTextOf(content: InlineContent): string {
   return content.map(run => run.field !== undefined ? `{${run.field}}` : run.text.split(FIELD_CHIP_TEXT).join('')).join('')
}

/** Pasted text as content: each "{path}" that `canChip` accepts becomes a chip, the rest plain text. */
export function contentFromPastedText(text: string, canChip: (path: string) => boolean): InlineContent {
   const runs: InlineRun[] = []
   let last = 0
   for (const match of text.matchAll(CHIP_TOKEN)) {
      const path = match[1]
      if (!canChip(path)) continue
      if (match.index > last) runs.push({ text: text.slice(last, match.index) })
      runs.push(fieldChipRun(path))
      last = match.index + match[0].length
   }
   if (last < text.length) runs.push({ text: text.slice(last) })
   return runs
}
