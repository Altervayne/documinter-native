/** A text as a search compares it: letter case and accents removed, one character for one character so a match in
 *  the folded text sits at the same place in the original. */
export function foldForSearch(text: string): string {
   return Array.from(text, character => (character.normalize('NFD')[0] ?? character).toLowerCase()).join('')
}

/** The options whose label holds `query`, accents and letter case ignored; every option for an empty query. */
export function filterSearchOptions<Option extends { label: string }>(options: Option[], query: string): Option[] {
   const needle = foldForSearch(query.trim())
   if (needle === '') return options
   return options.filter(option => foldForSearch(option.label).includes(needle))
}
