/*
 * The token list behind a token field ("is one of" values, an array of strings in a sample): typed or pasted
 * text splits on commas, blanks are dropped, and a token already in the list is refused rather than added
 * twice.
 */

/** The tokens a typed or pasted text holds, trimmed, blanks dropped. */
export function splitTokenText(text: string): string[] {
   return text.split(/[,\n]/).map(part => part.trim()).filter(part => part !== '')
}

/** The list with `parts` appended in order, and the first part refused as a duplicate (or null). */
export function appendTokens(tokens: readonly string[], parts: readonly string[]): { tokens: string[]; refused: string | null } {
   const next = [...tokens]
   let refused: string | null = null
   for (const part of parts) {
      if (next.includes(part)) refused ??= part
      else next.push(part)
   }
   return { tokens: next, refused }
}
